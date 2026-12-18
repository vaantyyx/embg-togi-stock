import { useMemo, useState } from "react";
import { Download, Plus, Ban } from "lucide-react";
import { useStore } from "../store/StoreContext";
import { useQuick } from "../components/AppShell";
import { PageHeader, Card, SearchInput, Select, Modal, Badge, Empty, FormField } from "../components/ui";
import { INCIDENT_OUTCOMES, MOVEMENT_TYPES } from "../data/catalog";
import { addDays, downloadCSV, fmtDate, fmtNum, todayISO } from "../lib/stock";

export function signedQty(m) {
  const t = MOVEMENT_TYPES[m.type];
  return m.type === "ajustement" ? m.qty : m.type === "transfert" ? m.qty : t.dir * m.qty;
}

export default function Movements({ only, top, title = "Mouvements", subtitle = "Historique des entrées, sorties, transferts et ajustements." }) {
  const { state, maps } = useStore();
  const { openMovement } = useQuick();
  const [from, setFrom] = useState(addDays(todayISO(), -30));
  const [to, setTo] = useState(todayISO());
  const [type, setType] = useState(only || "");
  const [depot, setDepot] = useState("");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(100);
  const [selected, setSelected] = useState(null);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return state.movements
      .filter((m) => (!from || m.date >= from) && (!to || m.date <= to))
      .filter((m) => !type || (type === "incidents" ? MOVEMENT_TYPES[m.type].incident : type === "entrees" ? MOVEMENT_TYPES[m.type].dir === 1 : type === "sorties" ? MOVEMENT_TYPES[m.type].dir === -1 : m.type === type))
      .filter((m) => !depot || m.depotId === depot || m.toDepotId === depot)
      .filter((m) => !kind || maps.products[m.productId]?.kind === kind)
      .filter((m) => {
        if (!s) return true;
        const p = maps.products[m.productId];
        return [p?.name, m.docRef, m.partner, m.number, maps.lots[m.lotId]?.number, m.invoiceRef].some((v) => v && v.toLowerCase().includes(s));
      })
      .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  }, [state.movements, from, to, type, depot, kind, q, maps]);

  const exportCsv = () =>
    downloadCSV(`mouvements_${from}_${to}.csv`, [
      ["N°", "Date", "Type", "Document", "Article", "Lot", "Dépôt", "Dépôt arrivée", "Quantité", "Unité", "Client / fournisseur", "Suite", "Statut", "Saisi par", "Observation"],
      ...rows.map((m) => [
        m.number, fmtDate(m.date), MOVEMENT_TYPES[m.type].label, m.docRef, maps.products[m.productId]?.name, maps.lots[m.lotId]?.number || "",
        maps.depots[m.depotId]?.name, maps.depots[m.toDepotId]?.name || "", signedQty(m), maps.products[m.productId]?.unit, m.partner,
        m.outcome ? INCIDENT_OUTCOMES[m.outcome] : "", m.status === "annule" ? "Annulé" : "Validé", maps.users[m.userId]?.name || "", m.note,
      ]),
    ]);

  return (
    <div className="page">
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={<>
          <button className="btn btn-ghost" onClick={exportCsv}><Download size={17} /> Exporter</button>
          <button className="btn btn-primary" onClick={() => openMovement(only ? { type: only } : {})}><Plus size={17} /> Nouveau</button>
        </>}
      />
      {top}

      <div className="toolbar">
        <div className="toolbar-filters">
          <SearchInput value={q} onChange={setQ} placeholder="Article, document, client, lot…" />
          <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Du" />
          <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Au" />
          {!only && (
            <Select value={type} onChange={setType} aria-label="Type">
              <option value="">Tous les types</option>
              <option value="entrees">Toutes les entrées</option>
              <option value="sorties">Toutes les sorties</option>
              <option value="incidents">Casse et pertes</option>
              {Object.entries(MOVEMENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
          )}
          <Select value={depot} onChange={setDepot} aria-label="Dépôt">
            <option value="">Tous les dépôts</option>
            {state.depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <Select value={kind} onChange={setKind} aria-label="PF / MP">
            <option value="">PF et MP</option>
            <option value="PF">Produits finis</option>
            <option value="MP">Matières premières</option>
          </Select>
        </div>
      </div>

      <Card pad={false}>
        {rows.length === 0 ? <Empty title="Aucun mouvement" text="Aucun mouvement ne correspond aux filtres." /> : (
          <>
            <div className="table-wrap">
              <table className="table table-responsive">
                <thead>
                  <tr><th>Date</th><th>Type</th><th>Article</th><th className="hide-md">Lot</th><th>Dépôt</th><th className="hide-sm">Document</th><th className="num">Quantité</th></tr>
                </thead>
                <tbody>
                  {rows.slice(0, limit).map((m) => {
                    const t = MOVEMENT_TYPES[m.type];
                    const sq = signedQty(m);
                    return (
                      <tr key={m.id} className={`is-clickable ${m.status === "annule" ? "is-cancelled" : ""}`} onClick={() => setSelected(m)}>
                        <td data-label="Date">{fmtDate(m.date)}</td>
                        <td data-label="Type">
                          <span className={`type-pill tp-${m.type === "transfert" || m.type === "ajustement" ? "neutral" : t.dir > 0 ? "in" : "out"}`}>{t.label}</span>
                          {m.outcome === "constat" && m.status !== "annule" && <Badge tone="warning">Constat ouvert</Badge>}
                          {m.status === "annule" && <Badge tone="neutral" icon={false}>Annulé</Badge>}
                        </td>
                        <td data-label="Article"><strong>{maps.products[m.productId]?.name}</strong>{m.partner && <span className="cell-sub">{m.partner}</span>}</td>
                        <td data-label="Lot" className="hide-md mono">{maps.lots[m.lotId]?.number || "—"}</td>
                        <td data-label="Dépôt">{maps.depots[m.depotId]?.name}{m.toDepotId && <span className="cell-sub">→ {maps.depots[m.toDepotId]?.name}</span>}</td>
                        <td data-label="Document" className="hide-sm mono">{m.docRef}</td>
                        <td data-label="Quantité" className={`num ${m.type === "transfert" ? "" : sq < 0 ? "neg" : "pos"}`}>
                          {m.type === "transfert" ? "" : sq > 0 ? "+" : "−"}{fmtNum(Math.abs(m.qty))} <span className="qty-unit">{maps.products[m.productId]?.unit}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="table-foot">
              <span>{fmtNum(rows.length)} ligne(s)</span>
              {rows.length > limit && <button className="btn btn-ghost btn-sm" onClick={() => setLimit(limit + 200)}>Afficher plus</button>}
            </div>
          </>
        )}
      </Card>

      <MovementDetail movement={selected && state.movements.find((m) => m.id === selected.id)} onClose={() => setSelected(null)} />
    </div>
  );
}

function MovementDetail({ movement: m, onClose }) {
  const { maps, cancelMovement, setIncidentOutcome, state } = useStore();
  const [reason, setReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  if (!m) return <Modal open={false} onClose={onClose} title="" />;
  const t = MOVEMENT_TYPES[m.type];
  const p = maps.products[m.productId];
  const lot = maps.lots[m.lotId];
  const sameDoc = state.movements.filter((x) => x.docRef === m.docRef && x.id !== m.id && x.type === m.type);
  const close = () => { setCancelling(false); setReason(""); onClose(); };

  const rows = [
    ["N° mouvement", m.number],
    ["Type", t.label],
    ["Date", fmtDate(m.date)],
    ["Document", `${t.doc} ${m.docRef}`],
    m.invoiceRef && ["Facture fournisseur", m.invoiceRef],
    ["Article", p?.name],
    ["Quantité", `${fmtNum(Math.abs(m.qty))} ${p?.unit}(s)`],
    ["Lot", lot ? `${lot.number}${lot.prodDate ? ` · prod. ${fmtDate(lot.prodDate)}` : ""}${lot.expDate ? ` · exp. ${fmtDate(lot.expDate)}` : ""}` : "—"],
    ["Dépôt", maps.depots[m.depotId]?.name + (m.toDepotId ? ` → ${maps.depots[m.toDepotId]?.name}` : "")],
    m.partner && [m.type === "entree_achat" ? "Fournisseur" : "Client", m.partner],
    m.service && ["Service", m.service],
    m.note && [t.incident ? "Constat" : "Observation", m.note],
    ["Saisi par", `${maps.users[m.userId]?.name || "—"} · ${new Date(m.createdAt).toLocaleString("fr-FR")}`],
    m.status === "annule" && ["Annulation", `${m.cancelReason} — ${maps.users[m.cancelledBy]?.name || ""}`],
  ].filter(Boolean);

  return (
    <Modal open onClose={close} title={`${t.label} — ${m.docRef}`} subtitle={sameDoc.length ? `Ce document compte ${sameDoc.length + 1} lignes.` : undefined}
      footer={m.status !== "annule" && (cancelling ? (
        <>
          <button className="btn btn-ghost" onClick={() => setCancelling(false)}>Retour</button>
          <button className="btn btn-danger" disabled={!reason.trim()} onClick={() => { cancelMovement(m.id, reason.trim()); close(); }}><Ban size={16} /> Confirmer l'annulation</button>
        </>
      ) : (
        <>
          <button className="btn btn-ghost" onClick={() => setCancelling(true)}><Ban size={16} /> Annuler ce mouvement</button>
          <button className="btn btn-primary" onClick={close}>Fermer</button>
        </>
      ))}>
      <dl className="kv">
        {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      {t.incident && m.status !== "annule" && (
        <FormField label="Suite donnée au constat" className="mt">
          <Select value={m.outcome || "constat"} onChange={(v) => setIncidentOutcome(m.id, v)}>
            {Object.entries(INCIDENT_OUTCOMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </FormField>
      )}
      {cancelling && (
        <FormField label="Motif de l'annulation" hint="Le mouvement reste visible dans l'historique, barré. Le stock est recalculé." className="mt">
          <textarea className="input" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        </FormField>
      )}
    </Modal>
  );
}
