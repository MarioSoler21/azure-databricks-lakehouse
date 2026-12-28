# Azure Databricks Lakehouse for B2B orders

A small, reproducible lakehouse on Azure. Terraform creates everything: storage, Databricks, Unity Catalog, permissions, code and the daily job.

**Business question:** how are sales moving by region, and which customers have stopped buying?

```mermaid
flowchart LR
  A[(Ordering app<br/>Postgres)] -->|read only,<br/>no personal data| L
  G[Synthetic orders] --> L[(ADLS Gen2<br/>landing)]
  L -->|Auto Loader| B[Bronze<br/>raw, append only]
  B -->|clean + MERGE| S[Silver<br/>typed, deduplicated]
  S --> Q{Quality checks}
  Q -->|only if all pass| O[Gold<br/>star schema + KPIs]
  O --> W[React report<br/>on a small Azure VM]
```

| Area | What it uses |
|---|---|
| Infrastructure | Terraform with remote state, ADLS Gen2, Azure Databricks, Unity Catalog |
| Processing | PySpark, Delta Lake, Auto Loader, serverless jobs |
| Modeling | Medallion layers, SCD Type 2 customer dimension, star schema |
| Security | Managed identity and Entra ID only, storage account keys disabled |
| Report | React, no chart library, served over HTTPS by a small Azure VM |
| Quality | Unit tests in CI, and data checks that stop the job before Gold is updated |

## Free sample report
See it live: <https://lakehousenv3oji.northcentralus.cloudapp.azure.com>

Or download [docs/sample-report.html](docs/sample-report.html) and open it in a browser. It is the whole report in one file: no account, install or Azure access needed.

![Sales report with a one-sentence summary, date and region filters, and the start of a bar chart of revenue by day.](docs/report.jpg)

Every customer, product and amount in it is made up. The numbers come from the same functions the lakehouse runs, over 180 days of synthetic orders. You can filter by date and region, sort the customers at risk and download them as CSV. It has light and dark themes, works with a keyboard and a screen reader, and fits a phone.

To change it:

```bash
cd web
npm ci
npm run dev       # local preview
npm test          # checks that every section adds up
npm run sample    # rebuilds docs/sample-report.html
```

## Results of a run
Demo data only (180 synthetic days), on serverless compute in North Central US, December 2026.

![Databricks job run with four tasks in order: bronze, silver, quality checks and gold. All of them succeeded.](docs/job.png)

| Step | Execution time | Result |
|---|---|---|
| Bronze | 62 s | 2,266 orders and 7,773 order lines loaded |
| Silver | 18 s | 2,236 orders, after removing 30 that the app sent twice |
| Quality | 10 s | All 6 rules passed |
| Gold | 17 s | 7,338 sales lines from 2,110 orders, without cancelled ones |

Out of 80 customers, 19 were at high risk of having stopped buying, 8 at medium risk and 53 at low risk.

## Design decisions
- **Serverless compute.** Student subscriptions have very few vCPUs, and a small daily job does not need its own cluster.
- **Business rules are pure functions** in `databricks/transformaciones.py`, so they are tested without a Databricks workspace.
- **Sales keep the region the customer had on the purchase date** (SCD Type 2), so history does not change when a customer moves.
- **The public site only has sample data.** Its VM has no access to the lake or to Databricks, no SSH port, and downloads the page from this repository every hour.
- **The job schedule starts paused** to protect the budget.

## Data
No real data is stored in this repository. There are three ways to run it:

- **Demo:** `generar_demo.py` creates a fictional distributor.
- **Real source:** `extraer_app.py` reads orders from a B2B ordering app in a read-only session and never selects names, tax IDs, addresses or notes. `ampliar.py` then adds synthetic history that follows the same buying patterns.
- **CSV export:** `convertir_csv.py` removes names, sellers and notes on your own computer and replaces each customer with a keyed code before anything is uploaded.

Every row carries `origen` (`REAL` or `SINTETICO`) through to Gold, so real and synthetic sales are never mixed in a KPI. Prices carry `precio_fuente` for the same reason.

## Layout
```
infra/        Terraform
databricks/   Notebooks and tested transformations
ingesta/      App extraction and synthetic data
scripts/      Remote state setup and upload
tests/        PySpark tests
web/          React report and its sample data
docs/         Sample report and images for this README
```

Deployment steps (in Spanish): [GUIA.md](GUIA.md)
