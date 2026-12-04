-- ============================================================================
-- TradeOS India — Stage 2 Production PostgreSQL 16 Schema
-- Enforces structural zero-duplicate guarantees (UNIQUE tender_id)
-- and high-speed full-text search via pg_trgm GIN indexes.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Active Live Government Tenders
CREATE TABLE IF NOT EXISTS live_tenders (
    id                  BIGSERIAL PRIMARY KEY,
    tender_id           VARCHAR(128) NOT NULL UNIQUE,
    gov_tender_id       VARCHAR(128),
    title               TEXT NOT NULL,
    work_description    TEXT,
    org_chain           TEXT,
    state               VARCHAR(80) DEFAULT 'National',
    source_zone         VARCHAR(40) NOT NULL, -- mass, bihar, zone1, zone2, zone3
    source_portal       VARCHAR(120),
    tender_category     VARCHAR(80),
    estimated_value_inr NUMERIC(18, 2) DEFAULT 0,
    emd_inr             NUMERIC(18, 2) DEFAULT 0,
    published_at        TIMESTAMPTZ,
    closing_at          TIMESTAMPTZ,
    detail_url          TEXT,
    raw_payload         JSONB,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_live_closing_at ON live_tenders (closing_at DESC);
CREATE INDEX IF NOT EXISTS idx_live_state ON live_tenders (state);
CREATE INDEX IF NOT EXISTS idx_live_zone ON live_tenders (source_zone);
CREATE INDEX IF NOT EXISTS idx_live_title_trgm ON live_tenders USING GIN (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_live_org_trgm ON live_tenders USING GIN (org_chain gin_trgm_ops);

-- 2. Awarded Government Contracts (with L1 / L2 / L3 Bidders JSONB)
CREATE TABLE IF NOT EXISTS awarded_contracts (
    id                  BIGSERIAL PRIMARY KEY,
    tender_id           VARCHAR(128) NOT NULL UNIQUE,
    internal_id         VARCHAR(64),
    title               TEXT NOT NULL,
    ministry            TEXT,
    department          TEXT,
    state               VARCHAR(80) DEFAULT 'National',
    unit_id             VARCHAR(40) DEFAULT 'cppp',
    l1_winner_name      TEXT,
    awarded_value_inr   NUMERIC(18, 2) DEFAULT 0,
    award_date          TIMESTAMPTZ,
    bidders             JSONB DEFAULT '[]'::jsonb,
    detail_url          TEXT,
    award_result_url    TEXT,
    source              VARCHAR(120),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_aw_date ON awarded_contracts (award_date DESC);
CREATE INDEX IF NOT EXISTS idx_aw_value ON awarded_contracts (awarded_value_inr DESC);
CREATE INDEX IF NOT EXISTS idx_aw_winner_trgm ON awarded_contracts USING GIN (l1_winner_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_aw_title_trgm ON awarded_contracts USING GIN (title gin_trgm_ops);

-- 3. Users & Subscriptions
CREATE TABLE IF NOT EXISTS users (
    id                  VARCHAR(40) PRIMARY KEY,
    name                VARCHAR(120) NOT NULL,
    company             VARCHAR(180),
    email               VARCHAR(160) NOT NULL UNIQUE,
    phone               VARCHAR(32),
    gstin               VARCHAR(20),
    stakeholder_type    VARCHAR(40) NOT NULL DEFAULT 'buyer_contractor',
    role                VARCHAR(20) NOT NULL DEFAULT 'user',
    status              VARCHAR(20) NOT NULL DEFAULT 'active',
    password_hash       TEXT NOT NULL,
    plan                VARCHAR(30) NOT NULL DEFAULT 'free',
    plan_expires_at     TIMESTAMPTZ,
    plan_cancelled_at   TIMESTAMPTZ,
    unlocked_tenders    JSONB DEFAULT '[]'::jsonb,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. 6-Role Stakeholder Profiles & Masked KYC Status
CREATE TABLE IF NOT EXISTS stakeholder_profiles (
    id                  VARCHAR(40) PRIMARY KEY,
    user_id             VARCHAR(40) NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    stakeholder_type    VARCHAR(40) NOT NULL,
    company_name        VARCHAR(180),
    contact_person      VARCHAR(120),
    phone               VARCHAR(32),
    email               VARCHAR(160),
    city                VARCHAR(80),
    state               VARCHAR(80),
    gstin               VARCHAR(20),
    pan                 VARCHAR(16),
    annual_turnover     VARCHAR(60),
    categories          JSONB DEFAULT '[]'::jsonb,
    role_details        JSONB DEFAULT '{}'::jsonb,
    kyc_verification    JSONB DEFAULT '{}'::jsonb, -- Masked Aadhaar/Bank only
    kyc_status          VARCHAR(40) DEFAULT 'pending',
    verified_badge      BOOLEAN DEFAULT FALSE,
    verification_score  INT DEFAULT 50,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prof_role ON stakeholder_profiles (stakeholder_type);
CREATE INDEX IF NOT EXISTS idx_prof_state ON stakeholder_profiles (state);

-- 5. Payments & GST Tax Invoices
CREATE TABLE IF NOT EXISTS payment_invoices (
    invoice_id          VARCHAR(48) PRIMARY KEY,
    transaction_id      VARCHAR(64) NOT NULL UNIQUE,
    user_id             VARCHAR(40) NOT NULL REFERENCES users(id),
    plan_id             VARCHAR(30) NOT NULL,
    plan_name           VARCHAR(120),
    tender_id           VARCHAR(128),
    payment_method      VARCHAR(40),
    payment_mode        VARCHAR(20) DEFAULT 'SANDBOX_TEST',
    sac_code            VARCHAR(16) DEFAULT '998314',
    base_amount_inr     NUMERIC(12, 2) NOT NULL,
    cgst_inr            NUMERIC(12, 2) DEFAULT 0,
    sgst_inr            NUMERIC(12, 2) DEFAULT 0,
    igst_inr            NUMERIC(12, 2) DEFAULT 0,
    total_amount_inr    NUMERIC(12, 2) NOT NULL,
    customer_gstin      VARCHAR(20),
    status              VARCHAR(30) DEFAULT 'paid',
    paid_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Customer Support Tickets
CREATE TABLE IF NOT EXISTS support_tickets (
    id                  VARCHAR(40) PRIMARY KEY,
    user_id             VARCHAR(40),
    name                VARCHAR(120),
    email               VARCHAR(160) NOT NULL,
    phone               VARCHAR(32),
    category            VARCHAR(60),
    subject             VARCHAR(180) NOT NULL,
    message             TEXT NOT NULL,
    status              VARCHAR(30) DEFAULT 'open',
    admin_reply         TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Payment Webhook Event Idempotency Log
CREATE TABLE IF NOT EXISTS webhook_events (
    event_id            VARCHAR(128) PRIMARY KEY,
    provider            VARCHAR(32) NOT NULL,
    event_type          VARCHAR(80),
    signature_valid     BOOLEAN NOT NULL,
    payload             JSONB,
    processed_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
