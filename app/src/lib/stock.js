import { AVAILABILITY, MOVEMENT_TYPES } from "../data/catalog";

// ---------- Dates ----------
export const todayISO = () => toISO(new Date());
export function toISO(d) {
  const x = new Date(d);
  const m = String(x.getMonth() + 1).padStart(2, "0");
  const day = String(x.getDate()).padStart(2, "0");
  return `${x.getFullYear()}-${m}-${day}`;
}
export function addDays(iso, n) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return toISO(d);
}
export function addMonths(iso, n) {
  const d = new Date(iso + "T12:00:00");
  d.setMonth(d.getMonth() + n);
  return toISO(d);
}
export function daysBetween(a, b) {
  return Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);
}
export function fmtDate(iso) {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}
export const fmtNum = (n) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(n || 0);

// ---------- Unités : unité / fardeau / palette ----------
export const UNIT_LEVELS = [
  { value: "unit", label: "Unité" },
  { value: "pack", label: "Fardeau / colis" },
  { value: "pallet", label: "Palette" },
];

export function unitFactor(product, level) {
  if (level === "pack") return product.unitsPerPack || 1;
  if (level === "pallet") return (product.unitsPerPack || 1) * (product.packsPerPallet || 1);
  return 1;
}
export function levelLabel(product, level, plural = false) {
  const s = plural ? "s" : "";
  if (level === "pack") return product.packLabel + s;
  if (level === "pallet") return "palette" + s;
  return product.unit + (plural && product.unit !== "kg" ? "s" : "");
}
export function availableLevels(product) {
  return UNIT_LEVELS.filter((l) => l.value !== "pallet" || product.packsPerPallet);
}

/** "1 234 bouteilles" */
export function fmtQty(qty, product) {
  return `${fmtNum(qty)} ${levelLabel(product, "unit", Math.abs(qty) > 1)}`;
}

/** Décomposition : 3 pal. · 12 fardeaux · 4 u. */
export function breakdown(qty, product) {
  if (!product.unitsPerPack || product.unitsPerPack <= 1) return "";
  const neg = qty < 0;
  let rest = Math.abs(Math.round(qty));
  const parts = [];
  if (product.packsPerPallet) {
    const per = product.unitsPerPack * product.packsPerPallet;
    const pal = Math.floor(rest / per);
    if (pal) parts.push(`${fmtNum(pal)} pal.`);
    rest -= pal * per;
  }
  const packs = Math.floor(rest / product.unitsPerPack);
  if (packs) parts.push(`${fmtNum(packs)} ${product.packLabel}${packs > 1 ? "s" : ""}`);
  rest -= packs * product.unitsPerPack;
  if (rest) parts.push(`${fmtNum(rest)} u.`);
  return (neg ? "− " : "") + (parts.join(" · ") || "0");
}

// ---------- Calcul du stock ----------
export const stockKey = (productId, depotId, lotId) => `${productId}|${depotId}|${lotId || ""}`;

/** Effets d'un mouvement sur le stock : [{depotId, delta}] */
export function movementEffects(m) {
  if (m.status === "annule") return [];
  const t = MOVEMENT_TYPES[m.type];
  if (!t) return [];
  if (m.type === "transfert") return [{ depotId: m.depotId, delta: -m.qty }, { depotId: m.toDepotId, delta: m.qty }];
  if (m.type === "ajustement") return [{ depotId: m.depotId, delta: m.qty }];
  return [{ depotId: m.depotId, delta: t.dir * m.qty }];
}

/** Map clé produit|dépôt|lot → quantité */
export function computeStock(movements) {
  const map = new Map();
  for (const m of movements) {
    for (const e of movementEffects(m)) {
      const k = stockKey(m.productId, e.depotId, m.lotId);
      map.set(k, (map.get(k) || 0) + e.delta);
    }
  }
  return map;
}

export function sumStock(stockMap, { productId, depotId, lotId } = {}) {
  let total = 0;
  for (const [k, q] of stockMap) {
    const [p, d, l] = k.split("|");
    if (productId && p !== productId) continue;
    if (depotId && d !== depotId) continue;
    if (lotId !== undefined && l !== (lotId || "")) continue;
    total += q;
  }
  return total;
}

/** Lots disponibles d'un produit dans un dépôt, triés FEFO (expiration la plus proche d'abord). */
export function availableLots(stockMap, lots, productId, depotId) {
  const res = [];
  for (const [k, q] of stockMap) {
    const [p, d, l] = k.split("|");
    if (p !== productId || d !== depotId || q <= 0) continue;
    res.push({ lot: lots.find((x) => x.id === l) || null, lotId: l || null, qty: q });
  }
  return res.sort((a, b) => (a.lot?.expDate || "9999").localeCompare(b.lot?.expDate || "9999"));
}

