import { useMemo, useState } from "react";
import { fmtDate, fmtNum } from "../lib/stock";

/**
 * Barres groupées : entrées vs sorties par jour.
 * data = [{ date, in, out }]. Palette : slots 1-2 validés (bleu / orange).
 */
export function FlowChart({ data, unit = "L", labels = ["Entrées", "Sorties"] }) {
  const [hover, setHover] = useState(null);
  const [table, setTable] = useState(false);
  const W = 720, H = 220, P = { l: 48, r: 8, t: 10, b: 26 };
  const max = useMemo(() => {
    const m = Math.max(1, ...data.map((d) => Math.max(d.in, d.out)));
    const pow = 10 ** Math.floor(Math.log10(m));
    return Math.ceil(m / pow) * pow;
  }, [data]);
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const gw = iw / Math.max(1, data.length);
  const bw = Math.max(2, Math.min(10, (gw - 6) / 2));
  const y = (v) => P.t + ih - (v / max) * ih;
  const ticks = [0, 0.5, 1].map((f) => f * max);
  const short = (v) => (v >= 1e6 ? `${fmtNum(v / 1e6)} M` : v >= 1e3 ? `${fmtNum(Math.round(v / 1e3))} k` : fmtNum(v));
  const bar = (x, v, cls) => {
    const h = Math.max(0, (v / max) * ih);
    if (h <= 0) return null;
    const r = Math.min(4, bw / 2, h);
    const top = P.t + ih - h;
    return <path className={cls} d={`M${x},${P.t + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${P.t + ih} Z`} />;
  };

  return (
    <div className="chart">
      <div className="chart-bar">
        <div className="chart-legend">
          <span><i className="lg lg-1" />{labels[0]}</span>
          <span><i className="lg lg-2" />{labels[1]}</span>
        </div>
        <button type="button" className="btn-text" onClick={() => setTable((t) => !t)}>{table ? "Voir le graphique" : "Voir le tableau"}</button>
      </div>
      {table ? (
        <div className="table-wrap chart-table">
          <table className="table">
            <thead><tr><th>Date</th><th className="num">{labels[0]} ({unit})</th><th className="num">{labels[1]} ({unit})</th></tr></thead>
            <tbody>{data.map((d) => <tr key={d.date}><td>{fmtDate(d.date)}</td><td className="num">{fmtNum(d.in)}</td><td className="num">{fmtNum(d.out)}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div className="chart-svg-wrap" onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label={`${labels[0]} et ${labels[1]} par jour`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} className={t === 0 ? "axis" : "grid"} />
                <text x={P.l - 8} y={y(t) + 4} className="tick" textAnchor="end">{short(t)}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const x0 = P.l + i * gw + (gw - bw * 2 - 2) / 2;
              return (
                <g key={d.date} className={hover != null && hover !== i ? "dim" : ""}>
                  {bar(x0, d.in, "s1")}
                  {bar(x0 + bw + 2, d.out, "s2")}
                  {(data.length - 1 - i) % Math.ceil(data.length / 8) === 0 && (
                    <text x={P.l + i * gw + gw / 2} y={H - 8} className="tick" textAnchor="middle">{fmtDate(d.date).slice(0, 5)}</text>
                  )}
                  <rect x={P.l + i * gw} y={P.t} width={gw} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
                </g>
              );
            })}
          </svg>
          {hover != null && data[hover] && (
            <div className="chart-tip" style={{ left: `${((P.l + hover * gw + gw / 2) / W) * 100}%` }}>
              <strong>{fmtDate(data[hover].date)}</strong>
              <span><i className="lg lg-1" />{labels[0]} : {fmtNum(data[hover].in)} {unit}</span>
              <span><i className="lg lg-2" />{labels[1]} : {fmtNum(data[hover].out)} {unit}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
