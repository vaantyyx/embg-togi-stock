// Serveur TOGI Stock : API REST + flux temps réel (SSE) au-dessus de PostgreSQL.
// Partage les mêmes données entre l'application de bureau et les téléphones.

import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import pg from "pg";

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || "127.0.0.1"; // 0.0.0.0 pour les téléphones du réseau local
// sslmode dans l'URL écraserait l'option ssl ci-dessous : on le retire, le chiffrement est géré ici.
const DATABASE_URL = (process.env.DATABASE_URL || "").replace(/([?&])sslmode=[^&]*&?/, "$1").replace(/[?&]$/, "");
// Base distante (Supabase, Neon, RDS…) : connexion chiffrée. Base locale : pas de TLS.
const useSSL = process.env.DATABASE_SSL ? process.env.DATABASE_SSL === "true" : /supabase\.(co|com)/.test(DATABASE_URL);
const pool = new pg.Pool({ connectionString: DATABASE_URL, max: Number(process.env.DB_POOL_MAX || 10), ssl: useSSL ? { rejectUnauthorized: false } : undefined });
// Derrière un hébergeur (Render, Railway…) l'adresse du client arrive dans X-Forwarded-For.
const TRUST_PROXY = process.env.TRUST_PROXY === "true";

// Collections de l'application ↔ tables PostgreSQL
const TABLES = { products: "produits", depots: "depots", lots: "lots", movements: "mouvements", inventories: "inventaires", audit: "journal" };
const META_KEYS = ["settings", "counters", "seq"];

// ---------- Mots de passe (scrypt) ----------
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}
function checkPassword(password, stored) {
  const [, salt, hash] = String(stored).split("$");
  if (!salt || !hash) return false;
  const h = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(h, Buffer.from(hash, "hex"));
}

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, active: u.active, createdAt: u.created_at });

// ---------- Initialisation ----------
const DEMO_USERS = [
  { id: "u-admin", name: "Responsable administration", email: "admin@togi.dz", role: "admin", password: "admin123" },
  { id: "u-appro", name: "Responsable approvisionnements", email: "appro@togi.dz", role: "appro", password: "appro123" },
];

async function init() {
  await pool.query(fs.readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM utilisateurs");
  if (rows[0].n > 0) return;
  // Premier démarrage : compte administrateur fourni par l'environnement (obligatoire en ligne),
  // sinon comptes de démonstration (poste local uniquement).
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    if (ADMIN_PASSWORD.length < 12) throw new Error("ADMIN_PASSWORD doit contenir au moins 12 caractères.");
    await pool.query("INSERT INTO utilisateurs (id, email, name, role, active, password_hash) VALUES ('u-admin',$1,$2,'admin',true,$3)", [ADMIN_EMAIL.trim(), ADMIN_NAME || "Administrateur", hashPassword(ADMIN_PASSWORD)]);
    console.log(`Compte administrateur créé : ${ADMIN_EMAIL}`);
  } else if (process.env.NODE_ENV === "production" || useSSL) {
    throw new Error("Base vide : définissez ADMIN_EMAIL et ADMIN_PASSWORD pour créer le premier administrateur.");
  } else {
    for (const u of DEMO_USERS)
      await pool.query("INSERT INTO utilisateurs (id, email, name, role, active, password_hash) VALUES ($1,$2,$3,$4,true,$5)", [u.id, u.email, u.name, u.role, hashPassword(u.password)]);
    console.log("Comptes de démonstration créés (admin123 / appro123) — à ne pas utiliser en ligne.");
  }
}

