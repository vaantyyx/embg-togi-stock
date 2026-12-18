// Référentiel métier issu du questionnaire (EMBG TOGI, Chorfa).
// Toutes ces valeurs sont modifiables dans Paramètres ; les colisages et
// durées de vie sont des valeurs par défaut à confirmer avec l'usine.

export const ROLES = {
  appro: "Responsable approvisionnements & achats",
  admin: "Responsable administration",
};

export const SODA_FLAVORS = [
  "Ananas", "Fraise", "Pomme", "Grenadine", "Orange", "Framboise", "Banane", "Citron",
];

// Disponibilité de la MP chez les fournisseurs → jours de couverture visés.
// (Q13 : pas de seuil fixe, il dépend de la consommation et du marché.)
export const AVAILABILITY = {
  bonne: { label: "Bonne", days: 7 },
  moyenne: { label: "Moyenne", days: 15 },
  difficile: { label: "Difficile", days: 30 },
};

export const MOVEMENT_TYPES = {
  entree_production: { label: "Entrée production", dir: 1, kind: "PF", doc: "Fiche de réception", service: "Production" },
  entree_achat: { label: "Entrée achat", dir: 1, kind: "MP", doc: "Fiche de réception", service: "Achats" },
  sortie_livraison: { label: "Livraison", dir: -1, kind: "PF", doc: "Bon de chargement" },
  sortie_vente: { label: "Vente", dir: -1, kind: "PF", doc: "Facture" },
  sortie_casse: { label: "Casse", dir: -1, kind: "*", doc: "Constat", incident: true },
  sortie_perte: { label: "Perte", dir: -1, kind: "*", doc: "Constat", incident: true },
  consommation: { label: "Consommation production", dir: -1, kind: "MP", doc: "Bon de consommation" },
  transfert: { label: "Transfert inter-dépôts", dir: 0, kind: "*", doc: "Fiche de transfert" },
  ajustement: { label: "Ajustement inventaire", dir: 0, kind: "*", doc: "Fiche d'inventaire" },
};

export const INCIDENT_OUTCOMES = {
  constat: "Constat en cours",
  rembourse: "Client remboursé",
  echange: "Produit échangé",
  interne: "Perte interne (sans client)",
};

export const DEPOTS = [
  { id: "dep-usine", name: "Dépôt usine", place: "Chorfa — site de production" },
  { id: "dep-mp", name: "Magasin matières premières", place: "Chorfa" },
  { id: "dep-com", name: "Dépôt commercial", place: "Bouira" },
];

function pf(id, name, family, format, unitsPerPack, packsPerPallet, shelfMonths, extra = {}) {
  return {
    id, name, kind: "PF", family, format,
    unit: "bouteille", packLabel: "fardeau", unitsPerPack, packsPerPallet,
    shelfMonths, availability: null, coverDays: family === "Eau" ? 3 : 6, safetyOverride: null, active: true, ...extra,
  };
}
function mp(id, name, family, unit, packLabel, unitsPerPack, availability, extra = {}) {
  return {
    id, name, kind: "MP", family, format: "",
    unit, packLabel, unitsPerPack, packsPerPallet: null,
    shelfMonths: null, availability, coverDays: null, safetyOverride: null, active: true, ...extra,
  };
}

export const PRODUCTS = [
  pf("pf-eau-05", "Eau 0,5 L", "Eau", "0,5 L", 12, 140, 12),
  pf("pf-eau-15", "Eau 1,5 L", "Eau", "1,5 L", 6, 84, 12),
  pf("pf-eau-5", "Eau 5 L", "Eau", "5 L", 2, 60, 12),
  ...SODA_FLAVORS.map((f) =>
    pf(`pf-soda-${f.toLowerCase()}`, `Boisson gazeuse ${f} 1 L`, "Boisson gazeuse", "1 L", 6, 90, 9, { flavor: f })
  ),
  mp("mp-pref-05", "Préforme 0,5 L", "Préformes", "pièce", "carton", 2000, "moyenne"),
  mp("mp-pref-15", "Préforme 1,5 L", "Préformes", "pièce", "carton", 1200, "moyenne"),
  mp("mp-pref-5", "Préforme 5 L", "Préformes", "pièce", "carton", 400, "difficile"),
  mp("mp-pref-1", "Préforme 1 L (gazeuse)", "Préformes", "pièce", "carton", 1500, "moyenne"),
  mp("mp-bouchon", "Bouchons", "Bouchons", "pièce", "carton", 5000, "bonne"),
  mp("mp-etiq-eau", "Étiquettes eau", "Étiquettes", "pièce", "rouleau", 10000, "bonne"),
  mp("mp-etiq-soda", "Étiquettes boissons gazeuses", "Étiquettes", "pièce", "rouleau", 10000, "bonne"),
  mp("mp-colle", "Colle", "Emballage", "kg", "seau", 20, "bonne"),
  mp("mp-film-thermo", "Film thermorétractable", "Emballage", "kg", "bobine", 25, "moyenne"),
  mp("mp-film-etir", "Film étirable", "Emballage", "kg", "bobine", 16, "bonne"),
  mp("mp-intercal", "Intercalaires", "Emballage", "pièce", "paquet", 100, "bonne"),
  mp("mp-sucre", "Sucre", "Ingrédients", "kg", "sac", 50, "moyenne"),
  mp("mp-aromes", "Arômes", "Ingrédients", "kg", "bidon", 25, "difficile"),
  mp("mp-colorant", "Colorant", "Ingrédients", "kg", "bidon", 5, "difficile"),
  mp("mp-acide", "Acide citrique", "Ingrédients", "kg", "sac", 25, "moyenne"),
  mp("mp-benzoate", "Benzoate", "Ingrédients", "kg", "sac", 25, "moyenne"),
  mp("mp-aspartame", "Aspartame", "Ingrédients", "kg", "carton", 10, "difficile"),
  mp("mp-acesulfame", "Acésulfame", "Ingrédients", "kg", "carton", 10, "difficile"),
];
