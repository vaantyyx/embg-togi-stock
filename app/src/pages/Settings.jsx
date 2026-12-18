import { useState } from "react";
import { Plus, Download, Upload, RotateCcw, Eraser, KeyRound, Trash2 } from "lucide-react";
import { useStore } from "../store/StoreContext";
import { PageHeader, Card, Segmented, Modal, FormField, Select, Badge, Empty } from "../components/ui";
import { AVAILABILITY, ROLES } from "../data/catalog";
import { coverDays, fmtNum, todayISO } from "../lib/stock";
import { ServerConfig } from "../components/ServerConfig";
import { openTextFile, saveTextFile, toast } from "../lib/files";
import { getServerUrl as getServerMode } from "../store/remote";

export default function Settings() {
  const { user } = useStore();
  const [tab, setTab] = useState("articles");
  const tabs = [
    { value: "articles", label: "Articles" },
    { value: "depots", label: "Dépôts" },
    ...(user.role === "admin" ? [{ value: "users", label: "Utilisateurs" }] : []),
    { value: "general", label: "Calcul & données" },
    { value: "journal", label: "Journal" },
  ];
  return (
    <div className="page">
      <PageHeader title="Paramètres" subtitle="Référentiel articles, dépôts, accès et sauvegardes." />
      <div className="toolbar"><Segmented value={tab} onChange={setTab} options={tabs} /></div>
      {tab === "articles" && <ProductsTab />}
      {tab === "depots" && <DepotsTab />}
      {tab === "users" && <UsersTab />}
      {tab === "general" && <GeneralTab />}
      {tab === "journal" && <JournalTab />}
    </div>
  );
}

// ---------- Articles ----------
const EMPTY_PRODUCT = { kind: "PF", name: "", family: "", format: "", unit: "bouteille", packLabel: "fardeau", unitsPerPack: 6, packsPerPallet: 84, shelfMonths: 12, availability: null, coverDays: 5, safetyOverride: null, active: true };

function ProductsTab() {
  const { state, overview, saveProduct } = useStore();
  const [edit, setEdit] = useState(null);
  const [kind, setKind] = useState("PF");
  const ov = Object.fromEntries(overview.map((o) => [o.product.id, o]));
  const list = state.products.filter((p) => p.kind === kind);
  return (
    <>
      <Card pad={false} title={<Segmented size="sm" value={kind} onChange={setKind} options={[{ value: "PF", label: "Produits finis" }, { value: "MP", label: "Matières premières" }]} />}
        actions={<button className="btn btn-primary btn-sm" onClick={() => setEdit({ ...EMPTY_PRODUCT, kind, ...(kind === "MP" ? { unit: "kg", packLabel: "sac", unitsPerPack: 25, packsPerPallet: null, shelfMonths: null, availability: "moyenne", coverDays: null } : {}) })}><Plus size={15} /> Ajouter</button>}>
        <div className="table-wrap">
          <table className="table table-responsive">
            <thead><tr><th>Article</th><th className="hide-sm">Conditionnement</th>{kind === "PF" ? <th className="hide-sm">Durée de vie</th> : <th className="hide-sm">Dispo. marché</th>}<th className="num">Couverture visée</th><th className="num">Stock de sécurité</th><th>État</th></tr></thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id} className="is-clickable" onClick={() => setEdit(p)}>
                  <td data-label="Article"><strong>{p.name}</strong><span className="cell-sub">{p.family}</span></td>
                  <td data-label="Conditionnement" className="hide-sm">{p.unitsPerPack > 1 ? `${p.unitsPerPack} ${p.unit}s / ${p.packLabel}` : p.unit}{p.packsPerPallet ? ` · ${p.packsPerPallet} / palette` : ""}</td>
                  {kind === "PF" ? <td data-label="Durée de vie" className="hide-sm">{p.shelfMonths ? `${p.shelfMonths} mois` : "—"}</td> : <td data-label="Disponibilité" className="hide-sm">{AVAILABILITY[p.availability]?.label || "—"}</td>}
                  <td data-label="Couverture" className="num">{coverDays(p)} j</td>
                  <td data-label="Sécurité" className="num">{fmtNum(ov[p.id]?.safety ?? 0)}{p.safetyOverride != null && p.safetyOverride !== "" ? " (manuel)" : ""}</td>
                  <td data-label="État">{p.active ? <Badge tone="good" icon={false}>Actif</Badge> : <Badge tone="neutral" icon={false}>Inactif</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="footnote">Colisages et durées de vie pré-remplis à titre indicatif : à vérifier avec l'usine.</p>
      {edit && <ProductEditor product={edit} onClose={() => setEdit(null)} onSave={(p) => { saveProduct(p); setEdit(null); }} />}
    </>
  );
}

