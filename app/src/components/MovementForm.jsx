import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, CheckCircle2, ArrowDownToLine, ArrowUpFromLine, ArrowLeftRight } from "lucide-react";
import { Modal, FormField, Segmented, Select } from "./ui";
import { useStore } from "../store/StoreContext";
import { INCIDENT_OUTCOMES, MOVEMENT_TYPES } from "../data/catalog";
import {
  addMonths, allocateFEFO, availableLevels, availableLots, fmtDate, fmtNum, fmtQty, levelLabel, todayISO, unitFactor,
} from "../lib/stock";

const GROUPS = {
  entree: ["entree_production", "entree_achat"],
  sortie: ["sortie_livraison", "sortie_vente", "sortie_casse", "sortie_perte", "consommation"],
  transfert: ["transfert"],
};
const DOC_PREFIX = {
  entree_production: "FR", entree_achat: "FR", sortie_livraison: "BC", sortie_vente: "FA",
  sortie_casse: "CO", sortie_perte: "CO", consommation: "BCO", transfert: "FT",
};
const DEFAULT_DEPOT = {
  entree_production: "dep-usine", entree_achat: "dep-mp", consommation: "dep-mp",
  sortie_vente: "dep-com", sortie_livraison: "dep-usine", transfert: "dep-usine",
};
const groupOf = (type) => Object.keys(GROUPS).find((g) => GROUPS[g].includes(type)) || "entree";

let lineKey = 0;
const newLine = (productId = "") => ({ key: ++lineKey, productId, amount: "", level: "pack", lotMode: "auto", lotId: "", lotNumber: "", prodDate: "", expDate: "" });

function lotCode(p) {
  return p.id.split("-").slice(1).join("").toUpperCase().slice(0, 8);
}

