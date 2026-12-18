-- Schéma TOGI Stock (PostgreSQL)
-- Chaque table métier garde l'objet complet en JSONB (souple, identique à l'appli)
-- et un numéro de révision global pour la synchronisation temps réel.
-- Des vues relationnelles (v_*) exposent les colonnes pour les requêtes SQL et rapports.

CREATE SEQUENCE IF NOT EXISTS rev_seq;

CREATE TABLE IF NOT EXISTS utilisateurs (
  id            text PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  name          text NOT NULL,
  phone         text NOT NULL DEFAULT '',
  role          text NOT NULL CHECK (role IN ('appro', 'admin')),
  active        boolean NOT NULL DEFAULT false,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  rev           bigint NOT NULL DEFAULT nextval('rev_seq'),
  deleted       boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS sessions (
  token      text PRIMARY KEY,
  user_id    text NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen  timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['produits', 'depots', 'lots', 'mouvements', 'inventaires', 'journal'] LOOP
    EXECUTE format($f$
      CREATE TABLE IF NOT EXISTS %I (
        id         text PRIMARY KEY,
        data       jsonb NOT NULL,
        rev        bigint NOT NULL DEFAULT nextval('rev_seq'),
        deleted    boolean NOT NULL DEFAULT false,
        updated_at timestamptz NOT NULL DEFAULT now(),
        updated_by text
      )$f$, t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (rev)', t || '_rev_idx', t);
  END LOOP;
END $$;

-- Paramètres, compteurs de documents, séquence des mouvements
CREATE TABLE IF NOT EXISTS meta (
  key   text PRIMARY KEY,
  value jsonb NOT NULL,
  rev   bigint NOT NULL DEFAULT nextval('rev_seq')
);

-- ---------- Vues relationnelles ----------
CREATE OR REPLACE VIEW v_mouvements WITH (security_invoker = true) AS
SELECT m.id,
       m.data->>'number'                 AS numero,
       (m.data->>'date')::date           AS date_mouvement,
       m.data->>'type'                   AS type,
       m.data->>'docRef'                 AS document,
       m.data->>'productId'              AS produit_id,
       p.data->>'name'                   AS produit,
       m.data->>'lotId'                  AS lot_id,
       l.data->>'number'                 AS lot,
       m.data->>'depotId'                AS depot_id,
       m.data->>'toDepotId'              AS depot_arrivee_id,
       (m.data->>'qty')::numeric         AS quantite,
       m.data->>'partner'                AS client_fournisseur,
       m.data->>'status'                 AS statut,
       m.data->>'userId'                 AS saisi_par,
       (m.data->>'createdAt')::timestamptz AS saisi_le
FROM mouvements m
LEFT JOIN produits p ON p.id = m.data->>'productId'
LEFT JOIN lots l ON l.id = m.data->>'lotId'
WHERE NOT m.deleted;

-- Stock courant par article / dépôt / lot (mêmes règles que l'application)
CREATE OR REPLACE VIEW v_stock WITH (security_invoker = true) AS
WITH effets AS (
  SELECT produit_id, lot_id, depot_id,
         CASE
           WHEN type = 'transfert' THEN -quantite
           WHEN type = 'ajustement' THEN quantite
           WHEN type LIKE 'entree_%' THEN quantite
           ELSE -quantite
         END AS delta
  FROM v_mouvements WHERE statut <> 'annule'
  UNION ALL
  SELECT produit_id, lot_id, depot_arrivee_id, quantite
  FROM v_mouvements WHERE statut <> 'annule' AND type = 'transfert'
)
SELECT e.produit_id, p.data->>'name' AS produit, p.data->>'kind' AS type_article,
       e.depot_id, d.data->>'name' AS depot, e.lot_id, l.data->>'number' AS lot,
       (l.data->>'expDate')::date AS expiration, sum(e.delta) AS quantite
FROM effets e
JOIN produits p ON p.id = e.produit_id
JOIN depots d ON d.id = e.depot_id
LEFT JOIN lots l ON l.id = e.lot_id
GROUP BY 1, 2, 3, 4, 5, 6, 7, 8
HAVING sum(e.delta) <> 0;

-- ---------- Sécurité (indispensable sur Supabase) ----------
-- Supabase publie automatiquement le schéma public via son API REST (rôles anon / authenticated).
-- L'application passe uniquement par le serveur Node, qui se connecte en propriétaire des tables :
-- on active la RLS sans aucune politique (donc aucun accès par l'API publique) et on retire les droits.
-- Sur un PostgreSQL ordinaire ces rôles n'existent pas : le bloc ne fait alors que la RLS.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['utilisateurs', 'sessions', 'produits', 'depots', 'lots', 'mouvements', 'inventaires', 'journal', 'meta'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
  END IF;
END $$;
