# TOGI Stock — Gestion de stock (EMBG TOGI, Chorfa)

Application de gestion de stock pour l'usine d'eau et de boissons gazeuses.
Interface React (Vite), empaquetée en application de bureau et mobile avec Tauri 2.

## Fonctionnalités (d'après le questionnaire)

| Besoin exprimé | Où dans l'application |
|---|---|
| Suivi PF **et** MP en temps réel, plusieurs dépôts | Stock, Tableau de bord |
| Entrées production (PF) / achats (MP) | Nouveau mouvement → Entrée |
| Sorties : livraison, vente, casse, perte (+ consommation MP) | Nouveau mouvement → Sortie |
| Fiche de transfert, fiche de réception, bon de chargement, facture | N° de document auto (FT-, FR-, BC-, FA-, CO-) |
| Comptage à l'unité, au fardeau, à la palette | Saisie et inventaire en unités / fardeaux / palettes |
| Lot, date de production, date d'expiration | Obligatoires pour les entrées PF ; sorties en FEFO ; page Lots |
| Stock bas sans seuil fixe | Stock de sécurité = conso. moyenne/jour × jours de couverture (selon disponibilité fournisseur) |
| Casse / perte : constat puis remboursement ou échange | Constat obligatoire + suite à renseigner ; alerte tant qu'elle est ouverte |
| Inventaire journalier et mensuel, écarts de stock | Inventaires : écarts validés → ajustements tracés ; rapport des écarts |
| 2 utilisateurs (appro & administration), droits de validation | Comptes, validation des inscriptions, journal des actions |
| Rapports : stock actuel, mouvements du mois, alertes, sécurité | Rapports (fiche de stock mensuelle, état du stock, écarts, casse) + export CSV / impression |
| Ordinateur et téléphone | Interface adaptative ; Tauri desktop + Android |

## Lancer

```bash
npm install
npm run dev            # navigateur : http://localhost:5173
```

Comptes de démonstration : `admin@togi.dz` / `admin123` et `appro@togi.dz` / `appro123`
(à changer dans Paramètres → Utilisateurs). Les données de démonstration (60 jours simulés)
se réinitialisent ou se vident dans Paramètres → Calcul & données.

## Bureau et Android (Tauri 2)

Prérequis : `npm i -D @tauri-apps/cli@^2`, Rust, et pour Android : Android Studio
(SDK + NDK), `JAVA_HOME` vers le JDK d'Android Studio, `NDK_HOME` vers le NDK.

```bash
npm run desktop:dev      # fenêtre Windows
npm run desktop:build    # installateur Windows
npm run android:init     # une seule fois : génère src-tauri/gen/android
npm run android:dev      # sur téléphone / émulateur
npm run android:build    # APK
```

## Données

Aujourd'hui les données sont enregistrées **sur l'appareil** (`src/store/storage.js`).
Pour partager le même stock entre l'ordinateur et le téléphone, il faudra un serveur
commun : seule cette couche de stockage sera à remplacer.

## Structure

- `src/data/catalog.js` — référentiel : articles, dépôts, types de mouvements, rôles
- `src/data/seed.js` — jeu de démonstration
- `src/lib/stock.js` — calculs : stock, FEFO, stock de sécurité, unités, péremption
- `src/store/` — état, persistance, authentification, actions
- `src/pages/` — écrans ; `src/components/` — coque, formulaires, composants