/** Répartit une quantité sur les lots en FEFO. */
export function allocateFEFO(stockMap, lots, productId, depotId, qty) {
  const out = [];
  let rest = qty;
  for (const a of availableLots(stockMap, lots, productId, depotId)) {
    if (rest <= 0) break;
    const take = Math.min(rest, a.qty);
    out.push({ lotId: a.lotId, qty: take });
    rest -= take;
  }
  return { lines: out, missing: Math.max(0, rest) };
}

// ---------- Stock de sécurité & alertes ----------
const OUT_TYPES = new Set(["sortie_livraison", "sortie_vente", "sortie_casse", "sortie_perte", "consommation"]);

/** Consommation (sorties) moyenne journalière par produit sur la fenêtre. */
export function dailyConsumption(movements, windowDays, refDate = todayISO()) {
  const from = addDays(refDate, -windowDays);
  const map = new Map();
  for (const m of movements) {
    if (m.status === "annule" || !OUT_TYPES.has(m.type)) continue;
    if (m.date <= from || m.date > refDate) continue;
    map.set(m.productId, (map.get(m.productId) || 0) + m.qty);
  }
  for (const [k, v] of map) map.set(k, v / windowDays);
  return map;
}

/** Jours de couverture visés : saisis, sinon déduits de la disponibilité fournisseur. */
export function coverDays(product) {
  if (product.coverDays) return Number(product.coverDays);
  return AVAILABILITY[product.availability]?.days ?? 7;
}

export function safetyStock(product, avgDaily) {
  if (product.safetyOverride != null && product.safetyOverride !== "") return Number(product.safetyOverride);
  const days = coverDays(product);
  return Math.ceil((avgDaily || 0) * days);
}

export const STATUS = {
  rupture: { label: "Rupture", tone: "critical", rank: 0 },
  critique: { label: "Sous le stock de sécurité", short: "Critique", tone: "critical", rank: 1 },
  bas: { label: "Stock bas", short: "Bas", tone: "warning", rank: 2 },
  ok: { label: "Normal", tone: "good", rank: 3 },
  inactif: { label: "Sans mouvement", tone: "neutral", rank: 4 },
};

export function stockStatus(qty, ss, avgDaily) {
  if (qty <= 0 && (ss > 0 || avgDaily > 0)) return "rupture";
  if (ss <= 0) return qty > 0 ? "ok" : "inactif";
  if (qty <= ss) return "critique";
  if (qty <= ss * 1.5) return "bas";
  return "ok";
}

/** Vue consolidée par produit : stock total, par dépôt, sécurité, couverture, statut. */
export function productOverview(state, stockMap, consumption) {
  return state.products
    .filter((p) => p.active)
    .map((p) => {
      const byDepot = Object.fromEntries(state.depots.map((d) => [d.id, sumStock(stockMap, { productId: p.id, depotId: d.id })]));
      const qty = Object.values(byDepot).reduce((a, b) => a + b, 0);
      const avg = consumption.get(p.id) || 0;
      const ss = safetyStock(p, avg);
      const status = stockStatus(qty, ss, avg);
      return { product: p, qty, byDepot, avgDaily: avg, safety: ss, coverage: avg > 0 ? qty / avg : null, status };
    });
}

// ---------- Péremption ----------
export function expiryState(lot, ref = todayISO()) {
  if (!lot?.expDate) return { tone: "neutral", label: "Sans DLC", days: null };
  const d = daysBetween(ref, lot.expDate);
  if (d < 0) return { tone: "critical", label: "Expiré", days: d };
  if (d <= 30) return { tone: "critical", label: `${d} j`, days: d };
  if (d <= 90) return { tone: "warning", label: `${d} j`, days: d };
  return { tone: "good", label: `${d} j`, days: d };
}

// ---------- Export CSV ----------
export { saveCSV as downloadCSV } from "./files";

/** Volume d'une unité de PF en litres ("1,5 L" → 1.5). */
export function litersOf(product) {
  const m = /([\d,.]+)\s*L/i.exec(product.format || "");
  return m ? Number(m[1].replace(",", ".")) : 0;
}

/** Flux journaliers PF (litres) : entrées production vs sorties (livraison, vente, casse, perte). */
export function dailyFlows(movements, products, days, ref = todayISO()) {
  const from = addDays(ref, -days + 1);
  const res = {};
  for (let i = 0; i < days; i++) res[addDays(from, i)] = { date: addDays(from, i), in: 0, out: 0 };
  for (const m of movements) {
    if (m.status === "annule" || !res[m.date]) continue;
    const p = products[m.productId];
    if (!p || p.kind !== "PF") continue;
    const l = m.qty * litersOf(p);
    if (m.type === "entree_production") res[m.date].in += l;
    else if (MOVEMENT_TYPES[m.type]?.dir === -1) res[m.date].out += l;
  }
  return Object.values(res).map((d) => ({ ...d, in: Math.round(d.in), out: Math.round(d.out) }));
}
