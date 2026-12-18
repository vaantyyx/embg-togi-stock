import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { useStore } from "../store/StoreContext";
import { PageHeader, Card, SearchInput, Select, Segmented, Modal, Badge, Empty } from "../components/ui";
import { MOVEMENT_TYPES } from "../data/catalog";
import { downloadCSV, expiryState, fmtDate, fmtNum, sumStock, todayISO } from "../lib/stock";
import { signedQty } from "./Movements";

export default function Lots() {
  const { state, stock, maps } = useStore();
  const [scope, setScope] = useState("stock");
  const [kind, setKind] = useState("PF");
  const [horizon, setHorizon] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return state.lots
      .map((l) => {
        const p = maps.products[l.productId];
        const byDepot = state.depots.map((d) => ({ depot: d, qty: sumStock(stock, { productId: l.productId, depotId: d.id, lotId: l.id }) })).filter((x) => Math.abs(x.qty) > 1e-9);
        return { lot: l, product: p, qty: byDepot.reduce((a, b) => a + b.qty, 0), byDepot, exp: expiryState(l) };
      })
      .filter((r) => r.product && (!kind || r.product.kind === kind))
      .filter((r) => scope === "all" || r.qty > 1e-9)
      .filter((r) => !horizon || (r.exp.days != null && r.exp.days <= Number(horizon)))
      .filter((r) => !s || r.lot.number.toLowerCase().includes(s) || r.product.name.toLowerCase().includes(s))
      .sort((a, b) => (a.lot.expDate || "9999").localeCompare(b.lot.expDate || "9999"));
  }, [state.lots, state.depots, stock, maps, kind, scope, horizon, q]);

  const exportCsv = () =>
    downloadCSV(`lots_${todayISO()}.csv`, [
      ["Lot", "Article", "Date de production", "Date d'expiration", "Jours restants", "Stock", "Dépôts"],
      ...rows.map((r) => [r.lot.number, r.product.name, fmtDate(r.lot.prodDate), fmtDate(r.lot.expDate), r.exp.days ?? "", Math.round(r.qty), r.byDepot.map((b) => `${b.depot.name}: ${Math.round(b.qty)}`).join(" | ")]),
    ]);

  return (
    <div className="page">
      <PageHeader title="Lots & péremption" subtitle="N° de lot, date de production et d'expiration — sorties en FEFO (premier expiré, premier sorti)."
        actions={<button className="btn btn-ghost" onClick={exportCsv}><Download size={17} /> Exporter</button>} />

      <div className="toolbar">
        <Segmented value={scope} onChange={setScope} options={[{ value: "stock", label: "En stock" }, { value: "all", label: "Tous les lots" }]} />
        <div className="toolbar-filters">
          <SearchInput value={q} onChange={setQ} placeholder="N° de lot ou article" />
          <Select value={kind} onChange={setKind} aria-label="Type">
            <option value="PF">Produits finis</option>
            <option value="MP">Matières premières</option>
            <option value="">PF et MP</option>
          </Select>
          <Select value={horizon} onChange={setHorizon} aria-label="Expiration">
            <option value="">Toutes les échéances</option>
            <option value="0">Expirés</option>
            <option value="30">Expire sous 30 jours</option>
            <option value="90">Expire sous 90 jours</option>
          </Select>
        </div>
      </div>

      <Card pad={false}>
        {rows.length === 0 ? <Empty title="Aucun lot" text="Aucun lot ne correspond aux filtres." /> : (
          <div className="table-wrap">
            <table className="table table-responsive">
              <thead><tr><th>Lot</th><th>Article</th><th className="hide-sm">Production</th><th>Expiration</th><th className="hide-md">Dépôts</th><th className="num">Stock</th></tr></thead>
              <tbody>
                {rows.slice(0, 300).map((r) => (
                  <tr key={r.lot.id} className="is-clickable" onClick={() => setOpen(r.lot.id)}>
                    <td data-label="Lot" className="mono">{r.lot.number}</td>
                    <td data-label="Article"><strong>{r.product.name}</strong></td>
                    <td data-label="Production" className="hide-sm">{fmtDate(r.lot.prodDate)}</td>
                    <td data-label="Expiration">{r.lot.expDate ? <>{fmtDate(r.lot.expDate)} <Badge tone={r.exp.tone}>{r.exp.label}</Badge></> : "—"}</td>
                    <td data-label="Dépôts" className="hide-md">{r.byDepot.map((b) => b.depot.name).join(", ") || "—"}</td>
                    <td data-label="Stock" className="num">{fmtNum(Math.round(r.qty))} <span className="qty-unit">{r.product.unit}s</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <LotTrace lotId={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function LotTrace({ lotId, onClose }) {
  const { state, maps } = useStore();
  const lot = maps.lots[lotId];
  const mvs = useMemo(() => state.movements.filter((m) => m.lotId === lotId).sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt)), [state.movements, lotId]);
  const p = lot && maps.products[lot.productId];
  return (
    <Modal open={!!lot} onClose={onClose} title={lot ? `Lot ${lot.number}` : ""} subtitle={p ? `${p.name} · production ${fmtDate(lot.prodDate)} · expiration ${fmtDate(lot.expDate)}` : ""} size="lg">
      {lot && (
        <>
          <p className="muted mb">Traçabilité complète du lot : réception, transferts, et clients livrés (utile en cas de rappel).</p>
          <div className="table-wrap">
            <table className="table table-compact">
              <thead><tr><th>Date</th><th>Mouvement</th><th>Dépôt</th><th className="hide-sm">Client / doc.</th><th className="num">Qté</th></tr></thead>
              <tbody>
                {mvs.map((m) => {
                  const sq = signedQty(m);
                  return (
                    <tr key={m.id} className={m.status === "annule" ? "is-cancelled" : ""}>
                      <td>{fmtDate(m.date)}</td>
                      <td>{MOVEMENT_TYPES[m.type].label}</td>
                      <td>{maps.depots[m.depotId]?.name}{m.toDepotId ? ` → ${maps.depots[m.toDepotId]?.name}` : ""}</td>
                      <td className="hide-sm">{m.partner || m.docRef}</td>
                      <td className={`num ${m.type === "transfert" ? "" : sq < 0 ? "neg" : "pos"}`}>{m.type === "transfert" ? "" : sq > 0 ? "+" : "−"}{fmtNum(Math.abs(m.qty))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Modal>
  );
}
