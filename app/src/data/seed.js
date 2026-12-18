// Jeu de données de démonstration : ~60 jours d'activité simulée.
// Sert à voir l'application « vivante » avant la saisie des vraies données.
// Réinitialisable depuis Paramètres → Données.

import { AVAILABILITY, DEPOTS, PRODUCTS } from "./catalog";
import { addDays, addMonths, allocateFEFO, movementEffects, stockKey, todayISO } from "../lib/stock";

export const SEED_USERS = [
  {
    id: "u-admin", name: "Responsable administration", email: "admin@togi.dz", phone: "",
    role: "admin", salt: "togi-admin",
    hash: "faeb5d38f3a19dfaec29121a137c3feab7ca4a8adea7fd35e6418d64c5e8fcff", // admin123
    active: true,
  },
  {
    id: "u-appro", name: "Responsable approvisionnements", email: "appro@togi.dz", phone: "",
    role: "appro", salt: "togi-appro",
    hash: "03c87ab067ee8a2253592db19e87c62bdf291602830c79ac28821239b1636505", // appro123
    active: true,
  },
];

const CLIENTS = ["Client grossiste Bouira", "Client grossiste Lakhdaria", "Superette Chorfa", "Client distributeur Tizi", "Client grossiste M'Chedallah"];
const SUPPLIERS = {
  "Préformes": "Fournisseur préformes",
  "Bouchons": "Fournisseur bouchons",
  "Étiquettes": "Imprimerie étiquettes",
  "Emballage": "Fournisseur emballage",
  "Ingrédients": "Fournisseur ingrédients",
};

// Plan de production / ventes (unités par jour) — volontairement déséquilibré
// sur quelques références pour faire apparaître des alertes.
const PF_PLAN = {
  "pf-eau-05": { run: 16800, every: 1, sale: 15600 },
  "pf-eau-15": { run: 10080, every: 1, sale: 9850 },
  "pf-eau-5": { run: 2400, every: 2, sale: 1120 },
};
const STARVED = { "mp-aromes": 22, "mp-intercal": 50, "mp-pref-15": 50 }; // achats retardés (marché tendu)
const SODA_PLAN = { run: 5400, every: 4, sale: 1250 };
const SODA_SALE = { "pf-soda-banane": 1520, "pf-soda-framboise": 1480, "pf-soda-orange": 1300 };

// Consommation de MP par unité produite.
function mpNeeds(product, units) {
  const n = {};
  const add = (k, v) => (n[k] = (n[k] || 0) + v);
  const packs = units / product.unitsPerPack;
  const pallets = packs / product.packsPerPallet;
  const pref = { "0,5 L": "mp-pref-05", "1,5 L": "mp-pref-15", "5 L": "mp-pref-5", "1 L": "mp-pref-1" }[product.format];
  add(pref, Math.ceil(units * 1.01));
  add("mp-bouchon", Math.ceil(units * 1.005));
  add(product.family === "Eau" ? "mp-etiq-eau" : "mp-etiq-soda", Math.ceil(units * 1.01));
  add("mp-colle", units * 0.0004);
  add("mp-film-thermo", packs * 0.03);
  add("mp-film-etir", pallets * 0.4);
  add("mp-intercal", Math.ceil(pallets * 5));
  if (product.family !== "Eau") {
    add("mp-sucre", units * 0.1);
    add("mp-aromes", units * 0.002);
    add("mp-colorant", units * 0.0003);
    add("mp-acide", units * 0.002);
    add("mp-benzoate", units * 0.0002);
    add("mp-aspartame", units * 0.0001);
    add("mp-acesulfame", units * 0.0001);
  }
  return n;
}

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

