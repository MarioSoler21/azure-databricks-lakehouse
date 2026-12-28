import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildReport, sortCustomers, toCsv } from "../src/report.js";

const data = JSON.parse(readFileSync(new URL("../public/sample.json", import.meta.url), "utf8"));
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);
const sum = (list) => list.reduce((total, x) => total + x.revenue, 0);

test("the sample is marked as sample data", () => assert.equal(data.sample, true));

test("every section adds up to the same revenue", () => {
  for (const range of [30, 90, "all"]) {
    const report = buildReport(data, { range, region: "all" });
    near(sum(report.points), report.now.revenue);
    near(sum(report.regions), report.now.revenue);
  }
  near(buildReport(data, { range: "all", region: "all" }).now.revenue, data.sales.reduce((t, r) => t + r[6], 0));
});

test("regions split the total and stay listed when one is selected", () => {
  const all = buildReport(data, { range: 90, region: "all" });
  const parts = data.regions.map((_, region) => buildReport(data, { range: 90, region }));
  near(parts.reduce((t, p) => t + p.now.revenue, 0), all.now.revenue);
  assert.equal(parts[0].regions.length, data.regions.length);
});

test("the earlier period has the same length, and 'all' has none", () => {
  const month = buildReport(data, { range: 30, region: "all" });
  assert.equal(month.points.length, 30);
  near(month.before.revenue + month.now.revenue, data.sales.filter((r) => r[1] >= 120).reduce((t, r) => t + r[6], 0));
  assert.equal(buildReport(data, { range: "all", region: "all" }).before, null);
});

test("risk sorts by severity, not by letter", () => {
  const { risk } = buildReport(data, { range: 30, region: "all" });
  const levels = sortCustomers(risk, { key: "level", direction: "descending" }).map((c) => c.level);
  assert.deepEqual([...new Set(levels)], ["High", "Medium", "Low"]);
  assert.equal(toCsv(risk).trim().split("\r\n").length, risk.length + 1);
});
