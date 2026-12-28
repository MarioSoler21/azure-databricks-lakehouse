// Interactive map of the Azure Databricks engine behind the dashboard.
import { useState } from "react";

const NODES = {
  app: { x: 30, y: 120, w: 130, h: 46, title: "Ordering app", sub: "Postgres · read-only", kind: "source",
    text: "A read-only session pulls orders, lines, products and customers. Names, tax IDs, addresses and notes are never selected.", facts: ["extraer_app.py", "no PII"] },
  synth: { x: 30, y: 186, w: 130, h: 46, title: "Synthetic orders", sub: "Python generator", kind: "source",
    text: "generar_demo.py builds a fictional distributor; ampliar.py extends real history with the same buying patterns.", facts: ["origen = SINTETICO", "180 days"] },
  csv: { x: 30, y: 252, w: 130, h: 46, title: "CSV export", sub: "anonymised locally", kind: "source",
    text: "convertir_csv.py drops names and sellers on your own computer and replaces each customer with a keyed code before upload.", facts: ["HMAC codes", "runs offline"] },

  landing: { x: 230, y: 392, w: 150, h: 54, title: "landing/", sub: "ADLS Gen2 container", kind: "storage",
    text: "Raw JSON files land here, one folder per entity and day. Exposed to Unity Catalog as an external volume.", facts: ["hierarchical namespace", "shared keys disabled"] },
  lake: { x: 560, y: 392, w: 190, h: 54, title: "lakehouse/", sub: "Delta tables · ADLS Gen2", kind: "storage",
    text: "Every Delta table of the catalog lives in this container. Only the access connector identity can write to it.", facts: ["Delta Lake", "Storage Blob Data Contributor"] },

  bronze: { x: 230, y: 196, w: 120, h: 70, title: "Bronze", sub: "raw · append-only", kind: "step", time: "62 s",
    text: "Auto Loader (cloudFiles, availableNow) picks up only new files and appends them as Delta with ingestion time. Checkpoints live in a managed volume.", facts: ["2,266 orders", "7,773 lines"] },
  silver: { x: 380, y: 196, w: 120, h: 70, title: "Silver", sub: "typed · deduplicated", kind: "step", time: "18 s",
    text: "Pure functions clean and type each entity; MERGE upserts by key; the customer dimension keeps history as SCD Type 2.", facts: ["30 duplicates removed", "SCD2 dim_cliente"] },
  quality: { x: 530, y: 196, w: 120, h: 70, title: "Quality gate", sub: "6 rules", kind: "gate", time: "10 s",
    text: "Six rules: duplicate orders, lines without an order, lines without a product, orders without a customer, duplicate fact rows and invalid amounts. Any failure stops the job before Gold.", facts: ["6 / 6 passed", "fail = stop"] },
  gold: { x: 680, y: 196, w: 120, h: 70, title: "Gold", sub: "star schema · KPIs", kind: "step", time: "17 s",
    text: "fact_ventas joined to the customer version valid on the order date, kpi_diario per region, and clientes_en_riesgo from each customer's usual interval.", facts: ["7,338 sales lines", "80 customers scored"] },

  workspace: { x: 230, y: 62, w: 140, h: 46, title: "Workspace", sub: "Premium · notebooks", kind: "control",
    text: "Notebooks and the shared transformaciones.py are uploaded by Terraform to /Shared/lakehouse, so code and infrastructure ship together.", facts: ["databricks_notebook", "workspace_file"] },
  jobs: { x: 400, y: 62, w: 140, h: 46, title: "Jobs", sub: "4 chained tasks", kind: "control",
    text: "One serverless job runs bronze → silver → quality → gold, each task depending on the previous one. Daily 05:00 America/Tegucigalpa, paused by default.", facts: ["serverless", "cron 0 0 5 * * ?"] },
  uc: { x: 570, y: 62, w: 170, h: 46, title: "Unity Catalog", sub: "catalog · schemas · volumes", kind: "control",
    text: "One catalog with bronze, silver and gold schemas, an external landing volume and a managed checkpoints volume. Governs every read and write.", facts: ["storage credential", "external locations"] },

  connector: { x: 818, y: 392, w: 132, h: 54, title: "Access connector", sub: "managed identity", kind: "identity",
    text: "A system-assigned identity Databricks uses to reach storage. No keys or secrets exist anywhere: Entra ID and RBAC only.", facts: ["no secrets", "RBAC"] },
  dash: { x: 840, y: 196, w: 110, h: 70, title: "Dashboard", sub: "React · SVG", kind: "out",
    text: "This page. The sample uses the same functions as the lakehouse over synthetic data and ships as a single HTML file.", facts: ["no chart library", "sample data"] },
  tf: { x: 230, y: 4, w: 720, h: 36, title: "Terraform", sub: "azurerm + databricks providers · remote state in Azure Storage", kind: "iac",
    text: "One terraform apply creates the resource group, storage, workspace, connector, role assignments, catalog, schemas, volumes, code and the job.", facts: ["27 resources", "state in rg-tfstate"] },
};

