// Charge le jeu de démonstration de l'application dans PostgreSQL (via l'API).
// Usage : API démarrée, puis `npm run seed:server` (SEED_API_URL, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD).
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

// SEED_API_URL : adresse de l'API à remplir (par défaut le serveur local).
const API = (process.env.SEED_API_URL || "http://127.0.0.1:3001").replace(/\/$/, "");
const vite = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
const { initialState } = await vite.ssrLoadModule("/src/data/seed.js");
const full = initialState();
await vite.close();
const { users: _ignored, ...state } = full; // les comptes restent ceux du serveur

const login = await fetch(`${API}/api/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: process.env.SEED_ADMIN_EMAIL || process.env.ADMIN_EMAIL || "admin@togi.dz", password: process.env.SEED_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || "admin123" }),
});
if (!login.ok) throw new Error(`Connexion admin impossible : ${login.status}`);
const { token } = await login.json();
const r = await fetch(`${API}/api/import`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
  body: JSON.stringify({ state }),
});
console.log(r.ok ? `Démo chargée : ${state.movements.length} mouvements, ${state.lots.length} lots.` : `Échec : ${r.status} ${await r.text()}`);
