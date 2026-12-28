import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildReport, movingAverage, quantile, regression, sortCustomers, std, toCsv } from "../src/report.js";

const data = JSON.parse(readFileSync(new URL("../public/sample.json", import.meta.url), "utf8"));
const near = (a, b, tolerance = 0.01) => assert.ok(Math.abs(a - b) < tolerance, `${a} is not ${b}`);
const total = (list, key = "revenue") => list.reduce((t, x) => t + x[key], 0);
const ALL = { regions: [], categories: [] };

test("the sample is marked as sample data and every product has a category", () => {
  assert.equal(data.sample, true);
  assert.equal(data.productCategory.length, data.products.length);
  assert.ok(data.productCategory.every((c) => c >= 0 && c < data.categories.length));
});

test("every section adds up to the same revenue", () => {
  for (const range of [30, 60, 90, "all"]) {
    const r = buildReport(data, { range, ...ALL });
    near(total(r.days), r.now.revenue);
    near(total(r.regions), r.now.revenue);
    near(total(r.categories), r.now.revenue);
    near(total(r.pareto), r.now.revenue);
    assert.equal(total(r.histogram.bins, "count"), r.now.orders);
  }
  near(buildReport(data, { range: "all", ...ALL }).now.revenue, data.sales.reduce((t, r) => t + r[6], 0));
});

test("regions and categories split the total, and stay listed when one is selected", () => {
  const all = buildReport(data, { range: 90, ...ALL });
  const byRegion = data.regions.map((_, i) => buildReport(data, { range: 90, regions: [i], categories: [] }));
  near(total(byRegion.map((r) => r.now)), all.now.revenue);
  assert.equal(byRegion[0].regions.length, data.regions.length);
  const byCategory = data.categories.map((_, i) => buildReport(data, { range: 90, regions: [], categories: [i] }));
  near(total(byCategory.map((r) => r.now)), all.now.revenue);
  assert.equal(byCategory[0].categories.length, data.categories.length);
  near(buildReport(data, { range: 90, regions: [0, 1], categories: [] }).now.revenue, byRegion[0].now.revenue + byRegion[1].now.revenue);
});

test("the earlier period has the same length, and 'all' has none", () => {
  const month = buildReport(data, { range: 30, ...ALL });
  assert.equal(month.days.length, 30);
  near(month.before.revenue, total(month.days, "previous"));
  near(month.before.revenue + month.now.revenue, data.sales.filter((r) => r[1] >= 120).reduce((t, r) => t + r[6], 0));
  assert.equal(buildReport(data, { range: "all", ...ALL }).before, null);
});

test("statistics helpers", () => {
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
  near(std([2, 4, 4, 4, 5, 5, 7, 9]), 2.138, 0.001);
  const fit = regression([1, 3, 5, 7]);
  near(fit.slope, 2);
  near(fit.r2, 1);
  assert.deepEqual(movingAverage([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]);
});

test("pareto and concentration are consistent", () => {
  const { pareto, stats } = buildReport(data, { range: "all", ...ALL });
  near(pareto.at(-1).cumulative, 1);
  assert.ok(pareto.every((p, i) => i === 0 || p.revenue <= pareto[i - 1].revenue));
  assert.ok(stats.top20 >= 0.2 && stats.top20 <= 1);
  assert.ok(stats.hhi >= 1 / data.regions.length - 1e-9 && stats.hhi <= 1);
});

test("risk sorts by severity, not by letter", () => {
  const { risk } = buildReport(data, { range: 30, ...ALL });
  const levels = sortCustomers(risk, { key: "level", direction: "descending" }).map((c) => c.level);
  assert.deepEqual([...new Set(levels)], ["High", "Medium", "Low"]);
  assert.equal(toCsv(risk).trim().split("\r\n").length, risk.length + 1);
});
