// All the numbers on the page come from here. No React, so it is easy to test.
const DAY = 86_400_000;
const LEVELS = { High: 0, Medium: 1, Low: 2 };
const [ORDER, DAY_INDEX, CUSTOMER, REGION, PRODUCT, , REVENUE] = [0, 1, 2, 3, 4, 5, 6];

export const isoDate = (data, day) => new Date(Date.parse(`${data.start}T00:00:00Z`) + day * DAY).toISOString().slice(0, 10);

function totals(rows) {
  const revenue = rows.reduce((sum, r) => sum + r[REVENUE], 0);
  const orders = new Set(rows.map((r) => r[ORDER])).size;
  return { revenue, orders, customers: new Set(rows.map((r) => r[CUSTOMER])).size, average: orders ? revenue / orders : 0 };
}

function sumBy(rows, column, names) {
  const sums = names.map((name, id) => ({ id, name, revenue: 0 }));
  for (const r of rows) sums[r[column]].revenue += r[REVENUE];
  return sums.sort((a, b) => b.revenue - a.revenue);
}

/** range: 30, 90 or "all". region: an index in data.regions or "all". */
export function buildReport(data, { range, region }) {
  const last = data.sales.reduce((max, r) => Math.max(max, r[DAY_INDEX]), 0);
  const first = range === "all" ? 0 : Math.max(0, last - range + 1);
  const length = last - first + 1;
  const between = (from, to) => data.sales.filter((r) => r[DAY_INDEX] >= from && r[DAY_INDEX] <= to);
  const inRegion = (r) => region === "all" || r[REGION] === region;

  const period = between(first, last);
  const rows = period.filter(inRegion);
  const hasPrevious = range !== "all" && first - length >= 0;

  // Daily bars for a month, weekly bars for longer. Weeks count back from the last day.
  const size = length <= 31 ? 1 : 7;
  const points = [];
  for (let to = last; to >= first; to -= size) {
    points.unshift({ from: Math.max(first, to - size + 1), to, revenue: 0, orders: new Set() });
  }
  for (const r of rows) {
    const point = points[points.length - 1 - Math.floor((last - r[DAY_INDEX]) / size)];
    point.revenue += r[REVENUE];
    point.orders.add(r[ORDER]);
  }

  return {
    from: isoDate(data, first),
    to: isoDate(data, last),
    size,
    now: totals(rows),
    before: hasPrevious ? totals(between(first - length, first - 1).filter(inRegion)) : null,
    points: points.map((p) => ({ from: isoDate(data, p.from), to: isoDate(data, p.to), revenue: p.revenue, orders: p.orders.size })),
    // The region list always shows every region, so a filter can be undone from the same place.
    regions: sumBy(period, REGION, data.regions),
    products: sumBy(rows, PRODUCT, data.products).filter((p) => p.revenue > 0).slice(0, 8),
    risk: data.risk
      .filter((c) => region === "all" || c.region === region)
      .map((c) => ({ ...c, code: data.customers[c.customer], regionName: data.regions[c.region] })),
  };
}

const sorters = {
  code: (a, b) => a.code.localeCompare(b.code),
  region: (a, b) => a.regionName.localeCompare(b.regionName),
  lastOrder: (a, b) => a.lastOrder.localeCompare(b.lastOrder),
  usualGap: (a, b) => a.usualGap - b.usualGap,
  daysSince: (a, b) => a.daysSince - b.daysSince,
  level: (a, b) => LEVELS[b.level] - LEVELS[a.level],
};

export function sortCustomers(customers, { key, direction }) {
  const sign = direction === "ascending" ? 1 : -1;
  return [...customers].sort((a, b) => sign * sorters[key](a, b) || b.daysSince - a.daysSince || a.code.localeCompare(b.code));
}

export function toCsv(customers) {
  const lines = customers.map((c) => [c.code, c.regionName, c.lastOrder, c.usualGap, c.daysSince, c.level].join(","));
  return ["Customer,Region,Last order,Usual interval (days),Days since last order,Risk", ...lines].join("\r\n") + "\r\n";
}
