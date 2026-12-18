import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, CheckCircle2, Trash2, Download } from "lucide-react";
import { useStore } from "../store/StoreContext";
import { PageHeader, Card, Modal, FormField, Select, Badge, Empty, Segmented } from "../components/ui";
import { allocateFEFO, availableLots, computeStock, downloadCSV, fmtDate, fmtNum, sumStock, todayISO } from "../lib/stock";

const TYPES = { journalier: "Journalier", mensuel: "Mensuel" };

export default function Inventory() {
  const { state, maps } = useStore();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState(null); // inventaire ou { new: type }

  useEffect(() => {
    const n = params.get("nouveau");
    if (n) {
      setEditing({ new: n });
      setParams({}, { replace: true });
    }
  }, [params, setParams]);

  const rows = useMemo(() => [...state.inventories].sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number)), [state.inventories]);

  return (
    <div className="page">
      <PageHeader title="Inventaires" subtitle="Comptages journaliers et mensuels par dépôt. Chaque écart validé devient un ajustement tracé."
        actions={<>
          <button className="btn btn-ghost" onClick={() => setEditing({ new: "journalier" })}><Plus size={17} /> Journalier</button>
          <button className="btn btn-primary" onClick={() => setEditing({ new: "mensuel" })}><Plus size={17} /> Mensuel</button>
        </>} />

      <Card pad={false}>
        {rows.length === 0 ? <Empty title="Aucun inventaire" text="Lancez un premier comptage." /> : (
          <div className="table-wrap">
            <table className="table table-responsive">
              <thead><tr><th>N°</th><th>Date</th><th>Type</th><th>Dépôt</th><th className="hide-sm">Articles</th><th className="num">Écarts</th><th>Statut</th></tr></thead>
              <tbody>
                {rows.map((inv) => {
                  const counted = inv.lines.filter((l) => l.counted !== "" && l.counted != null);
                  const diffs = counted.filter((l) => Number(l.counted) !== l.theo);
                  return (
                    <tr key={inv.id} className="is-clickable" onClick={() => setEditing(inv)}>
                      <td data-label="N°" className="mono">{inv.number}</td>
                      <td data-label="Date">{fmtDate(inv.date)}</td>
                      <td data-label="Type">{TYPES[inv.type]} · {inv.kind === "all" ? "PF + MP" : inv.kind}</td>
                      <td data-label="Dépôt">{maps.depots[inv.depotId]?.name}</td>
                      <td data-label="Articles" className="hide-sm">{counted.length} / {inv.lines.length} comptés</td>
                      <td data-label="Écarts" className="num">{diffs.length ? <Badge tone="warning">{diffs.length}</Badge> : <Badge tone="good">0</Badge>}</td>
                      <td data-label="Statut">{inv.status === "valide" ? <Badge tone="good">Validé</Badge> : <Badge tone="neutral" icon={false}>Brouillon</Badge>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editing && <InventoryEditor key={editing.id || editing.new} initial={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function buildLines(state, depotId, kind, date) {
  const st = computeStock(state.movements.filter((m) => m.date <= date));
  return state.products
    .filter((p) => p.active && (kind === "all" || p.kind === kind))
    .map((p) => ({ productId: p.id, theo: Math.round(sumStock(st, { productId: p.id, depotId }) * 1000) / 1000, counted: "" }));
}

function InventoryEditor({ initial, onClose }) {
  const { state, maps, saveInventory, validateInventory, deleteInventory } = useStore();
  const isNew = !!initial.new;
  const [inv, setInv] = useState(() =>
    isNew
      ? { type: initial.new, date: todayISO(), depotId: state.depots[0]?.id, kind: "PF", lines: buildLines(state, state.depots[0]?.id, "PF", todayISO()) }
      : initial
  );
  const [confirm, setConfirm] = useState(false);
  const [filter, setFilter] = useState("all");
  const readOnly = inv.status === "valide";

  const setHead = (patch) => {
    const n = { ...inv, ...patch };
    n.lines = buildLines(state, n.depotId, n.kind, n.date);
    setInv(n);
  };
  const setCount = (productId, counted) => setInv({ ...inv, lines: inv.lines.map((l) => (l.productId === productId ? { ...l, counted } : l)) });

  const stats = useMemo(() => {
    const counted = inv.lines.filter((l) => l.counted !== "" && l.counted != null);
    const diffs = counted.filter((l) => Number(l.counted) !== l.theo);
    return { counted: counted.length, diffs: diffs.length };
  }, [inv.lines]);

  const shown = inv.lines.filter((l) => filter === "all" || (filter === "todo" ? l.counted === "" || l.counted == null : l.counted !== "" && l.counted != null && Number(l.counted) !== l.theo));

  const save = () => { saveInventory(inv); onClose(); };

  const validate = () => {
    // Applique les écarts : manquants retirés en FEFO, excédents ajoutés au lot le plus récent.
    const st = computeStock(state.movements.filter((m) => m.date <= inv.date));
    const adjustments = [];
    for (const l of inv.lines) {
      if (l.counted === "" || l.counted == null) continue;
      const diff = Math.round((Number(l.counted) - l.theo) * 1000) / 1000;
      if (!diff) continue;
      if (diff < 0) {
        const { lines, missing } = allocateFEFO(st, state.lots, l.productId, inv.depotId, -diff);
        lines.forEach((a) => adjustments.push({ productId: l.productId, depotId: inv.depotId, lotId: a.lotId, qty: -a.qty }));
        if (missing > 0) adjustments.push({ productId: l.productId, depotId: inv.depotId, lotId: null, qty: -missing });
      } else {
        const lots = availableLots(st, state.lots, l.productId, inv.depotId);
        adjustments.push({ productId: l.productId, depotId: inv.depotId, lotId: lots.length ? lots[lots.length - 1].lotId : null, qty: diff });
      }
    }
    saveInventory(inv);
    validateInventory(inv.id, adjustments);
    onClose();
  };

  const exportCsv = () =>
    downloadCSV(`${inv.number || "inventaire"}.csv`, [
      ["Article", "Unité", "Stock théorique", "Stock compté", "Écart"],
      ...inv.lines.map((l) => [maps.products[l.productId]?.name, maps.products[l.productId]?.unit, l.theo, l.counted, l.counted === "" ? "" : Number(l.counted) - l.theo]),
    ]);

  return (
    <Modal open onClose={onClose} size="lg"
      title={isNew ? `Nouvel inventaire ${TYPES[inv.type].toLowerCase()}` : `Inventaire ${inv.number}`}
      subtitle={`${maps.depots[inv.depotId]?.name} · ${fmtDate(inv.date)} · ${stats.counted}/${inv.lines.length} comptés · ${stats.diffs} écart(s)`}
      footer={readOnly ? (
        <><button className="btn btn-ghost" onClick={exportCsv}><Download size={16} /> Exporter</button><button className="btn btn-primary" onClick={onClose}>Fermer</button></>
      ) : confirm ? (
        <>
          <button className="btn btn-ghost" onClick={() => setConfirm(false)}>Retour</button>
          <button className="btn btn-primary" onClick={validate}><CheckCircle2 size={16} /> Valider {stats.diffs} écart(s)</button>
        </>
      ) : (
        <>
          {!isNew && <button className="btn btn-ghost btn-danger-text" onClick={() => { deleteInventory(inv.id); onClose(); }}><Trash2 size={16} /> Supprimer</button>}
          <button className="btn btn-ghost" onClick={save}>Enregistrer le brouillon</button>
          {!isNew && <button className="btn btn-primary" disabled={!stats.counted} onClick={() => setConfirm(true)}>Valider l'inventaire</button>}
        </>
      )}>
      {isNew && (
        <div className="form-grid-3 mb">
          <FormField label="Type">
            <Select value={inv.type} onChange={(v) => setInv({ ...inv, type: v })}>
              {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </FormField>
          <FormField label="Date du comptage">
            <input type="date" className="input" value={inv.date} max={todayISO()} onChange={(e) => setHead({ date: e.target.value })} />
          </FormField>
          <FormField label="Dépôt">
            <Select value={inv.depotId} onChange={(v) => setHead({ depotId: v })}>
              {state.depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </FormField>
          <FormField label="Articles">
            <Select value={inv.kind} onChange={(v) => setHead({ kind: v })}>
              <option value="PF">Produits finis</option>
              <option value="MP">Matières premières</option>
              <option value="all">PF et MP</option>
            </Select>
          </FormField>
        </div>
      )}
      {isNew && <p className="hint-box mb">Enregistrez le brouillon pour lancer le comptage. Vous pourrez saisir les quantités au fur et à mesure (y compris depuis le téléphone), puis valider.</p>}
      {confirm && <p className="hint-box hint-warning mb">La validation crée un ajustement de stock pour chacun des {stats.diffs} écart(s). Les articles non comptés sont ignorés. Cette action est tracée dans le journal.</p>}

      <Segmented size="sm" value={filter} onChange={setFilter} options={[
        { value: "all", label: "Tous", count: inv.lines.length },
        { value: "todo", label: "À compter", count: inv.lines.length - stats.counted },
        { value: "diff", label: "Écarts", count: stats.diffs },
      ]} />

      <div className="count-list">
        {shown.map((l) => {
          const p = maps.products[l.productId];
          const has = l.counted !== "" && l.counted != null;
          const diff = has ? Number(l.counted) - l.theo : 0;
          return (
            <div key={l.productId} className={`count-row ${has ? (diff ? "has-diff" : "is-ok") : ""}`}>
              <div className="count-name">
                <strong>{p?.name}</strong>
                <span className="muted">Théorique : {fmtNum(l.theo)} {p?.unit}s</span>
              </div>
              <CountInput product={p} value={l.counted} onChange={(v) => setCount(l.productId, v)} disabled={readOnly || isNew} />
              <div className={`count-diff ${diff < 0 ? "neg" : diff > 0 ? "pos" : ""}`}>{has ? (diff ? `${diff > 0 ? "+" : "−"}${fmtNum(Math.abs(diff))}` : "OK") : "—"}</div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

/** Saisie du comptage : palettes + fardeaux + unités pour les PF, valeur directe pour les MP. */
function CountInput({ product, value, onChange, disabled }) {
  const [parts, setParts] = useState(() => ({ pal: "", pack: "", unit: value === "" || value == null ? "" : String(value) }));
  const multi = product?.kind === "PF" && product.unitsPerPack > 1;
  if (!multi)
    return <input className="input count-input" inputMode="decimal" value={value ?? ""} disabled={disabled} placeholder="Compté" onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value.replace(",", ".")) || 0)} aria-label={`Compté ${product?.name}`} />;
  const upd = (k, v) => {
    const n = { ...parts, [k]: v };
    setParts(n);
    if (n.pal === "" && n.pack === "" && n.unit === "") return onChange("");
    const pal = Number(n.pal) || 0, pack = Number(n.pack) || 0, unit = Number(n.unit) || 0;
    onChange(pal * product.unitsPerPack * (product.packsPerPallet || 0) + pack * product.unitsPerPack + unit);
  };
  return (
    <div className="count-multi">
      {product.packsPerPallet ? <input className="input" inputMode="numeric" placeholder="pal." value={parts.pal} disabled={disabled} onChange={(e) => upd("pal", e.target.value)} aria-label="Palettes" /> : null}
      <input className="input" inputMode="numeric" placeholder={product.packLabel.slice(0, 5) + "."} value={parts.pack} disabled={disabled} onChange={(e) => upd("pack", e.target.value)} aria-label="Fardeaux" />
      <input className="input" inputMode="numeric" placeholder="u." value={parts.unit} disabled={disabled} onChange={(e) => upd("unit", e.target.value)} aria-label="Unités" />
      <span className="count-total">{value !== "" && value != null ? fmtNum(value) : ""}</span>
    </div>
  );
}
