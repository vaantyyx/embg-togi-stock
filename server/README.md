# TOGI Stock — serveur (PostgreSQL)

API Node.js qui partage les données entre l'application de bureau et les téléphones.

```
Application (PC / Android)  ⇄  API Node :3001 (REST + temps réel SSE)  ⇄  PostgreSQL 19 :5432
```

## Démarrer

```bat
npm run db:start      :: démarre PostgreSQL (après un redémarrage du PC)
npm start             :: démarre l'API sur http://127.0.0.1:3001
npm run seed:demo     :: (facultatif) recharge les données de démonstration
```

Dans l'application : écran de connexion → « Configurer » → adresse du serveur → Tester → Utiliser.

| Appareil | Adresse |
|---|---|
| PC (app de bureau / navigateur) | `http://localhost:3001` |
| Émulateur Android | `http://10.0.2.2:3001` |
| Téléphone sur le Wi-Fi | `http://IP-du-PC:3001` (voir ci-dessous) |

**Téléphone réel :** l'API écoute seulement en local par défaut. Ajouter `HOST=0.0.0.0` dans `.env`
et autoriser le port 3001 dans le pare-feu Windows (réseau privé uniquement).

## Base de données

- Installation portable : `%LOCALAPPDATA%\Programs\PostgreSQL\19`, données : `%LOCALAPPDATA%\togi-stock\pgdata`.
- Base `togi_stock`, rôle applicatif `togi`. Identifiants dans `.env` (générés, à ne pas partager).
- Tables : `produits`, `depots`, `lots`, `mouvements`, `inventaires`, `journal` (JSONB + révision),
  `utilisateurs` (mots de passe hachés scrypt), `sessions`, `meta` (paramètres, compteurs).
- Vues SQL : `v_mouvements` (mouvements en colonnes) et `v_stock` (stock par article / dépôt / lot).

```sql
SELECT produit, depot, sum(quantite) FROM v_stock GROUP BY 1, 2 ORDER BY 1;
```

## Sauvegarde

```bat
"%LOCALAPPDATA%\Programs\PostgreSQL\19\bin\pg_dump.exe" -h localhost -U togi -F c -f togi_stock.backup togi_stock
```

## Passer au cloud : Supabase

Supabase héberge **la base PostgreSQL** ; l'API Node (ce dossier) reste l'unique porte d'entrée
des applications. Les tables ne sont pas accessibles par l'API publique de Supabase : RLS activée
sans politique et droits retirés aux rôles `anon` / `authenticated` (voir la fin de `schema.sql`).

```
App PC / Android  ⇄  API Node (Render, HTTPS)  ⇄  Supabase PostgreSQL (TLS, session pooler)
```

### 1. Créer le projet Supabase
1. supabase.com → *New project* : région **Europe (Frankfurt)** ou **Paris**, mot de passe de base long et aléatoire.
2. *Connect* → onglet **Session pooler** → copier l'URI (port 5432).

### 2. Initialiser la base depuis le PC
```bat
copy .env.supabase.example .env.supabase
:: compléter DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD dans .env.supabase
npm run start:supabase     :: crée les tables, la sécurité et le premier administrateur
npm run seed:supabase      :: (facultatif, dans un 2e terminal) charge les données de démonstration
```
Pour vérifier dans Supabase : *Table Editor* doit lister les 9 tables avec le badge « RLS enabled »,
et *Security Advisor* ne doit signaler aucune table exposée.

### 3. Héberger l'API (Render)
1. Mettre le projet sur GitHub (privé) ; `.env*` est ignoré.
2. render.com → *New → Blueprint* → choisir le dépôt : `render.yaml` (à la racine) est lu automatiquement.
3. Saisir `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` dans le tableau de bord.
4. Vérifier `https://togi-stock-api.onrender.com/api/health` → `{"ok":true,…,"db":true}`.

### 4. Brancher les applications
Écran de connexion → *Configurer* → `https://togi-stock-api.onrender.com` → Tester → Utiliser.
Fonctionne en 4G comme en Wi-Fi ; plus besoin d'ouvrir de port sur le PC.

### Points de sécurité
- Les comptes démo (`admin123` / `appro123`) ne sont jamais créés sur une base distante ni quand `NODE_ENV=production`.
  Si vous chargez la démo avec `seed:supabase`, ses comptes ne sont pas importés.
- Connexion : blocage après 10 échecs par e-mail ou 30 par adresse IP sur 15 minutes.
- Les inscriptions restent soumises à validation par un administrateur.
- Sauvegardes : incluses dans Supabase (quotidiennes sur les offres payantes) ; sinon
  `pg_dump` avec l'URI du session pooler.
