<p align="center">
  <img src="docs/banner.svg" alt="Azure Databricks Lakehouse: landing, bronze, silver, quality gate, gold and dashboard" width="100%">
</p>

<p align="center">
  <a href="https://github.com/MarioSoler21/azure-databricks-lakehouse/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/MarioSoler21/azure-databricks-lakehouse/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Terraform" src="https://img.shields.io/badge/Terraform-IaC-7B42BC?logo=terraform&logoColor=white">
  <img alt="Azure" src="https://img.shields.io/badge/Azure-ADLS%20Gen2-0078D4?logo=microsoftazure&logoColor=white">
  <img alt="Databricks" src="https://img.shields.io/badge/Databricks-Serverless-FF3621?logo=databricks&logoColor=white">
  <img alt="Delta Lake" src="https://img.shields.io/badge/Delta%20Lake-Medallion-00ADD4?logo=delta&logoColor=white">
  <img alt="PySpark" src="https://img.shields.io/badge/PySpark-tested-E25A1C?logo=apachespark&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React%2019-no%20chart%20lib-61DAFB?logo=react&logoColor=black">
</p>

<p align="center">
  <b>End-to-end data platform on Azure</b>: Terraform provisions storage, Databricks, Unity Catalog, identity and a serverless job;<br>
  PySpark turns raw B2B orders into a star schema; an interactive dashboard turns Gold into statistics and churn risk.
</p>

<p align="center">
  <a href="docs/sample-report.html"><b>Dashboard (single HTML file)</b></a> ·
  <a href="#-architecture"><b>Architecture</b></a> ·
  <a href="#-infrastructure-as-code"><b>Terraform</b></a> ·
  <a href="#-quick-start"><b>Quick start</b></a>
</p>

---

## The dashboard

![Dashboard: KPIs with period-over-period change, daily revenue with previous period and 7-day moving average, descriptive statistics, revenue by region, category mix and weekday heatmap](docs/dashboard.png)

Every chart is hand-built SVG, filters cross-link, and the numbers come from the same functions the lakehouse runs.

| Panel | Question it answers | Technique |
|---|---|---|
| **KPIs** | Are we up or down? | Period-over-period Δ, weekly sparklines |
| **Daily performance** | What is the trend under the noise? | 7-day moving average, OLS trend line, previous-period overlay |
| **Descriptive stats** | How volatile is demand? | μ, σ, median, coefficient of variation, R², HHI |
| **Region / category** | Where does revenue come from? | Click-to-filter bars and donut, ghost marker for last period |
| **Weekday heatmap** | When does each region buy? | Average revenue per calendar day, sequential scale |
| **Order distribution** | What does a typical order look like? | Histogram with median, mean, P90 |
| **Concentration** | How dependent are we on a few customers? | Lorenz curve, Gini, Pareto 80/20 |
| **Churn risk map** | Who stopped buying? | Days idle vs usual interval, 2× / 3× thresholds |

![Order value histogram, customer Lorenz curve, churn risk scatter and the sortable customers-at-risk table](docs/analytics.png)

> **Filters:** 30 / 60 / 90 days or all · multi-select regions · multi-select categories · risk level focus · sortable table with CSV export.
> All data in the public sample is synthetic.

---

## Architecture

![Interactive engine map inside the dashboard: sources, landing, bronze, silver, quality gate, gold, control plane, Unity Catalog and access connector](docs/engine.png)

```mermaid
flowchart LR
  classDef src fill:#140f2a,stroke:#8b5cf6,color:#e6edf7
  classDef sto fill:#071a14,stroke:#10b981,color:#e6edf7
  classDef cmp fill:#06161c,stroke:#22d3ee,color:#e6edf7
  classDef gate fill:#1c1505,stroke:#fbbf24,color:#e6edf7
  classDef out fill:#0f2a33,stroke:#22d3ee,color:#e6edf7

  A[(Ordering app<br/>Postgres · read-only)]:::src --> L
  G[Synthetic generator]:::src --> L
  C[CSV export<br/>anonymised locally]:::src --> L
  L[(ADLS Gen2<br/>landing/)]:::sto -->|Auto Loader| B[Bronze<br/>append-only]:::cmp
  B -->|clean · MERGE| S[Silver<br/>typed · deduplicated]:::cmp
  S --> Q{Quality gate<br/>6 rules}:::gate
  Q -->|all pass| O[Gold<br/>star schema · KPIs · risk]:::cmp
  Q -.->|any fail| X[job stops]:::gate
  O --> D[Dashboard]:::out
```