export function MovementForm({ open, onClose, preset }) {
  const { state, stock, maps, addMovements } = useStore();
  const [type, setType] = useState("entree_production");
  const [form, setForm] = useState({});
  const [lines, setLines] = useState([newLine()]);
  const [errors, setErrors] = useState({});
  const [done, setDone] = useState(null);

  const reset = (t = preset?.type || "entree_production", productId = preset?.productId || "") => {
    setType(t);
    const dep = state.depots.find((d) => d.id === (preset?.depotId || DEFAULT_DEPOT[t])) ? preset?.depotId || DEFAULT_DEPOT[t] : state.depots[0]?.id;
    setForm({
      date: todayISO(), depotId: dep, toDepotId: state.depots.find((d) => d.id !== dep && d.id === "dep-com")?.id || state.depots.find((d) => d.id !== dep)?.id || "",
      docRef: "", invoiceRef: "", partner: "", outcome: "constat", note: "",
    });
    setLines([newLine(productId)]);
    setErrors({});
    setDone(null);
  };

  useEffect(() => {
    if (open) {
      let t = preset?.type;
      if (!t && preset?.productId) t = maps.products[preset.productId]?.kind === "MP" ? "entree_achat" : "entree_production";
      reset(t || "entree_production", preset?.productId || "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const meta = MOVEMENT_TYPES[type];
  const isEntry = meta.dir === 1;
  const group = groupOf(type);
  const products = useMemo(
    () => state.products.filter((p) => p.active && (meta.kind === "*" || p.kind === meta.kind)),
    [state.products, meta.kind]
  );

  const switchType = (t) => {
    const dep = DEFAULT_DEPOT[t] && maps.depots[DEFAULT_DEPOT[t]] ? DEFAULT_DEPOT[t] : form.depotId;
    setType(t);
    setForm((f) => ({ ...f, depotId: dep, toDepotId: f.toDepotId === dep ? state.depots.find((d) => d.id !== dep)?.id : f.toDepotId }));
    const kind = MOVEMENT_TYPES[t].kind;
    setLines((ls) => ls.map((l) => (kind !== "*" && maps.products[l.productId]?.kind !== kind ? { ...newLine(), key: l.key } : l)));
    setErrors({});
  };

  const setLine = (key, patch) =>
    setLines((ls) =>
      ls.map((l) => {
        if (l.key !== key) return l;
        const n = { ...l, ...patch };
        if (patch.productId !== undefined) {
          const p = maps.products[patch.productId];
          n.lotId = "";
          n.lotMode = "auto";
          n.level = p && p.unitsPerPack > 1 ? "pack" : "unit";
          if (p && isEntry) {
            n.prodDate = form.date;
            n.lotNumber = p.kind === "PF" ? `L${form.date.slice(2).replaceAll("-", "")}-${lotCode(p)}` : "";
            n.expDate = p.shelfMonths ? addMonths(form.date, p.shelfMonths) : "";
          }
        }
        if (patch.prodDate !== undefined) {
          const p = maps.products[n.productId];
          if (p?.shelfMonths && patch.prodDate) n.expDate = addMonths(patch.prodDate, p.shelfMonths);
        }
        return n;
      })
    );

  const lineQty = (l) => {
    const p = maps.products[l.productId];
    return p ? Math.round(Number(String(l.amount).replace(",", ".")) * unitFactor(p, l.level) * 1000) / 1000 : 0;
  };

  const validate = () => {
    const e = {};
    if (!form.date) e.date = "Date requise.";
    if (!form.depotId) e.depotId = "Dépôt requis.";
    if (type === "transfert" && (!form.toDepotId || form.toDepotId === form.depotId)) e.toDepotId = "Choisissez un dépôt de destination différent.";
    if (meta.incident && !form.note.trim()) e.note = "Décrivez le constat (cause, circonstances).";
    const used = {};
    lines.forEach((l) => {
      const p = maps.products[l.productId];
      if (!p) return (e[`p${l.key}`] = "Article requis.");
      const q = lineQty(l);
      if (!(q > 0)) e[`q${l.key}`] = "Quantité invalide.";
      if (isEntry) {
        if (p.kind === "PF") {
          if (!l.lotNumber.trim()) e[`lot${l.key}`] = "N° de lot requis.";
          if (!l.prodDate) e[`pd${l.key}`] = "Date de production requise.";
          if (!l.expDate) e[`ed${l.key}`] = "Date d'expiration requise.";
        }
        if (l.prodDate && l.expDate && l.expDate <= l.prodDate) e[`ed${l.key}`] = "Doit suivre la date de production.";
      } else {
        const k = `${p.id}|${l.lotMode === "lot" ? l.lotId : "*"}`;
        used[k] = (used[k] || 0) + q;
        const avail = l.lotMode === "lot"
          ? availableLots(stock, state.lots, p.id, form.depotId).find((a) => a.lotId === (l.lotId || null))?.qty || 0
          : availableLots(stock, state.lots, p.id, form.depotId).reduce((a, b) => a + b.qty, 0);
        if (l.lotMode === "lot" && !l.lotId) e[`lot${l.key}`] = "Choisissez un lot.";
        else if (used[k] > avail + 1e-9) e[`q${l.key}`] = `Stock disponible insuffisant (${fmtQty(avail, p)}).`;
      }
    });
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = (ev) => {
    ev.preventDefault();
    if (!validate()) return;
    const newLots = [];
    const out = [];
    const base = {
      type, date: form.date, depotId: form.depotId, docRef: form.docRef, partner: form.partner.trim(), note: form.note.trim(),
      service: meta.service || (type === "consommation" ? "Production" : type === "transfert" ? "Magasin" : meta.incident ? "Magasin" : "Commercial"),
      ...(type === "transfert" ? { toDepotId: form.toDepotId } : {}),
      ...(type === "entree_achat" && form.invoiceRef ? { invoiceRef: form.invoiceRef.trim() } : {}),
      ...(meta.incident ? { outcome: form.outcome } : {}),
    };
    for (const l of lines) {
      const p = maps.products[l.productId];
      const qty = lineQty(l);
      if (isEntry) {
        let lotId = null;
        if (l.lotNumber.trim()) {
          const existing = state.lots.find((x) => x.productId === p.id && x.number === l.lotNumber.trim()) || newLots.find((x) => x.productId === p.id && x.number === l.lotNumber.trim());
          if (existing) lotId = existing.id;
          else {
            const lot = { id: `lot-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, productId: p.id, number: l.lotNumber.trim(), prodDate: l.prodDate || null, expDate: l.expDate || null };
            newLots.push(lot);
            lotId = lot.id;
          }
        }
        out.push({ ...base, productId: p.id, lotId, qty });
      } else if (l.lotMode === "lot") {
        out.push({ ...base, productId: p.id, lotId: l.lotId || null, qty });
      } else {
        for (const a of allocateFEFO(stock, state.lots, p.id, form.depotId, qty).lines) out.push({ ...base, productId: p.id, lotId: a.lotId, qty: a.qty });
      }
    }
    const created = addMovements(out, { newLots, docPrefix: DOC_PREFIX[type] });
    setDone({ count: out.length, doc: created?.[0]?.docRef });
  };

  const typeOptions = GROUPS[group].map((t) => ({ value: t, label: MOVEMENT_TYPES[t].label }));

  const footer = done ? (
    <>
      <button type="button" className="btn btn-ghost" onClick={onClose}>Fermer</button>
      <button type="button" className="btn btn-primary" onClick={() => reset(type)}><Plus size={17} /> Saisir un autre</button>
    </>
  ) : (
    <>
      <button type="button" className="btn btn-ghost" onClick={onClose}>Annuler</button>
      <button type="submit" form="movement-form" className="btn btn-primary">Enregistrer</button>
    </>
  );

  return (
    <Modal open={open} onClose={onClose} title="Nouveau mouvement" subtitle={meta.doc ? `Document : ${meta.doc}` : undefined} footer={footer} size="lg">
      {done ? (
        <div className="done">
          <CheckCircle2 size={40} />
          <h3>Mouvement enregistré</h3>
          <p>{done.count} ligne(s) — document <strong>{done.doc}</strong>. Le stock est mis à jour.</p>
        </div>
      ) : (
        <form id="movement-form" onSubmit={submit} noValidate className="mform">
          <Segmented
            value={group}
            onChange={(g) => switchType(GROUPS[g][0])}
            options={[
              { value: "entree", label: <><ArrowDownToLine size={15} /> Entrée</> },
              { value: "sortie", label: <><ArrowUpFromLine size={15} /> Sortie</> },
              { value: "transfert", label: <><ArrowLeftRight size={15} /> Transfert</> },
            ]}
          />

          <div className="form-grid-3">
            {typeOptions.length > 1 && (
              <FormField label="Type">
                <Select value={type} onChange={switchType}>
                  {typeOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </FormField>
            )}
            <FormField label="Date" error={errors.date}>
              <input type="date" className="input" value={form.date || ""} max={todayISO()} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </FormField>
            <FormField label={type === "transfert" ? "Dépôt de départ" : isEntry ? "Dépôt de réception" : "Dépôt"} error={errors.depotId}>
              <Select value={form.depotId || ""} onChange={(v) => setForm({ ...form, depotId: v })}>
                {state.depots.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </FormField>
            {type === "transfert" && (
              <FormField label="Dépôt d'arrivée" error={errors.toDepotId}>
                <Select value={form.toDepotId || ""} onChange={(v) => setForm({ ...form, toDepotId: v })}>
                  {state.depots.filter((d) => d.id !== form.depotId).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </FormField>
            )}
            <FormField label={`N° ${meta.doc?.toLowerCase() || "document"}`} hint="Laisser vide pour numéroter automatiquement.">
              <input className="input" value={form.docRef || ""} onChange={(e) => setForm({ ...form, docRef: e.target.value })} placeholder={`${DOC_PREFIX[type]}-…`} />
            </FormField>
            {type === "entree_achat" && (
              <FormField label="N° facture fournisseur">
                <input className="input" value={form.invoiceRef || ""} onChange={(e) => setForm({ ...form, invoiceRef: e.target.value })} />
              </FormField>
            )}
            {["entree_achat", "sortie_livraison", "sortie_vente", "sortie_casse"].includes(type) && (
              <FormField label={type === "entree_achat" ? "Fournisseur" : "Client"}>
                <input className="input" value={form.partner || ""} onChange={(e) => setForm({ ...form, partner: e.target.value })} />
              </FormField>
            )}
            {meta.incident && (
              <FormField label="Suite donnée">
                <Select value={form.outcome} onChange={(v) => setForm({ ...form, outcome: v })}>
                  {Object.entries(INCIDENT_OUTCOMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </FormField>
            )}
          </div>

          <div className="mlines">
            <div className="mlines-head">
              <h3>Articles</h3>
              <span>{isEntry ? "Saisir le lot, la date de production et d'expiration." : "Par défaut, les lots qui expirent le plus tôt sortent en premier (FEFO)."}</span>
            </div>
            {lines.map((l, idx) => {
              const p = maps.products[l.productId];
              const lotsAvail = p && !isEntry ? availableLots(stock, state.lots, p.id, form.depotId) : [];
              const totalAvail = lotsAvail.reduce((a, b) => a + b.qty, 0);
              const q = lineQty(l);
              return (
                <div className="mline" key={l.key}>
                  <div className="mline-num">{idx + 1}</div>
                  <div className="mline-body">
                    <div className="mline-row">
                      <FormField label="Article" error={errors[`p${l.key}`]} className="grow">
                        <Select value={l.productId} onChange={(v) => setLine(l.key, { productId: v })}>
                          <option value="">— Choisir —</option>
                          {["PF", "MP"].map((k) => {
                            const list = products.filter((x) => x.kind === k);
                            return list.length ? (
                              <optgroup key={k} label={k === "PF" ? "Produits finis" : "Matières premières"}>
                                {list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                              </optgroup>
                            ) : null;
                          })}
                        </Select>
                      </FormField>
                      <FormField label="Quantité" error={errors[`q${l.key}`]} hint={p && q > 0 && l.level !== "unit" ? `= ${fmtQty(q, p)}` : !isEntry && p ? `Disponible : ${fmtQty(totalAvail, p)}` : undefined}>
                        <div className="input-group">
                          <input className="input" inputMode="decimal" value={l.amount} onChange={(e) => setLine(l.key, { amount: e.target.value })} placeholder="0" />
                          {p && (
                            <select className="input input-addon" value={l.level} onChange={(e) => setLine(l.key, { level: e.target.value })} aria-label="Unité">
                              {availableLevels(p).map((lv) => <option key={lv.value} value={lv.value}>{levelLabel(p, lv.value, true)}</option>)}
                            </select>
                          )}
                        </div>
                      </FormField>
                    </div>

                    {p && isEntry && (
                      <div className="mline-row">
                        <FormField label={p.kind === "PF" ? "N° de lot" : "N° de lot fournisseur (facultatif)"} error={errors[`lot${l.key}`]}>
                          <input className="input" value={l.lotNumber} onChange={(e) => setLine(l.key, { lotNumber: e.target.value })} />
                        </FormField>
                        <FormField label="Date de production" error={errors[`pd${l.key}`]}>
                          <input type="date" className="input" value={l.prodDate || ""} onChange={(e) => setLine(l.key, { prodDate: e.target.value })} />
                        </FormField>
                        <FormField label="Date d'expiration" error={errors[`ed${l.key}`]}>
                          <input type="date" className="input" value={l.expDate || ""} onChange={(e) => setLine(l.key, { expDate: e.target.value })} />
                        </FormField>
                      </div>
                    )}

                    {p && !isEntry && (
                      <div className="mline-row">
                        <FormField label="Lot" error={errors[`lot${l.key}`]} className="grow">
                          <Select
                            value={l.lotMode === "auto" ? "__auto" : l.lotId || "__none"}
                            onChange={(v) => setLine(l.key, v === "__auto" ? { lotMode: "auto", lotId: "" } : { lotMode: "lot", lotId: v === "__none" ? "" : v })}
                          >
                            <option value="__auto">Automatique (FEFO)</option>
                            {lotsAvail.map((a) => (
                              <option key={a.lotId || "none"} value={a.lotId || "__none"}>
                                {a.lot ? `${a.lot.number} — exp. ${fmtDate(a.lot.expDate)}` : "Sans lot"} — {fmtNum(a.qty)} {p.unit}s
                              </option>
                            ))}
                          </Select>
                        </FormField>
                      </div>
                    )}
                  </div>
                  {lines.length > 1 && (
                    <button type="button" className="icon-btn mline-del" onClick={() => setLines(lines.filter((x) => x.key !== l.key))} aria-label="Retirer la ligne">
                      <Trash2 size={17} />
                    </button>
                  )}
                </div>
              );
            })}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLines([...lines, newLine()])}>
              <Plus size={16} /> Ajouter un article
            </button>
          </div>

          <FormField label={meta.incident ? "Constat" : "Observation"} error={errors.note}>
            <textarea className="input" rows={2} value={form.note || ""} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder={meta.incident ? "Cause, circonstances, personnes présentes…" : "Facultatif"} />
          </FormField>
        </form>
      )}
    </Modal>
  );
}
