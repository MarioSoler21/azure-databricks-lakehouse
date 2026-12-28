// Writes docs/sample-report.html: the whole report in one file that opens with a double click.
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const assets = readdirSync(new URL("dist-single/assets/", root));
const asset = (end) => read(`dist-single/assets/${assets.find((name) => name.endsWith(end))}`);
const safe = (code) => code.replaceAll("</script", "<\\/script");
const data = read("public/sample.json").trim();
if (JSON.parse(data).sample !== true) throw new Error("Only sample data may go into the public file.");

const html = read("dist-single/index.html")
  .replace(/<script src="[^"]*theme\.js"><\/script>/, () => `<script>${safe(read("public/theme.js"))}</script>`)
  .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${asset(".css")}</style>`)
  .replace(/<script type="module"[^>]*><\/script>/, "")
  .replace("</body>", () => `<script type="application/json" id="report-data">${data.replaceAll("<", "\\u003c")}</script>\n<script type="module">${safe(asset(".js"))}</script>\n</body>`);
if (/(src|href)="\.\/(assets|theme)/.test(html)) throw new Error("Some files were not inlined.");
writeFileSync(new URL("../docs/sample-report.html", root), html);
rmSync(new URL("dist-single/", root), { recursive: true });
console.log(`docs/sample-report.html ${Math.round(html.length / 1024)} KB`);