function ProductEditor({ product, onClose, onSave }) {
  const [p, setP] = useState(product);
  const set = (k, v) => setP({ ...p, [k]: v });
  const num = (v) => (v === "" ? null : Number(v));
  const valid = p.name.trim() && p.family.trim() && p.unit.trim();
  return (
    <Modal open onClose={onClose} title={product.id ? product.name : "Nouvel article"} size="lg"
      footer={<><button className="btn btn-ghost" onClick={onClose}>Annuler</button><button className="btn btn-primary" disabled={!valid} onClick={() => onSave(p)}>Enregistrer</button></>}>
      <div className="form-grid-3">
        <FormField label="Désignation"><input className="input" value={p.name} onChange={(e) => set("name", e.target.value)} /></FormField>
        <FormField label="Famille"><input className="input" value={p.family} onChange={(e) => set("family", e.target.value)} placeholder={p.kind === "PF" ? "Eau, Boisson gazeuse…" : "Préformes, Ingrédients…"} /></FormField>
        {p.kind === "PF" && <FormField label="Format" hint="Ex. : 1,5 L (sert au calcul des volumes)"><input className="input" value={p.format} onChange={(e) => set("format", e.target.value)} /></FormField>}
        <FormField label="Unité de base"><input className="input" value={p.unit} onChange={(e) => set("unit", e.target.value)} /></FormField>
        <FormField label="Nom du colis"><input className="input" value={p.packLabel} onChange={(e) => set("packLabel", e.target.value)} placeholder="fardeau, sac, carton…" /></FormField>
        <FormField label={`${p.unit || "unités"} par ${p.packLabel || "colis"}`}><input className="input" inputMode="decimal" value={p.unitsPerPack ?? ""} onChange={(e) => set("unitsPerPack", num(e.target.value))} /></FormField>
        <FormField label={`${p.packLabel || "colis"}s par palette`} hint="Laisser vide si non palettisé."><input className="input" inputMode="numeric" value={p.packsPerPallet ?? ""} onChange={(e) => set("packsPerPallet", num(e.target.value))} /></FormField>
        <FormField label="Durée de vie (mois)" hint="Calcule la date d'expiration proposée."><input className="input" inputMode="numeric" value={p.shelfMonths ?? ""} onChange={(e) => set("shelfMonths", num(e.target.value))} /></FormField>
        <FormField label="Disponibilité chez les fournisseurs">
          <Select value={p.availability || ""} onChange={(v) => set("availability", v || null)}>
            <option value="">Non applicable</option>
            {Object.entries(AVAILABILITY).map(([k, v]) => <option key={k} value={k}>{v.label} ({v.days} j)</option>)}
          </Select>
        </FormField>
        <FormField label="Jours de couverture visés" hint="Vide = selon la disponibilité."><input className="input" inputMode="numeric" value={p.coverDays ?? ""} onChange={(e) => set("coverDays", num(e.target.value))} /></FormField>
        <FormField label="Stock de sécurité manuel" hint="Vide = calcul automatique."><input className="input" inputMode="decimal" value={p.safetyOverride ?? ""} onChange={(e) => set("safetyOverride", num(e.target.value))} /></FormField>
        <FormField label="État">
          <Select value={p.active ? "1" : "0"} onChange={(v) => set("active", v === "1")}><option value="1">Actif</option><option value="0">Inactif (masqué)</option></Select>
        </FormField>
      </div>
    </Modal>
  );
}

