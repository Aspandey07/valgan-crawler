#!/usr/bin/env bash
# ==============================================================================
# TradeOS Automated Daily Compressed Backup Script (14-Day Retention)
# Stage 2 Cron: 0 2 * * * root /var/www/tradeos/scripts/backup_tradeos.sh
# ==============================================================================
set -euo pipefail

BACKUP_ROOT="${BACKUP_ROOT:-/var/backups/tradeos}"
APP_DIR="${APP_DIR:-/var/www/tradeos}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
OUT_FILE="${BACKUP_ROOT}/tradeos-state-${STAMP}.tar.gz"

mkdir -p "${BACKUP_ROOT}"

echo "[TradeOS Backup] Starting backup at ${STAMP} UTC..."

# Back up user accounts, 6-role profiles, payments/GST invoices, support tickets, marketplace & cursors
tar -czf "${OUT_FILE}" \
    -C "${APP_DIR}" \
    data/users.json \
    data/profiles.json \
    data/payments.json \
    data/support_tickets.json \
    data/marketplace \
    data/verified_source_report.json \
    data/dedup_brain_report.json \
    data/awarded_keys.json 2>/dev/null || true

# If PostgreSQL DATABASE_URL is configured in Stage 2, dump Postgres cleanly as well
if [[ -n "${DATABASE_URL:-}" ]] && command -v pg_dump >/dev/null 2>&1; then
    pg_dump "${DATABASE_URL}" | gzip > "${BACKUP_ROOT}/tradeos-pg-${STAMP}.sql.gz"
    echo "[TradeOS Backup] PostgreSQL dump completed."
fi

# Enforce 14-day retention policy
find "${BACKUP_ROOT}" -type f -name "tradeos-*" -mtime "+${RETENTION_DAYS}" -delete

echo "[TradeOS Backup] Completed: ${OUT_FILE} ($(du -h "${OUT_FILE}" | cut -f1))"
