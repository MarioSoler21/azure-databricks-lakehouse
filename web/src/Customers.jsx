import { useMemo, useState } from "react";
import { SHAPES, STATUS } from "./charts.jsx";
import { count, shortDate } from "./format.js";
import { sortCustomers, toCsv } from "./report.js";

const COLUMNS = [
  ["code", "Customer"], ["region", "Region"], ["lastOrder", "Last order"],
  ["usualGap", "Gap (d)", true], ["daysSince", "Idle (d)", true], ["ratio", "Ratio", true], ["level", "Risk"],
];
const FIRST = 8;

export default function Customers({ customers, focus, sample, announce }) {
  const [sort, setSort] = useState({ key: "ratio", direction: "descending" });
  const [open, setOpen] = useState(false);
  const list = useMemo(() => (focus ? customers.filter((c) => c.level === focus) : customers), [customers, focus]);
  const sorted = useMemo(() => sortCustomers(list, sort), [list, sort]);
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

  if (!customers.length) return <p className="muted">No customers in this selection have enough orders to score.</p>;
  return (
    <>
      <div className="table-bar">
        <span className="muted">{count(list.length)} customers{focus ? ` · ${focus}` : ""}</span>
        <button type="button" className="ghost-btn" onClick={download}>↓ CSV</button>
      </div>
      <div className="scroll" role="region" aria-labelledby="risk-table" tabIndex={0}>
        <table>
          <caption id="risk-table" className="hidden">Customers by risk of having stopped buying</caption>
          <thead>
            <tr>
              {COLUMNS.map(([key, label, numeric]) => (
                <th key={key} scope="col" className={numeric ? "num" : undefined} aria-sort={sort.key === key ? sort.direction : undefined}>
                  <button type="button" className="sort" onClick={() => sortBy(key, label)}>
                    {label}<span aria-hidden="true">{sort.key === key ? (sort.direction === "ascending" ? " ▲" : " ▼") : ""}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => {
              const ratio = c.daysSince / c.usualGap;
              return (
                <tr key={c.code}>
                  <th scope="row">{c.code}</th>
                  <td>{c.regionName}</td>
                  <td><time dateTime={c.lastOrder}>{shortDate(c.lastOrder)}</time></td>
                  <td className="num">{c.usualGap.toFixed(1)}</td>
                  <td className="num">{count(c.daysSince)}</td>
                  <td className="num">
                    <span className="ratio" aria-hidden="true"><span style={{ width: `${Math.min(100, (ratio / 6) * 100)}%`, background: STATUS[c.level] }} /></span>
                    {ratio.toFixed(1)}×
                  </td>
                  <td>
                    <span className="level">
                      <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d={SHAPES[c.level]} fill={STATUS[c.level]} /></svg>{c.level}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {list.length > FIRST && (
        <button type="button" className="more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? `Show top ${FIRST}` : `Show all ${count(list.length)}`}
        </button>
      )}
    </>
  );
}
