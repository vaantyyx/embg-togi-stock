import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { initialState } from "../data/seed";
import { DEPOTS, PRODUCTS } from "../data/catalog";
import { computeStock, dailyConsumption, productOverview, todayISO } from "../lib/stock";
import { loadState, saveState, loadSession, saveSession, clearSession } from "./storage";
import { api, applyRemote, clientId, diffState, emptyState, getServerUrl, getToken, setToken } from "./remote";

const StoreContext = createContext(null);

async function hashPassword(salt, password) {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const uid = (p) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

// Mode serveur (PostgreSQL partagé) si une adresse de serveur est configurée.
const REMOTE = !!getServerUrl();

export function StoreProvider({ children }) {
  const [state, setState] = useState(() => (REMOTE ? emptyState() : loadState() || initialState()));
  const [userId, setUserId] = useState(() => (REMOTE ? null : loadSession()));
  // local | connecting | online | offline
  const [sync, setSync] = useState(REMOTE ? (getToken() ? "connecting" : "offline") : "local");
  const [ready, setReady] = useState(!REMOTE);
  const stateRef = useRef(state);
  stateRef.current = state;
  const syncedRef = useRef(state); // dernier état confirmé par le serveur

  // Persistance locale (mode local uniquement).
  useEffect(() => {
    if (REMOTE) return;
    const t = setTimeout(() => saveState(state), 250);
    return () => clearTimeout(t);
  }, [state]);

  const user = state.users.find((u) => u.id === userId && u.active) || null;

  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const update = useCallback((fn) => setState((s) => fn(s)), []);

  const audit = (s, action, detail) => ({
    ...s,
    audit: [{ id: uid("a"), at: new Date().toISOString(), userId: userIdRef.current, action, detail }, ...s.audit].slice(0, 2000),
  });

  // ---------- Serveur : chargement, envoi, temps réel ----------
  const revRef = useRef(0); // dernière révision du serveur déjà reçue
  const genRef = useRef(null); // change quand toutes les données sont remplacées (import)
  const loadRemote = useCallback(async () => {
    const { state: remote, rev, generation } = await api("/api/state");
    revRef.current = rev;
    genRef.current = generation;
    syncedRef.current = remote;
    stateRef.current = remote;
    setState(remote);
    setReady(true);
    setSync("online");
    return remote;
  }, []);

  const flushing = useRef(false);
  const flush = useCallback(async () => {
    if (!REMOTE || !userIdRef.current || flushing.current) return;
    const target = stateRef.current;
    const d = diffState(syncedRef.current, target);
    if (d.empty) return;
    flushing.current = true;
    try {
      await api("/api/sync", { method: "POST", body: { changes: d.changes, meta: d.meta } });
      // Les changements reçus entre-temps ont déjà été appliqués aux deux états.
      syncedRef.current = applyRemote(syncedRef.current, d);
      setSync("online");
    } catch (e) {
      setSync(e.status === 401 ? "offline" : "offline");
    } finally {
      flushing.current = false;
    }
    if (!diffState(syncedRef.current, stateRef.current).empty) setTimeout(flush, 300);
  }, []);

  useEffect(() => {
    if (!REMOTE || !ready || !userId) return;
    const t = setTimeout(flush, 150);
    return () => clearTimeout(t);
  }, [state, ready, userId, flush]);

  // Nouvel essai régulier si des changements n'ont pas pu partir.
  useEffect(() => {
    if (!REMOTE || !userId) return;
    const t = setInterval(() => { if (sync === "offline") flush(); }, 5000);
    return () => clearInterval(t);
  }, [sync, userId, flush]);

  // Reprise de session au démarrage.
  useEffect(() => {
    if (!REMOTE || !getToken()) return;
    api("/api/me")
      .then(({ user: me }) => loadRemote().then(() => setUserId(me.id)))
      .catch((e) => {
        if (e.status === 401 || e.status === 403) setToken("");
        setSync("offline");
      });
  }, [loadRemote]);

  // Synchronisation : on demande au serveur, toutes les 3 s, ce que les autres appareils ont changé
  // (fonctionne avec tout hébergement PHP, sans connexion permanente).
  useEffect(() => {
    if (!REMOTE || !userId) return;
    let stopped = false;
    let timer;
    let wasOffline = false;
    const tick = async () => {
      try {
        const msg = await api(`/api/changes?since=${revRef.current}`);
        if (msg.generation !== genRef.current) {
          await loadRemote(); // données remplacées ailleurs (restauration, démo)
        } else {
          if (msg.changes.length || Object.keys(msg.meta || {}).length) {
            syncedRef.current = applyRemote(syncedRef.current, msg);
            setState((s) => applyRemote(s, msg));
          }
          revRef.current = Math.max(revRef.current, msg.rev);
          if (wasOffline) await flush(); // reconnexion : envoyer ce qui attendait
          setSync((s) => (s === "offline" || s === "connecting" ? "online" : s));
        }
        wasOffline = false;
      } catch (e) {
        wasOffline = true;
        setSync("offline");
        if (e.status === 401) return; // session expirée : plus d'interrogation
      }
      if (!stopped) timer = setTimeout(tick, document.hidden ? 15000 : 3000);
    };
    timer = setTimeout(tick, 3000);
    return () => { stopped = true; clearTimeout(timer); };
  }, [userId, flush, loadRemote]);

  // ---------- Authentification ----------
  const login = useCallback(async (email, password, remember) => {
    if (REMOTE) {
      const { token, user: u } = await api("/api/login", { method: "POST", body: { email, password } });
      setToken(token, remember);
      await loadRemote();
      setUserId(u.id);
      return u;
    }
    const u = stateRef.current.users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
    if (!u || (await hashPassword(u.salt, password)) !== u.hash) throw new Error("E-mail ou mot de passe incorrect.");
    if (!u.active) throw new Error("Votre compte attend la validation d'un administrateur.");
    setUserId(u.id);
    saveSession(u.id, remember);
    return u;
  }, [loadRemote]);

  const register = useCallback(async ({ fullName, email, phone, role, password }) => {
    if (REMOTE) return (await api("/api/register", { method: "POST", body: { fullName, email, phone, role, password } })).user;
    if (stateRef.current.users.some((x) => x.email.toLowerCase() === email.trim().toLowerCase()))
      throw new Error("Un compte existe déjà avec cette adresse e-mail.");
    const salt = uid("s");
    const u = { id: uid("u"), name: fullName.trim(), email: email.trim(), phone, role, salt, hash: await hashPassword(salt, password), active: false, createdAt: new Date().toISOString() };
    update((s) => audit({ ...s, users: [...s.users, u] }, "Demande de compte", `${u.name} (${u.email})`));
    return u;
  }, [update]);

  const logout = useCallback(() => {
    if (REMOTE) {
      api("/api/logout", { method: "POST" }).catch(() => {});
      setToken("");
      setState(emptyState());
      setReady(false);
    }
    clearSession();
    setUserId(null);
  }, []);

  // ---------- Mouvements ----------
  /**
   * Enregistre un ou plusieurs mouvements (un document peut couvrir plusieurs
   * lignes / lots). `newLots` sont créés en même temps.
   */
  const addMovements = useCallback((lines, { newLots = [], docPrefix } = {}) => {
    // Calcul synchrone pour pouvoir renvoyer les mouvements créés (numéros, document).
    const s = stateRef.current;
    const counters = { ...s.counters };
    let docRef = lines[0]?.docRef?.trim();
    if (!docRef && docPrefix) {
      counters[docPrefix] = (counters[docPrefix] || 0) + 1;
      docRef = `${docPrefix}-${String(counters[docPrefix]).padStart(4, "0")}`;
    }
    let seq = s.seq;
    const now = new Date().toISOString();
    const created = lines.map((l) => {
      seq += 1;
      return {
        note: "", partner: "", status: "valide", ...l,
        id: uid("mv"), number: `MV-${String(seq).padStart(5, "0")}`,
        docRef: l.docRef?.trim() || docRef || "", userId: userIdRef.current, createdAt: now,
      };
    });
    const next = audit(
      { ...s, seq, counters, lots: [...s.lots, ...newLots], movements: [...s.movements, ...created] },
      "Mouvement enregistré",
      `${created.length} ligne(s) — ${docRef || created[0]?.docRef || ""}`
    );
    stateRef.current = next;
    setState(next);
    return created;
  }, []);

  const cancelMovement = useCallback((id, reason) => {
    update((s) => {
      const m = s.movements.find((x) => x.id === id);
      return audit(
        { ...s, movements: s.movements.map((x) => (x.id === id ? { ...x, status: "annule", cancelReason: reason, cancelledBy: userIdRef.current, cancelledAt: new Date().toISOString() } : x)) },
        "Mouvement annulé",
        `${m?.number} — ${reason}`
      );
    });
  }, [update]);

  const setIncidentOutcome = useCallback((id, outcome) => {
    update((s) => {
      const m = s.movements.find((x) => x.id === id);
      const ids = new Set(s.movements.filter((x) => x.docRef === m.docRef && x.type === m.type).map((x) => x.id));
      return audit({ ...s, movements: s.movements.map((x) => (ids.has(x.id) ? { ...x, outcome } : x)) }, "Suite d'incident", `${m.docRef} → ${outcome}`);
    });
  }, [update]);

  // ---------- Inventaires ----------
  const saveInventory = useCallback((inv) => {
    update((s) => {
      const exists = s.inventories.some((x) => x.id === inv.id);
      const counters = { ...s.counters };
      let item = inv;
      if (!exists) {
        counters.INV = (counters.INV || s.inventories.length) + 1;
        item = { ...inv, id: uid("inv"), number: `INV-${String(counters.INV).padStart(4, "0")}`, userId: userIdRef.current, status: "brouillon" };
      }
      return audit(
        { ...s, counters, inventories: exists ? s.inventories.map((x) => (x.id === inv.id ? inv : x)) : [item, ...s.inventories] },
        exists ? "Inventaire modifié" : "Inventaire créé",
        item.number
      );
    });
  }, [update]);

  /** Valide un inventaire : chaque écart génère un ajustement (réparti FEFO par l'appelant). */
  const validateInventory = useCallback((invId, adjustments) => {
    update((s) => {
      const inv = s.inventories.find((x) => x.id === invId);
      let seq = s.seq;
      const now = new Date().toISOString();
      const mvs = adjustments.map((a) => {
        seq += 1;
        return {
          type: "ajustement", status: "valide", partner: "", service: "Magasin", note: `Écart inventaire ${inv.type}`,
          ...a, id: uid("mv"), number: `MV-${String(seq).padStart(5, "0")}`, docRef: inv.number, date: inv.date, userId: userIdRef.current, createdAt: now,
        };
      });
      return audit(
        {
          ...s, seq, movements: [...s.movements, ...mvs],
          inventories: s.inventories.map((x) => (x.id === invId ? { ...x, status: "valide", validatedBy: userIdRef.current, validatedAt: now } : x)),
        },
        "Inventaire validé",
        `${inv.number} — ${mvs.length} ajustement(s)`
      );
    });
  }, [update]);

  const deleteInventory = useCallback((invId) => {
    update((s) => audit({ ...s, inventories: s.inventories.filter((x) => x.id !== invId) }, "Inventaire supprimé", invId));
  }, [update]);

  // ---------- Référentiels ----------
  const upsert = (key, label) => (item) =>
    update((s) => {
      const exists = s[key].some((x) => x.id === item.id);
      const it = exists ? item : { ...item, id: item.id || uid(key.slice(0, 3)) };
      return audit({ ...s, [key]: exists ? s[key].map((x) => (x.id === item.id ? it : x)) : [...s[key], it] }, `${label} ${exists ? "modifié" : "ajouté"}`, it.name);
    });
  const saveProduct = useMemo(() => upsert("products", "Article"), [update]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveDepot = useMemo(() => upsert("depots", "Dépôt"), [update]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveUser = useCallback((u) => {
    update((s) => audit({ ...s, users: s.users.map((x) => (x.id === u.id ? u : x)) }, "Utilisateur modifié", `${u.name} — ${u.active ? "actif" : "inactif"}`));
  }, [update]);
  const deleteUser = useCallback((id) => {
    update((s) => audit({ ...s, users: s.users.filter((x) => x.id !== id) }, "Utilisateur supprimé", id));
  }, [update]);
  const changePassword = useCallback(async (id, password) => {
    if (REMOTE) {
      await api(`/api/users/${id}/password`, { method: "POST", body: { password } });
      update((s) => audit(s, "Mot de passe modifié", id));
      return;
    }
    const salt = uid("s");
    const hash = await hashPassword(salt, password);
    update((s) => audit({ ...s, users: s.users.map((x) => (x.id === id ? { ...x, salt, hash } : x)) }, "Mot de passe modifié", id));
  }, [update]);

  const saveSettings = useCallback((settings) => update((s) => audit({ ...s, settings }, "Paramètres modifiés", "")), [update]);

  // ---------- Données ----------
  // Remplacement complet des données (démo, base vide, restauration).
  const replaceAll = useCallback(async (next) => {
    if (REMOTE) {
      await api("/api/import", { method: "POST", body: { state: { ...next, users: undefined } } });
      await loadRemote();
      return;
    }
    setState(next);
  }, [loadRemote]);
  const resetDemo = useCallback(() => replaceAll({ ...initialState(), users: stateRef.current.users }), [replaceAll]);
  const startEmpty = useCallback(() => replaceAll({
    ...stateRef.current, products: PRODUCTS.map((p) => ({ ...p })), depots: DEPOTS.map((d) => ({ ...d })),
    lots: [], movements: [], inventories: [], counters: {}, seq: 0,
    audit: [{ id: uid("a"), at: new Date().toISOString(), userId: userIdRef.current, action: "Base vidée", detail: "Démarrage avec les données réelles" }],
  }), [replaceAll]);
  const importBackup = useCallback((data) => {
    if (!data || !Array.isArray(data.movements) || !Array.isArray(data.products)) throw new Error("Fichier de sauvegarde invalide.");
    return replaceAll(REMOTE ? data : data);
  }, [replaceAll]);

  // ---------- Données dérivées ----------
  const derived = useMemo(() => {
    const stock = computeStock(state.movements);
    const consumption = dailyConsumption(state.movements, state.settings.windowDays || 30, todayISO());
    const overview = productOverview(state, stock, consumption);
    const maps = {
      products: Object.fromEntries(state.products.map((p) => [p.id, p])),
      depots: Object.fromEntries(state.depots.map((d) => [d.id, d])),
      lots: Object.fromEntries(state.lots.map((l) => [l.id, l])),
      users: Object.fromEntries(state.users.map((u) => [u.id, u])),
    };
    return { stock, consumption, overview, maps };
  }, [state]);

  const value = {
    state, user, ...derived, remote: REMOTE, sync, ready,
    login, register, logout,
    addMovements, cancelMovement, setIncidentOutcome,
    saveInventory, validateInventory, deleteInventory,
    saveProduct, saveDepot, saveUser, deleteUser, changePassword, saveSettings,
    resetDemo, startEmpty, importBackup,
  };
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore doit être utilisé dans <StoreProvider>");
  return ctx;
}
