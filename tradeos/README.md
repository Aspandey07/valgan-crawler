# TradeOS India — Government Tender Intelligence & B2B Procurement Platform

Commercial-grade Indian government tender discovery, awarded-contract analytics, BOQ/PDF document intelligence, and 6-role B2B infrastructure procurement platform.

## Core Modules & Architecture

| Module | File(s) | Description |
|---|---|---|
| **Web & API Server** | `server.js` | Express REST API bound to `127.0.0.1:5050` behind Apache TLS 1.3 with OWASP headers & sliding-window rate limiting |
| **Storage Engine** | `storage.js` | Low-RAM hybrid storage & fast disk-indexed search/CSV export across active & awarded tenders |
| **Primary NIC Portals Engine** | `nic_primary_harvester.js` | Dedicated 24/7 continuous crawler for `https://eprocure.gov.in` & `https://etenders.gov.in` (250 pages/org pagination, corrigenda/extensions/cancellations updater, NIC maintenance auto-recovery, institution-wise reconciliation JSON/CSV & live logs) |
| **GeM & State Crawlers** | `crawler_rotator.js`, `gem_live_harvester.js`, `gem_state_awarded_harvester.js`, `bihar_crawler_enhanced.js`, `crawler_engine.js` | Live active & awarded contract harvesters across GeM, Bihar, SPMCIL, and State GePNIC portals |
| **Autonomous Dedup Brain** | `dedup_brain.js` | Scheduled 6-hour zero-RAM-idle deduplication & atomic storage cleaner |
| **Document & Image OCR Intelligence** | `doc_analyzer_service.js`, `ai_intelligence_service.js` | Native `poppler-utils` + `tesseract-ocr` PDF/image BOQ analyzer with OpenAI/Gemini support |
| **6-Role Accounts, Auth & GST Billing** | `auth_service.js`, `profile_service.js`, `support_service.js` | 6 stakeholder roles, RBAC, GST Tax Invoice engine (`SAC 998314`, CGST/SGST/IGST), self-serve cancellation, support desk & Admin approvals |
| **Stage 3 Commercial Adapters** | `integrations_service.js` | Plug-and-play `.env` adapters for Razorpay/Cashfree, MSG91/Fast2SMS OTP, Meta WhatsApp Cloud API v20.0, and Cashfree/Surepass PAN/GSTIN/Bank KYC |
| **Frontend Portal** | `public/` | Responsive web app (`index.html`, `auth_paywall.js`, `profile_portal.js`, `legal_support.js`, `admin.html`) |
| **Stage 2 Production Ops** | `scripts/postgres_schema.sql`, `scripts/backup_tradeos.sh`, `scripts/load_test_tradeos.js` | PostgreSQL 16 schema, automated daily backup script, and concurrency load tester |

## Live Audit & Verification Endpoints

- `GET /api/nic/reconciliation` — Live `eprocure.gov.in` & `etenders.gov.in` institution-wise coverage & missing report (JSON)
- `GET /api/nic/reconciliation?format=csv` — Excel-ready institution-wise missing gap report (CSV)
- `GET /api/nic/logs` — Live UTC-timestamped NIC crawler logs
- `GET /api/system/readiness` — Full Stage 1–4 commercial readiness matrix & concurrency load-test metrics
- `GET /api/dedup/status` — Autonomous deduplication telemetry

## Configuration

Copy `.env.example` to `.env` (`chmod 600 .env`) and provision company-owned credentials for Stage 2–3 activation. All secrets and runtime databases are excluded from Git via `.gitignore`.
