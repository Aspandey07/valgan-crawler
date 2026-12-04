const fs = require('fs');
const path = require('path');

const ROOT = '/var/www/tradeos';
const PHP_DATA = path.join(ROOT, 'tradeos2/tradeos2/php_crawler_module/data');

const jsonFiles = [
    { key: 'zone1', name: 'Zone 1 State GePNIC (East & NE)', path: path.join(PHP_DATA, 'tenders_db_auto_1.json') },
    { key: 'zone2', name: 'Zone 2 State GePNIC (North & Central)', path: path.join(PHP_DATA, 'tenders_db_auto_2.json') },
    { key: 'zone3', name: 'Zone 3 State GePNIC (South & West)', path: path.join(PHP_DATA, 'tenders_db_auto_3.json') },
    { key: 'mass', name: 'Central CPPP + GeM Live Bids', path: path.join(PHP_DATA, 'tenders_db_mass.json') },
    { key: 'bihar', name: 'Bihar e-Procurement (eproc2)', path: path.join(PHP_DATA, 'tenders_db_bihar.json') },
    { key: 'igmk', name: 'SPMCIL / IGMK Awarded', path: path.join(ROOT, 'igmk_awarded_crawler/data/igmk_awarded_tenders.json') },
    { key: 'awarded_base', name: 'Awarded Base JSON', path: path.join(ROOT, 'data/awarded_tenders.json') }
];

const now = Date.now();
const dayAgo = now - 24 * 60 * 60 * 1000;

function parseDateMs(d) {
    if (!d) return 0;
    if (typeof d === 'number') return d;
    const str = String(d).trim();
    const dmy = str.match(/^([0-3]?[0-9])[\.\/\-]([0-1]?[0-9])[\.\/\-](20[0-9]{2})/);
    if (dmy) return new Date(parseInt(dmy[3]), parseInt(dmy[2]) - 1, parseInt(dmy[1])).getTime();
    const t = new Date(str).getTime();
    return isNaN(t) ? 0 : t;
}

const allLiveIds = new Set();
const allAwardedIds = new Set();
const allOrgs = new Set();
const sampleLiveWithUrl = [];
const sampleAwardedL3 = [];

console.log('=== JSON DATABASE AUDIT ===');
for (const f of jsonFiles) {
    if (!fs.existsSync(f.path)) {
        console.log(`${f.name}: MISSING`);
        continue;
    }
    const st = fs.statSync(f.path);
    try {
        const raw = JSON.parse(fs.readFileSync(f.path, 'utf8'));
        const arr = Array.isArray(raw) ? raw : Object.values(raw);
        const ids = new Set();
        let withUrl = 0, withL2 = 0, withL3 = 0, activeFuture = 0, added24h = 0;
        let minDate = Infinity, maxDate = 0;
        const orgs = new Set();

        for (const t of arr) {
            if (!t) continue;
            const id = String(t.tender_id || t.gov_tender_id || t.tender_no || t.tender_ref || '').trim();
            if (id) {
                ids.add(id);
                if (['zone1','zone2','zone3','mass','bihar'].includes(f.key)) allLiveIds.add(id);
                else allAwardedIds.add(id);
            }
            const url = t.detail_url || t.tender_url || t.official_url || t.document_url || t.source_url || '';
            if (url && String(url).startsWith('http')) {
                withUrl++;
                if (['mass','zone1','bihar'].includes(f.key) && sampleLiveWithUrl.length < 5 && id && (t.closing_date && parseDateMs(t.closing_date) > now)) {
                    sampleLiveWithUrl.push({ source: f.key, id, title: (t.title || t.work_title || '').slice(0, 70), url, closing: t.closing_date });
                }
            }
            if (Array.isArray(t.bidders)) {
                if (t.bidders.length >= 2) withL2++;
                if (t.bidders.length >= 3) withL3++;
            }
            const cd = parseDateMs(t.closing_date || t.bid_submission_end_date);
            if (cd > now) activeFuture++;
            const cr = parseDateMs(t.created_at || t.published_date || t.fetched_at || t.award_date);
            if (cr > 0) {
                if (cr < minDate) minDate = cr;
                if (cr > maxDate) maxDate = cr;
                if (cr >= dayAgo) added24h++;
            }
            const o = (t.org_chain || t.organization || t.department || t.ministry || t.unit_name || '').trim();
            if (o && o !== '-' && !o.startsWith('***')) {
                orgs.add(o.slice(0, 80));
                allOrgs.add(o.slice(0, 80));
            }
        }
        console.log(JSON.stringify({
            source: f.name,
            sizeMB: +(st.size / 1024 / 1024).toFixed(1),
            totalRows: arr.length,
            uniqueIds: ids.size,
            duplicates: arr.length - ids.size,
            withOfficialUrl: withUrl,
            activeNotExpired: activeFuture,
            withL2Bidders: withL2,
            withL3Bidders: withL3,
            addedLast24h: added24h,
            uniqueOrgs: orgs.size,
            lastCrawlMtime: st.mtime.toISOString(),
            earliestDate: minDate < Infinity ? new Date(minDate).toISOString().slice(0, 10) : 'n/a',
            latestDate: maxDate > 0 ? new Date(maxDate).toISOString().slice(0, 10) : 'n/a'
        }));
    } catch (e) {
        console.log(`${f.name}: ERROR ${e.message}`);
    }
}

