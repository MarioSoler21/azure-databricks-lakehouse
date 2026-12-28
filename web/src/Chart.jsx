import { useEffect, useRef, useState } from "react";
import { count, money, moneyShort, period, plural, shortDate } from "./format.js";

const HEIGHT = 300;
const TOP = 12;
const BOTTOM = 28;
const LEFT = 56;

function niceStep(max) {
  const rough = max / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough);
}

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

export default function Chart({ points, size }) {
  const [box, width] = useWidth();
  const [chosen, setChosen] = useState(null);
  useEffect(() => setChosen(null), [points]);

  const last = points.length - 1;
  const index = Math.min(chosen ?? last, last);
  const current = points[index];
  const best = points.reduce((a, b) => (b.revenue > a.revenue ? b : a));
  const step = niceStep(best.revenue || 1);
  const top = Math.ceil(best.revenue / step) * step || step;
  const plot = Math.max(0, width - LEFT);
  const slot = plot / points.length;
  const bar = Math.min(24, Math.max(3, slot * 0.68));
  const y = (value) => TOP + (HEIGHT - TOP - BOTTOM) * (1 - value / top);
  const base = y(0);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const every = Math.ceil(points.length / Math.max(2, Math.floor(plot / 84)));
  const unit = size === 1 ? "day" : "week";

  const follow = (event) => {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left - LEFT;
    if (slot) setChosen(Math.min(last, Math.max(0, Math.floor(x / slot))));
  };

  return (
    <section aria-labelledby="revenue-title" className="revenue">
      <div className="heading">
        <h2 id="revenue-title">Revenue by {unit}</h2>
        <p className="readout" aria-hidden="true">
          <strong>{money(current.revenue)}</strong> {period(current)}, {plural(current.orders, "order", "orders")}
        </p>
      </div>
      <p id="revenue-summary" className="hidden">
        Best {unit}: {period(best)}, with {money(best.revenue)}. Every value is in the table below the chart.
      </p>
      <div ref={box} className="plot">
        {width > 0 && (
          <svg role="img" aria-labelledby="revenue-title" aria-describedby="revenue-summary" focusable="false"
            width={width} height={HEIGHT} onPointerMove={follow} onPointerDown={follow}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={LEFT} x2={width} y1={y(t)} y2={y(t)} className={t ? "grid" : "axis"} />
                <text x={LEFT - 10} y={y(t)} dy="0.32em" textAnchor="end">{t ? moneyShort(t) : "0"}</text>
              </g>
            ))}
            {points.map((p, i) => {
              const x = LEFT + slot * i + (slot - bar) / 2;
              const h = base - y(p.revenue);
              const r = Math.min(4, bar / 2, h);
              return (
                <g key={p.from}>
                  {h > 0 && <path className={i === index ? "bar chosen" : "bar"}
                    d={`M${x},${base}v${-(h - r)}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}v${h - r}z`} />}
                  {(last - i) % every === 0 && x + bar / 2 - 24 > LEFT - 20 && (
                    <text x={Math.min(x + bar / 2, width - 22)} y={HEIGHT - 6} textAnchor="middle">{shortDate(p.to)}</text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <div className="scrub">
        <label htmlFor="revenue-point">Explore by {unit}</label>
        <input id="revenue-point" type="range" min={0} max={last} step={1} value={index}
          onChange={(e) => setChosen(Number(e.target.value))}
          aria-valuetext={`${period(current)}: ${money(current.revenue)}, ${plural(current.orders, "order", "orders")}`} />
      </div>
      <details>
        <summary>View revenue as a table</summary>
        <div className="scroll" role="region" aria-labelledby="revenue-table" tabIndex={0}>
          <table>
            <caption id="revenue-table">Revenue and orders by {unit}, as a table</caption>
            <thead><tr><th scope="col">Period</th><th scope="col" className="num">Revenue</th><th scope="col" className="num">Orders</th></tr></thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.from}><th scope="row">{period(p)}</th><td className="num">{money(p.revenue)}</td><td className="num">{count(p.orders)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