export function buildSeed() {
  const rand = rng(20261218);
  const today = todayISO();
  const DAYS = 60;
  const start = addDays(today, -DAYS);
  const lots = [];
  const movements = [];
  const stock = new Map();
  const counters = {};
  let seq = 0;
  const doc = (p) => `${p}-${String((counters[p] = (counters[p] || 0) + 1)).padStart(4, "0")}`;
  const prodById = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));

  const push = (m) => {
    const mv = {
      id: `mv-${++seq}`, number: `MV-${String(seq).padStart(5, "0")}`, status: "valide",
      note: "", partner: "", createdAt: m.date + "T" + String(7 + Math.floor(rand() * 10)).padStart(2, "0") + ":00:00",
      userId: m.type === "entree_achat" || m.type === "consommation" ? "u-appro" : rand() > 0.5 ? "u-appro" : "u-admin",
      ...m,
    };
    movements.push(mv);
    for (const e of movementEffects(mv)) {
      const k = stockKey(mv.productId, e.depotId, mv.lotId);
      stock.set(k, (stock.get(k) || 0) + e.delta);
    }
    return mv;
  };

  const exitFEFO = (type, productId, depotId, qty, date, extra) => {
    const { lines } = allocateFEFO(stock, lots, productId, depotId, Math.round(qty));
    const ref = extra.docRef;
    for (const l of lines) push({ type, productId, depotId, lotId: l.lotId, qty: l.qty, date, docRef: ref, ...extra });
  };

  const produce = (p, units, date) => {
    const code = p.id.split("-").slice(1).join("").toUpperCase().slice(0, 8);
    const lot = { id: `lot-${lots.length + 1}`, productId: p.id, number: `L${date.slice(2).replaceAll("-", "")}-${code}`, prodDate: date, expDate: addMonths(date, p.shelfMonths) };
    lots.push(lot);
    push({ type: "entree_production", productId: p.id, depotId: "dep-usine", lotId: lot.id, qty: units, date, docRef: doc("FR"), service: "Production" });
    for (const [mpId, q] of Object.entries(mpNeeds(p, units))) mpDaily[mpId] = (mpDaily[mpId] || 0) + q;
  };

  const purchase = (mpId, qty, date) => {
    const p = prodById[mpId];
    const lot = {
      id: `lot-${lots.length + 1}`, productId: mpId, number: `F${date.slice(2).replaceAll("-", "")}-${Math.floor(100 + rand() * 899)}`,
      prodDate: null, expDate: p.family === "Ingrédients" ? addMonths(date, 18) : null,
    };
    lots.push(lot);
    const q = Math.ceil(qty / p.unitsPerPack) * p.unitsPerPack;
    push({ type: "entree_achat", productId: mpId, depotId: "dep-mp", lotId: lot.id, qty: q, date, docRef: doc("FR"), invoiceRef: doc("FA-F"), partner: SUPPLIERS[p.family], service: "Achats" });
  };

  // Estimation de la consommation MP journalière moyenne (pour les achats).
  const estDaily = {};
  for (const p of PRODUCTS.filter((x) => x.kind === "PF")) {
    const plan = PF_PLAN[p.id] || SODA_PLAN;
    for (const [k, v] of Object.entries(mpNeeds(p, plan.run / plan.every))) estDaily[k] = (estDaily[k] || 0) + v;
  }
  // Stock initial MP (≈ 25 jours, moins pour les MP difficiles à trouver).
  for (const p of PRODUCTS.filter((x) => x.kind === "MP")) {
    purchase(p.id, estDaily[p.id] * AVAILABILITY[p.availability].days * 1.9, start);
  }
  let mpDaily = {};
  // Stock initial PF.
  for (const p of PRODUCTS.filter((x) => x.kind === "PF")) {
    const plan = PF_PLAN[p.id] || SODA_PLAN;
    produce(p, plan.run * 2, start);
  }
  mpDaily = {};

  const pfs = PRODUCTS.filter((x) => x.kind === "PF");
  const invDone = [];
  let invDate = addDays(today, -20);
  if (new Date(invDate + "T12:00:00").getDay() === 5) invDate = addDays(invDate, -1);
  for (let i = 1; i <= DAYS; i++) {
    const date = addDays(start, i);
    const isFriday = new Date(date + "T12:00:00").getDay() === 5;
    if (isFriday) continue;
    mpDaily = {};

    // Production
    pfs.forEach((p, idx) => {
      const plan = PF_PLAN[p.id] || SODA_PLAN;
      if ((i + idx) % plan.every === 0) produce(p, Math.round(plan.run * (0.9 + rand() * 0.2)), date);
    });
    // Consommation MP liée à la production du jour
    for (const [mpId, q] of Object.entries(mpDaily)) {
      const p = prodById[mpId];
      const qty = p.unit === "kg" ? Math.round(q * 10) / 10 : Math.round(q);
      if (qty > 0) exitFEFO("consommation", mpId, "dep-mp", qty, date, { docRef: doc("BCO"), service: "Production" });
    }
    // Transferts usine → dépôt commercial (tous les 2 jours)
    if (i % 2 === 0) {
      const ft = doc("FT");
      for (const p of pfs) {
        const avail = [...stock].filter(([k, v]) => k.startsWith(`${p.id}|dep-usine|`) && v > 0).reduce((a, [, v]) => a + v, 0);
        const qty = Math.floor((avail * 0.4) / p.unitsPerPack) * p.unitsPerPack;
        if (qty <= 0) continue;
        const { lines } = allocateFEFO(stock, lots, p.id, "dep-usine", qty);
        for (const l of lines) push({ type: "transfert", productId: p.id, depotId: "dep-usine", toDepotId: "dep-com", lotId: l.lotId, qty: l.qty, date, docRef: ft, service: "Magasin" });
      }
    }
    // Ventes & livraisons
    for (const p of pfs) {
      const base = SODA_SALE[p.id] || (PF_PLAN[p.id] || SODA_PLAN).sale;
      const total = Math.round((base * (0.8 + rand() * 0.4)) / p.unitsPerPack) * p.unitsPerPack;
      const client = CLIENTS[Math.floor(rand() * CLIENTS.length)];
      exitFEFO("sortie_livraison", p.id, "dep-usine", total * 0.55, date, { docRef: doc("BC"), partner: client, service: "Commercial" });
      exitFEFO("sortie_vente", p.id, "dep-com", total * 0.45, date, { docRef: doc("FA"), partner: CLIENTS[Math.floor(rand() * CLIENTS.length)], service: "Commercial" });
      if (rand() < 0.06) {
        const q = p.unitsPerPack * (1 + Math.floor(rand() * 4));
        const casse = rand() < 0.7;
        exitFEFO(casse ? "sortie_casse" : "sortie_perte", p.id, rand() > 0.5 ? "dep-com" : "dep-usine", q, date, {
          docRef: doc("CO"), partner: casse ? client : "", outcome: casse ? (rand() > 0.5 ? "rembourse" : "echange") : "interne",
          note: casse ? "Fardeaux endommagés lors du chargement" : "Écart constaté au dépôt", service: "Magasin",
        });
      }
    }
    // Inventaire mensuel au dépôt commercial (avec petits écarts).
    if (date === invDate) {
      const invLines = pfs.map((p) => {
        let theo = 0;
        for (const [k, v] of stock) if (k.startsWith(`${p.id}|dep-com|`)) theo += v;
        const ecart = rand() < 0.35 ? -Math.min(theo, p.unitsPerPack * Math.ceil(rand() * 3)) : 0;
        return { productId: p.id, theo, counted: theo + ecart };
      });
      for (const l of invLines.filter((x) => x.counted !== x.theo)) {
        const { lines } = allocateFEFO(stock, lots, l.productId, "dep-com", l.theo - l.counted);
        for (const a of lines) push({ type: "ajustement", productId: l.productId, depotId: "dep-com", lotId: a.lotId, qty: -a.qty, date, docRef: "INV-0001", note: "Écart inventaire mensuel", service: "Magasin", userId: "u-admin" });
      }
      invDone.push({
        id: "inv-1", number: "INV-0001", type: "mensuel", date, depotId: "dep-com", kind: "PF", status: "valide",
        lines: invLines, userId: "u-appro", validatedBy: "u-admin", validatedAt: date + "T17:30:00",
      });
    }
    // Réapprovisionnement MP
    if (i % 5 === 0) {
      for (const p of PRODUCTS.filter((x) => x.kind === "MP")) {
        const have = [...stock].filter(([k]) => k.startsWith(`${p.id}|dep-mp|`)).reduce((a, [, v]) => a + v, 0);
        const cover = have / (estDaily[p.id] || 1);
        const days = AVAILABILITY[p.availability].days;
        const target = days * 1.9 + 4;
        if (cover < days * 1.5 && !(STARVED[p.id] && i > STARVED[p.id])) purchase(p.id, estDaily[p.id] * (target - cover), date);
      }
    }
  }

  // Un ancien lot resté au dépôt commercial (pour l'alerte péremption).
  const old = prodById["pf-soda-citron"];
  const oldDate = addMonths(today, -8);
  const oldLot = { id: `lot-${lots.length + 1}`, productId: old.id, number: `L${oldDate.slice(2).replaceAll("-", "")}-SODACITR`, prodDate: oldDate, expDate: addMonths(oldDate, old.shelfMonths) };
  lots.push(oldLot);
  push({ type: "entree_production", productId: old.id, depotId: "dep-com", lotId: oldLot.id, qty: 540, date: start, docRef: "FR-REPRISE", note: "Reprise de stock initial", service: "Production" });

  const inventories = invDone;

  movements.sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt));
  return { lots, movements, inventories, counters, seq };
}

export function initialState() {
  const s = buildSeed();
  return {
    schema: 1,
    products: PRODUCTS.map((p) => ({ ...p })),
    depots: DEPOTS.map((d) => ({ ...d })),
    users: SEED_USERS.map((u) => ({ ...u })),
    lots: s.lots,
    movements: s.movements,
    inventories: s.inventories,
    counters: s.counters,
    seq: s.seq,
    audit: [],
    settings: { windowDays: 30, company: "EMBG TOGI", site: "Chorfa, Bouira" },
  };
}
