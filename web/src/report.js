// Every number on the dashboard comes from here. No React, so it is easy to test.
const DAY = 86_400_000;
const LEVELS = { High: 0, Medium: 1, Low: 2 };
const [ORDER, DAY_INDEX, CUSTOMER, REGION, PRODUCT, UNITS, REVENUE] = [0, 1, 2, 3, 4, 5, 6];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const isoDate = (data, day) => new Date(Date.parse(`${data.start}T00:00:00Z`) + day * DAY).toISOString().slice(0, 10);
const weekday = (data, day) => (new Date(Date.parse(`${data.start}T00:00:00Z`) + day * DAY).getUTCDay() + 6) % 7;

// ---------- small statistics helpers ----------
const sum = (xs) => xs.reduce((t, x) => t + x, 0);
export const mean = (xs) => (xs.length ? sum(xs) / xs.length : 0);
export function quantile(xs, q) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo);
}
export function std(xs) {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1));
}
/** Least squares y = a + b·x over x = 0..n-1. */
export function regression(ys) {
  const n = ys.length;
  if (n < 2) return { slope: 0, intercept: ys[0] ?? 0, r2: 0 };
  const mx = (n - 1) / 2;
  const my = mean(ys);
  let sxy = 0, sxx = 0, syy = 0;
  ys.forEach((y, x) => { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; });
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx, r2: syy ? (sxy * sxy) / (sxx * syy) : 0 };
}
export function movingAverage(ys, window = 7) {
  return ys.map((_, i) => (i + 1 < window ? null : mean(ys.slice(i + 1 - window, i + 1))));
}

function totals(rows) {
  const revenue = sum(rows.map((r) => r[REVENUE]));
  const orders = new Set(rows.map((r) => r[ORDER])).size;
  return {
    revenue,
    orders,
    customers: new Set(rows.map((r) => r[CUSTOMER])).size,
    units: sum(rows.map((r) => r[UNITS])),
    average: orders ? revenue / orders : 0,
  };
}

function daily(rows, first, length) {
  const days = Array.from({ length }, () => ({ revenue: 0, orders: new Set(), customers: new Set() }));
  for (const r of rows) {
    const d = days[r[DAY_INDEX] - first];
    if (!d) continue;
    d.revenue += r[REVENUE];
    d.orders.add(r[ORDER]);
    d.customers.add(r[CUSTOMER]);
  }
  return days.map((d) => ({ revenue: d.revenue, orders: d.orders.size, customers: d.customers.size, average: d.orders.size ? d.revenue / d.orders.size : 0 }));
}

function histogram(values, bins = 14) {
  if (!values.length) return { bins: [], width: 0 };
  const top = quantile(values, 0.98); // the long tail goes in the last bin
  const raw = Math.max(top / bins, 1);
  const power = 10 ** Math.floor(Math.log10(raw));
  const width = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw);
  const counts = Array.from({ length: bins }, (_, i) => ({ from: i * width, to: (i + 1) * width, count: 0 }));
  for (const v of values) counts[Math.min(bins - 1, Math.floor(v / width))].count += 1;
  return { bins: counts, width };
}

/**
 * range: 30, 60, 90 or "all".
 * regions, categories: arrays of indexes; an empty array means "all".
 */
