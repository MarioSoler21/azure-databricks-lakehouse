// Hand-made SVG charts: no chart library, every mark is ours.
import { useEffect, useId, useRef, useState } from "react";
import { compact, count, money, moneyShort, pct, shortDate, signedPct, longDate } from "./format.js";
import { WEEKDAYS } from "./report.js";

// Categorical slots, validated for dark surfaces and colour-vision deficiency. Colour follows the entity id.
export const SERIES = ["#0aa5c4", "#8b5cf6", "#ec4899", "#d98a06", "#10b981"];
export const STATUS = { High: "#f87171", Medium: "#fbbf24", Low: "#64748b" };
export const SHAPES = { High: "M6 1 11.5 11H.5z", Medium: "M6 .5 11.5 6 6 11.5.5 6z", Low: "M6 1.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z" };

export function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function niceTicks(max, n = 4) {
  if (max <= 0) return [0];
  const rough = max / n;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough);
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

function Tip({ tip }) {
  if (!tip) return null;
  return (
    <div className="tip" style={{ left: tip.x, top: tip.y }} role="presentation">
      {tip.title && <strong>{tip.title}</strong>}
      {tip.rows.map(([label, value, color]) => (
        <span key={label}>
          {color && <i style={{ background: color }} />}
          {label}<b>{value}</b>
        </span>
      ))}
    </div>
  );
}

export function Sparkline({ values, color = "#22d3ee" }) {
  const id = useId();
  const w = 120, h = 34;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => [(i / Math.max(1, values.length - 1)) * w, h - 2 - (v / max) * (h - 6)]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.35" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line}L${w},${h}L0,${h}Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// ---------- Trend: revenue per day, 7-day average, linear trend, previous period ----------
const METRICS = {
  revenue: { label: "Revenue", format: money, axis: moneyShort },
  orders: { label: "Orders", format: count, axis: compact },
  average: { label: "Avg order", format: money, axis: moneyShort },
};

export function TrendChart({ days, metric, layers }) {
  const [box, width] = useWidth();
  const [hover, setHover] = useState(null);
  const gradient = useId();
  const H = 300, T = 16, B = 28, L = 58, R = 12;
  const m = METRICS[metric];
  const ys = days.map((d) => d[metric]);
  const prev = layers.previous && metric === "revenue" ? days.map((d) => d.previous) : null;
  const max = Math.max(...ys, ...(prev ?? []).filter((v) => v != null), 1);
  const ticks = niceTicks(max);
  const top = ticks.at(-1);
  const iw = Math.max(0, width - L - R);
  const x = (i) => L + (days.length === 1 ? iw / 2 : (i / (days.length - 1)) * iw);
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const path = (vals) => vals.map((v, i) => (v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean).map((p, i) => `${i ? "L" : "M"}${p}`).join("");
  const main = path(ys);
  const labelEvery = Math.ceil(days.length / Math.max(2, Math.floor(iw / 80)));

  const move = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const i = Math.round(((px - L) / iw) * (days.length - 1));
    setHover(Math.max(0, Math.min(days.length - 1, i)));
  };
  const d = hover != null ? days[hover] : null;

  return (
    <div className="plot" ref={box}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label={`${m.label} per day`} onPointerMove={move} onPointerLeave={() => setHover(null)}>
          <defs>
            <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#22d3ee" stopOpacity="0.32" />
              <stop offset="1" stopColor="#22d3ee" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={L} x2={width - R} y1={y(t)} y2={y(t)} />
              <text className="axis" x={L - 8} y={y(t)} dy="0.32em" textAnchor="end">{m.axis(t)}</text>
            </g>
          ))}
          {days.map((day, i) => i % labelEvery === 0 && (
            <text key={day.date} className="axis" x={x(i)} y={H - 8} textAnchor="middle">{shortDate(day.date)}</text>
          ))}
          <path d={`${main}L${x(days.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={`url(#${gradient})`} />
          {prev && <path d={path(prev)} fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="4 4" opacity="0.8" />}
          <path d={main} fill="none" stroke="#22d3ee" strokeWidth="2" className="glow" />
          {layers.ma && metric === "revenue" && <path d={path(days.map((day) => day.ma7))} fill="none" stroke="#e879f9" strokeWidth="2" />}
          {layers.trend && metric === "revenue" && (
            <line x1={x(0)} x2={x(days.length - 1)} y1={y(Math.max(0, days[0].trend))} y2={y(Math.max(0, days.at(-1).trend))} stroke="#fbbf24" strokeWidth="1.5" strokeDasharray="8 5" />
          )}
          {d && (
            <g>
              <line className="cross" x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} />
              <circle cx={x(hover)} cy={y(d[metric])} r="5" fill="#0b1120" stroke="#22d3ee" strokeWidth="2" />
            </g>
          )}
        </svg>
      )}
      {d && (
        <Tip tip={{
          x: Math.min(x(hover) + 14, width - 190), y: 10, title: longDate(d.date),
          rows: [
            [m.label, m.format(d[metric]), "#22d3ee"],
            ...(metric === "revenue" && layers.ma && d.ma7 != null ? [["7-day avg", money(d.ma7), "#e879f9"]] : []),
            ...(prev && d.previous != null ? [["Previous period", money(d.previous), "#94a3b8"]] : []),
            ["Orders", count(d.orders)],
          ],
        }} />
      )}
    </div>
  );
}