// ---------- Dépôts ----------
function DepotsTab() {
  const { state, saveDepot, overview } = useStore();
  const [edit, setEdit] = useState(null);
  return (
    <>
      <Card pad={false} actions={<button className="btn btn-primary btn-sm" onClick={() => setEdit({ name: "", place: "" })}><Plus size={15} /> Ajouter</button>} title="Dépôts">
        <ul className="list">
          {state.depots.map((d) => (
            <li key={d.id} className="list-item" onClick={() => setEdit(d)}>
              <div className="list-main"><strong>{d.name}</strong><span className="muted">{d.place || "—"}</span></div>
              <div className="list-side"><span className="muted">{overview.filter((o) => (o.byDepot[d.id] || 0) > 0).length} article(s) en stock</span></div>
            </li>
          ))}
        </ul>
      </Card>
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? edit.name : "Nouveau dépôt"}
          footer={<><button className="btn btn-ghost" onClick={() => setEdit(null)}>Annuler</button><button className="btn btn-primary" disabled={!edit.name.trim()} onClick={() => { saveDepot(edit); setEdit(null); }}>Enregistrer</button></>}>
          <FormField label="Nom"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></FormField>
          <FormField label="Emplacement"><input className="input" value={edit.place} onChange={(e) => setEdit({ ...edit, place: e.target.value })} /></FormField>
        </Modal>
      )}
    </>
  );
}

