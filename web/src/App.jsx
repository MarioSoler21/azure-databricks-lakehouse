import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Concentration, Donut, Heatmap, Histogram, RegionBars, RiskScatter, SERIES, Sparkline, TrendChart } from "./charts.jsx";
import Customers from "./Customers.jsx";
import Engine from "./Engine.jsx";
import { count, delta, longDate, money, moneyShort, pct, plural, shortDate, signedPct } from "./format.js";
import { buildReport } from "./report.js";

const RANGES = [[30, "30D"], [60, "60D"], [90, "90D"], ["all", "ALL"]];
const START = { range: 90, regions: [], categories: [] };
const REPO = "https://github.com/MarioSoler21/azure-databricks-lakehouse";

async function loadData() {
  const embedded = document.getElementById("report-data"); // present in the single-file sample
  if (embedded) return JSON.parse(embedded.textContent);
  const response = await fetch("./sample.json");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function useAnnouncer() {
  const [message, setMessage] = useState("");
  const timer = useRef(0);
  const announce = useCallback((text) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(text), 400);
  }, []);
  return [message, announce];
}

// Weekly buckets counted back from the last day, so sparklines show the shape, not daily noise.
const weekly = (values, combine = (xs) => xs.reduce((t, x) => t + x, 0)) => {
  const out = [];
  for (let end = values.length; end > 0; end -= 7) out.unshift(combine(values.slice(Math.max(0, end - 7), end)));
  return out;
};
const avg = (xs) => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : 0);

const toggle = (list, id) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id].sort((a, b) => a - b));

