# Valgan Crawler & TradeOS India — Unified Repository

This repository consolidates both core platforms:

1. **`tradeos/`** — **TradeOS India (Node.js / Express / Crawlers / B2B Procurement Portal)**
   - Dedicated 24/7 NIC Primary Portals Engine (`eprocure.gov.in` & `etenders.gov.in`) with institution-wise reconciliation JSON/CSV & live logs
   - GeM, Bihar, SPMCIL & State GePNIC active + awarded contract harvesters
   - Autonomous 6-hour Dedup Brain (`dedup_brain.js`)
   - Native PDF/Image BOQ OCR analyzer (`doc_analyzer_service.js`, `ai_intelligence_service.js`)
   - 6-role onboarding, RBAC, GST Tax Invoice engine (`SAC 998314`), Stage 3 commercial adapters (`integrations_service.js`), PostgreSQL 16 schema, automated backup & Stage 2 load-test suite

2. **`ai-memory-backend/`** — **Valgan AI Memory Backend (Laravel / PHP)**
   - Full source code exported cleanly from `hellovalgan/Ai-Memory-Backend` (`main` branch), including supplier suggestion, RFQ, BOQ, and image-based procurement modules.

> **Security Note:** All `.env` secrets, runtime databases (`data/`), `node_modules/`, and `vendor/` directories are strictly excluded. Copy `.env.example` to `.env` before deployment.
