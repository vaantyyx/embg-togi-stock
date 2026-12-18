import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, Plus } from "lucide-react";
import { useStore } from "../store/StoreContext";
import { useQuick } from "../components/AppShell";
import { PageHeader, Card, StatusBadge, Qty, SearchInput, Segmented, Select, Modal, Badge, Empty } from "../components/ui";
import { AVAILABILITY, MOVEMENT_TYPES } from "../data/catalog";
import { availableLots, breakdown, coverDays, downloadCSV, expiryState, fmtDate, fmtNum, STATUS, todayISO } from "../lib/stock";

export default function Stock() {
  const { state, overview } = useStore();
  const [params, setParams] = useSearchParams();
  const [kind, setKind] = useState("PF");
  const [depot, setDepot] = useState("");
  const [family, setFamily] = useState("");
  const [q, setQ] = useState("");
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const detailId = params.get("article");

  const families = useMemo(() => [...new Set(state.products.filter((p) => kind === "all" || p.kind === kind).map((p) => p.family))], [state.products, kind]);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return overview
      .filter((o) => kind === "all" || o.product.kind === kind)
      .filter((o) => !family || o.product.family === family)
      .filter((o) => !s || o.product.name.toLowerCase().includes(s) || o.product.family.toLowerCase().includes(s))
      .filter((o) => !onlyAlerts || STATUS[o.status].rank <= 2)
      .map((o) => ({ ...o, shown: depot ? o.byDepot[depot] || 0 : o.qty }));
  }, [overview, kind, family, q, depot, onlyAlerts]);

  const exportCsv = () => {
    downloadCSV(`stock_${todayISO()}.csv`, [
      ["Article", "Type", "Famille", ...state.depots.map((d) => d.name), "Total", "Unité", "Conso. moy./jour", "Stock de sécurité", "Couverture (j)", "Statut"],
      ...rows.map((o) => [
        o.product.name, o.product.kind, o.product.family, ...state.depots.map((d) => Math.round(o.byDepot[d.id] || 0)), Math.round(o.qty), o.product.unit,
        Math.round(o.avgDaily * 10) / 10, o.safety, o.coverage != null ? Math.round(o.coverage * 10) / 10 : "", STATUS[o.status].label,
      ]),
    ]);
  };

  return (
    <div className="page">
      <PageHeader
        title="Stock"
        subtitle="Stock en temps réel par article et par dépôt, comparé au stock de sécurité."
        actions={<button className="btn btn-ghost" onClick={exportCsv}><Download size={17} /> Exporter</button>}
      />

      <div className="toolbar">
        <Segmented value={kind} onChange={(v) => { setKind(v); setFamily(""); }} options={[
          { value: "PF", label: "Produits finis", count: overview.filter((o) => o.product.kind === "PF").length },
          { value: "MP", label: "Matières premières", count: overview.filter((o) => o.product.kind === "MP").length },
          { value: "all", label: "Tout" },
        ]} />
        <div className="toolbar-filters">
          <SearchInput value={q} onChange={setQ} placeholder="Rechercher un article" />
          <Select value={depot} onChange={setDepot} aria-label="Dépôt">
            <option value="">Tous les dépôts</option>
            {state.depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <Select value={family} onChange={setFamily} aria-label="Famille">
            <option value="">Toutes les familles</option>
            {families.map((f) => <option key={f} value={f}>{f}</option>)}
          </Select>
          <label className="toggle">
            <input type="checkbox" checked={onlyAlerts} onChange={(e) => setOnlyAlerts(e.target.checked)} />
            <span>En alerte</span>
          </label>
        </div>
      </div>

      <Card pad={false}>
        {rows.length === 0 ? <Empty title="Aucun article" text="Modifiez les filtres." /> : (
          <div className="table-wrap">
            <table className="table table-responsive">
              <thead>
                <tr>
                  <th>Article</th>
                  {!depot && state.depots.map((d) => <th key={d.id} className="num hide-md">{d.name}</th>)}
                  <th className="num">{depot ? state.depots.find((d) => d.id === depot)?.name : "Total"}</th>
                  <th className="num">Stock de sécurité</th>
                  <th className="num hide-sm">Couverture</th>
                  <th>Statut</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.product.id} className="is-clickable" onClick={() => setParams({ article: o.product.id })}>
                    <td data-label="Article">
                      <strong>{o.product.name}</strong>
                      <span className="cell-sub">{o.product.kind} · {o.product.family}</span>
                    </td>
                    {!depot && state.depots.map((d) => <td key={d.id} className="num hide-md" data-label={d.name}>{fmtNum(Math.round(o.byDepot[d.id] || 0))}</td>)}
                    <td className="num" data-label={depot ? "Stock dépôt" : "Total"}><Qty qty={Math.round(o.shown * 100) / 100} product={o.product} strong /></td>
                    <td className="num" data-label="Sécurité">{fmtNum(o.safety)}</td>
                    <td className="num hide-sm" data-label="Couverture">{o.coverage != null ? `${fmtNum(Math.round(o.coverage * 10) / 10)} j` : "—"}</td>
                    <td data-label="Statut"><StatusBadge status={o.status} short /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="footnote">
        Stock de sécurité = consommation moyenne journalière ({state.settings.windowDays} derniers jours) × jours de couverture visés.
        Les jours de couverture dépendent de la disponibilité de l'article chez les fournisseurs et se règlent dans Paramètres → Articles.
      </p>

      <ProductDetail id={detailId} onClose={() => setParams({})} />
    </div>
  );
}

function ProductDetail({ id, onClose }) {
  const { state, stock, overview, maps } = useStore();
  const { openMovement } = useQuick();
  const o = overview.find((x) => x.product.id === id);
  const p = o?.product;

  const lots = useMemo(() => {
    if (!p) return [];
    return state.depots.flatMap((d) => availableLots(stock, state.lots, p.id, d.id).map((a) => ({ ...a, depot: d })));
  }, [p, state.depots, state.lots, stock]);
  const mvs = useMemo(() => (p ? state.movements.filter((m) => m.productId === p.id).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)).slice(0, 15) : []), [p, state.movements]);

  return (
    <Modal open={!!o} onClose={onClose} title={p?.name || ""} subtitle={p ? `${p.kind === "PF" ? "Produit fini" : "Matière première"} · ${p.family}` : ""} size="lg"
      footer={p && <>
        <button className="btn btn-ghost" onClick={() => { onClose(); openMovement({ productId: p.id, type: p.kind === "PF" ? "sortie_livraison" : "consommation" }); }}>Sortie</button>
        <button className="btn btn-primary" onClick={() => { onClose(); openMovement({ productId: p.id }); }}><Plus size={17} /> Entrée</button>
      </>}>
      {o && (
        <div className="detail">
          <div className="detail-kpis">
            <div><span>Stock total</span><strong>{fmtNum(Math.round(o.qty))} {p.unit}s</strong><em>{breakdown(o.qty, p)}</em></div>
            <div><span>Stock de sécurité</span><strong>{fmtNum(o.safety)}</strong><em>{p.safetyOverride != null && p.safetyOverride !== "" ? "Saisi manuellement" : `${fmtNum(Math.round(o.avgDaily))}/j × ${coverDays(p)} j${p.availability ? ` (dispo. ${AVAILABILITY[p.availability]?.label.toLowerCase()})` : ""}`}</em></div>
            <div><span>Couverture</span><strong>{o.coverage != null ? `${fmtNum(Math.round(o.coverage * 10) / 10)} jours` : "—"}</strong><em>au rythme actuel</em></div>
            <div><span>Statut</span><StatusBadge status={o.status} /></div>
          </div>

          <h3 className="detail-h">Répartition par dépôt et par lot</h3>
          {lots.length === 0 ? <p className="muted">Aucun stock.</p> : (
            <div className="table-wrap">
              <table className="table table-compact">
                <thead><tr><th>Dépôt</th><th>Lot</th><th className="hide-sm">Production</th><th>Expiration</th><th className="num">Quantité</th></tr></thead>
                <tbody>
                  {lots.map((a) => {
                    const e = expiryState(a.lot);
                    return (
                      <tr key={a.depot.id + a.lotId}>
                        <td>{a.depot.name}</td>
                        <td className="mono">{a.lot?.number || "—"}</td>
                        <td className="hide-sm">{fmtDate(a.lot?.prodDate)}</td>
                        <td>{a.lot?.expDate ? <>{fmtDate(a.lot.expDate)} <Badge tone={e.tone} icon={false}>{e.label}</Badge></> : "—"}</td>
                        <td className="num">{fmtNum(Math.round(a.qty * 100) / 100)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <h3 className="detail-h">Derniers mouvements</h3>
          <div className="table-wrap">
            <table className="table table-compact">
              <thead><tr><th>Date</th><th>Type</th><th className="hide-sm">Document</th><th>Dépôt</th><th className="num">Qté</th></tr></thead>
              <tbody>
                {mvs.map((m) => {
                  const t = MOVEMENT_TYPES[m.type];
                  const signed = m.type === "ajustement" ? m.qty : m.type === "transfert" ? m.qty : t.dir * m.qty;
                  return (
                    <tr key={m.id} className={m.status === "annule" ? "is-cancelled" : ""}>
                      <td>{fmtDate(m.date)}</td>
                      <td>{t.label}</td>
                      <td className="hide-sm mono">{m.docRef}</td>
                      <td>{maps.depots[m.depotId]?.name}{m.toDepotId ? ` → ${maps.depots[m.toDepotId]?.name}` : ""}</td>
                      <td className={`num ${m.type === "transfert" ? "" : signed < 0 ? "neg" : "pos"}`}>{m.type === "transfert" ? "" : signed > 0 ? "+" : "−"}{fmtNum(Math.abs(m.qty))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}
