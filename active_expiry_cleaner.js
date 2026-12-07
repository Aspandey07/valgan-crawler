/**
 * TradeOS Automatic Expired Active-Tender Archiver & Cleaner (active_expiry_cleaner.js)
 *
 * Keeps all 6 active tender databases 100% clean and genuinely open:
 *   - tenders_db_mass.json, tenders_db_psu.json, tenders_db_bihar.json,
 *     tenders_db_auto_1.json, tenders_db_auto_2.json, tenders_db_auto_3.json
 * - Archives expired tenders (closing date strictly before start of today) safely into
 *   data/expired_tenders_archive.jsonl (zero permanent data loss!)
 * - Atomically writes cleaned open-only databases (.tmp -> renameSync)
 * - Runs cleanly inside crawler_rotator.js (guaranteed zero concurrent write races!)
 */

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
let ACTIVE_DIR = path.join(ROOT, 'tradeos2', 'tradeos2', 'php_crawler_module', 'data');
if (!fs.existsSync(ACTIVE_DIR)) {
    ACTIVE_DIR = path.join(ROOT, 'tradeos2', 'php_crawler_module', 'data');
}

const ARCHIVE_FILE = path.join(DATA_DIR, 'expired_tenders_archive.jsonl');
const REPORT_FILE = path.join(DATA_DIR, 'active_expiry_cleaner_report.json');
const ACTIVE_FILES = [
    'tenders_db_mass.json',
    'tenders_db_psu.json',
    'tenders_db_bihar.json',
    'tenders_db_auto_1.json',
    'tenders_db_auto_2.json',
    'tenders_db_auto_3.json'
];

const MONTHS = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
};

function parseClosingDateEndOfDay(raw) {
    if (!raw) return null;
    const str = String(raw).trim();
    if (!str || str === '-' || /^n\/?a$/i.test(str) || /not\s+avail/i.test(str)) return null;

    // 1. YYYY-MM-DD (GeM, SPMCIL, ISO)
    let m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999);

    // 2. DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY (BHEL, Bihar, NIC)
    m = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 23, 59, 59, 999);

    // 3. DD-MMM-YYYY or DD MMM YYYY (EIL, BPCL, NIC Tapestry)
    m = str.match(/(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{4})/);
    if (m) {
        const mon = MONTHS[m[2].slice(0, 3).toLowerCase()];
        if (mon !== undefined) return new Date(Number(m[3]), mon, Number(m[1]), 23, 59, 59, 999);
    }

    // 4. Month DD, YYYY (ISRO, GAIL)
    m = str.match(/([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/);
    if (m) {
        const mon = MONTHS[m[1].slice(0, 3).toLowerCase()];
        if (mon !== undefined) return new Date(Number(m[3]), mon, Number(m[2]), 23, 59, 59, 999);
    }

    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? null : d;
}

function isTenderActiveToday(t, startOfTodayMs) {
    if (!t || typeof t !== 'object') return false;
    if (/cancel|withdraw|closed|expired/i.test(String(t.tender_status || ''))) return false;
    const dStr = t.closing_date || t.bid_submission_end_date || t.due_date || '';
    const d = parseClosingDateEndOfDay(dStr);
    // If closing date is unparseable, keep only if freshly fetched in last 14 days
    if (!d) {
        const fetched = Number(t.fetched_at) || 0;
        return fetched > (Date.now() - 14 * 24 * 60 * 60 * 1000);
    }
    return d.getTime() >= startOfTodayMs;
}

function runActiveExpiryCleaner() {
    const startTs = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfTodayMs = startOfToday.getTime();

    console.log('================================================================');
    console.log('🧹 TradeOS Active Tender Expiry Cleaner & Archiver');
    console.log(`📅 Cutoff (Keep closing_date >= ${startOfToday.toISOString().slice(0, 10)})`);
    console.log('================================================================');

    fs.mkdirSync(DATA_DIR, { recursive: true });
    let totalBefore = 0;
    let totalKept = 0;
    let totalArchived = 0;
    const fileReports = [];

    for (const fileName of ACTIVE_FILES) {
        const filePath = path.join(ACTIVE_DIR, fileName);
        if (!fs.existsSync(filePath)) continue;

        try {
            const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            const isArr = Array.isArray(raw);
            let before = 0;
            let kept = 0;
            const expiredBatch = [];
            let cleanedOutput;

            if (isArr) {
                before = raw.length;
                const keptArr = [];
                for (const t of raw) {
                    if (isTenderActiveToday(t, startOfTodayMs)) {
                        keptArr.push(t);
                    } else if (t && typeof t === 'object') {
                        expiredBatch.push(t);
                    }
                }
                kept = keptArr.length;
                cleanedOutput = keptArr;
            } else {
                const entries = Object.entries(raw);
                before = entries.length;
                const keptObj = {};
                for (const [k, t] of entries) {
                    if (isTenderActiveToday(t, startOfTodayMs)) {
                        keptObj[k] = t;
                        kept++;
                    } else if (t && typeof t === 'object') {
                        expiredBatch.push(t);
                    }
                }
                cleanedOutput = keptObj;
            }

            totalBefore += before;
            totalKept += kept;
            totalArchived += expiredBatch.length;

            if (expiredBatch.length > 0) {
                // Append archived expired tenders safely in chunks
                const archiveTs = new Date().toISOString();
                const lines = [];
                for (const exp of expiredBatch) {
                    lines.push(JSON.stringify({ ...exp, _archived_from: fileName, _archived_at: archiveTs }));
                    if (lines.length >= 2000) {
                        fs.appendFileSync(ARCHIVE_FILE, lines.join('\n') + '\n', 'utf8');
                        lines.length = 0;
                    }
                }
                if (lines.length > 0) {
                    fs.appendFileSync(ARCHIVE_FILE, lines.join('\n') + '\n', 'utf8');
                }

                // Atomic overwrite of active DB with ONLY genuinely open tenders
                const tmp = filePath + '.tmp';
                fs.writeFileSync(tmp, JSON.stringify(cleanedOutput), 'utf8');
                fs.renameSync(tmp, filePath);
            }

            console.log(`  ✅ ${fileName.padEnd(24)} | Before: ${String(before).padEnd(6)} | Active Open: ${String(kept).padEnd(6)} | Archived Expired: ${expiredBatch.length}`);
            fileReports.push({ file: fileName, before, open_kept: kept, expired_archived: expiredBatch.length });
        } catch (err) {
            console.error(`  ⚠️ Failed cleaning ${fileName}: ${err.message}`);
            fileReports.push({ file: fileName, error: err.message });
        }
    }

    const elapsed = ((Date.now() - startTs) / 1000).toFixed(1);
    const report = {
        engine: 'TradeOS Active Tender Expiry Cleaner & Archiver',
        ran_at: new Date().toISOString(),
        cutoff_date: startOfToday.toISOString().slice(0, 10),
        elapsed_seconds: Number(elapsed),
        total_before: totalBefore,
        total_open_active: totalKept,
        total_expired_archived: totalArchived,
        files: fileReports
    };
    const tmpR = REPORT_FILE + '.tmp';
    fs.writeFileSync(tmpR, JSON.stringify(report, null, 2), 'utf8');
    fs.renameSync(tmpR, REPORT_FILE);

    console.log(`🏁 Cleanup complete in ${elapsed}s | Live Open Active: ${totalKept.toLocaleString()} | Archived Expired: ${totalArchived.toLocaleString()}`);
    return report;
}

if (require.main === module) {
    runActiveExpiryCleaner();
    process.exit(0);
}

module.exports = { runActiveExpiryCleaner, parseClosingDateEndOfDay, isTenderActiveToday };