const FLOWS = [
  ["M160,143 C195,143 195,419 230,419", "src"],
  ["M160,209 C195,209 195,419 230,419", "src"],
  ["M160,275 C195,275 195,419 230,419", "src"],
  ["M290,392 L290,266", "data"],
  ["M350,231 L380,231", "data"],
  ["M500,231 L530,231", "data"],
  ["M650,231 L680,231", "data"],
  ["M800,231 L840,231", "data"],
  ["M440,266 C440,330 620,330 640,392", "write"],
  ["M740,266 C740,330 680,340 680,392", "write"],
  ["M750,419 L818,419", "id"],
  ["M470,108 L470,176", "ctl"],
];

const LEGEND = [["source", "Source"], ["storage", "Storage"], ["step", "Compute"], ["control", "Control plane"], ["identity", "Identity"], ["iac", "IaC"]];

export default function Engine() {
  const [active, setActive] = useState("quality");
  const n = NODES[active];
  return (
    <div className="engine">
      <div className="engine-map">
        <svg viewBox="0 0 960 470" role="img" aria-label="Architecture of the Azure Databricks lakehouse">
          <defs>
            <pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#1e293b" /></pattern>
            <filter id="neon"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          </defs>
          <rect width="960" height="470" fill="url(#dots)" />
          <rect className="zone" x="214" y="48" width="742" height="70" rx="12" />
          <text className="zone-label" x="226" y="60">DATABRICKS CONTROL PLANE</text>
          <rect className="zone" x="214" y="176" width="606" height="104" rx="12" />
          <text className="zone-label" x="226" y="190">SERVERLESS COMPUTE PLANE · Spark + Delta</text>
          <rect className="zone" x="214" y="372" width="742" height="94" rx="12" />
          <text className="zone-label" x="226" y="386">YOUR AZURE SUBSCRIPTION · rg-lakehouse</text>

          {FLOWS.map(([d, kind], i) => (
            <g key={d}>
              <path d={d} className={`flow ${kind}`} />
              <circle r="3.2" className={`pulse ${kind}`} filter="url(#neon)">
                <animateMotion dur={`${2.4 + (i % 4) * 0.35}s`} repeatCount="indefinite" path={d} begin={`${(i * 0.27) % 2}s`} />
              </circle>
            </g>
          ))}

          {Object.entries(NODES).map(([key, node]) => (
            <g key={key} className={`node ${node.kind} ${active === key ? "on" : ""}`} tabIndex={0} role="button" aria-pressed={active === key}
              aria-label={`${node.title}: ${node.sub}`} onClick={() => setActive(key)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setActive(key))}
              onPointerEnter={() => setActive(key)}>
              <rect x={node.x} y={node.y} width={node.w} height={node.h} rx={node.kind === "gate" ? 18 : 9} />
              <text className="n-title" x={node.x + 12} y={node.y + (node.kind === "iac" ? 23 : node.h > 50 ? 26 : 20)}>{node.title}</text>
              <text className="n-sub" x={node.x + (node.kind === "iac" ? 96 : 12)} y={node.y + (node.kind === "iac" ? 22 : node.h > 50 ? 44 : 36)}>{node.sub}</text>
              {node.time && <text className="n-time" x={node.x + node.w - 10} y={node.y + node.h - 10} textAnchor="end">{node.time}</text>}
            </g>
          ))}
        </svg>
      </div>
      <aside className="engine-card" aria-live="polite">
        <p className={`kicker ${n.kind}`}>{LEGEND.find(([k]) => k === n.kind)?.[1] ?? (n.kind === "gate" ? "Compute" : "Output")}</p>
        <h3>{n.title}{n.time && <span className="time">{n.time}</span>}</h3>
        <p>{n.text}</p>
        <ul role="list">{n.facts.map((f) => <li key={f}>{f}</li>)}</ul>
        <div className="engine-legend">
          {LEGEND.map(([k, label]) => <span key={k}><i className={k} />{label}</span>)}
        </div>
      </aside>
    </div>
  );
}
