// Couche de persistance. Aujourd'hui : stockage local de l'appareil.
// Pour partager les données entre l'ordinateur et le téléphone en temps réel,
// il suffira de remplacer ces fonctions par des appels à un serveur.

const KEY = "togi-stock:data:v1";
const SESSION = "togi-stock:session";

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.error("Sauvegarde impossible", e);
  }
}

export function loadSession() {
  return localStorage.getItem(SESSION) || sessionStorage.getItem(SESSION) || null;
}
export function saveSession(userId, remember) {
  (remember ? localStorage : sessionStorage).setItem(SESSION, userId);
}
export function clearSession() {
  localStorage.removeItem(SESSION);
  sessionStorage.removeItem(SESSION);
}