// ---------- Limitation des tentatives de connexion ----------
// Sur 15 minutes : 10 échecs pour un même e-mail, 30 pour une même adresse IP (un bureau partage souvent
// une seule IP), puis blocage jusqu'à la fin de la fenêtre. Une connexion réussie remet l'e-mail à zéro.
const failures = new Map(); // clé -> { n, until }
const WINDOW = 15 * 60 * 1000;
const clientIp = (req) => (TRUST_PROXY && String(req.headers["x-forwarded-for"] || "").split(",")[0].trim()) || req.socket.remoteAddress || "?";
function isBlocked(keys) {
  const now = Date.now();
  return keys.some((k) => { const f = failures.get(k); return f && f.until > now && f.n >= (k.startsWith("ip:") ? 30 : 10); });
}
function recordFailure(keys) {
  const now = Date.now();
  for (const k of keys) {
    const f = failures.get(k);
    failures.set(k, f && f.until > now ? { n: f.n + 1, until: f.until } : { n: 1, until: now + WINDOW });
  }
}
setInterval(() => { const now = Date.now(); for (const [k, f] of failures) if (f.until <= now) failures.delete(k); }, 60000).unref();

// ---------- Temps réel (Server-Sent Events) ----------
const clients = new Set(); // { res, clientId, userId }
function broadcast(payload, exceptClient) {
  const msg = `data: ${JSON.stringify(payload)}\n\n`;
  for (const c of clients) if (c.clientId !== exceptClient) c.res.write(msg);
}
setInterval(() => { for (const c of clients) c.res.write(": ping\n\n"); }, 25000);

// ---------- Lecture de l'état complet ----------
async function readState() {
  const state = {};
  for (const [col, table] of Object.entries(TABLES)) {
    const order = table === "journal" ? "ORDER BY data->>'at' DESC LIMIT 2000" : "ORDER BY rev";
    const { rows } = await pool.query(`SELECT data FROM ${table} WHERE NOT deleted ${order}`);
    state[col] = rows.map((r) => r.data);
  }
  const users = await pool.query("SELECT * FROM utilisateurs WHERE NOT deleted ORDER BY created_at");
  state.users = users.rows.map(publicUser);
  const meta = await pool.query("SELECT key, value FROM meta");
  for (const r of meta.rows) state[r.key] = r.value;
  state.settings ||= { windowDays: 30, company: "EMBG TOGI", site: "Chorfa, Bouira" };
  state.counters ||= {};
  state.seq ||= 0;
  state.schema = 1;
  const rev = await pool.query("SELECT last_value::bigint AS rev FROM rev_seq");
  return { rev: Number(rev.rows[0].rev), state };
}

// ---------- Écriture des changements ----------
/**
 * changes : [{ col, id, data }] (data null = suppression)
 * meta    : { settings?, counters?, seq? }
 */
async function applyChanges(client, user, changes = [], meta = {}) {
  const applied = [];
  for (const ch of changes) {
    if (ch.col === "users") {
      if (user.role !== "admin" && ch.id !== user.id) continue;
      if (ch.data === null) {
        if (user.role !== "admin" || ch.id === user.id) continue;
        await client.query("UPDATE utilisateurs SET deleted = true, rev = nextval('rev_seq') WHERE id = $1", [ch.id]);
      } else {
        const d = ch.data;
        // Un utilisateur non admin ne peut modifier que son nom et son téléphone.
        const role = user.role === "admin" && ch.id !== user.id ? d.role : undefined;
        const active = user.role === "admin" && ch.id !== user.id ? d.active : undefined;
        const { rows } = await client.query(
          `UPDATE utilisateurs SET name = coalesce($2, name), phone = coalesce($3, phone),
             role = coalesce($4, role), active = coalesce($5, active), rev = nextval('rev_seq')
           WHERE id = $1 AND NOT deleted RETURNING *`,
          [ch.id, d.name, d.phone, role, active]
        );
        if (!rows[0]) continue;
        applied.push({ col: "users", id: ch.id, data: publicUser(rows[0]) });
        continue;
      }
      applied.push(ch);
      continue;
    }
    const table = TABLES[ch.col];
    if (!table) continue;
    if (ch.data === null) {
      if (table === "journal") continue; // le journal ne s'efface pas
      await client.query(`UPDATE ${table} SET deleted = true, rev = nextval('rev_seq'), updated_at = now(), updated_by = $2 WHERE id = $1`, [ch.id, user.id]);
    } else {
      await client.query(
        `INSERT INTO ${table} (id, data, updated_by) VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, deleted = false, rev = nextval('rev_seq'), updated_at = now(), updated_by = EXCLUDED.updated_by`,
        [ch.id, ch.data, user.id]
      );
    }
    applied.push(ch);
  }

  const appliedMeta = {};
  if (meta.settings) {
    await client.query("INSERT INTO meta (key, value) VALUES ('settings', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, rev = nextval('rev_seq')", [meta.settings]);
    appliedMeta.settings = meta.settings;
  }
  if (meta.counters || meta.seq != null) {
    // Compteurs : on garde toujours le maximum, pour ne jamais réutiliser un numéro.
    const cur = await client.query("SELECT key, value FROM meta WHERE key IN ('counters','seq') FOR UPDATE");
    const m = Object.fromEntries(cur.rows.map((r) => [r.key, r.value]));
    if (meta.counters) {
      const merged = { ...(m.counters || {}) };
      for (const [k, v] of Object.entries(meta.counters)) merged[k] = Math.max(merged[k] || 0, Number(v) || 0);
      await client.query("INSERT INTO meta (key, value) VALUES ('counters', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, rev = nextval('rev_seq')", [merged]);
      appliedMeta.counters = merged;
    }
    if (meta.seq != null) {
      const seq = Math.max(Number(m.seq) || 0, Number(meta.seq) || 0);
      await client.query("INSERT INTO meta (key, value) VALUES ('seq', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, rev = nextval('rev_seq')", [JSON.stringify(seq)]);
      appliedMeta.seq = seq;
    }
  }
  return { applied, appliedMeta };
}