export function buildReport(data, { range, regions = [], categories = [] }) {
  const last = data.sales.reduce((max, r) => Math.max(max, r[DAY_INDEX]), 0);
  const first = range === "all" ? 0 : Math.max(0, last - range + 1);
  const length = last - first + 1;
  const hasPrevious = range !== "all" && first - length >= 0;

  const inRegion = (r) => !regions.length || regions.includes(r[REGION]);
  const inCategory = (r) => !categories.length || categories.includes(data.productCategory[r[PRODUCT]]);
  const between = (from, to) => data.sales.filter((r) => r[DAY_INDEX] >= from && r[DAY_INDEX] <= to && inCategory(r));

  const period = between(first, last); // every region, so the region chart can still be clicked
  const previous = hasPrevious ? between(first - length, first - 1) : [];
  const rows = period.filter(inRegion);
  const prevRows = previous.filter(inRegion);

  const days = daily(rows, first, length);
  const prevDays = hasPrevious ? daily(prevRows, first - length, length) : null;
  const revenueByDay = days.map((d) => d.revenue);
  const fit = regression(revenueByDay);
  const ma = movingAverage(revenueByDay);

  // Orders and their values
  const orderValue = new Map();
  for (const r of rows) orderValue.set(r[ORDER], (orderValue.get(r[ORDER]) ?? 0) + r[REVENUE]);
  const values = [...orderValue.values()];

  // Regions: now vs before. Colour follows the region id, never the rank.
  const regionNow = data.regions.map(() => 0);
  const regionBefore = data.regions.map(() => 0);
  for (const r of period) regionNow[r[REGION]] += r[REVENUE];
  for (const r of previous) regionBefore[r[REGION]] += r[REVENUE];
  const regionList = data.regions
    .map((name, id) => ({ id, name, revenue: regionNow[id], before: hasPrevious ? regionBefore[id] : null }))
    .sort((a, b) => b.revenue - a.revenue);
  const regionTotal = sum(regionNow) || 1;
  const hhi = sum(regionNow.map((v) => (v / regionTotal) ** 2)); // 1/n = even, 1 = one region

  // Categories in the selected regions, before the category filter, so every slice stays clickable
  const categoryRevenue = data.categories.map(() => 0);
  for (const r of data.sales) {
    if (r[DAY_INDEX] >= first && r[DAY_INDEX] <= last && inRegion(r)) categoryRevenue[data.productCategory[r[PRODUCT]]] += r[REVENUE];
  }
  const categoryTotal = sum(categoryRevenue) || 1;

  // Weekday x region: average revenue per calendar day
  const weekdayCount = WEEKDAYS.map(() => 0);
  for (let d = first; d <= last; d++) weekdayCount[weekday(data, d)] += 1;
  const cells = data.regions.map(() => WEEKDAYS.map(() => 0));
  for (const r of period) cells[r[REGION]][weekday(data, r[DAY_INDEX])] += r[REVENUE];
  const heatmap = cells.map((row, region) => ({
    region,
    name: data.regions[region],
    values: row.map((v, w) => (weekdayCount[w] ? v / weekdayCount[w] : 0)),
  }));

  // Pareto of customers
  const byCustomer = new Map();
  for (const r of rows) byCustomer.set(r[CUSTOMER], (byCustomer.get(r[CUSTOMER]) ?? 0) + r[REVENUE]);
  const ranked = [...byCustomer.entries()].sort((a, b) => b[1] - a[1]);
  const customerTotal = sum(ranked.map(([, v]) => v)) || 1;
  let running = 0;
  const pareto = ranked.map(([customer, revenue], i) => {
    running += revenue;
    return { code: data.customers[customer], revenue, cumulative: running / customerTotal, rank: i + 1 };
  });
  const top20 = pareto[Math.max(0, Math.ceil(pareto.length * 0.2) - 1)]?.cumulative ?? 0;
  const for80 = (pareto.findIndex((p) => p.cumulative >= 0.8) + 1) || pareto.length;

  // Products
  const productRevenue = new Map();
  const productUnits = new Map();
  for (const r of rows) {
    productRevenue.set(r[PRODUCT], (productRevenue.get(r[PRODUCT]) ?? 0) + r[REVENUE]);
    productUnits.set(r[PRODUCT], (productUnits.get(r[PRODUCT]) ?? 0) + r[UNITS]);
  }
  const now = totals(rows);
  const products = [...productRevenue.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([id, revenue]) => ({ id, name: data.products[id], category: data.productCategory[id], revenue, units: productUnits.get(id), share: now.revenue ? revenue / now.revenue : 0 }));

  const best = revenueByDay.reduce((b, v, i) => (v > b.revenue ? { revenue: v, i } : b), { revenue: -1, i: 0 });
  const dailyMean = mean(revenueByDay);
  const dailyStd = std(revenueByDay);

  return {
    from: isoDate(data, first),
    to: isoDate(data, last),
    length,
    now,
    before: hasPrevious ? totals(prevRows) : null,
    days: days.map((d, i) => ({ date: isoDate(data, first + i), ...d, ma7: ma[i], trend: fit.intercept + fit.slope * i, previous: prevDays ? prevDays[i].revenue : null })),
    stats: {
      dailyMean,
      dailyMedian: quantile(revenueByDay, 0.5),
      dailyStd,
      cv: dailyMean ? dailyStd / dailyMean : 0,
      slope: fit.slope,
      weeklyGrowth: dailyMean ? (fit.slope * 7) / dailyMean : 0,
      r2: fit.r2,
      bestDay: { date: isoDate(data, first + best.i), revenue: best.revenue },
      orderMean: mean(values),
      orderMedian: quantile(values, 0.5),
      orderP90: quantile(values, 0.9),
      hhi,
      top20,
      for80,
      customerCount: pareto.length,
    },
    regions: regionList,
    categories: data.categories.map((name, id) => ({ id, name, revenue: categoryRevenue[id], share: categoryRevenue[id] / categoryTotal })),
    heatmap,
    pareto,
    histogram: histogram(values),
    products,
    risk: data.risk
      .filter((c) => !regions.length || regions.includes(c.region))
      .map((c) => ({ ...c, code: data.customers[c.customer], regionName: data.regions[c.region] })),
  };
}

const sorters = {
  code: (a, b) => a.code.localeCompare(b.code),
  region: (a, b) => a.regionName.localeCompare(b.regionName),
  lastOrder: (a, b) => a.lastOrder.localeCompare(b.lastOrder),
  usualGap: (a, b) => a.usualGap - b.usualGap,
  daysSince: (a, b) => a.daysSince - b.daysSince,
  ratio: (a, b) => a.daysSince / a.usualGap - b.daysSince / b.usualGap,
  level: (a, b) => LEVELS[b.level] - LEVELS[a.level],
};

export function sortCustomers(customers, { key, direction }) {
  const sign = direction === "ascending" ? 1 : -1;
  return [...customers].sort((a, b) => sign * sorters[key](a, b) || b.daysSince - a.daysSince || a.code.localeCompare(b.code));
}

export function toCsv(customers) {
  const lines = customers.map((c) => [c.code, c.regionName, c.lastOrder, c.usualGap, c.daysSince, (c.daysSince / c.usualGap).toFixed(2), c.level].join(","));
  return ["Customer,Region,Last order,Usual interval (days),Days since last order,Ratio,Risk", ...lines].join("\r\n") + "\r\n";
}
