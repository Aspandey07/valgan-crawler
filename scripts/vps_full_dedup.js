/**
 * TradeOS Complete Permanent Deduplication & Storage Cleanup Utility
 *
 * Modes:
 *   node scripts/vps_full_dedup.js --audit     (Read-only report of exact duplicates & reclaimable MB)
 *   node scripts/vps_full_dedup.js --execute   (Permanently removes duplicate records & stale duplicate backups)
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');

const EXECUTE = process.argv.includes('--execute');
const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');

let OLD_DATA_DIR = path.join(ROOT, 'tradeos2', 'php_crawler_module', 'data');
if (!fs.existsSync(OLD_DATA_DIR)) {
    OLD_DATA_DIR = path.join(ROOT, 'tradeos2', 'tradeos2', 'php_crawler_module', 'data');
}

const ACTIVE_FILES = [
    { key: 'mass', name: 'GeM + Central Mass', file: path.join(OLD_DATA_DIR, 'tenders_db_mass.json') },
    { key: 'bihar', name: 'Bihar Nextenders', file: path.join(OLD_DATA_DIR, 'tenders_db_bihar.json') },
    { key: 'zone1', name: 'Zone 1 (East & NE)', file: path.join(OLD_DATA_DIR, 'tenders_db_auto_1.json') },
    { key: 'zone2', name: 'Zone 2 (North & Central)', file: path.join(OLD_DATA_DIR, 'tenders_db_auto_2.json') },
    { key: 'zone3', name: 'Zone 3 (South & West)', file: path.join(OLD_DATA_DIR, 'tenders_db_auto_3.json') }
];

const AWARDED_JSON = path.join(DATA_DIR, 'awarded_tenders.json');
const AWARDED_STREAM = path.join(DATA_DIR, 'awarded_tenders_stream.jsonl');
const AWARDED_KEYS = path.join(DATA_DIR, 'awarded_keys.json');
const IGMK_JSON = path.join(ROOT, 'igmk_awarded_crawler', 'data', 'igmk_awarded_tenders.json');

function mb(bytes) {
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function fileSize(p) {
    try { return fs.statSync(p).size; } catch { return 0; }
}

function getActiveKey(t) {
    if (!t || typeof t !== 'object') return null;
    const raw = t.tender_id || t.gov_tender_id || t.tender_ref || t.id;
    if (raw && String(raw).trim() && String(raw).trim() !== 'N/A') {
        return String(raw).trim().toUpperCase();
    }
    // Fallback deterministic signature if tender_id missing
    const title = String(t.title || t.work_title || '').trim().toLowerCase().slice(0, 80);
    const org = String(t.org_chain || t.organization_chain || t.department || '').trim().toLowerCase().slice(0, 60);
    const close = String(t.closing_date || t.bid_submission_end_date || '').trim().slice(0, 16);
    if (!title) return null;
    return `SIG:${title}|${org}|${close}`;
}

function getAwardedKey(t) {
    if (!t || typeof t !== 'object') return null;
    const raw = t.tender_id || t.bid_number || t.internal_id || t.id;
    if (!raw) return null;
    const s = String(raw).trim();
    return s ? s.toUpperCase() : null;
}

function scoreActiveRecord(t) {
    let s = 0;
    if (t.detail_url || t.tender_url) s += 3;
    if (t.closing_date || t.bid_submission_end_date) s += 2;
    if (t.published_date) s += 1;
    if (t.work_description && t.work_description.length > 20) s += 1;
    if (t.tender_value || t.estimated_value) s += 1;
    return s;
}

function atomicWriteJson(filePath, data) {
    const tmp = filePath + '.dedup.tmp';
    // Compact JSON saves huge disk space AND makes byte-offset scanning faster
    fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
    fs.renameSync(tmp, filePath);
}

async function processActiveDatabases() {
    console.log('\n================ 1. ACTIVE LIVE TENDERS DEDUP ================');
    const globalSeen = new Set();
    let totalBefore = 0;
    let totalAfter = 0;
    let totalRemoved = 0;
    let bytesBefore = 0;
    let bytesAfter = 0;
    const summary = {};

    for (const entry of ACTIVE_FILES) {
        if (!fs.existsSync(entry.file)) {
            console.log(`[SKIP] ${entry.name}: not found`);
            summary[entry.key] = { before: 0, after: 0, removed: 0 };
            continue;
        }
        const szBefore = fileSize(entry.file);
        bytesBefore += szBefore;

        const raw = JSON.parse(fs.readFileSync(entry.file, 'utf8'));
        const isMap = !Array.isArray(raw) && typeof raw === 'object' && raw !== null;
        const arr = Array.isArray(raw) ? raw : Object.values(raw);

        const localBest = new Map();
        const order = [];
        let internalDupes = 0;
        let crossDupes = 0;
        let invalidRows = 0;

        for (const item of arr) {
            const k = getActiveKey(item);
            if (!k) { invalidRows++; continue; }
            if (globalSeen.has(k)) {
                crossDupes++;
                continue;
            }
            if (localBest.has(k)) {
                internalDupes++;
                if (scoreActiveRecord(item) > scoreActiveRecord(localBest.get(k))) {
                    localBest.set(k, item);
                }
            } else {
                localBest.set(k, item);
                order.push(k);
            }
        }

        const deduped = [];
        for (const k of order) {
            globalSeen.add(k);
            deduped.push(localBest.get(k));
        }

        const removed = arr.length - deduped.length;
        totalBefore += arr.length;
        totalAfter += deduped.length;
        totalRemoved += removed;

        if (EXECUTE) {
            // Preserve array format cleanly (storage.js and all crawlers support Array; check if map needed)
            // Keep original shape (map for zone1/2/3/bihar if crawler expects map, array for mass)
            if (isMap) {
                const mapOut = {};
                for (const item of deduped) {
                    const mk = String(item.tender_id || item.gov_tender_id || getActiveKey(item));
                    mapOut[mk] = item;
                }
                atomicWriteJson(entry.file, mapOut);
            } else {
                atomicWriteJson(entry.file, deduped);
            }
        }

        const szAfter = EXECUTE ? fileSize(entry.file) : szBefore;
        bytesAfter += szAfter;
        summary[entry.key] = { before: arr.length, after: deduped.length, removed, internalDupes, crossDupes, invalidRows };
        console.log(
            `  ${entry.name.padEnd(26)} | Before: ${String(arr.length).padStart(7)} -> After: ${String(deduped.length).padStart(7)} | Removed: ${String(removed).padStart(6)} (internal:${internalDupes}, cross-file:${crossDupes}, invalid:${invalidRows}) | Size: ${mb(szBefore)} -> ${EXECUTE ? mb(szAfter) : '(audit)'}`
        );
    }

    console.log(`  TOTAL ACTIVE               | Before: ${totalBefore} -> After: ${totalAfter} | Removed: ${totalRemoved} | Disk: ${mb(bytesBefore)} -> ${EXECUTE ? mb(bytesAfter) : '(audit)'}`);
    return { totalBefore, totalAfter, totalRemoved, bytesBefore, bytesAfter, summary };
}

async function processAwardedDatabases() {
    console.log('\n================ 2. AWARDED CONTRACTS DEDUP ==================');
    const seenKeys = new Set();
    let totalBefore = 0;
    let totalAfter = 0;
    let totalRemoved = 0;
    let bytesBefore = 0;
    let bytesAfter = 0;

    // 2A. awarded_tenders.json (static historical archive)
    let jsonBefore = 0, jsonAfter = 0, jsonDupes = 0;
    if (fs.existsSync(AWARDED_JSON)) {
        const szBefore = fileSize(AWARDED_JSON);
        bytesBefore += szBefore;
        const arr = JSON.parse(fs.readFileSync(AWARDED_JSON, 'utf8'));
        const list = Array.isArray(arr) ? arr : Object.values(arr);
        jsonBefore = list.length;

        const clean = [];
        for (const item of list) {
            const k = getAwardedKey(item);
            if (!k) { jsonDupes++; continue; }
            if (seenKeys.has(k)) { jsonDupes++; continue; }
            seenKeys.add(k);
            clean.push(item);
        }
        jsonAfter = clean.length;
        totalBefore += jsonBefore;
        totalAfter += jsonAfter;
        totalRemoved += (jsonBefore - jsonAfter);

        if (EXECUTE && (jsonDupes > 0 || szBefore > 200 * 1024 * 1024)) {
            atomicWriteJson(AWARDED_JSON, clean);
        }
        const szAfter = EXECUTE ? fileSize(AWARDED_JSON) : szBefore;
        bytesAfter += szAfter;
        console.log(`  awarded_tenders.json       | Before: ${String(jsonBefore).padStart(7)} -> After: ${String(jsonAfter).padStart(7)} | Removed: ${String(jsonDupes).padStart(6)} | Size: ${mb(szBefore)} -> ${EXECUTE ? mb(szAfter) : '(audit)'}`);
    }

    // 2B. awarded_tenders_stream.jsonl (streaming harvester DB - line by line to keep RAM low!)
    let streamBefore = 0, streamAfter = 0, streamInternalDupes = 0, streamCrossDupes = 0, streamBadJson = 0;
    if (fs.existsSync(AWARDED_STREAM)) {
        const szBefore = fileSize(AWARDED_STREAM);
        bytesBefore += szBefore;

        const tmpStream = AWARDED_STREAM + '.dedup.tmp';
        const outStream = EXECUTE ? fs.createWriteStream(tmpStream, { encoding: 'utf8' }) : null;
        const streamSeen = new Set();

        const rl = readline.createInterface({
            input: fs.createReadStream(AWARDED_STREAM, { encoding: 'utf8' }),
            crlfDelay: Infinity
        });

        for await (const line of rl) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            streamBefore++;
            let obj;
            try {
                obj = JSON.parse(trimmed);
            } catch {
                streamBadJson++;
                continue;
            }
            const k = getAwardedKey(obj);
            if (!k) { streamBadJson++; continue; }
            if (seenKeys.has(k)) {
                if (streamSeen.has(k)) streamInternalDupes++;
                else streamCrossDupes++;
                continue;
            }
            seenKeys.add(k);
            streamSeen.add(k);
            streamAfter++;
            if (outStream) {
                outStream.write(JSON.stringify(obj) + '\n');
            }
        }

        if (outStream) {
            await new Promise((resolve, reject) => {
                outStream.on('finish', resolve);
                outStream.on('error', reject);
                outStream.end();
            });
            if (streamBefore !== streamAfter) {
                fs.renameSync(tmpStream, AWARDED_STREAM);
            } else {
                fs.unlinkSync(tmpStream);
            }
        }

        const removed = streamBefore - streamAfter;
        totalBefore += streamBefore;
        totalAfter += streamAfter;
        totalRemoved += removed;

        const szAfter = EXECUTE ? fileSize(AWARDED_STREAM) : szBefore;
        bytesAfter += szAfter;
        console.log(`  awarded_tenders_stream     | Before: ${String(streamBefore).padStart(7)} -> After: ${String(streamAfter).padStart(7)} | Removed: ${String(removed).padStart(6)} (internal:${streamInternalDupes}, cross-json:${streamCrossDupes}, bad:${streamBadJson}) | Size: ${mb(szBefore)} -> ${EXECUTE ? mb(szAfter) : '(audit)'}`);
    }

    // 2C. igmk_awarded_tenders.json
    let igmkBefore = 0, igmkAfter = 0, igmkDupes = 0;
    if (fs.existsSync(IGMK_JSON)) {
        const szBefore = fileSize(IGMK_JSON);
        bytesBefore += szBefore;
        const arr = JSON.parse(fs.readFileSync(IGMK_JSON, 'utf8'));
        const list = Array.isArray(arr) ? arr : Object.values(arr);
        igmkBefore = list.length;

        const clean = [];
        for (const item of list) {
            const k = getAwardedKey(item) || (`IGMK:${String(item.title || '').slice(0, 60)}|${String(item.unit_id || '')}`).toUpperCase();
            if (seenKeys.has(k)) { igmkDupes++; continue; }
            seenKeys.add(k);
            clean.push(item);
        }
        igmkAfter = clean.length;
        totalBefore += igmkBefore;
        totalAfter += igmkAfter;
        totalRemoved += igmkDupes;

        if (EXECUTE && igmkDupes > 0) {
            atomicWriteJson(IGMK_JSON, clean);
        }
        const szAfter = EXECUTE ? fileSize(IGMK_JSON) : szBefore;
        bytesAfter += szAfter;
        console.log(`  igmk_awarded_tenders.json  | Before: ${String(igmkBefore).padStart(7)} -> After: ${String(igmkAfter).padStart(7)} | Removed: ${String(igmkDupes).padStart(6)} | Size: ${mb(szBefore)} -> ${EXECUTE ? mb(szAfter) : '(audit)'}`);
    }

    // Rebuild awarded_keys.json with exact deduplicated key set (preserve case-consistent keys)
    if (EXECUTE) {
        // Also collect original-case keys cleanly so existing harvester case-sensitive checks match
        const exactKeys = new Set();
        if (fs.existsSync(AWARDED_JSON)) {
            const arr = JSON.parse(fs.readFileSync(AWARDED_JSON, 'utf8'));
            for (const item of (Array.isArray(arr) ? arr : Object.values(arr))) {
                if (item && item.tender_id) exactKeys.add(String(item.tender_id).trim());
            }
        }
        if (fs.existsSync(AWARDED_STREAM)) {
            const rl = readline.createInterface({
                input: fs.createReadStream(AWARDED_STREAM, { encoding: 'utf8' }),
                crlfDelay: Infinity
            });
            for await (const line of rl) {
                const tr = line.trim();
                if (!tr) continue;
                try {
                    const o = JSON.parse(tr);
                    if (o && o.tender_id) exactKeys.add(String(o.tender_id).trim());
                } catch {}
            }
        }
        atomicWriteJson(AWARDED_KEYS, Array.from(exactKeys));
        console.log(`  Rebuilt awarded_keys.json  | ${exactKeys.size} exact unique keys`);
    }

    console.log(`  TOTAL AWARDED              | Before: ${totalBefore} -> After: ${totalAfter} | Removed: ${totalRemoved} | Disk: ${mb(bytesBefore)} -> ${EXECUTE ? mb(bytesAfter) : '(audit)'}`);
    return { totalBefore, totalAfter, totalRemoved, bytesBefore, bytesAfter, jsonAfter, streamAfter, igmkAfter };
}

function cleanupStaleBackupFiles() {
    console.log('\n================ 3. STALE DUPLICATE BACKUP FILES =============');
    const targets = [
        path.join(OLD_DATA_DIR, 'backups'),
        path.join(OLD_DATA_DIR, 'tenders_db.json'),
        path.join(OLD_DATA_DIR, 'tenders_db_auto_1.json.pre_merge.bak'),
        path.join(OLD_DATA_DIR, 'tenders_db_auto_2.json.pre_merge.bak'),
        path.join(OLD_DATA_DIR, 'tenders_db_auto_3.json.pre_merge.bak'),
        path.join(OLD_DATA_DIR, 'tenders_db_mass.json.pre_merge.bak'),
        path.join(OLD_DATA_DIR, 'tenders_db_bihar.json.pre_merge.bak'),
        path.join(OLD_DATA_DIR, 'tenders_db_mass.json.salvaged'),
        path.join(OLD_DATA_DIR, 'tenders_db.json.bak'),
        path.join(OLD_DATA_DIR, 'tenders_db.json.recovered.json'),
        path.join(OLD_DATA_DIR, 'tenders_db_salvaged.json'),
        path.join(OLD_DATA_DIR, 'tenders_db_tmp.json'),
        path.join(OLD_DATA_DIR, 'tenders_db_custom.json'),
        path.join(OLD_DATA_DIR, 'master_cache.json')
    ];

    let totalReclaimBytes = 0;
    for (const p of targets) {
        if (!fs.existsSync(p)) continue;
        const st = fs.statSync(p);
        if (st.isDirectory()) {
            let dirBytes = 0;
            const entries = fs.readdirSync(p);
            for (const f of entries) {
                dirBytes += fileSize(path.join(p, f));
            }
            totalReclaimBytes += dirBytes;
            console.log(`  [DIR]  ${path.basename(p).padEnd(40)} | ${entries.length} old backup files | ${mb(dirBytes)}`);
            if (EXECUTE) {
                fs.rmSync(p, { recursive: true, force: true });
            }
        } else {
            totalReclaimBytes += st.size;
            console.log(`  [FILE] ${path.basename(p).padEnd(40)} | ${mb(st.size)}`);
            if (EXECUTE) {
                fs.unlinkSync(p);
            }
        }
    }
    console.log(`  TOTAL STALE BACKUPS        | ${mb(totalReclaimBytes)} ${EXECUTE ? 'PERMANENTLY DELETED' : '(reclaimable)'}`);
    return totalReclaimBytes;
}

async function main() {
    console.log(`TradeOS Full Deduplication Tool | Mode: ${EXECUTE ? 'EXECUTE (PERMANENT CLEANUP)' : 'AUDIT (DRY-RUN)'}`);
    console.log(`Active Data Dir: ${OLD_DATA_DIR}`);
    console.log(`Awarded Data Dir: ${DATA_DIR}`);

    const active = await processActiveDatabases();
    const awarded = await processAwardedDatabases();
    const backupsBytes = cleanupStaleBackupFiles();

    if (EXECUTE) {
        // Reset stats_highwater.json so UI reflects true deduplicated DB totals immediately
        const hwFile = path.join(DATA_DIR, 'stats_highwater.json');
        atomicWriteJson(hwFile, {
            zone1: active.summary.zone1.after,
            zone2: active.summary.zone2.after,
            zone3: active.summary.zone3.after,
            bihar: active.summary.bihar.after,
            mass: active.summary.mass.after,
            awarded: awarded.totalAfter,
            total_active: active.totalAfter,
            updated_at: new Date().toISOString()
        });
        console.log('\n  Updated stats_highwater.json to exact deduplicated counts.');
    }

    const totalBytesSaved = (active.bytesBefore - active.bytesAfter) + (awarded.bytesBefore - awarded.bytesAfter) + (EXECUTE ? backupsBytes : 0);
    console.log('\n================ SUMMARY =====================================');
    console.log(`Active Duplicates Removed  : ${active.totalRemoved} (${active.totalBefore} -> ${active.totalAfter})`);
    console.log(`Awarded Duplicates Removed : ${awarded.totalRemoved} (${awarded.totalBefore} -> ${awarded.totalAfter})`);
    console.log(`Stale Backup Junk          : ${mb(backupsBytes)}`);
    if (EXECUTE) {
        console.log(`TOTAL STORAGE FREED        : ${mb(totalBytesSaved)}`);
    }
}

main().catch(err => {
    console.error('Fatal dedup error:', err);
    process.exit(1);
});