function Panel({ title, kicker, actions, className = "", children }) {
  const id = title.toLowerCase().replace(/[^a-z]+/g, "-");
  return (
    <section className={`panel ${className}`} aria-labelledby={id}>
      <header className="panel-head">
        <div>
          {kicker && <p className="kicker">{kicker}</p>}
          <h2 id={id}>{title}</h2>
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}

function Kpis({ report }) {
  const { now, before, days } = report;
  const items = [
    ["Revenue", money(now.revenue), now.revenue, before?.revenue, moneyShort, weekly(days.map((d) => d.revenue))],
    ["Orders", count(now.orders), now.orders, before?.orders, count, weekly(days.map((d) => d.orders))],
    ["Active customers", count(now.customers), now.customers, before?.customers, count, weekly(days.map((d) => d.customers), avg)],
    ["Avg order value", money(now.average), now.average, before?.average, money, weekly(days.filter((d) => d.orders).map((d) => d.average), avg)],
    ["Units sold", count(now.units), now.units, before?.units, count, null],
  ];
  return (
    <section className="kpis" aria-label="Key figures">
      {items.map(([label, value, a, b, format, spark]) => {
        const d = delta(a, b);
        return (
          <article key={label} className="kpi">
            <p className="kpi-label">{label}</p>
            <p className="kpi-value">{value}</p>
            <p className="kpi-foot">
              {d == null ? <span className="muted">no prior period</span> : <span className={`chip ${d >= 0 ? "up" : "down"}`}>{d >= 0 ? "▲" : "▼"} {signedPct(d)}</span>}
              {b != null && <span className="muted">vs {format(b)}</span>}
            </p>
            {spark && <Sparkline values={spark} />}
          </article>
        );
      })}
    </section>
  );
}

function Stats({ stats }) {
  const rows = [
    ["μ daily revenue", money(stats.dailyMean), `σ ${moneyShort(stats.dailyStd)}`],
    ["Median day", money(stats.dailyMedian), stats.dailyMedian > stats.dailyMean ? "left-skewed" : "right-skewed"],
    ["Coeff. of variation", stats.cv.toFixed(2), stats.cv > 0.5 ? "volatile" : "stable"],
    ["Trend / week", signedPct(stats.weeklyGrowth), `slope ${moneyShort(stats.slope)}/day`],
    ["R² of trend", stats.r2.toFixed(3), stats.r2 < 0.2 ? "weak fit" : "clear trend"],
    ["Best day", moneyShort(stats.bestDay.revenue), shortDate(stats.bestDay.date)],
    ["Region HHI", stats.hhi.toFixed(3), stats.hhi < 0.25 ? "diversified" : "concentrated"],
  ];
  return (
    <dl className="stats">
      {rows.map(([k, v, note]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd><b>{v}</b><span>{note}</span></dd>
        </div>
      ))}
    </dl>
  );
}

function Products({ products, categories }) {
  const max = products[0]?.revenue ?? 1;
  return (
    <ol className="products" role="list">
      {products.map((p, i) => (
        <li key={p.id}>
          <span className="rank">{String(i + 1).padStart(2, "0")}</span>
          <span className="pname">{p.name}<small><i style={{ background: SERIES[p.category] }} />{categories[p.category]}</small></span>
          <span className="pbar" aria-hidden="true"><span style={{ width: `${(p.revenue / max) * 100}%`, background: SERIES[p.category] }} /></span>
          <span className="pval">{moneyShort(p.revenue)}<small>{pct(p.share)}</small></span>
        </li>
      ))}
    </ol>
  );
}

function Toggle({ on, onClick, color, children }) {
  return (
    <button type="button" className="toggle" aria-pressed={on} onClick={onClick} disabled={!onClick}>
      <i style={{ background: on ? color : "transparent", borderColor: color }} />{children}
    </button>
  );
}

export default function App() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [filters, setFilters] = useState(START);
  const [metric, setMetric] = useState("revenue");
  const [layers, setLayers] = useState({ previous: true, ma: true, trend: false });
  const [focus, setFocus] = useState(null);
  const [message, announce] = useAnnouncer();

  const load = useCallback(() => {
    setFailed(false);
    return loadData().then(setData, () => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  const report = useMemo(() => data && buildReport(data, filters), [data, filters]);

  const update = (next) => {
    const merged = { ...filters, ...next };
    setFilters(merged);
    const { now } = buildReport(data, merged);
    announce(now.orders ? `Revenue ${money(now.revenue)}, ${plural(now.orders, "order", "orders")}.` : "No sales match these filters.");
  };
  const dirty = data && (filters.range !== START.range || filters.regions.length || filters.categories.length);
  const revenueOnly = metric === "revenue";

  return (
    <>
      <a className="skip" href="#main">Skip to the dashboard</a>
      <div className="bg" aria-hidden="true" />
      <header className="top">
        <a className="logo" href={REPO} aria-label="Lakehouse Analytics on GitHub">
          <svg viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="lg" x1="0" x2="1"><stop stopColor="#22d3ee" /><stop offset="1" stopColor="#a78bfa" /></linearGradient></defs><path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" fill="none" stroke="url(#lg)" strokeWidth="2" /><path d="M9 13.5 16 9.5l7 4-7 4zM9 18.5l7 4 7-4" fill="none" stroke="#22d3ee" strokeWidth="1.6" /></svg>
          <span>LAKEHOUSE<b>{"//"}</b>ANALYTICS</span>
        </a>
        <p className="stack">Azure Databricks · Delta Lake · Unity Catalog · Terraform</p>
        <div className="top-right">
          {(!data || data.sample) && <span className="badge">SAMPLE DATA</span>}
          <a className="ghost-btn" href={REPO}>GitHub ↗</a>
        </div>
      </header>

      <main id="main" tabIndex={-1} aria-busy={!data && !failed}>
        <div className="hero">
          <div>
            <p className="kicker"><span className="live" />Pipeline status · 4/4 tasks passed</p>
            <h1>B2B Sales Intelligence</h1>
          </div>
          {report && <p className="range-label">{longDate(report.from)} → {longDate(report.to)} · {report.length} days</p>}
        </div>

        {failed && (
          <div role="alert" className="panel">
            <p>The data did not load.</p>
            <button type="button" className="ghost-btn" onClick={load}>Retry</button>
          </div>
        )}
        {!data && !failed && <p className="muted">Loading…</p>}

        {report && (
          <>
            <section className="filters" aria-label="Filters">
              <div className="seg" role="radiogroup" aria-label="Date range">
                {RANGES.map(([value, label]) => (
                  <button key={value} type="button" role="radio" aria-checked={filters.range === value} onClick={() => update({ range: value })}>{label}</button>
                ))}
              </div>
              <div className="chips" role="group" aria-label="Regions">
                <span className="chips-label">Region</span>
                {data.regions.map((name, id) => (
                  <button key={name} type="button" aria-pressed={filters.regions.includes(id)} onClick={() => update({ regions: toggle(filters.regions, id) })}>
                    <i style={{ background: SERIES[id] }} />{name}
                  </button>
                ))}
              </div>
              <div className="chips" role="group" aria-label="Categories">
                <span className="chips-label">Category</span>
                {data.categories.map((name, id) => (
                  <button key={name} type="button" aria-pressed={filters.categories.includes(id)} onClick={() => update({ categories: toggle(filters.categories, id) })}>
                    <i style={{ background: SERIES[id] }} />{name}
                  </button>
                ))}
              </div>
              {dirty ? <button type="button" className="reset" onClick={() => update(START)}>Reset</button> : null}
            </section>

            {report.now.orders === 0 ? (
              <section className="panel empty">
                <h2>No sales match these filters</h2>
                <button type="button" className="ghost-btn" onClick={() => update(START)}>Reset filters</button>
              </section>
            ) : (
              <>
                <Kpis report={report} />

                <div className="grid g-trend">
                  <Panel title="Daily performance" kicker="Time series" className="span-2"
                    actions={
                      <div className="seg small" role="radiogroup" aria-label="Metric">
                        {[["revenue", "Revenue"], ["orders", "Orders"], ["average", "Avg order"]].map(([k, l]) => (
                          <button key={k} type="button" role="radio" aria-checked={metric === k} onClick={() => setMetric(k)}>{l}</button>
                        ))}
                      </div>
                    }>
                    <div className="toggles">
                      <Toggle on color="#22d3ee">Actual</Toggle>
                      {revenueOnly && report.before && <Toggle on={layers.previous} color="#94a3b8" onClick={() => setLayers({ ...layers, previous: !layers.previous })}>Previous period</Toggle>}
                      {revenueOnly && <Toggle on={layers.ma} color="#e879f9" onClick={() => setLayers({ ...layers, ma: !layers.ma })}>7-day MA</Toggle>}
                      {revenueOnly && <Toggle on={layers.trend} color="#fbbf24" onClick={() => setLayers({ ...layers, trend: !layers.trend })}>Linear trend</Toggle>}
                    </div>
                    <TrendChart days={report.days} metric={metric} layers={layers} />
                  </Panel>
                  <Panel title="Descriptive stats" kicker="Statistics">
                    <Stats stats={report.stats} />
                  </Panel>
                </div>

                <div className="grid g-three">
                  <Panel title="Revenue by region" kicker="Comparison · click to filter">
                    <RegionBars regions={report.regions} selected={filters.regions} onToggle={(id) => update({ regions: toggle(filters.regions, id) })} />
                    {report.before && <p className="foot-note"><span className="ghost-key" /> previous period</p>}
                  </Panel>
                  <Panel title="Category mix" kicker="Share · click to filter">
                    <Donut categories={report.categories} selected={filters.categories} onToggle={(id) => update({ categories: toggle(filters.categories, id) })} />
                  </Panel>
                  <Panel title="Weekday heatmap" kicker="Avg revenue per day">
                    <Heatmap rows={report.heatmap} />
                  </Panel>
                </div>

                <div className="grid g-two">
                  <Panel title="Order value distribution" kicker={`Histogram · n = ${count(report.now.orders)}`}>
                    <Histogram histogram={report.histogram} stats={report.stats} />
                  </Panel>
                  <Panel title="Customer concentration" kicker="Lorenz curve · Pareto">
                    <Concentration pareto={report.pareto} stats={report.stats} />
                  </Panel>
                </div>

                <div className="grid g-two">
                  <Panel title="Churn risk map" kicker="Usual gap vs days since last order">
                    <RiskScatter risk={report.risk} focus={focus} onFocus={setFocus} />
                  </Panel>
                  <Panel title="Customers at risk" kicker="Scored by the Gold layer">
                    <Customers key={filters.regions.join()} customers={report.risk} focus={focus} sample={data.sample} announce={announce} />
                  </Panel>
                </div>

                <Panel title="Top 10 products" kicker="Ranking">
                  <Products products={report.products} categories={data.categories} />
                </Panel>
              </>
            )}

            <Panel title="Inside the engine" kicker="Azure Databricks architecture · hover a block" className="engine-panel">
              <Engine />
            </Panel>
          </>
        )}
      </main>

      <footer className="foot">
        <p>{(!data || data.sample) && "All customers, products and amounts are synthetic. "}Built with Terraform, Azure Databricks and React.</p>
        <a href={REPO}>github.com/MarioSoler21/azure-databricks-lakehouse</a>
      </footer>
      <p role="status" className="hidden">{message}</p>
    </>
  );
}