// Stream audit for awarded_tenders_stream.jsonl
const streamPath = path.join(ROOT, 'data/awarded_tenders_stream.jsonl');
if (fs.existsSync(streamPath)) {
    const st = fs.statSync(streamPath);
    const fd = fs.openSync(streamPath, 'r');
    const buf = Buffer.alloc(4 * 1024 * 1024);
    let rem = '', bytesRead = 0;
    let totalLines = 0, parseOk = 0, withValue = 0, withL2 = 0, withL3 = 0, added24h = 0, withInternalId = 0;
    const streamIds = new Set();
    const winners = new Map();
    let minAward = Infinity, maxAward = 0;

    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
        const txt = rem + buf.toString('utf8', 0, bytesRead);
        const lines = txt.split('\n');
        rem = lines.pop();
        for (const line of lines) {
            if (!line.trim()) continue;
            totalLines++;
            try {
                const t = JSON.parse(line);
                parseOk++;
                const id = String(t.tender_id || t.tender_no || '').trim();
                if (id) { streamIds.add(id); allAwardedIds.add(id); }
                if (t.internal_id) withInternalId++;
                if (parseFloat(t.awarded_value || t.contract_value_numeric || 0) > 0) withValue++;
                if (Array.isArray(t.bidders)) {
                    if (t.bidders.length >= 2) withL2++;
                    if (t.bidders.length >= 3) {
                        withL3++;
                        if (sampleAwardedL3.length < 5 && t.internal_id && parseFloat(t.awarded_value || 0) > 500000) {
                            sampleAwardedL3.push({
                                id,
                                internal_id: t.internal_id,
                                title: (t.title || '').slice(0, 65),
                                award_date: t.award_date,
                                bidders: t.bidders.slice(0, 3).map(b => ({ rank: b.rank, name: b.name, price: b.price_formatted }))
                            });
                        }
                    }
                }
                const cr = parseDateMs(t.created_at);
                if (cr >= dayAgo) added24h++;
                const ad = parseDateMs(t.award_date);
                if (ad > 0) {
                    if (ad < minAward) minAward = ad;
                    if (ad > maxAward) maxAward = ad;
                }
                const o = (t.department || t.ministry || '').trim();
                if (o && o !== '-' && !o.startsWith('***')) allOrgs.add(o.slice(0, 80));
                const w = (t.awarded_person_name || t.contractor_name || '').trim();
                if (w && w !== 'Not Available' && !w.startsWith('***')) {
                    winners.set(w, (winners.get(w) || 0) + 1);
                }
            } catch (e) {}
        }
    }
    fs.closeSync(fd);
    console.log('=== AWARDED STREAM AUDIT ===');
    console.log(JSON.stringify({
        source: 'GeM Awarded Contracts Stream (jsonl)',
        sizeMB: +(st.size / 1024 / 1024).toFixed(1),
        totalLines,
        parsedOk: parseOk,
        uniqueIds: streamIds.size,
        duplicatesInStream: parseOk - streamIds.size,
        withInternalIdForGeMLink: withInternalId,
        withDisclosedValue: withValue,
        withL2Bidders: withL2,
        withL3Bidders: withL3,
        addedLast24h: added24h,
        uniqueWinners: winners.size,
        lastCrawlMtime: st.mtime.toISOString(),
        earliestAwardDate: minAward < Infinity ? new Date(minAward).toISOString().slice(0, 10) : 'n/a',
        latestAwardDate: maxAward > 0 ? new Date(maxAward).toISOString().slice(0, 10) : 'n/a'
    }));
    const topW = [...winners.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    console.log('TOP 5 REAL WINNERS IN STREAM:', JSON.stringify(topW));
}

console.log('=== GRAND DEDUPLICATED TOTALS ===');
console.log(JSON.stringify({
    grandUniqueLive: allLiveIds.size,
    grandUniqueAwarded: allAwardedIds.size,
    grandUniqueOrgs: allOrgs.size
}));
console.log('SAMPLE REAL LIVE WITH URL:', JSON.stringify(sampleLiveWithUrl, null, 2));
console.log('SAMPLE REAL AWARDED WITH L1/L2/L3:', JSON.stringify(sampleAwardedL3, null, 2));
