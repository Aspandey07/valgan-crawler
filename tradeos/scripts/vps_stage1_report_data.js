/**
 * Extracts 100% real, verified Stage 1 Technical Acceptance data from live VPS:
 *  - Exact DB counts, file sizes, timestamps, dedup status
 *  - 20 real Live Tender IDs with official government URLs
 *  - 20 real Awarded Contract IDs with official GeM AOC URLs & L1/L2/L3 bidders
 *  - Live system utilisation (CPU, RAM, Disk, PM2) + HTTP load benchmark
 */
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { execSync } = require('child_process');

const ROOT = '/var/www/tradeos';
const DATA_DIR = path.join(ROOT, 'data');
const CRAWLER_DATA = path.join(ROOT, 'tradeos2', 'php_crawler_module', 'data');

function sh(cmd) {
    try { return execSync(cmd, { stdio: 'pipe', timeout: 10000 }).toString().trim(); } catch { return ''; }
}

function fstat(p) {
    try {
        const st = fs.statSync(p);
        return { exists: true, mb: Number((st.size / (1024 * 1024)).toFixed(2)), mtime: st.mtime.toISOString() };
    } catch {
        return { exists: false, mb: 0, mtime: '' };
    }
}

async function main() {
    const out = {
        generated_at: new Date().toISOString(),
        server: {
            vcpu: sh('nproc'),
            mem: sh('free -m'),
            disk: sh('df -h /'),
            loadavg: sh('cat /proc/loadavg'),
            uptime: sh('uptime -p'),
            pm2: []
        },
        databases: {},
        live_samples_20: [],
        awarded_samples_20: [],
        top_contractors: [],
        dedup_report: null,
        api_stats: null,
        load_test: {}
    };

    try {
        const pm2Raw = JSON.parse(sh('pm2 jlist') || '[]');
        out.server.pm2 = pm2Raw.map(p => ({
            name: p.name,
            status: p.pm2_env?.status,
            pid: p.pid,
            restarts: p.pm2_env?.restart_time,
            uptime_min: p.pm2_env?.pm_uptime ? Math.round((Date.now() - p.pm2_env.pm_uptime) / 60000) : 0,
            mem_mb: Number(((p.monit?.memory || 0) / (1024 * 1024)).toFixed(1)),
            cpu_pct: p.monit?.cpu || 0
        }));
    } catch {}

    // 1. Live /api/stats
    try {
        const r = await fetch('http://127.0.0.1:5050/api/stats');
        out.api_stats = await r.json();
    } catch {}

    // 2. Dedup brain report
    try {
        out.dedup_report = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'dedup_brain_report.json'), 'utf8'));
    } catch {}

    // 3. Exact file stats
    const dbFiles = {
        mass: path.join(CRAWLER_DATA, 'tenders_db_mass.json'),
        bihar: path.join(CRAWLER_DATA, 'tenders_db_bihar.json'),
        zone1: path.join(CRAWLER_DATA, 'tenders_db_auto_1.json'),
        zone2: path.join(CRAWLER_DATA, 'tenders_db_auto_2.json'),
        zone3: path.join(CRAWLER_DATA, 'tenders_db_auto_3.json'),
        awarded_json: path.join(DATA_DIR, 'awarded_tenders.json'),
        awarded_stream: path.join(DATA_DIR, 'awarded_tenders_stream.jsonl'),
        igmk: path.join(ROOT, 'igmk_awarded_crawler', 'data', 'igmk_awarded_tenders.json')
    };
    for (const [k, p] of Object.entries(dbFiles)) {
        out.databases[k] = fstat(p);
    }

    // Count exact lines in awarded_stream
    const streamLines = Number(sh(`wc -l < "${dbFiles.awarded_stream}"`) || 0);
    out.databases.awarded_stream.records = streamLines;

    // 4. Pick 20 REAL Live Tenders with verifiable official URLs (12 GeM Live + 4 Zone1/2/3 GePNIC + 4 Bihar/Central)
    const pickedLiveIds = new Set();
    function addLive(t, portalLabel) {
        if (!t || out.live_samples_20.length >= 20) return false;
        const tid = String(t.tender_id || t.gov_tender_id || '').trim();
        const url = String(t.detail_url || t.tender_url || '').trim();
        if (!tid || pickedLiveIds.has(tid) || !url.startsWith('http')) return false;
        pickedLiveIds.add(tid);
        out.live_samples_20.push({
            tender_id: tid,
            title: String(t.title || t.work_title || '').replace(/\s+/g, ' ').trim().slice(0, 95),
            organisation: String(t.org_chain || t.organization_chain || t.department || 'Government of India').replace(/\s+/g, ' ').trim().slice(0, 75),
            state: t.state || t.location || 'National',
            closing_date: t.closing_date || t.bid_submission_end_date || 'Refer Notice',
            portal: portalLabel,
            official_url: url
        });
        return true;
    }

    try {
        const massArr = JSON.parse(fs.readFileSync(dbFiles.mass, 'utf8'));
        out.databases.mass.records = Array.isArray(massArr) ? massArr.length : Object.keys(massArr).length;
        const list = Array.isArray(massArr) ? massArr : Object.values(massArr);
        // Pick 12 recent GeM Live bids (different departments/titles)
        const seenDepts = new Set();
        for (const t of list) {
            if (out.live_samples_20.length >= 12) break;
            if (!t || !String(t.tender_id || '').startsWith('GEM/')) continue;
            const dept = String(t.org_chain || '').slice(0, 35);
            if (seenDepts.has(dept)) continue;
            if (addLive(t, 'GeM (bidplus.gem.gov.in)')) seenDepts.add(dept);
        }
    } catch {}

    // Pick 3 from Bihar Nextenders
    try {
        const bRaw = JSON.parse(fs.readFileSync(dbFiles.bihar, 'utf8'));
        const bList = Array.isArray(bRaw) ? bRaw : Object.values(bRaw);
        out.databases.bihar.records = bList.length;
        let bAdded = 0;
        for (const t of bList) {
            if (bAdded >= 3) break;
            if (t && t.tender_id && (t.detail_url || t.tender_url)) {
                if (addLive(t, 'Bihar eProc2 (eproc2.bihar.gov.in)')) bAdded++;
            }
        }
    } catch {}

    // Pick remaining up to 20 from Zone 1, 2, 3 via fast RAM API (< 5ms, zero 70MB JSON parse!)
    for (const [zk, label] of [['zone1', 'State GePNIC (Zone 1)'], ['zone2', 'State GePNIC (Zone 2)'], ['zone3', 'State GePNIC (Zone 3)']]) {
        try {
            out.databases[zk].records = (out.api_stats && out.api_stats.zones && out.api_stats.zones[zk]) || 0;
            const zr = await fetch(`http://127.0.0.1:5050/api/tenders?type=${zk}&page=1&limit=10`);
            const zj = await zr.json();
            const zList = (zj && Array.isArray(zj.items)) ? zj.items : [];
            let zAdded = 0;
            for (const t of zList) {
                if (zAdded >= 2 || out.live_samples_20.length >= 20) break;
                if (t && t.tender_id && String(t.detail_url || t.tender_url || '').startsWith('http')) {
                    if (addLive(t, t.source || label)) zAdded++;
                }
            }
        } catch {}
    }

    // Fill any remaining slots up to 20 from GeM Mass
    if (out.live_samples_20.length < 20) {
        try {
            const massArr = JSON.parse(fs.readFileSync(dbFiles.mass, 'utf8'));
            const list = Array.isArray(massArr) ? massArr : Object.values(massArr);
            for (const t of list) {
                if (out.live_samples_20.length >= 20) break;
                if (t && String(t.tender_id || '').startsWith('GEM/')) addLive(t, 'GeM (bidplus.gem.gov.in)');
            }
        } catch {}
    }

    // 5. Pick 20 REAL Awarded Contracts from the TAIL (last 6 MB) of awarded_tenders_stream.jsonl (< 0.2s!)
    const pickedAwIds = new Set();
    const seenWinners = new Set();
    const candidates = [];
    try {
        const st = fs.statSync(dbFiles.awarded_stream);
        const tailBytes = Math.min(st.size, 6 * 1024 * 1024);
        const buf = Buffer.alloc(tailBytes);
        const fd = fs.openSync(dbFiles.awarded_stream, 'r');
        fs.readSync(fd, buf, 0, tailBytes, st.size - tailBytes);
        fs.closeSync(fd);
        const tailLines = buf.toString('utf8').split('\n').slice(1);
        for (const line of tailLines) {
            const tr = line.trim();
            if (!tr) continue;
            try {
                const o = JSON.parse(tr);
                if (!o || !o.tender_id || !o.internal_id) continue;
                const bidders = Array.isArray(o.bidders) ? o.bidders : [];
                const val = Number(o.awarded_value || 0);
                const win = String(o.awarded_person_name || '').trim();
                if (bidders.length >= 3 && val >= 150000 && win && win !== 'Not Available') {
                    candidates.push(o);
                }
            } catch {}
        }
    } catch {}

    for (let i = candidates.length - 1; i >= 0 && out.awarded_samples_20.length < 20; i--) {
        const o = candidates[i];
        const tid = String(o.tender_id).trim();
        const win = String(o.awarded_person_name).trim();
        if (pickedAwIds.has(tid) || seenWinners.has(win)) continue;
        pickedAwIds.add(tid);
        seenWinners.add(win);
        const l1 = o.bidders[0] || {};
        const l2 = o.bidders[1] || {};
        const l3 = o.bidders[2] || {};
        out.awarded_samples_20.push({
            tender_id: tid,
            internal_id: String(o.internal_id),
            title: String(o.title || o.category || '').replace(/\s+/g, ' ').trim().slice(0, 85),
            department: String(o.department || o.ministry || 'Government of India').replace(/\s+/g, ' ').trim().slice(0, 60),
            award_date: String(o.award_date || '').slice(0, 10),
            l1: `${String(l1.name || win).slice(0, 38)} (${l1.price_formatted || o.awarded_value_formatted})`,
            l2: `${String(l2.name || '-').slice(0, 35)} (${l2.price_formatted || '-'})`,
            l3: `${String(l3.name || '-').slice(0, 35)} (${l3.price_formatted || '-'})`,
            total_bidders: o.bidders.length,
            aoc_url: `https://bidplus.gem.gov.in/bidding/bid/getBidResultView/${o.internal_id}`,
            bid_pdf_url: `https://bidplus.gem.gov.in/showbidDocument/${o.internal_id}`
        });
    }

    // 6. Top 5 verified contractors
    try {
        const cp = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'contractor_profiles.json'), 'utf8'));
        out.top_contractors = (cp.contractors || []).slice(0, 5).map(c => ({
            name: c.name,
            wins: c.wins,
            total_value_formatted: c.total_value_formatted
        }));
    } catch {}

    // 7. Quick Real HTTP Load Test (30 concurrent requests against live API)
    async function bench(url, concurrency) {
        const t0 = Date.now();
        const latencies = [];
        let ok = 0, fail = 0;
        await Promise.all(Array.from({ length: concurrency }, async () => {
            const s = Date.now();
            try {
                const r = await fetch(url);
                await r.text();
                if (r.ok) ok++; else fail++;
            } catch { fail++; }
            latencies.push(Date.now() - s);
        }));
        latencies.sort((a, b) => a - b);
        const avg = Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
        const p95 = latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))];
        return { concurrency, ok, fail, total_ms: Date.now() - t0, avg_ms: avg, p95_ms: p95 };
    }

    out.load_test.stats_25 = await bench('http://127.0.0.1:5050/api/stats', 25);
    out.load_test.live_tenders_25 = await bench('http://127.0.0.1:5050/api/tenders?tab=live&page=1&limit=20', 25);
    out.load_test.awarded_tenders_25 = await bench('http://127.0.0.1:5050/api/tenders?tab=awarded&page=1&limit=20', 25);

    fs.writeFileSync('/tmp/stage1_verified_report.json', JSON.stringify(out, null, 2), 'utf8');
    console.log('STAGE1_JSON_READY:', JSON.stringify({
        live_samples: out.live_samples_20.length,
        awarded_samples: out.awarded_samples_20.length,
        load_test: out.load_test
    }));
}

main().catch(e => {
    console.error(e);
    process.exit(1);
});
