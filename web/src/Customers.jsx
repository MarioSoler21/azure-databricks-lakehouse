import { useMemo, useState } from "react";
import { count, longDate } from "./format.js";
import { sortCustomers, toCsv } from "./report.js";

const COLUMNS = [
  ["code", "Customer"], ["region", "Region"], ["lastOrder", "Last order"],
  ["usualGap", "Usual interval (days)", true], ["daysSince", "Days since last order", true], ["level", "Risk"],
];
const FIRST = 10;

// Three different shapes, so the level never depends on colour.
const SHAPES = { High: "M6 1 11.5 11H.5z", Medium: "M6 .5 11.5 6 6 11.5.5 6z", Low: "M6 1.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z" };

export default function Customers({ customers, asOf, sample, announce }) {
  const [sort, setSort] = useState({ key: "level", direction: "descending" });
  const [open, setOpen] = useState(false);
  const sorted = useMemo(() => sortCustomers(customers, sort), [customers, sort]);
  const shown = open ? sorted : sorted.slice(0, FIRST);

  const sortBy = (key, label) => {
    const direction = sort.key === key && sort.direction === "descending" ? "ascending" : "descending";
    setSort({ key, direction });
    announce(`Sorted by ${label.toLowerCase()}, ${direction}.`);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob(["\ufeff", toCsv(sorted)], { type: "text/csv;charset=utf-8" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: `customers-at-risk${sample ? "-sample-data" : ""}.csv` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce("CSV download started.");
  };

  return (
    <section aria-labelledby="risk-title">
      <div className="heading">
        <h2 id="risk-title">Customers at risk</h2>
        {customers.length > 0 && <button type="button" onClick={download}>Download customers (CSV)</button>}
      </div>
      <p className="note">
        High means more than three times the customer’s usual interval without an order. Medium means more than twice.
        Measured on {longDate(asOf)}, whatever the date range. The region filter applies.
      </p>
      {customers.length === 0 ? <p>No customers in this region have enough orders to measure.</p> : (
        <>
          <div className="scroll" role="region" aria-labelledby="risk-table" tabIndex={0}>
            <table>
              <caption id="risk-table" className="hidden">Customers by risk of having stopped buying</caption>
              <thead>
                <tr>
                  {COLUMNS.map(([key, label, numeric]) => (
                    <th key={key} scope="col" className={numeric ? "num" : undefined} aria-sort={sort.key === key ? sort.direction : undefined}>
                      <button type="button" className="sort" onClick={() => sortBy(key, label)}>
                        {label}<span aria-hidden="true">{sort.key === key ? (sort.direction === "ascending" ? "▲" : "▼") : ""}</span>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.code}>
                    <th scope="row">{c.code}</th>
                    <td>{c.regionName}</td>
                    <td><time dateTime={c.lastOrder}>{longDate(c.lastOrder)}</time></td>
                    <td className="num">{c.usualGap.toFixed(1)}</td>
                    <td className="num">{count(c.daysSince)}</td>
                    <td><span className={`level ${c.level.toLowerCase()}`}><svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d={SHAPES[c.level]} /></svg>{c.level}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {customers.length > FIRST && (
            <button type="button" className="more" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? `Show the first ${FIRST}` : `Show all ${count(customers.length)} customers`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