async function replaceAll(client, user, state) {
  for (const table of Object.values(TABLES)) await client.query(`DELETE FROM ${table}`);
  await client.query("DELETE FROM meta");
  const changes = [];
  for (const col of Object.keys(TABLES)) for (const item of state[col] || []) changes.push({ col, id: item.id, data: item });
  // Insertion groupée par table
  for (const [col, table] of Object.entries(TABLES)) {
    const items = changes.filter((c) => c.col === col);
    for (let i = 0; i < items.length; i += 500) {
      const chunk = items.slice(i, i + 500);
      const values = chunk.map((_, j) => `($${j * 3 + 1}, $${j * 3 + 2}, $${j * 3 + 3})`).join(",");
      await client.query(`INSERT INTO ${table} (id, data, updated_by) VALUES ${values}`, chunk.flatMap((c) => [c.id, c.data, user.id]));
    }
  }
  await applyChanges(client, user, [], { settings: state.settings, counters: state.counters || {}, seq: state.seq || 0 });
}

// ---------- HTTP ----------
function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(body === undefined ? "" : JSON.stringify(body));
}
async function readBody(req, limit = 50 * 1024 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw Object.assign(new Error("Requête trop volumineuse"), { status: 413 });
    chunks.push(c);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}
async function authUser(token) {
  if (!token) return null;
  const { rows } = await pool.query(
    "UPDATE sessions s SET last_seen = now() FROM utilisateurs u WHERE s.token = $1 AND u.id = s.user_id AND u.active AND NOT u.deleted RETURNING u.*",
    [token]
  );
  return rows[0] || null;
}
async function withTx(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const r = await fn(client);
    await client.query("COMMIT");
    return r;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Client-Id");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") return send(res, 204);

  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = url.pathname;
  try {
    if (path === "/api/health") return send(res, 200, { ok: true, app: "togi-stock", db: (await pool.query("SELECT 1")).rowCount === 1 });

    if (path === "/api/login" && req.method === "POST") {
      const { email, password } = await readBody(req);
      const keys = [`ip:${clientIp(req)}`, `mail:${String(email || "").trim().toLowerCase()}`];
      if (isBlocked(keys)) return send(res, 429, { error: "Trop de tentatives. Réessayez dans quelques minutes." });
      const { rows } = await pool.query("SELECT * FROM utilisateurs WHERE lower(email) = lower($1) AND NOT deleted", [String(email || "").trim()]);
      const u = rows[0];
      if (!u || !checkPassword(String(password || ""), u.password_hash)) {
        recordFailure(keys);
        return send(res, 401, { error: "E-mail ou mot de passe incorrect." });
      }
      failures.delete(keys[1]);
      if (!u.active) return send(res, 403, { error: "Votre compte attend la validation d'un administrateur." });
      const token = crypto.randomBytes(32).toString("base64url");
      await pool.query("INSERT INTO sessions (token, user_id) VALUES ($1, $2)", [token, u.id]);
      return send(res, 200, { token, user: publicUser(u) });
    }

    if (path === "/api/register" && req.method === "POST") {
      const b = await readBody(req);
      if (!b.email || !b.fullName || String(b.password || "").length < 8) return send(res, 400, { error: "Données incomplètes." });
      if (!["appro", "admin"].includes(b.role)) return send(res, 400, { error: "Rôle invalide." });
      const exists = await pool.query("SELECT 1 FROM utilisateurs WHERE lower(email) = lower($1)", [b.email.trim()]);
      if (exists.rowCount) return send(res, 409, { error: "Un compte existe déjà avec cette adresse e-mail." });
      const id = `u-${crypto.randomBytes(6).toString("hex")}`;
      const { rows } = await pool.query(
        "INSERT INTO utilisateurs (id, email, name, phone, role, active, password_hash) VALUES ($1,$2,$3,$4,$5,false,$6) RETURNING *",
        [id, b.email.trim(), b.fullName.trim(), b.phone || "", b.role, hashPassword(b.password)]
      );
      broadcast({ changes: [{ col: "users", id, data: publicUser(rows[0]) }] });
      return send(res, 201, { user: publicUser(rows[0]) });
    }

    // --- Routes authentifiées ---
    const token = (req.headers.authorization || "").replace(/^Bearer /, "") || url.searchParams.get("token");
    const user = await authUser(token);
    if (!user) return send(res, 401, { error: "Session expirée. Reconnectez-vous." });

    if (path === "/api/events") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
      res.write(": connecté\n\n");
      const c = { res, clientId: url.searchParams.get("client"), userId: user.id };
      clients.add(c);
      req.on("close", () => clients.delete(c));
      return;
    }
    if (path === "/api/me") return send(res, 200, { user: publicUser(user) });
    if (path === "/api/state") return send(res, 200, await readState());
    if (path === "/api/logout" && req.method === "POST") {
      await pool.query("DELETE FROM sessions WHERE token = $1", [token]);
      return send(res, 204);
    }
    if (path === "/api/sync" && req.method === "POST") {
      const { changes, meta } = await readBody(req);
      const r = await withTx((client) => applyChanges(client, user, changes, meta));
      if (r.applied.length || Object.keys(r.appliedMeta).length) broadcast({ changes: r.applied, meta: r.appliedMeta }, req.headers["x-client-id"]);
      return send(res, 200, { ok: true, applied: r.applied.length, meta: r.appliedMeta });
    }
    const pw = path.match(/^\/api\/users\/([^/]+)\/password$/);
    if (pw && req.method === "POST") {
      if (user.role !== "admin" && pw[1] !== user.id) return send(res, 403, { error: "Action réservée à l'administration." });
      const { password } = await readBody(req);
      if (String(password || "").length < 8) return send(res, 400, { error: "8 caractères minimum." });
      await pool.query("UPDATE utilisateurs SET password_hash = $2 WHERE id = $1", [pw[1], hashPassword(password)]);
      await pool.query("DELETE FROM sessions WHERE user_id = $1 AND token <> $2", [pw[1], token]);
      return send(res, 204);
    }
    if (path === "/api/import" && req.method === "POST") {
      if (user.role !== "admin") return send(res, 403, { error: "Action réservée à l'administration." });
      const { state } = await readBody(req);
      if (!state || !Array.isArray(state.movements) || !Array.isArray(state.products)) return send(res, 400, { error: "Données invalides." });
      await withTx((client) => replaceAll(client, user, state));
      broadcast({ reload: true });
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: "Introuvable" });
  } catch (e) {
    console.error(e);
    return send(res, e.status || 500, { error: e.status ? e.message : "Erreur serveur." });
  }
});

await init();
server.listen(PORT, HOST, () => console.log(`TOGI Stock — API sur http://${HOST}:${PORT} (PostgreSQL ${useSSL ? "distant, TLS" : "local"} connecté)`));