// ---------- Regions: horizontal bars, ghost tick for the previous period ----------
export function RegionBars({ regions, selected, onToggle }) {
  const max = Math.max(...regions.flatMap((r) => [r.revenue, r.before ?? 0]), 1);
  return (
    <ul className="hbars" role="list">
      {regions.map((r) => {
        const change = r.before ? (r.revenue - r.before) / r.before : null;
        const on = !selected.length || selected.includes(r.id);
        return (
          <li key={r.id}>
            <button type="button" aria-pressed={selected.includes(r.id)} className={on ? "" : "dim"} onClick={() => onToggle(r.id)}>
              <span className="label"><i style={{ background: SERIES[r.id] }} />{r.name}</span>
              <span className="value">{moneyShort(r.revenue)}</span>
              {change != null && <span className={`chip ${change >= 0 ? "up" : "down"}`}>{signedPct(change)}</span>}
              <span className="track" aria-hidden="true">
                <span className="fill" style={{ width: `${(r.revenue / max) * 100}%`, background: SERIES[r.id] }} />
                {r.before != null && <span className="ghost" style={{ left: `${(r.before / max) * 100}%` }} />}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// ---------- Category mix: donut, each slice is a filter ----------
export function Donut({ categories, selected, onToggle }) {
  const [hover, setHover] = useState(null);
  const size = 200, r = 78, stroke = 26, c = 2 * Math.PI * r;
  const total = categories.reduce((t, x) => t + x.revenue, 0) || 1;
  let offset = 0;
  const shown = hover != null ? categories[hover] : null;
  return (
    <div className="donut">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Revenue share by category">
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          {categories.map((cat) => {
            const len = (cat.revenue / total) * c;
            const on = !selected.length || selected.includes(cat.id);
            const seg = (
              <circle key={cat.id} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={SERIES[cat.id]}
                strokeWidth={hover === cat.id ? stroke + 6 : stroke} strokeDasharray={`${Math.max(0, len - 2)} ${c}`}
                strokeDashoffset={-offset} opacity={on ? 1 : 0.25} style={{ cursor: "pointer", transition: "stroke-width .2s, opacity .2s" }}
                onPointerEnter={() => setHover(cat.id)} onPointerLeave={() => setHover(null)} onClick={() => onToggle(cat.id)} />
            );
            offset += len;
            return seg;
          })}
        </g>
        <text x="50%" y="46%" textAnchor="middle" className="donut-big">{shown ? pct(shown.share, 0) : moneyShort(total)}</text>
        <text x="50%" y="58%" textAnchor="middle" className="axis">{shown ? shown.name : "total"}</text>
      </svg>
      <ul className="legend" role="list">
        {categories.map((cat) => (
          <li key={cat.id}>
            <button type="button" aria-pressed={selected.includes(cat.id)} className={!selected.length || selected.includes(cat.id) ? "" : "dim"} onClick={() => onToggle(cat.id)}
              onPointerEnter={() => setHover(cat.id)} onPointerLeave={() => setHover(null)}>
              <i style={{ background: SERIES[cat.id] }} />{cat.name}<b>{pct(cat.share, 0)}</b>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- Weekday x region heatmap (sequential, one hue) ----------
export function Heatmap({ rows }) {
  const [tip, setTip] = useState(null);
  const max = Math.max(...rows.flatMap((r) => r.values), 1);
  return (
    <div className="heat" onPointerLeave={() => setTip(null)}>
      <div className="heat-grid" style={{ gridTemplateColumns: `minmax(7rem, auto) repeat(${WEEKDAYS.length}, 1fr)` }}>
        <span />
        {WEEKDAYS.map((w) => <span key={w} className="axis heat-head">{w}</span>)}
        {rows.map((row) => [
          <span key={row.name} className="heat-name">{row.name}</span>,
          ...row.values.map((v, w) => (
            <span key={`${row.name}${w}`} className="cell" style={{ background: `rgba(34, 211, 238, ${0.06 + 0.84 * (v / max)})` }}
              onPointerEnter={(e) => setTip({ x: e.currentTarget.offsetLeft, y: e.currentTarget.offsetTop + 40, title: `${row.name} · ${WEEKDAYS[w]}`, rows: [["Avg revenue / day", money(v)]] })}>
              <span className="hidden">{money(v)}</span>
            </span>
          )),
        ])}
      </div>
      <div className="scale" aria-hidden="true"><span>L 0</span><i /><span>{moneyShort(max)}</span></div>
      <Tip tip={tip} />
    </div>
  );
}

// ---------- Concentration: Lorenz-style cumulative revenue curve ----------
export function Concentration({ pareto, stats }) {
  const [box, width] = useWidth();
  const [hover, setHover] = useState(null);
  const H = 240, T = 12, B = 30, L = 44, R = 12;
  const n = pareto.length;
  const iw = Math.max(0, width - L - R);
  const x = (share) => L + share * iw;
  const y = (share) => T + (H - T - B) * (1 - share);
  const pts = [[0, 0], ...pareto.map((p, i) => [(i + 1) / n, p.cumulative])];
  const line = pts.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)},${y(b).toFixed(1)}`).join("");
  const gini = Math.abs(1 - pts.slice(1).reduce((t, [a, b], i) => t + (a - pts[i][0]) * (b + pts[i][1]), 0)); // twice the area between the curve and the diagonal
  const move = (event) => {
    const px = event.clientX - event.currentTarget.getBoundingClientRect().left;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - L) / iw) * n) - 1)));
  };
  const h = hover != null ? pareto[hover] : null;
  return (
    <div className="plot" ref={box}>
      {width > 0 && n > 0 && (
        <svg width={width} height={H} role="img" aria-label="Cumulative share of revenue by customer" onPointerMove={move} onPointerLeave={() => setHover(null)}>
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <g key={t}>
              <line className="grid" x1={L} x2={width - R} y1={y(t)} y2={y(t)} />
              <text className="axis" x={L - 8} y={y(t)} dy="0.32em" textAnchor="end">{pct(t, 0)}</text>
              <text className="axis" x={x(t)} y={H - 10} textAnchor="middle">{pct(t, 0)}</text>
            </g>
          ))}
          <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="#475569" strokeDasharray="3 4" />
          <line x1={L} x2={width - R} y1={y(0.8)} y2={y(0.8)} stroke="#fbbf24" strokeDasharray="6 4" opacity="0.7" />
          <path d={`${line}L${x(1)},${y(0)}L${x(0)},${y(0)}Z`} fill="rgba(139, 92, 246, 0.14)" />
          <path d={line} fill="none" stroke="#a78bfa" strokeWidth="2" className="glow" />
          {h && <circle cx={x((hover + 1) / n)} cy={y(h.cumulative)} r="5" fill="#0b1120" stroke="#a78bfa" strokeWidth="2" />}
        </svg>
      )}
      <div className="mini-stats">
        <span><b>{pct(stats.top20, 0)}</b> of revenue from the top 20% of customers</span>
        <span><b>{stats.for80}</b> of {stats.customerCount} customers make 80%</span>
        <span><b>{gini.toFixed(2)}</b> Gini</span>
      </div>
      {h && <Tip tip={{ x: Math.min(x((hover + 1) / n) + 12, width - 190), y: 10, title: `#${h.rank} ${h.code}`, rows: [["Revenue", money(h.revenue)], ["Cumulative", pct(h.cumulative)]] }} />}
    </div>
  );
}

// ---------- Order value distribution ----------
export function Histogram({ histogram, stats }) {
  const [box, width] = useWidth();
  const [hover, setHover] = useState(null);
  const H = 240, T = 22, B = 30, L = 40, R = 12;
  const bins = histogram.bins;
  const maxCount = Math.max(...bins.map((b) => b.count), 1);
  const ticks = niceTicks(maxCount, 3);
  const top = ticks.at(-1);
  const end = bins.at(-1)?.to ?? 1;
  const iw = Math.max(0, width - L - R);
  const x = (v) => L + (Math.min(v, end) / end) * iw;
  const y = (c) => T + (H - T - B) * (1 - c / top);
  const bw = iw / Math.max(1, bins.length);
  const markers = [["Median", stats.orderMedian, "#10b981"], ["Mean", stats.orderMean, "#fbbf24"], ["P90", stats.orderP90, "#ec4899"]];
  return (
    <div className="plot" ref={box}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label="Distribution of order values" onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={L} x2={width - R} y1={y(t)} y2={y(t)} />
              <text className="axis" x={L - 8} y={y(t)} dy="0.32em" textAnchor="end">{t}</text>
            </g>
          ))}
          {bins.map((b, i) => (
            <g key={b.from} onPointerEnter={() => setHover(i)}>
              <rect x={L + i * bw} y={T} width={bw} height={H - T - B} fill="transparent" />
              <rect x={L + i * bw + 1} y={y(b.count)} width={Math.max(0, bw - 2)} height={y(0) - y(b.count)} rx="3"
                fill={hover === i ? "#67e8f9" : "#0aa5c4"} opacity={hover == null || hover === i ? 1 : 0.55} />
            </g>
          ))}
          {bins.map((b, i) => i % 3 === 0 && <text key={b.to} className="axis" x={L + i * bw} y={H - 10} textAnchor="middle">{moneyShort(b.from)}</text>)}
          {markers.map(([label, value, color], i) => (
            <g key={label}>
              <line x1={x(value)} x2={x(value)} y1={T - 4} y2={H - B} stroke={color} strokeWidth="1.5" strokeDasharray="5 3" />
              <text x={x(value)} y={T - 8 + (i % 2) * 0} textAnchor={i === 2 ? "start" : i === 0 ? "end" : "middle"} dx={i === 2 ? 4 : i === 0 ? -4 : 0} className="marker" fill={color}>{label}</text>
            </g>
          ))}
        </svg>
      )}
      <div className="mini-stats">
        {markers.map(([label, value, color]) => <span key={label}><i style={{ background: color }} />{label} <b>{money(value)}</b></span>)}
      </div>
      {hover != null && bins[hover] && (
        <Tip tip={{ x: Math.min(L + hover * bw + bw, width - 190), y: 10, title: `${money(bins[hover].from)} – ${hover === bins.length - 1 ? "more" : money(bins[hover].to)}`, rows: [["Orders", count(bins[hover].count)]] }} />
      )}
    </div>
  );
}

// ---------- Churn risk scatter: usual interval vs days since the last order ----------
export function RiskScatter({ risk, focus, onFocus }) {
  const [box, width] = useWidth();
  const [hover, setHover] = useState(null);
  const H = 300, T = 14, B = 36, L = 46, R = 14;
  const maxX = Math.max(...risk.map((c) => c.usualGap), 1) * 1.08;
  const maxY = Math.max(...risk.map((c) => c.daysSince), 1) * 1.08;
  const iw = Math.max(0, width - L - R);
  const x = (v) => L + (v / maxX) * iw;
  const y = (v) => T + (H - T - B) * (1 - v / maxY);
  const clipX = (k) => Math.min(maxX, maxY / k);
  const h = hover != null ? risk.find((c) => c.code === hover) : null;
  return (
    <div className="plot" ref={box}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label="Customers by usual interval and days since the last order">
          {niceTicks(maxY, 4).filter((t) => t <= maxY).map((t) => (
            <g key={`y${t}`}>
              <line className="grid" x1={L} x2={width - R} y1={y(t)} y2={y(t)} />
              <text className="axis" x={L - 8} y={y(t)} dy="0.32em" textAnchor="end">{t}</text>
            </g>
          ))}
          {niceTicks(maxX, 5).filter((t) => t <= maxX).map((t) => <text key={`x${t}`} className="axis" x={x(t)} y={H - 18} textAnchor="middle">{t}</text>)}
          <text className="axis" x={L + iw / 2} y={H - 2} textAnchor="middle">usual days between orders →</text>
          <text className="axis" transform={`translate(12 ${T + (H - T - B) / 2}) rotate(-90)`} textAnchor="middle">days since last order →</text>
          {[[2, "2×", STATUS.Medium], [3, "3×", STATUS.High]].map(([k, label, color]) => (
            <g key={k}>
              <line x1={x(0)} y1={y(0)} x2={x(clipX(k))} y2={y(clipX(k) * k)} stroke={color} strokeDasharray="6 4" opacity="0.6" />
              <text x={x(clipX(k))} y={y(clipX(k) * k)} dx="6" dy="12" className="marker" fill={color}>{label}</text>
            </g>
          ))}
          {risk.map((c) => {
            const dim = focus && focus !== c.level;
            return (
              <path key={c.code} d={SHAPES[c.level]} transform={`translate(${x(c.usualGap) - 6} ${y(c.daysSince) - 6})`}
                fill={STATUS[c.level]} stroke="#0b1120" strokeWidth="1.5" opacity={dim ? 0.15 : hover && hover !== c.code ? 0.5 : 0.95}
                onPointerEnter={() => setHover(c.code)} onPointerLeave={() => setHover(null)} style={{ cursor: "pointer" }} />
            );
          })}
        </svg>
      )}
      <div className="mini-stats">
        {["High", "Medium", "Low"].map((level) => (
          <button key={level} type="button" className="level-btn" aria-pressed={focus === level} onClick={() => onFocus(focus === level ? null : level)}>
            <svg viewBox="0 0 12 12" aria-hidden="true"><path d={SHAPES[level]} fill={STATUS[level]} /></svg>
            {level} <b>{risk.filter((c) => c.level === level).length}</b>
          </button>
        ))}
      </div>
      {h && <Tip tip={{ x: Math.min(x(h.usualGap) + 12, width - 200), y: Math.max(0, y(h.daysSince) - 70), title: `${h.code} · ${h.regionName}`, rows: [["Usual interval", `${h.usualGap.toFixed(1)} d`], ["Days since", count(h.daysSince)], ["Ratio", `${(h.daysSince / h.usualGap).toFixed(1)}×`], ["Risk", h.level, STATUS[h.level]]] }} />}
    </div>
  );
}