| Layer | What happens | Run (serverless, 180 synthetic days) |
|---|---|---|
| **Bronze** | Auto Loader picks up only new JSON files and appends Delta with ingestion time | **62 s** · 2,266 orders · 7,773 lines |
| **Silver** | Typing, cleaning, `MERGE` upserts, SCD Type 2 customer dimension | **18 s** · 30 duplicate orders removed |
| **Quality** | Duplicates, orphans, missing keys, invalid amounts: any failure stops the job | **10 s** · 6 / 6 passed |
| **Gold** | `fact_ventas`, `dim_cliente`, `kpi_diario`, `clientes_en_riesgo` | **17 s** · 7,338 sales lines |

<details>
<summary><b>Job run in Databricks</b></summary>

![Databricks job with four tasks in order, all succeeded](docs/job.png)
</details>

---

## Infrastructure as code

One `terraform apply` builds the whole platform, code and job included. State lives in Azure Storage with Entra ID auth.

```mermaid
flowchart TB
  classDef az fill:#06161c,stroke:#0078d4,color:#e6edf7
  classDef db fill:#1f0d0a,stroke:#ff3621,color:#e6edf7
  classDef id fill:#1c1505,stroke:#fbbf24,color:#e6edf7

  RG[Resource group]:::az --> ST[Storage · ADLS Gen2<br/>shared keys disabled]:::az
  RG --> WS[Databricks workspace<br/>Premium]:::db
  RG --> AC[Access connector<br/>managed identity]:::id
  AC -->|Storage Blob Data Contributor| ST
  AC --> CR[Storage credential]:::db
  CR --> EL[External locations]:::db
  EL --> CAT[Catalog · bronze / silver / gold<br/>volumes]:::db
  WS --> NB[Notebooks + shared module]:::db
  NB --> JOB[Serverless job<br/>4 chained tasks]:::db
```

| Toggle (`terraform.tfvars`) | Default | Effect |
|---|---|---|
| `job_activo` | `false` | Daily 05:00 schedule paused or running |
| `correo_alertas` | `null` | Monthly budget with email alerts |
| `web_activa` | `false` | Optional small VM that serves the dashboard over HTTPS |

**Security by design:** no keys or secrets anywhere, only Entra ID and RBAC · storage account keys disabled · the public dashboard has no path to the lake.

---

## Quick start

```bash
# 1. Remote state (once)
bash scripts/crear_backend.sh

# 2. Platform
cd infra
cp terraform.tfvars.example terraform.tfvars   # set subscription_id
terraform init -backend-config=backend.hcl
terraform apply
cd ..

# 3. Data
python3 ingesta/generar_demo.py --dias 180
bash scripts/subir_datos.sh
```

Then run the job from the `job_url` output. Full walkthrough in Spanish: [GUIA.md](GUIA.md).

```bash
# Dashboard
cd web && npm ci
npm run dev        # local preview
npm test           # every panel adds up to the same revenue
npm run sample     # rebuilds docs/sample-report.html
```

---

## Data and privacy

| Source | How it stays safe |
|---|---|
| **Ordering app** | Read-only session, never selects names, tax IDs, addresses or notes |
| **CSV export** | Anonymised on your own computer with keyed customer codes before upload |
| **Synthetic** | Fictional distributor that follows real buying patterns |

Every row carries `origen` (`REAL` / `SINTETICO`) through to Gold, so real and synthetic sales never mix in a KPI.

## Quality

- **Business rules are pure functions** (`databricks/transformaciones.py`) tested with PySpark in CI.
- **Data checks** stop the job before Gold.
- **CI:** pytest + PySpark, `terraform fmt` / `validate`, dashboard tests and build.

## Layout

```
infra/        Terraform: Azure + Databricks + Unity Catalog + job
databricks/   Notebooks and the tested transformation module
ingesta/      App extraction, anonymiser, synthetic data
scripts/      Remote state and upload helpers
tests/        PySpark tests
web/          React dashboard and its sample data
docs/         Single-file dashboard and README images
```