// ---------- Utilisateurs ----------
function UsersTab() {
  const { state, user, saveUser, deleteUser, changePassword } = useStore();
  const [pw, setPw] = useState(null);
  const pending = state.users.filter((u) => !u.active);
  return (
    <>
      {pending.length > 0 && <p className="hint-box hint-warning mb">{pending.length} compte(s) en attente de validation.</p>}
      <Card pad={false} title="Utilisateurs">
        <ul className="list">
          {state.users.map((u) => (
            <li key={u.id} className="list-item list-item-static">
              <div className="list-main"><strong>{u.name}{u.id === user.id ? " (vous)" : ""}</strong><span className="muted">{u.email}{u.phone ? ` · ${u.phone}` : ""}</span></div>
              <div className="list-side list-side-wrap">
                <Select value={u.role} onChange={(v) => saveUser({ ...u, role: v })} disabled={u.id === user.id} aria-label="Rôle">
                  {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
                {u.active ? <Badge tone="good" icon={false}>Actif</Badge> : <Badge tone="warning">En attente</Badge>}
                {u.id !== user.id && (
                  <button className="btn btn-ghost btn-sm" onClick={() => saveUser({ ...u, active: !u.active })}>{u.active ? "Désactiver" : "Valider l'accès"}</button>
                )}
                <button className="icon-btn" title="Changer le mot de passe" aria-label="Changer le mot de passe" onClick={() => setPw({ id: u.id, name: u.name, value: "" })}><KeyRound size={17} /></button>
                {u.id !== user.id && !u.active && <button className="icon-btn" title="Supprimer" aria-label="Supprimer" onClick={() => deleteUser(u.id)}><Trash2 size={17} /></button>}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <p className="footnote">Les deux rôles peuvent saisir, valider et corriger les quantités. Seul le responsable administration gère les comptes.</p>
      {pw && (
        <Modal open onClose={() => setPw(null)} title={`Mot de passe — ${pw.name}`}
          footer={<><button className="btn btn-ghost" onClick={() => setPw(null)}>Annuler</button><button className="btn btn-primary" disabled={pw.value.length < 8} onClick={async () => { await changePassword(pw.id, pw.value); setPw(null); }}>Enregistrer</button></>}>
          <FormField label="Nouveau mot de passe" hint="8 caractères minimum."><input type="password" className="input" value={pw.value} onChange={(e) => setPw({ ...pw, value: e.target.value })} autoComplete="new-password" /></FormField>
        </Modal>
      )}
    </>
  );
}

// ---------- Général & données ----------
function GeneralTab() {
  const { state, saveSettings, resetDemo, startEmpty, importBackup } = useStore();
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState("");
  const s = state.settings;

  const exportBackup = async () => {
    const name = `togi-stock_sauvegarde_${todayISO()}.json`;
    try {
      if (await saveTextFile(name, JSON.stringify(state), "application/json")) toast(`Sauvegarde enregistrée : ${name}`);
    } catch (err) {
      setError(`Sauvegarde impossible : ${err?.message || err}`);
    }
  };
  const restore = async () => {
    try {
      const text = await openTextFile("json");
      if (text == null) return;
      await importBackup(JSON.parse(text));
      setError("");
      toast("Sauvegarde restaurée.");
    } catch (err) {
      setError(err.message || "Fichier illisible.");
    }
  };

  return (
    <div className="two-col">
      <Card title="Calcul du stock de sécurité">
        <FormField label="Période de calcul de la consommation moyenne" hint="La consommation journalière moyenne est calculée sur cette période glissante.">
          <Select value={String(s.windowDays)} onChange={(v) => saveSettings({ ...s, windowDays: Number(v) })}>
            {[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{d} derniers jours</option>)}
          </Select>
        </FormField>
        <dl className="kv mt">
          {Object.entries(AVAILABILITY).map(([k, v]) => <div key={k}><dt>Disponibilité {v.label.toLowerCase()}</dt><dd>{v.days} jours de couverture</dd></div>)}
        </dl>
        <p className="footnote">Stock de sécurité = consommation moyenne/jour × jours de couverture. Alerte « Critique » sous ce seuil, « Bas » sous 1,5 fois ce seuil.</p>
      </Card>

      <Card title="Données">
        <ServerConfig />
        <p className="muted mb mt">{state.settings && getServerMode() ? "Les données sont dans la base PostgreSQL du serveur, partagées entre tous les appareils." : "Les données sont enregistrées sur cet appareil. Faites une sauvegarde régulière."}</p>
        <div className="btn-stack">
          <button className="btn btn-ghost" onClick={exportBackup}><Download size={16} /> Télécharger une sauvegarde</button>
          <button className="btn btn-ghost" onClick={restore}><Upload size={16} /> Restaurer une sauvegarde</button>
          <button className="btn btn-ghost" onClick={() => setConfirm("demo")}><RotateCcw size={16} /> Recharger les données de démonstration</button>
          <button className="btn btn-ghost btn-danger-text" onClick={() => setConfirm("empty")}><Eraser size={16} /> Vider pour démarrer avec les vraies données</button>
        </div>
        {error && <p className="ff-msg ff-msg-error mt">{error}</p>}
      </Card>

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm === "demo" ? "Recharger la démonstration ?" : "Vider la base ?"}
        footer={<><button className="btn btn-ghost" onClick={() => setConfirm(null)}>Annuler</button><button className="btn btn-danger" onClick={async () => { try { await (confirm === "demo" ? resetDemo() : startEmpty()); } catch (e) { setError(e.message); } setConfirm(null); }}>Confirmer</button></>}>
        <p>{confirm === "demo"
          ? "Tous les mouvements, lots et inventaires actuels seront remplacés par le jeu de démonstration. Les comptes utilisateurs sont conservés."
          : "Tous les mouvements, lots et inventaires seront supprimés. Le catalogue d'articles et les dépôts sont réinitialisés. Les comptes utilisateurs sont conservés. Pensez à télécharger une sauvegarde avant."}</p>
      </Modal>
    </div>
  );
}

function JournalTab() {
  const { state, maps } = useStore();
  if (!state.audit.length) return <Card><Empty title="Journal vide" text="Les actions (saisies, annulations, validations, modifications) apparaîtront ici." /></Card>;
  return (
    <Card pad={false} title="Journal des actions">
      <div className="table-wrap">
        <table className="table table-compact">
          <thead><tr><th>Date</th><th>Utilisateur</th><th>Action</th><th>Détail</th></tr></thead>
          <tbody>
            {state.audit.slice(0, 300).map((a) => (
              <tr key={a.id}><td>{new Date(a.at).toLocaleString("fr-FR")}</td><td>{maps.users[a.userId]?.name || "—"}</td><td>{a.action}</td><td>{a.detail}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
