/**
 * TradeOS Autonomous Deduplication Engine (dedup_brain.js)
 *
 * Self-healing storage & integrity engine that:
 *  1. Detects exact & signature-based duplicate tenders (internal + cross-file)
 *     across ALL Active (mass, bihar, zone1, zone2, zone3) and Awarded
 *     (awarded_tenders.json, awarded_tenders_stream.jsonl, igmk) databases.
 *  2. Detects & purges malformed/corrupt records (e.g., stray strings, bad JSON lines).
 *  3. Keeps the richest record when duplicates collide (prefers official URL, value, winner, closing date).
 *  4. Only pauses crawlers & rewrites files when duplicates/junk are actually detected (zero unnecessary I/O).
 *  5. Auto-cleans stale backup/temp junk (*.bak, *.pre_merge.bak, *.salvaged, orphaned *.tmp > 1h).
 *  6. Rebuilds awarded_keys.json & updates data/dedup_brain_report.json with lifetime metrics.
 *
 * Runs with 0 MB idle RAM via cron (every 6 hours, nice -n 15) or on-demand via:
 *   node --max-old-space-size=1500 /var/www/tradeos/dedup_brain.js
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { execSync } = require('child_process');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const REPORT_FILE = path.join(DATA_DIR, 'dedup_brain_report.json');
const LOCK_FILE = '/tmp/tradeos_dedup_brain.lock';
const DRY_RUN = process.argv.includes('--dry-run');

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

function ts() {
    return new Date().toISOString();
}

function mb(bytes) {
    return Number((bytes / (1024 * 1024)).toFixed(2));
}

function fileSize(p) {
    try { return fs.statSync(p).size; } catch { return 0; }
}

function atomicWriteJson(filePath, data) {
    const tmp = `${filePath}.brain.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
    fs.renameSync(tmp, filePath);
}

function acquireLock() {
    try {
        if (fs.existsSync(LOCK_FILE)) {
            const stat = fs.statSync(LOCK_FILE);
            // Stale lock older than 45 minutes -> clear it
            if (Date.now() - stat.mtimeMs > 45 * 60 * 1000) {
                fs.unlinkSync(LOCK_FILE);
            } else {
                console.log(`[DedupBrain] Another sweep is already running (lock: ${LOCK_FILE}). Exiting.`);
                return false;
            }
        }
        fs.writeFileSync(LOCK_FILE, `${process.pid}\n${ts()}\n`, 'utf8');
        return true;
    } catch (e) {
        console.error('[DedupBrain] Lock error:', e.message);
        return false;
    }
}

function releaseLock() {
    try { if (fs.existsSync(LOCK_FILE)) fs.unlinkSync(LOCK_FILE); } catch {}
}

function runCmdSafe(cmd) {
    try {
        return execSync(cmd, { stdio: 'pipe', timeout: 30000 }).toString();
    } catch (e) {
        return '';
    }
}

function getActiveKey(t) {
    if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
    const raw = t.tender_id || t.gov_tender_id || t.tender_ref || t.id;
    if (raw && String(raw).trim() && String(raw).trim().toUpperCase() !== 'N/A') {
        return String(raw).trim().toUpperCase();
    }
    const title = String(t.title || t.work_title || '').trim().toLowerCase().slice(0, 80);
    const org = String(t.org_chain || t.organization_chain || t.department || '').trim().toLowerCase().slice(0, 60);
    const close = String(t.closing_date || t.bid_submission_end_date || '').trim().slice(0, 16);
    if (!title) return null;
    return `SIG:${title}|${org}|${close}`;
}

function getAwardedKey(t) {
    if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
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

function scoreAwardedRecord(t) {
    let s = 0;
    if (t.awarded_person_name && t.awarded_person_name !== 'Not Available') s += 4;
    if (Number(t.awarded_value || 0) > 0) s += 3;
    if (Array.isArray(t.bidders) && t.bidders.length > 0) s += 3;
    if (t.award_result_url || t.detail_url) s += 2;
    return s;
}

// Fast Phase 1: Check whether any file actually has duplicates/junk before pausing crawlers!
async function scanActiveFile(entry, globalSeen) {
    if (!fs.existsSync(entry.file)) return { exists: false, before: 0, after: 0, removed: 0, dirty: false };
    const szBefore = fileSize(entry.file);
    const raw = JSON.parse(fs.readFileSync(entry.file, 'utf8'));
    const isMap = !Array.isArray(raw) && typeof raw === 'object' && raw !== null;
    const arr = Array.isArray(raw) ? raw : Object.values(raw);

    const localBest = new Map();
    const order = [];
    let internalDupes = 0;
    let crossDupes = 0;
    let corruptRows = 0;

    for (const item of arr) {
        const k = getActiveKey(item);
        if (!k) { corruptRows++; continue; }
        if (globalSeen.has(k)) { crossDupes++; continue; }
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
    return {
        exists: true,
        isMap,
        before: arr.length,
        after: deduped.length,
        removed,
        internalDupes,
        crossDupes,
        corruptRows,
        szBefore,
        dirty: removed > 0,
        deduped: removed > 0 ? deduped : null
    };
}

async function scanAndCleanAwarded(crawlersPausedRef, pauseCrawlersFn) {
    const seenKeys = new Set();
    const exactKeySet = new Set();
    const stats = {
        awarded_json: { before: 0, after: 0, removed: 0, bytesSaved: 0 },
        awarded_stream: { before: 0, after: 0, removed: 0, bytesSaved: 0 },
        igmk: { before: 0, after: 0, removed: 0, bytesSaved: 0 }
    };

    // 1. awarded_tenders.json
    if (fs.existsSync(AWARDED_JSON)) {
        const szBefore = fileSize(AWARDED_JSON);
        const raw = JSON.parse(fs.readFileSync(AWARDED_JSON, 'utf8'));
        const list = Array.isArray(raw) ? raw : Object.values(raw);
        stats.awarded_json.before = list.length;

        const clean = [];
        for (const item of list) {
            const k = getAwardedKey(item);
            if (!k || seenKeys.has(k)) continue;
            seenKeys.add(k);
            if (item.tender_id) exactKeySet.add(String(item.tender_id).trim());
            clean.push(item);
        }
        stats.awarded_json.after = clean.length;
        stats.awarded_json.removed = list.length - clean.length;

        if (!DRY_RUN && stats.awarded_json.removed > 0) {
            pauseCrawlersFn();
            atomicWriteJson(AWARDED_JSON, clean);
            stats.awarded_json.bytesSaved = Math.max(0, szBefore - fileSize(AWARDED_JSON));
        }
    }

    // 2. awarded_tenders_stream.jsonl (streaming line-by-line: low RAM)
    if (fs.existsSync(AWARDED_STREAM)) {
        const szBefore = fileSize(AWARDED_STREAM);
        // First pass: check quickly whether any duplicates or bad lines exist
        let lineCount = 0;
        let dupeOrBad = 0;
        const streamCheckSet = new Set();

        const rl1 = readline.createInterface({
            input: fs.createReadStream(AWARDED_STREAM, { encoding: 'utf8' }),
            crlfDelay: Infinity
        });

        for await (const line of rl1) {
            const tr = line.trim();
            if (!tr) continue;
            lineCount++;
            try {
                const obj = JSON.parse(tr);
                const k = getAwardedKey(obj);
                if (!k || seenKeys.has(k) || streamCheckSet.has(k)) {
                    dupeOrBad++;
                } else {
                    streamCheckSet.add(k);
                    if (obj.tender_id) exactKeySet.add(String(obj.tender_id).trim());
                }
            } catch {
                dupeOrBad++;
            }
        }

        stats.awarded_stream.before = lineCount;
        stats.awarded_stream.after = lineCount - dupeOrBad;
        stats.awarded_stream.removed = dupeOrBad;

        if (!DRY_RUN && dupeOrBad > 0) {
            // Pause crawlers FIRST so we don't lose any line appended during rewrite!
            pauseCrawlersFn();

            // Re-stream cleanly from paused file (keeping highest-scored record if duplicated within stream)
            const streamBest = new Map();
            const order = [];
            let finalBefore = 0;

            const rl2 = readline.createInterface({
                input: fs.createReadStream(AWARDED_STREAM, { encoding: 'utf8' }),
                crlfDelay: Infinity
            });

            for await (const line of rl2) {
                const tr = line.trim();
                if (!tr) continue;
                finalBefore++;
                try {
                    const obj = JSON.parse(tr);
                    const k = getAwardedKey(obj);
                    if (!k || seenKeys.has(k)) continue;
                    if (streamBest.has(k)) {
                        if (scoreAwardedRecord(obj) > scoreAwardedRecord(streamBest.get(k))) {
                            streamBest.set(k, obj);
                        }
                    } else {
                        streamBest.set(k, obj);
                        order.push(k);
                    }
                } catch {}
            }

            const tmpStream = `${AWARDED_STREAM}.brain.tmp`;
            const ws = fs.createWriteStream(tmpStream, { encoding: 'utf8' });
            exactKeySet.clear();
            // Add awarded_tenders.json keys back
            for (const k of seenKeys) exactKeySet.add(k);

            for (const k of order) {
                const obj = streamBest.get(k);
                ws.write(JSON.stringify(obj) + '\n');
                if (obj.tender_id) exactKeySet.add(String(obj.tender_id).trim());
            }
            await new Promise((resolve, reject) => {
                ws.on('finish', resolve);
                ws.on('error', reject);
                ws.end();
            });
            fs.renameSync(tmpStream, AWARDED_STREAM);

            stats.awarded_stream.before = finalBefore;
            stats.awarded_stream.after = order.length;
            stats.awarded_stream.removed = finalBefore - order.length;
            stats.awarded_stream.bytesSaved = Math.max(0, szBefore - fileSize(AWARDED_STREAM));

            // Rebuild awarded_keys.json cleanly
            atomicWriteJson(AWARDED_KEYS, Array.from(exactKeySet));
        } else {
            for (const k of streamCheckSet) seenKeys.add(k);
        }
    }

    // 3. igmk_awarded_tenders.json
    if (fs.existsSync(IGMK_JSON)) {
        const szBefore = fileSize(IGMK_JSON);
        const raw = JSON.parse(fs.readFileSync(IGMK_JSON, 'utf8'));
        const list = Array.isArray(raw) ? raw : Object.values(raw);
        stats.igmk.before = list.length;

        const clean = [];
        for (const item of list) {
            const k = getAwardedKey(item) || (`IGMK:${String(item.title || '').slice(0, 60)}|${String(item.unit_id || '')}`).toUpperCase();
            if (seenKeys.has(k)) continue;
            seenKeys.add(k);
            clean.push(item);
        }
        stats.igmk.after = clean.length;
        stats.igmk.removed = list.length - clean.length;

        if (!DRY_RUN && stats.igmk.removed > 0) {
            atomicWriteJson(IGMK_JSON, clean);
            stats.igmk.bytesSaved = Math.max(0, szBefore - fileSize(IGMK_JSON));
        }
    }

    return stats;
}

function sweepStaleJunkFiles() {
    const dirsToScan = [OLD_DATA_DIR, DATA_DIR];
    const now = Date.now();
    const ONE_HOUR = 60 * 60 * 1000;
    let filesDeleted = 0;
    let bytesReclaimed = 0;
    const deletedNames = [];

    for (const dir of dirsToScan) {
        if (!fs.existsSync(dir)) continue;
        for (const entry of fs.readdirSync(dir)) {
            const full = path.join(dir, entry);
            let st;
            try { st = fs.statSync(full); } catch { continue; }

            // Delete any re-created backups/ folder inside crawler data
            if (dir === OLD_DATA_DIR && entry === 'backups' && st.isDirectory()) {
                let dBytes = 0;
                for (const sub of fs.readdirSync(full)) dBytes += fileSize(path.join(full, sub));
                if (!DRY_RUN) fs.rmSync(full, { recursive: true, force: true });
                filesDeleted++;
                bytesReclaimed += dBytes;
                deletedNames.push('backups/');
                continue;
            }

            if (!st.isFile()) continue;
            const isJunkBak = /\.(bak|pre_merge\.bak|salvaged)$/i.test(entry);
            const isOldTmp = /\.tmp$/i.test(entry) && (now - st.mtimeMs > ONE_HOUR);

            if (isJunkBak || isOldTmp) {
                bytesReclaimed += st.size;
                filesDeleted++;
                deletedNames.push(entry);
                if (!DRY_RUN) {
                    try { fs.unlinkSync(full); } catch {}
                }
            }
        }
    }

    // Also sweep leaked Chromium/Puppeteer temp profiles in /tmp older than 30 mins
    // (prevents 19GB+ disk exhaustion from Chromium crashes/restarts on 1-vCPU VPS!)
    if (!DRY_RUN && process.platform === 'linux' && fs.existsSync('/tmp')) {
        try {
            const entries = fs.readdirSync('/tmp');
            const THIRTY_MIN = 30 * 60 * 1000;
            for (const entry of entries) {
                if (!/^(puppeteer_dev_chrome_profile-|\.?org\.chromium\.Chromium\.)/.test(entry)) continue;
                const full = path.join('/tmp', entry);
                try {
                    const st = fs.lstatSync(full);
                    if (now - st.mtimeMs > THIRTY_MIN) {
                        fs.rmSync(full, { recursive: true, force: true });
                        filesDeleted++;
                        deletedNames.push(`/tmp/${entry}`);
                    }
                } catch {}
            }
        } catch {}
    }

    return { filesDeleted, bytesReclaimed, deletedNames };
}

function loadPreviousReport() {
    try {
        if (fs.existsSync(REPORT_FILE)) return JSON.parse(fs.readFileSync(REPORT_FILE, 'utf8'));
    } catch {}
    return {
        lifetime_sweeps: 0,
        lifetime_duplicates_deleted: 0,
        lifetime_junk_files_deleted: 0,
        lifetime_mb_freed: 0
    };
}

async function runBrainSweep() {
    if (!acquireLock()) return;

    const startedAt = ts();
    const startMs = Date.now();
    let crawlersPaused = false;
    const crawlersPausedRef = { paused: false };

    function pauseCrawlersIfNeeded() {
        if (crawlersPaused || DRY_RUN) return;
        console.log('[DedupBrain] Duplicates detected -> pausing crawlers cleanly for atomic write...');
        runCmdSafe('pm2 stop tradeos_live_crawler tradeos_awarded_crawler tradeos_nic_primary_crawler');
        crawlersPaused = true;
        crawlersPausedRef.paused = true;
    }

    try {
        console.log(`\n[DedupBrain] ===== Starting Autonomous Sweep (${startedAt}) | DryRun=${DRY_RUN} =====`);

        // 1. Scan Active Databases
        const globalActiveSeen = new Set();
        const activeSummary = {};
        let activeRemovedTotal = 0;
        let activeBytesSaved = 0;
        let activeCleanTotal = 0;

        for (const entry of ACTIVE_FILES) {
            // Snapshot keys already claimed by earlier priority files so re-scan after pause is 100% race-free
            const priorKeysSnapshot = new Set(globalActiveSeen);
            let res = await scanActiveFile(entry, globalActiveSeen);
            if (!res.exists) continue;

            if (!DRY_RUN && res.dirty) {
                pauseCrawlersIfNeeded();
                // Re-scan cleanly after crawlers are paused so zero in-flight writes are ever lost
                const postPauseSeen = new Set(priorKeysSnapshot);
                res = await scanActiveFile(entry, postPauseSeen);
                for (const k of postPauseSeen) globalActiveSeen.add(k);

                if (res.dirty && res.deduped) {
                    if (res.isMap) {
                        const mapOut = {};
                        for (const item of res.deduped) {
                            const mk = String(item.tender_id || item.gov_tender_id || getActiveKey(item));
                            mapOut[mk] = item;
                        }
                        atomicWriteJson(entry.file, mapOut);
                    } else {
                        atomicWriteJson(entry.file, res.deduped);
                    }
                    const saved = Math.max(0, res.szBefore - fileSize(entry.file));
                    activeBytesSaved += saved;
                    console.log(`[DedupBrain] Cleaned ${entry.name}: removed ${res.removed} duplicates/corrupt rows (freed ${mb(saved)} MB).`);
                }
            }

            activeSummary[entry.key] = {
                before: res.before,
                after: res.after,
                removed: res.removed,
                internalDupes: res.internalDupes,
                crossDupes: res.crossDupes,
                corruptRows: res.corruptRows
            };
            activeCleanTotal += res.after;
            activeRemovedTotal += res.removed;
        }

        // 2. Scan & Clean Awarded Databases
        const awardedSummary = await scanAndCleanAwarded(crawlersPausedRef, pauseCrawlersIfNeeded);
        const awardedRemovedTotal =
            awardedSummary.awarded_json.removed +
            awardedSummary.awarded_stream.removed +
            awardedSummary.igmk.removed;
        const awardedBytesSaved =
            awardedSummary.awarded_json.bytesSaved +
            awardedSummary.awarded_stream.bytesSaved +
            awardedSummary.igmk.bytesSaved;
        const awardedCleanTotal =
            awardedSummary.awarded_json.after +
            awardedSummary.awarded_stream.after +
            awardedSummary.igmk.after;

        // 3. Clean Stale Backup / Temp Junk
        const junk = sweepStaleJunkFiles();

        const totalDuplicatesDeleted = activeRemovedTotal + awardedRemovedTotal;
        const totalBytesSaved = activeBytesSaved + awardedBytesSaved + junk.bytesReclaimed;

        // 4. Update stats_highwater.json if any duplicates were removed
        if (!DRY_RUN && totalDuplicatesDeleted > 0) {
            const hwFile = path.join(DATA_DIR, 'stats_highwater.json');
            atomicWriteJson(hwFile, {
                zone1: activeSummary.zone1?.after || 0,
                zone2: activeSummary.zone2?.after || 0,
                zone3: activeSummary.zone3?.after || 0,
                bihar: activeSummary.bihar?.after || 0,
                mass: activeSummary.mass?.after || 0,
                awarded: awardedCleanTotal,
                total_active: activeCleanTotal,
                updated_at: ts()
            });
        }

        // 5. Persist lifetime telemetry report
        const prev = loadPreviousReport();
        const durationSec = Number(((Date.now() - startMs) / 1000).toFixed(1));
        const report = {
            engine: 'TradeOS Autonomous Deduplication Engine',
            status: 'ACTIVE_SCHEDULED',
            schedule: 'Every 6 hours (03:15, 09:15, 15:15, 21:15 UTC) via system cron (0 MB idle RAM)',
            last_sweep_started_at: startedAt,
            last_sweep_completed_at: ts(),
            last_sweep_duration_sec: durationSec,
            last_sweep_result: totalDuplicatesDeleted > 0 || junk.filesDeleted > 0 ? 'CLEANED' : 'ALREADY_CLEAN',
            last_sweep: {
                active_duplicates_deleted: activeRemovedTotal,
                awarded_duplicates_deleted: awardedRemovedTotal,
                total_duplicates_deleted: totalDuplicatesDeleted,
                junk_files_deleted: junk.filesDeleted,
                mb_freed: mb(totalBytesSaved),
                active_unique_total: activeCleanTotal,
                awarded_unique_total: awardedCleanTotal,
                active_breakdown: activeSummary,
                awarded_breakdown: awardedSummary
            },
            lifetime_sweeps: (prev.lifetime_sweeps || 0) + (DRY_RUN ? 0 : 1),
            lifetime_duplicates_deleted: (prev.lifetime_duplicates_deleted || 0) + (DRY_RUN ? 0 : totalDuplicatesDeleted),
            lifetime_junk_files_deleted: (prev.lifetime_junk_files_deleted || 0) + (DRY_RUN ? 0 : junk.filesDeleted),
            lifetime_mb_freed: Number(((prev.lifetime_mb_freed || 0) + (DRY_RUN ? 0 : mb(totalBytesSaved))).toFixed(2))
        };

        if (!DRY_RUN) {
            atomicWriteJson(REPORT_FILE, report);
        }

        console.log(
            `[DedupBrain] Sweep finished in ${durationSec}s | Status: ${report.last_sweep_result} | ` +
            `Dupes Deleted: ${totalDuplicatesDeleted} | Junk Files: ${junk.filesDeleted} | ` +
            `Freed: ${mb(totalBytesSaved)} MB | Unique Totals: Active=${activeCleanTotal}, Awarded=${awardedCleanTotal}`
        );
    } catch (err) {
        console.error('[DedupBrain] Sweep Error:', err.message);
    } finally {
        if (crawlersPaused) {
            console.log('[DedupBrain] Resuming crawlers...');
            runCmdSafe('pm2 start tradeos_live_crawler tradeos_awarded_crawler tradeos_nic_primary_crawler');
        }
        releaseLock();
    }
}

runBrainSweep();
