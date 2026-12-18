import { useMemo, useState } from "react";
import { Download, Printer } from "lucide-react";
import { useStore } from "../store/StoreContext";
import { PageHeader, Card, Segmented, Select, StatusBadge, StatTile, Empty } from "../components/ui";
import { INCIDENT_OUTCOMES, MOVEMENT_TYPES } from "../data/catalog";
import { isAndroid, isTauri } from "../lib/files";
import { downloadCSV, fmtDate, fmtNum, litersOf, STATUS, todayISO } from "../lib/stock";

// L'impression n'existe pas dans la WebView Android : on y propose l'export CSV.
const canPrint = !(isTauri() && isAndroid());
const monthLabel = (ym) => new Date(ym + "-15").toLocaleDateString("fr-FR", { month: "long", year: "numeric" });

export default function Reports() {
  const { state, overview, maps } = useStore();
  const [tab, setTab] = useState("mois");
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [kind, setKind] = useState("PF");
  const [depot, setDepot] = useState("");

  const months = useMemo(() => {
    const set = new Set(state.movements.map((m) => m.date.slice(0, 7)));
    set.add(todayISO().slice(0, 7));
    return [...set].sort().reverse();
  }, [state.movements]);

  // Fiche de stock du mois : stock initial, entrées, sorties, transferts, ajustements, stock final.
  const monthly = useMemo(() => {
    const rows = new Map();
    const get = (pid) => {
      if (!rows.has(pid)) rows.set(pid, { open: 0, prod: 0, achat: 0, livraison: 0, vente: 0, casse: 0, perte: 0, conso: 0, tin: 0, tout: 0, adj: 0 });
      return rows.get(pid);
    };
    for (const m of state.movements) {
      if (m.status === "annule") continue;
      const ym = m.date.slice(0, 7);
      if (ym > month) continue;
      const r = get(m.productId);
      const before = ym < month;
      const touches = !depot || m.depotId === depot || m.toDepotId === depot;
      if (!touches) continue;
      let delta;
      if (m.type === "transfert") {
        if (!depot) delta = 0;
        else delta = m.toDepotId === depot ? m.qty : -m.qty;
      } else if (m.type === "ajustement") delta = m.qty;
      else delta = MOVEMENT_TYPES[m.type].dir * m.qty;
      if (before) { r.open += delta; continue; }
      const map = { entree_production: "prod", entree_achat: "achat", sortie_livraison: "livraison", sortie_vente: "vente", sortie_casse: "casse", sortie_perte: "perte", consommation: "conso", ajustement: "adj" };
      if (m.type === "transfert") {
        if (!depot || m.depotId === depot) r.tout += m.qty;
        if (!depot || m.toDepotId === depot) r.tin += m.qty;
      } else r[map[m.type]] += m.type === "ajustement" ? m.qty : m.qty;
    }
    return state.products
      .filter((p) => p.active && (kind === "all" || p.kind === kind))
      .map((p) => {
        const r = rows.get(p.id) || get(p.id);
        const tNet = depot ? r.tin - r.tout : 0;
        const close = r.open + r.prod + r.achat - r.livraison - r.vente - r.casse - r.perte - r.conso + tNet + r.adj;
        return { product: p, ...r, close };
      });
  }, [state.movements, state.products, month, kind, depot]);

  const monthMv = useMemo(() => state.movements.filter((m) => m.status !== "annule" && m.date.startsWith(month)), [state.movements, month]);
  const incidents = monthMv.filter((m) => MOVEMENT_TYPES[m.type].incident);
  const adjustments = monthMv.filter((m) => m.type === "ajustement");
  const invs = state.inventories.filter((i) => i.date.startsWith(month) && i.status === "valide");

  const kpis = useMemo(() => {
    const L = (types) => monthMv.filter((m) => types.includes(m.type) && maps.products[m.productId]?.kind === "PF").reduce((a, m) => a + m.qty * litersOf(maps.products[m.productId]), 0);
    const prod = L(["entree_production"]);
    const out = L(["sortie_livraison", "sortie_vente"]);
    const loss = L(["sortie_casse", "sortie_perte"]);
    return { prod, out, loss, lossRate: prod ? (loss / prod) * 100 : 0, adj: adjustments.length };
  }, [monthMv, maps, adjustments.length]);

  const cols = [
    ["open", "Stock début"], ["prod", "Production"], ["achat", "Achats"], ["livraison", "Livraisons"], ["vente", "Ventes"],
    ["casse", "Casse"], ["perte", "Pertes"], ["conso", "Consommation"], ["tin", "Transf. entrants"], ["tout", "Transf. sortants"], ["adj", "Ajust. inventaire"], ["close", "Stock fin"],
  ].filter(([k]) => kind === "MP" ? !["prod", "livraison", "vente"].includes(k) : kind === "PF" ? !["achat", "conso"].includes(k) : true);

  const exportMonthly = () =>
    downloadCSV(`fiche_stock_${month}${depot ? "_" + depot : ""}.csv`, [
      ["Article", "Unité", ...cols.map((c) => c[1])],
      ...monthly.map((r) => [r.product.name, r.product.unit, ...cols.map(([k]) => Math.round(r[k] * 100) / 100)]),
    ]);
  const exportState = () =>
    downloadCSV(`etat_stock_${todayISO()}.csv`, [
      ["Article", "Type", "Famille", ...state.depots.map((d) => d.name), "Total", "Conso. moy./j", "Stock de sécurité", "Couverture (j)", "Statut"],
      ...overview.map((o) => [o.product.name, o.product.kind, o.product.family, ...state.depots.map((d) => Math.round(o.byDepot[d.id] || 0)), Math.round(o.qty), Math.round(o.avgDaily * 10) / 10, o.safety, o.coverage != null ? Math.round(o.coverage * 10) / 10 : "", STATUS[o.status].label]),
    ]);

  return (
    <div className="page">
      <PageHeader title="Rapports" subtitle="Fiche de stock mensuelle, état du stock, écarts d'inventaire et incidents."
        actions={canPrint && <button className="btn btn-ghost no-print" onClick={() => window.print()}><Printer size={17} /> Imprimer</button>} />

      <div className="toolbar no-print">
        <Segmented value={tab} onChange={setTab} options={[
          { value: "mois", label: "Mouvements du mois" }, { value: "etat", label: "État du stock" },
          { value: "ecarts", label: "Écarts d'inventaire" }, { value: "incidents", label: "Casse & pertes" },
        ]} />
        {tab !== "etat" && (
          <div className="toolbar-filters">
            <Select value={month} onChange={setMonth} aria-label="Mois">
              {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </Select>
          </div>
        )}
      </div>

      {tab === "mois" && (
        <>
          <div className="stats-grid">
            <StatTile label="Production PF" value={`${fmtNum(Math.round(kpis.prod / 1000))} m³`} hint={monthLabel(month)} />
            <StatTile label="Livraisons + ventes" value={`${fmtNum(Math.round(kpis.out / 1000))} m³`} />
            <StatTile label="Casse + pertes" value={`${fmtNum(Math.round(kpis.loss))} L`} hint={`${fmtNum(Math.round(kpis.lossRate * 100) / 100)} % de la production`} tone={kpis.lossRate > 0.5 ? "warning" : undefined} />
            <StatTile label="Ajustements d'inventaire" value={kpis.adj} hint="écarts corrigés" tone={kpis.adj ? "warning" : undefined} />
          </div>
          <Card title={`Fiche de stock — ${monthLabel(month)}`} actions={<>
            <Select value={kind} onChange={setKind} aria-label="Type"><option value="PF">PF</option><option value="MP">MP</option><option value="all">PF + MP</option></Select>
            <Select value={depot} onChange={setDepot} aria-label="Dépôt"><option value="">Tous dépôts</option>{state.depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
            <button className="btn btn-ghost btn-sm no-print" onClick={exportMonthly}><Download size={15} /> CSV</button>
          </>} pad={false}>
            <div className="table-wrap">
              <table className="table table-compact table-report">
                <thead><tr><th>Article</th>{cols.map(([k, l]) => <th key={k} className="num">{l}</th>)}</tr></thead>
                <tbody>
                  {monthly.map((r) => (
                    <tr key={r.product.id}>
                      <td><strong>{r.product.name}</strong></td>
                      {cols.map(([k]) => <td key={k} className={`num ${k === "close" || k === "open" ? "strong" : ""} ${k === "adj" && r.adj ? (r.adj < 0 ? "neg" : "pos") : ""}`}>{r[k] ? fmtNum(Math.round(r[k] * 100) / 100) : "·"}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {!depot && <p className="footnote">Tous dépôts confondus, les transferts s'annulent dans le stock total ; choisissez un dépôt pour voir ses transferts entrants et sortants.</p>}
        </>
      )}

      {tab === "etat" && (
        <Card title={`État du stock au ${fmtDate(todayISO())}`} actions={<button className="btn btn-ghost btn-sm no-print" onClick={exportState}><Download size={15} /> CSV</button>} pad={false}>
          <div className="table-wrap">
            <table className="table table-compact table-report">
              <thead><tr><th>Article</th>{state.depots.map((d) => <th key={d.id} className="num">{d.name}</th>)}<th className="num">Total</th><th className="num">Conso./j</th><th className="num">Sécurité</th><th className="num">Couverture</th><th>Statut</th></tr></thead>
              <tbody>
                {["PF", "MP"].map((k) => (
                  <FragmentRows key={k} label={k === "PF" ? "Produits finis" : "Matières premières"} span={state.depots.length + 6}>
                    {overview.filter((o) => o.product.kind === k).map((o) => (
                      <tr key={o.product.id}>
                        <td><strong>{o.product.name}</strong></td>
                        {state.depots.map((d) => <td key={d.id} className="num">{fmtNum(Math.round(o.byDepot[d.id] || 0))}</td>)}
                        <td className="num strong">{fmtNum(Math.round(o.qty))}</td>
                        <td className="num">{fmtNum(Math.round(o.avgDaily))}</td>
                        <td className="num">{fmtNum(o.safety)}</td>
                        <td className="num">{o.coverage != null ? `${fmtNum(Math.round(o.coverage * 10) / 10)} j` : "—"}</td>
                        <td><StatusBadge status={o.status} short /></td>
                      </tr>
                    ))}
                  </FragmentRows>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === "ecarts" && (
        <Card title={`Écarts d'inventaire — ${monthLabel(month)}`} pad={false}>
          {invs.length === 0 ? <Empty title="Aucun inventaire validé ce mois-ci" /> : (
            <div className="table-wrap">
              <table className="table table-compact table-report">
                <thead><tr><th>Inventaire</th><th>Date</th><th>Dépôt</th><th>Article</th><th className="num">Théorique</th><th className="num">Compté</th><th className="num">Écart</th><th className="num">Écart %</th></tr></thead>
                <tbody>
                  {invs.flatMap((inv) => inv.lines.filter((l) => l.counted !== "" && l.counted != null && Number(l.counted) !== l.theo).map((l) => {
                    const d = Number(l.counted) - l.theo;
                    return (
                      <tr key={inv.id + l.productId}>
                        <td className="mono">{inv.number}</td><td>{fmtDate(inv.date)}</td><td>{maps.depots[inv.depotId]?.name}</td>
                        <td>{maps.products[l.productId]?.name}</td>
                        <td className="num">{fmtNum(l.theo)}</td><td className="num">{fmtNum(l.counted)}</td>
                        <td className={`num ${d < 0 ? "neg" : "pos"}`}>{d > 0 ? "+" : "−"}{fmtNum(Math.abs(d))}</td>
                        <td className="num">{l.theo ? `${fmtNum(Math.round((d / l.theo) * 10000) / 100)} %` : "—"}</td>
                      </tr>
                    );
                  }))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "incidents" && (
        <Card title={`Casse et pertes — ${monthLabel(month)}`} pad={false}>
          {incidents.length === 0 ? <Empty title="Aucun incident ce mois-ci" /> : (
            <div className="table-wrap">
              <table className="table table-compact table-report">
                <thead><tr><th>Date</th><th>Constat</th><th>Type</th><th>Article</th><th>Dépôt</th><th>Client</th><th className="num">Quantité</th><th>Suite</th></tr></thead>
                <tbody>
                  {incidents.map((m) => (
                    <tr key={m.id}>
                      <td>{fmtDate(m.date)}</td><td className="mono">{m.docRef}</td><td>{MOVEMENT_TYPES[m.type].label}</td>
                      <td>{maps.products[m.productId]?.name}</td><td>{maps.depots[m.depotId]?.name}</td><td>{m.partner || "—"}</td>
                      <td className="num">{fmtNum(m.qty)}</td><td>{INCIDENT_OUTCOMES[m.outcome] || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function FragmentRows({ label, span, children }) {
  return (
    <>
      <tr className="row-group"><td colSpan={span}>{label}</td></tr>
      {children}
    </>
  );
}
