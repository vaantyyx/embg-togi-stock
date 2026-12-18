import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { ShoppingCart, Factory } from "lucide-react";
import { useStore } from "../store/StoreContext";
import { useQuick } from "../components/AppShell";
import { PageHeader, Card, StatusBadge, Badge, Empty, Qty } from "../components/ui";
import { INCIDENT_OUTCOMES, MOVEMENT_TYPES } from "../data/catalog";
import { breakdown, expiryState, fmtDate, fmtNum, STATUS, sumStock } from "../lib/stock";

export default function Alerts() {
  const { state, stock, overview, maps } = useStore();
  const { openMovement } = useQuick();
  const nav = useNavigate();

  const stockAlerts = useMemo(
    () =>
      overview
        .filter((o) => STATUS[o.status].rank <= 2)
        .map((o) => {
          // Quantité suggérée : remonter à 2 × stock de sécurité, arrondi au colis.
          const need = Math.max(0, o.safety * 2 - o.qty);
          const pack = o.product.unitsPerPack || 1;
          return { ...o, suggest: Math.ceil(need / pack) * pack };
        })
        .sort((a, b) => STATUS[a.status].rank - STATUS[b.status].rank || (a.coverage ?? 0) - (b.coverage ?? 0)),
    [overview]
  );

  const expiry = useMemo(
    () =>
      state.lots
        .map((l) => ({ lot: l, exp: expiryState(l), qty: sumStock(stock, { productId: l.productId, lotId: l.id }) }))
        .filter((x) => x.qty > 1e-9 && x.exp.days != null && x.exp.days <= 90)
        .sort((a, b) => a.exp.days - b.exp.days),
    [state.lots, stock]
  );

  const incidents = useMemo(() => {
    const map = new Map();
    for (const m of state.movements) {
      if (m.status === "annule" || m.outcome !== "constat") continue;
      const k = m.docRef;
      const x = map.get(k) || { doc: k, date: m.date, type: m.type, partner: m.partner, note: m.note, lines: [] };
      x.lines.push(m);
      map.set(k, x);
    }
    return [...map.values()];
  }, [state.movements]);

  const total = stockAlerts.length + expiry.filter((x) => x.exp.days <= 30).length + incidents.length;

  return (
    <div className="page">
      <PageHeader title="Alertes" subtitle={total ? `${total} point(s) demandent votre attention.` : "Aucune alerte active."} />

      <Card title={`Stock bas — basé sur le stock de sécurité (${stockAlerts.length})`} pad={false}>
        {stockAlerts.length === 0 ? <Empty title="Aucune alerte de stock" /> : (
          <div className="table-wrap">
            <table className="table table-responsive">
              <thead><tr><th>Article</th><th className="num">Stock</th><th className="num">Sécurité</th><th className="num hide-sm">Couverture</th><th className="num">À commander / produire</th><th>Statut</th><th /></tr></thead>
              <tbody>
                {stockAlerts.map((o) => (
                  <tr key={o.product.id}>
                    <td data-label="Article" className="is-link" onClick={() => nav(`/stock?article=${o.product.id}`)}><strong>{o.product.name}</strong><span className="cell-sub">{o.product.kind} · {o.product.family}</span></td>
                    <td data-label="Stock" className="num"><Qty qty={Math.round(o.qty)} product={o.product} /></td>
                    <td data-label="Sécurité" className="num">{fmtNum(o.safety)}</td>
                    <td data-label="Couverture" className="num hide-sm">{o.coverage != null ? `${fmtNum(Math.round(o.coverage * 10) / 10)} j` : "—"}</td>
                    <td data-label="Suggestion" className="num"><strong>{fmtNum(o.suggest)}</strong><span className="cell-sub">{breakdown(o.suggest, o.product)}</span></td>
                    <td data-label="Statut"><StatusBadge status={o.status} short /></td>
                    <td className="cell-action">
                      <button className="btn btn-ghost btn-sm" onClick={() => openMovement({ productId: o.product.id, type: o.product.kind === "MP" ? "entree_achat" : "entree_production" })}>
                        {o.product.kind === "MP" ? <><ShoppingCart size={15} /> Réception</> : <><Factory size={15} /> Production</>}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="two-col">
        <Card title={`Péremption sous 90 jours (${expiry.length})`} pad={false}>
          {expiry.length === 0 ? <Empty title="Aucun lot concerné" /> : (
            <ul className="list">
              {expiry.map(({ lot, exp, qty }) => (
                <li key={lot.id} className="list-item" onClick={() => nav("/lots")}>
                  <div className="list-main">
                    <strong>{maps.products[lot.productId]?.name}</strong>
                    <span className="muted mono">{lot.number} · exp. {fmtDate(lot.expDate)}</span>
                  </div>
                  <div className="list-side">
                    <span className="num">{fmtNum(Math.round(qty))}</span>
                    <Badge tone={exp.tone}>{exp.days < 0 ? "Expiré" : `${exp.days} j`}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={`Casse et pertes : constats ouverts (${incidents.length})`} pad={false}>
          {incidents.length === 0 ? <Empty title="Aucun constat en attente" text="Les suites (remboursement, échange) sont toutes renseignées." /> : (
            <ul className="list">
              {incidents.map((i) => (
                <li key={i.doc} className="list-item" onClick={() => nav("/mouvements")}>
                  <div className="list-main">
                    <strong>{MOVEMENT_TYPES[i.type].label} — {i.doc}</strong>
                    <span className="muted">{fmtDate(i.date)} · {i.partner || "sans client"} · {i.lines.map((l) => maps.products[l.productId]?.name).join(", ")}</span>
                  </div>
                  <div className="list-side"><Badge tone="warning">{INCIDENT_OUTCOMES.constat}</Badge></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
