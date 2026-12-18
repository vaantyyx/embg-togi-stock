import { useMemo } from "react";
import { ArrowRight } from "lucide-react";
import { useStore } from "../store/StoreContext";
import { Card } from "../components/ui";
import Movements from "./Movements";
import { addDays, fmtNum, litersOf, todayISO } from "../lib/stock";

export default function Transfers() {
  const { state, maps } = useStore();
  const flows = useMemo(() => {
    const from = addDays(todayISO(), -30);
    const map = new Map();
    for (const m of state.movements) {
      if (m.type !== "transfert" || m.status === "annule" || m.date <= from) continue;
      const k = `${m.depotId}>${m.toDepotId}`;
      const p = maps.products[m.productId];
      const f = map.get(k) || { from: m.depotId, to: m.toDepotId, docs: new Set(), liters: 0, mpLines: 0 };
      f.docs.add(m.docRef);
      if (p?.kind === "PF") f.liters += m.qty * litersOf(p);
      else f.mpLines += 1;
      map.set(k, f);
    }
    return [...map.values()];
  }, [state.movements, maps]);

  return (
    <Movements
      only="transfert"
      title="Transferts inter-dépôts"
      subtitle="Suivi des fiches de transfert entre les dépôts."
      top={
        <Card title="Flux des 30 derniers jours">
          {flows.length === 0 ? <p className="muted">Aucun transfert sur la période.</p> : (
            <ul className="flow-list">
              {flows.map((f) => (
                <li key={f.from + f.to}>
                  <span className="flow-depot">{maps.depots[f.from]?.name}</span>
                  <ArrowRight size={18} className="flow-arrow" />
                  <span className="flow-depot">{maps.depots[f.to]?.name}</span>
                  <span className="flow-figs"><b>{f.docs.size}</b> fiche(s) · <b>{fmtNum(Math.round(f.liters / 1000))}</b> m³ de PF{f.mpLines ? ` · ${f.mpLines} ligne(s) MP` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      }
    />
  );
}
