# TradeOS India & Valgan AI Memory Backend

Production-ready repository containing the complete **TradeOS India** Government Tender Intelligence & B2B Procurement Platform at the root, alongside the **Valgan AI Memory Backend** (`ai-memory-backend/`).

## Repository Layout

- **Root (`/`) — TradeOS India (Complete Stages 1–4 Production Platform):**
  - `server.js` — Hardened Express API (`127.0.0.1:5050` behind Apache TLS 1.3, OWASP headers, sliding-window rate limiters)
  - `nic_primary_harvester.js` — Dedicated 24/7 crawler for `https://eprocure.gov.in` & `https://etenders.gov.in` (250 pages/org pagination, corrigenda/extensions/cancellations updater, NIC maintenance auto-recovery, JSON/CSV reconciliation & live logs)
  - `crawler_rotator.js`, `gem_live_harvester.js`, `gem_state_awarded_harvester.js`, `bihar_crawler_enhanced.js`, `gepnic_detail_parser.js`, `mass_awarded_harvester.js`, `crawler_engine.js`, `igmk_awarded_crawler/` — Active & awarded contract harvesters across GeM, Bihar, SPMCIL & State GePNIC portals
  - `dedup_brain.js` — Scheduled 6-hour autonomous deduplication engine
  - `doc_analyzer_service.js`, `ai_intelligence_service.js` — Native PDF/Image OCR BOQ analyzer (`poppler-utils` + `tesseract-ocr`) with OpenAI/Gemini support
  - `auth_service.js`, `profile_service.js`, `support_service.js`, `marketplace_service.js` — 6-role onboarding, RBAC, GST Tax Invoice engine (`SAC 998314`), support desk & B2B marketplace
  - `integrations_service.js` — Plug-and-play Stage 3 commercial adapters (Razorpay/Cashfree, MSG91/Fast2SMS OTP, Meta WhatsApp Business Cloud API v20.0, Cashfree/Surepass PAN/GSTIN/Bank KYC)
  - `public/` — Complete responsive web frontend (`index.html`, `auth_paywall.js`, `profile_portal.js`, `legal_support.js`, `marketplace.js`, `ai_studio.js`, `admin.html`)
  - `org_database/` — Indian Government Organisations master dataset
  - `scripts/` — Stage 2 PostgreSQL 16 schema (`postgres_schema.sql`), daily backup script (`backup_tradeos.sh`), concurrency load tester (`load_test_tradeos.js`), and audit tools
  - `.env.example` — Complete environment configuration template

- **`ai-memory-backend/` — Valgan AI Memory Backend (Laravel / PHP):**
  - Clean source code exported from `hellovalgan/Ai-Memory-Backend` (`main`), including supplier suggestion, RFQ, BOQ, and image-based procurement modules.

## Live Audit & Verification Endpoints

- `GET /api/nic/reconciliation` — Live `eprocure.gov.in` & `etenders.gov.in` institution-wise coverage & missing report (JSON)
- `GET /api/nic/reconciliation?format=csv` — Excel-ready institution-wise missing-gap report (CSV)
- `GET /api/nic/logs` — Live UTC-timestamped NIC crawler logs
- `GET /api/system/readiness` — Full Stage 1–4 commercial readiness & concurrency load-test report
- `GET /api/dedup/status` — Autonomous deduplication telemetry

## Quick Start

```bash
cp .env.example .env && chmod 600 .env
npm install
pm2 start ecosystem.config.js
```
