// Connexion au serveur TOGI Stock (PostgreSQL) et synchronisation.
// Sans serveur configuré, l'application reste en mode local (données sur l'appareil).

const SERVER_KEY = "togi-stock:server";
const TOKEN_KEY = "togi-stock:token";

// Serveur en ligne par défaut (Laravel sur Render), défini dans app/.env : VITE_SERVER_URL.
export const DEFAULT_SERVER_URL = (import.meta.env.VITE_SERVER_URL || "").replace(/\/+$/, "");
const LOCAL_DEV = /^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?$/i;
const MIGRATED_KEY = "togi-stock:cloud-v2";

// Une seule fois : un appareil en mode local ou branché sur le serveur de développement
// passe sur le serveur en ligne (il faudra se reconnecter). Un choix fait ensuite
// (par exemple « Revenir au mode local ») est respecté.
if (DEFAULT_SERVER_URL && !localStorage.getItem(MIGRATED_KEY)) {
  const current = localStorage.getItem(SERVER_KEY) || "";
  if (!current || LOCAL_DEV.test(current)) {
    localStorage.setItem(SERVER_KEY, DEFAULT_SERVER_URL);
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  }
  localStorage.setItem(MIGRATED_KEY, "1");
}

export const getServerUrl = () => localStorage.getItem(SERVER_KEY) || "";
export function setServerUrl(url) {
  if (url) localStorage.setItem(SERVER_KEY, url.trim().replace(/\/+$/, ""));
  else localStorage.removeItem(SERVER_KEY);
}
export function suggestedServerUrl() {
  if (DEFAULT_SERVER_URL) return DEFAULT_SERVER_URL;
  // L'émulateur Android voit le PC à l'adresse 10.0.2.2.
  return /Android/i.test(navigator.userAgent) ? "http://10.0.2.2:3001" : "http://localhost:3001";
}

export const getToken = () => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || "";
export function setToken(token, remember) {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  if (token) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
}

export const clientId = (crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`).toString();

export async function api(path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(getServerUrl() + path, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}`, "X-Client-Id": clientId },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error("Serveur injoignable. Vérifiez l'adresse et le réseau."), { status: 0 });
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw Object.assign(new Error(data?.error || `Erreur ${res.status}`), { status: res.status });
  return data;
}

export async function testServer(url) {
  const res = await fetch(url.replace(/\/+$/, "") + "/api/health").catch(() => null);
  if (!res?.ok) return false;
  const d = await res.json().catch(() => null);
  return d?.app === "togi-stock" && d?.db === true;
}

// ---------- Différences et application des changements ----------
const COLS = ["products", "depots", "users", "lots", "movements", "inventories", "audit"];
const META = ["settings", "counters", "seq"];

/** Changements entre deux états (les objets inchangés gardent la même référence). */
export function diffState(prev, next) {
  const changes = [];
  for (const col of COLS) {
    if (prev[col] === next[col]) continue;
    const before = new Map((prev[col] || []).map((x) => [x.id, x]));
    for (const item of next[col] || []) {
      if (before.get(item.id) !== item) changes.push({ col, id: item.id, data: item });
      before.delete(item.id);
    }
    for (const id of before.keys()) changes.push({ col, id, data: null });
  }
  const meta = {};
  for (const k of META) if (prev[k] !== next[k]) meta[k] = next[k];
  return { changes, meta, empty: !changes.length && !Object.keys(meta).length };
}

/** Applique des changements reçus du serveur (mêmes objets → pas de renvoi). */
export function applyRemote(state, { changes = [], meta = {} }) {
  let next = { ...state };
  const byCol = {};
  for (const ch of changes) (byCol[ch.col] ||= []).push(ch);
  for (const [col, list] of Object.entries(byCol)) {
    const arr = [...(next[col] || [])];
    const index = new Map(arr.map((x, i) => [x.id, i]));
    const removed = new Set();
    const added = [];
    for (const ch of list) {
      if (ch.data === null) removed.add(ch.id);
      else if (index.has(ch.id)) arr[index.get(ch.id)] = ch.data;
      else added.push(ch.data);
    }
    const kept = arr.filter((x) => !removed.has(x.id));
    next[col] = col === "audit" ? [...added, ...kept] : [...kept, ...added];
  }
  for (const [k, v] of Object.entries(meta)) next[k] = v;
  return next;
}

export function emptyState() {
  return {
    schema: 1, products: [], depots: [], users: [], lots: [], movements: [], inventories: [], audit: [],
    counters: {}, seq: 0, settings: { windowDays: 30, company: "EMBG TOGI", site: "Chorfa, Bouira" },
  };
}
