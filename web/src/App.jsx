import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Chart from "./Chart.jsx";
import Customers from "./Customers.jsx";
import { count, longDate, money, moneyShort, plural } from "./format.js";
import { buildReport } from "./report.js";

const RANGES = [[30, "30 days"], [90, "90 days"], ["all", "All"]];
const START = { range: 30, region: "all" };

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
    timer.current = setTimeout(() => setMessage(text), 500);
  }, []);
  return [message, announce];
}

function ThemeButton() {
  const [dark, setDark] = useState(document.documentElement.dataset.theme === "dark");
  const change = () => {
    const theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("theme", theme); } catch { /* the choice just is not remembered */ }
    setDark(!dark);
  };
  return <button type="button" aria-pressed={dark} onClick={change}>Dark theme</button>;
}

function change(now, before) {
  if (!before) return null;
  const percent = ((now - before) / before) * 100;
  return Math.abs(percent) < 0.05 ? { word: "No change", percent: 0 } : { word: percent > 0 ? "Up" : "Down", percent: Math.abs(percent) };
}

function Headline({ report, range, regionName }) {
  const { now, before } = report;
  const moved = before && change(now.revenue, before.revenue);
  const comparison = !moved ? "" : moved.percent === 0 ? ", the same as the period before" :
    `, ${moved.percent.toFixed(0)}% ${moved.word === "Up" ? "more" : "less"} than the ${range} days before`;
  const when = range === "all" ? "since the first order" : `in the last ${range} days`;
  const high = report.risk.filter((c) => c.level === "High").length;
  return (
    <p className="headline">
      {regionName ? `${regionName} sold` : "Sales reached"} {moneyShort(now.revenue)} {when}{comparison}.{" "}
      {!regionName && `${report.regions[0].name} sold the most. `}
      {high === 0 ? "No customers look" : `${plural(high, "customer looks", "customers look")}`} likely to have stopped buying.
    </p>
  );
}

function Figures({ report, range }) {
  const { now, before } = report;
  const rows = [["Revenue", "revenue", money], ["Orders", "orders", count], ["Active customers", "customers", count], ["Average order", "average", money]];
  return (
    <section aria-labelledby="figures-title">
      <h2 id="figures-title" className="hidden">Key figures</h2>
      <dl className="figures">
        {rows.map(([label, key, format]) => {
          const moved = before && change(now[key], before[key]);
          return (
            <div key={key}>
              <dt>{label}</dt>
              <dd className="value">{format(now[key])}</dd>
              {moved && <dd className="moved">{moved.word}{moved.percent > 0 && ` ${moved.percent.toFixed(1)}%`}</dd>}
            </div>
          );
        })}
      </dl>
      <p className="note">{before ? `Compared with the ${range} days before.` : "No earlier period to compare."} Amounts in Honduran lempiras (L).</p>
    </section>
  );
}

function Regions({ regions, selected, onSelect }) {
  const max = Math.max(...regions.map((r) => r.revenue), 1);
  return (
    <section aria-labelledby="regions-title">
      <h2 id="regions-title">Revenue by region</h2>
      <p className="note">Select a region to filter the report.</p>
      <ul role="list" className="bars">
        {regions.map((r) => (
          <li key={r.id}>
            <button type="button" aria-pressed={selected === r.id} onClick={() => onSelect(selected === r.id ? "all" : r.id)}>
              <span className="name">{r.name}{selected === r.id && <span aria-hidden="true"> ✓</span>}</span>{" "}
              <span className="amount">{money(r.revenue)}</span>
              <span className="track" aria-hidden="true"><span style={{ width: `${(r.revenue / max) * 100}%` }} /></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Products({ products }) {
  const max = products[0]?.revenue ?? 1;
  return (
    <section aria-labelledby="products-title">
      <h2 id="products-title">Top products</h2>
      <p className="note">The {products.length} with the most revenue.</p>
      <ol role="list" className="bars">
        {products.map((p) => (
          <li key={p.id}>
            <span className="name">{p.name}</span>{" "}
            <span className="amount">{money(p.revenue)}</span>
            <span className="track" aria-hidden="true"><span style={{ width: `${(p.revenue / max) * 100}%` }} /></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function App() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [filters, setFilters] = useState(START);
  const [message, announce] = useAnnouncer();
  const title = useRef(null);

  const load = useCallback(() => {
    setFailed(false);
    return loadData().then(setData, () => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  const report = useMemo(() => data && buildReport(data, filters), [data, filters]);
  const regionName = data && filters.region !== "all" ? data.regions[filters.region] : null;

  const update = (next) => {
    const merged = { ...filters, ...next };
    setFilters(merged);
    const { now } = buildReport(data, merged);
    const where = merged.region === "all" ? "all regions" : data.regions[merged.region];
    const when = merged.range === "all" ? "all dates" : `last ${merged.range} days`;
    announce(now.orders ? `Showing ${when}, ${where}. Revenue ${money(now.revenue)}, ${plural(now.orders, "order", "orders")}.` : "No sales match these filters.");
  };
  const recover = (action) => { action(); title.current?.focus(); };

  return (
    <>
      <a className="skip" href="#main">Skip to the report</a>
      <header>
        <p className="brand">Lakehouse Report</p>
        {(!data || data.sample) && <p className="sample">Sample data</p>}
        <ThemeButton />
      </header>
      <main id="main" tabIndex={-1} aria-busy={!data && !failed}>
        <h1 ref={title} tabIndex={-1}>Sales report</h1>
        {failed && (
          <div role="alert">
            <p>The report data did not load. Check your connection, then try again.</p>
            <button type="button" onClick={() => recover(load)}>Try again</button>
          </div>
        )}
        {!data && !failed && <p>Loading the report…</p>}
        {report && (
          <>
            {report.now.orders > 0 && <Headline report={report} range={filters.range} regionName={regionName} />}
            <section aria-labelledby="filters-title" className="filters">
              <h2 id="filters-title" className="hidden">Filters</h2>
              <fieldset>
                <legend>Date range</legend>
                <div className="segments">
                  {RANGES.map(([value, label]) => (
                    <label key={value}>
                      <input type="radio" name="range" checked={filters.range === value} onChange={() => update({ range: value })} />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="field">
                <label htmlFor="region">Region</label>
                <select id="region" value={filters.region} onChange={(e) => update({ region: e.target.value === "all" ? "all" : Number(e.target.value) })}>
                  <option value="all">All regions</option>
                  {data.regions.map((name, i) => <option key={name} value={i}>{name}</option>)}
                </select>
              </div>
              <p className="dates">{longDate(report.from)} to {longDate(report.to)}</p>
            </section>
            {report.now.orders === 0 ? (
              <section aria-labelledby="empty-title">
                <h2 id="empty-title">No sales match these filters</h2>
                <button type="button" onClick={() => recover(() => update(START))}>Reset filters</button>
              </section>
            ) : (
              <>
                <Chart points={report.points} size={report.size} />
                <Figures report={report} range={filters.range} />
                <div className="pair">
                  <Regions regions={report.regions} selected={filters.region} onSelect={(region) => update({ region })} />
                  <Products products={report.products} />
                </div>
              </>
            )}
            <Customers key={filters.region} customers={report.risk} asOf={report.to} sample={data.sample} announce={announce} />
          </>
        )}
      </main>
      <footer>
        <p>{(!data || data.sample) && "Every customer, product and amount here is made up. "}Built on Azure Databricks. <a href="https://github.com/MarioSoler21/azure-databricks-lakehouse">See the code on GitHub</a></p>
      </footer>
      <p role="status" className="hidden">{message}</p>
    </>
  );
}
