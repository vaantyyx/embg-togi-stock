import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { AlertOctagon, CalendarClock, ArrowLeftRight, Boxes, ChevronRight, ClipboardCheck } from "lucide-react";
import { useStore } from "../store/StoreContext";
import { useQuick } from "../components/AppShell";
import { PageHeader, Card, StatTile, StatusBadge, Badge, Qty, Empty } from "../components/ui";
import { FlowChart } from "../components/FlowChart";
import { MOVEMENT_TYPES } from "../data/catalog";
import { dailyFlows, expiryState, fmtDate, fmtNum, litersOf, STATUS, sumStock, todayISO } from "../lib/stock";

export default function Dashboard() {
  const { state, stock, overview, maps, user } = useStore();
  const { openMovement } = useQuick();
  const nav = useNavigate();
  const today = todayISO();

  const data = useMemo(() => {
    const alerts = overview.filter((o) => STATUS[o.status].rank <= 2).sort((a, b) => STATUS[a.status].rank - STATUS[b.status].rank || (a.coverage ?? 0) - (b.coverage ?? 0));
    const lotsAtRisk = state.lots
      .map((l) => ({ lot: l, exp: expiryState(l), qty: sumStock(stock, { productId: l.productId, lotId: l.id }) }))
      .filter((x) => x.qty > 0 && x.exp.days != null && x.exp.days <= 90)
      .sort((a, b) => a.exp.days - b.exp.days);
    const todayMv = state.movements.filter((m) => m.date === today && m.status !== "annule");
    const recent = [...state.movements].filter((m) => m.status !== "annule").sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)).slice(0, 8);
    const pfLiters = overview.filter((o) => o.product.kind === "PF").reduce((a, o) => a + o.qty * litersOf(o.product), 0);
    const byDepot = state.depots.map((d) => ({
      depot: d,
      pf: overview.filter((o) => o.product.kind === "PF").reduce((a, o) => a + (o.byDepot[d.id] || 0) * litersOf(o.product), 0),
      refs: overview.filter((o) => (o.byDepot[d.id] || 0) > 0).length,
    }));
    const inventoryToday = state.inventories.some((i) => i.date === today);
    return { alerts, lotsAtRisk, todayMv, recent, pfLiters, byDepot, inventoryToday, flows: dailyFlows(state.movements, maps.products, 30) };
  }, [state, stock, overview, maps, today]);

  const critical = data.alerts.filter((a) => a.status !== "bas").length;

  return (
    <div className="page">
      <PageHeader title="Tableau de bord" subtitle={`Bonjour ${user.name} — vue d'ensemble des produits finis et matières premières, tous dépôts.`} />

      <div className="stats-grid">
        <StatTile label="Articles sous le seuil" value={critical} hint={`${data.alerts.length - critical} en stock bas`} tone={critical ? "critical" : "good"} icon={AlertOctagon} onClick={() => nav("/alertes")} />
        <StatTile label="Lots à moins de 30 j" value={data.lotsAtRisk.filter((x) => x.exp.days <= 30).length} hint={`${data.lotsAtRisk.length} sous 90 jours`} tone={data.lotsAtRisk.some((x) => x.exp.days <= 30) ? "warning" : undefined} icon={CalendarClock} onClick={() => nav("/lots")} />
        <StatTile label="Mouvements aujourd'hui" value={data.todayMv.length} hint={`${new Set(data.todayMv.map((m) => m.docRef)).size} document(s)`} icon={ArrowLeftRight} onClick={() => nav("/mouvements")} />
        <StatTile label="Produits finis en stock" value={`${fmtNum(Math.round(data.pfLiters / 1000))} m³`} hint={`${fmtNum(Math.round(data.pfLiters))} litres`} icon={Boxes} onClick={() => nav("/stock")} />
      </div>

      {!data.inventoryToday && (
        <button type="button" className="banner" onClick={() => nav("/inventaires?nouveau=journalier")}>
          <ClipboardCheck size={20} />
          <span><strong>Inventaire journalier</strong> — aucun comptage enregistré aujourd'hui.</span>
          <ChevronRight size={18} />
        </button>
      )}

      <div className="dash-grid">
        <Card title="Production et sorties de produits finis — 30 derniers jours" className="span-2">
          <FlowChart data={data.flows} unit="L" labels={["Production", "Sorties"]} />
        </Card>

        <Card title="Alertes de stock" actions={<button className="btn-text" onClick={() => nav("/alertes")}>Tout voir</button>} pad={false}>
          {data.alerts.length === 0 ? (
            <Empty title="Aucune alerte" text="Tous les articles sont au-dessus de leur stock de sécurité." />
          ) : (
            <ul className="list">
              {data.alerts.slice(0, 6).map((o) => (
                <li key={o.product.id} className="list-item" onClick={() => nav(`/stock?article=${o.product.id}`)}>
                  <div className="list-main">
                    <strong>{o.product.name}</strong>
                    <span className="muted">Sécurité : {fmtNum(o.safety)} · couverture {o.coverage != null ? `${fmtNum(Math.round(o.coverage * 10) / 10)} j` : "—"}</span>
                  </div>
                  <div className="list-side">
                    <Qty qty={o.qty} product={o.product} />
                    <StatusBadge status={o.status} short />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Stock par dépôt">
          <ul className="depot-list">
            {data.byDepot.map((d) => (
              <li key={d.depot.id}>
                <div>
                  <strong>{d.depot.name}</strong>
                  <span className="muted">{d.depot.place}</span>
                </div>
                <div className="depot-figs">
                  <span><b>{fmtNum(Math.round(d.pf / 1000))}</b> m³ PF</span>
                  <span><b>{d.refs}</b> réf.</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Péremptions proches" actions={<button className="btn-text" onClick={() => nav("/lots")}>Lots</button>} pad={false}>
          {data.lotsAtRisk.length === 0 ? (
            <Empty title="Rien à signaler" text="Aucun lot en stock n'expire dans les 90 jours." />
          ) : (
            <ul className="list">
              {data.lotsAtRisk.slice(0, 5).map(({ lot, exp, qty }) => (
                <li key={lot.id} className="list-item">
                  <div className="list-main">
                    <strong>{maps.products[lot.productId]?.name}</strong>
                    <span className="muted mono">{lot.number} · exp. {fmtDate(lot.expDate)}</span>
                  </div>
                  <div className="list-side">
                    <Qty qty={qty} product={maps.products[lot.productId]} />
                    <Badge tone={exp.tone}>{exp.label}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Derniers mouvements" actions={<button className="btn-text" onClick={() => nav("/mouvements")}>Historique</button>} pad={false}>
          {data.recent.length === 0 ? (
            <Empty title="Aucun mouvement" action={<button className="btn btn-primary btn-sm" onClick={() => openMovement({})}>Saisir un mouvement</button>} />
          ) : (
            <ul className="list">
              {data.recent.map((m) => {
                const t = MOVEMENT_TYPES[m.type];
                const sign = m.type === "transfert" ? "⇄" : m.type === "ajustement" ? (m.qty >= 0 ? "+" : "−") : t.dir > 0 ? "+" : "−";
                return (
                  <li key={m.id} className="list-item">
                    <span className={`mv-dot mv-${m.type === "transfert" || m.type === "ajustement" ? "neutral" : t.dir > 0 ? "in" : "out"}`}>{sign}</span>
                    <div className="list-main">
                      <strong>{maps.products[m.productId]?.name}</strong>
                      <span className="muted">{t.label} · {m.docRef} · {fmtDate(m.date)}</span>
                    </div>
                    <div className="list-side"><span className="num">{fmtNum(Math.abs(m.qty))}</span></div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
