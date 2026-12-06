/**
 * TradeOS GeM Real-Time Ongoing Bids Harvester (Stealth Human-Paced v3)
 *
 * Harvests active live tenders from https://bidplus.gem.gov.in (45,000+ live bids available)
 * - Ultra-stealth human browsing pace: 6.5s–9.5s random delay between /all-bids-data pages
 *   (~7 req/min — prevents Akamai net::ERR_EMPTY_RESPONSE drops while sharing IP with awarded crawler)
 * - Auto session recovery: on transient Failed to fetch / HTTP 500, waits 15s and refreshes session ONCE
 *   without EVER resetting the slice's page cursor back to Page 1
 * - Auto 30-minute polite cooldown on HTTP 403/429/503
 * - Race-safe reload-before-flush + Cross-DB Normalized Duplicate Guard across all 6 active DBs
 * - Zero /tmp Chromium profile leaks (cleaned in finally block)
 */

const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

let MASS_DB_PATH = path.join(__dirname, 'tradeos2', 'tradeos2', 'php_crawler_module', 'data', 'tenders_db_mass.json');
if (!fs.existsSync(path.dirname(MASS_DB_PATH))) {
    MASS_DB_PATH = path.join(__dirname, 'tradeos2', 'php_crawler_module', 'data', 'tenders_db_mass.json');
}
if (!fs.existsSync(path.dirname(MASS_DB_PATH))) {
    MASS_DB_PATH = path.join(__dirname, '..', 'tradeos2', 'php_crawler_module', 'data', 'tenders_db_mass.json');
}

const CURSOR_FILE = path.join(__dirname, 'data', 'crawler_cursor_gem_live.json');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (min, max) => sleep(min + Math.floor(Math.random() * (max - min)));

function buildGemLiveSlices() {
    const slices = [
        { name: 'Latest_All', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
        { name: 'Closing_Soonest', byType: 'all', highBidValue: '', sort: 'Bid-End-Date-Oldest' },
        { name: 'Closing_Latest', byType: 'all', highBidValue: '', sort: 'Bid-End-Date-Latest' },
        { name: 'High_Value_Bids', byType: 'all', highBidValue: 'highValue', sort: 'Bid-Start-Date-Latest' },
        { name: 'ByType_Custom', byType: 'custom', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
        { name: 'ByType_BOQ', byType: 'boq', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
        { name: 'ByType_Service', byType: 'service', highBidValue: '', sort: 'Bid-Start-Date-Latest' }
    ];
    const now = new Date();
    for (let d = 1; d <= 18; d++) {
        const dt = new Date(now.getTime() + d * 24 * 60 * 60 * 1000);
        const ymd = dt.toISOString().slice(0, 10);
        slices.push({
            name: `ClosingDate_D+${d}_${ymd}`,
            byType: 'all',
            highBidValue: '',
            sort: 'Bid-End-Date-Oldest',
            byEndDate: { from: ymd, to: ymd }
        });
    }
    return slices;
}
const GEM_LIVE_SLICES = buildGemLiveSlices();

const STATE_KEYWORDS = [
    ['maharashtra', 'Maharashtra'], ['mumbai', 'Maharashtra'], ['pune', 'Maharashtra'],
    ['uttar pradesh', 'Uttar Pradesh'], ['lucknow', 'Uttar Pradesh'], ['noida', 'Uttar Pradesh'],
    ['bihar', 'Bihar'], ['patna', 'Bihar'],
    ['west bengal', 'West Bengal'], ['kolkata', 'West Bengal'],
    ['gujarat', 'Gujarat'], ['ahmedabad', 'Gujarat'],
    ['rajasthan', 'Rajasthan'], ['jaipur', 'Rajasthan'],
    ['madhya pradesh', 'Madhya Pradesh'], ['bhopal', 'Madhya Pradesh'],
    ['karnataka', 'Karnataka'], ['bengaluru', 'Karnataka'],
    ['tamil nadu', 'Tamil Nadu'], ['chennai', 'Tamil Nadu'],
    ['delhi', 'Delhi'], ['haryana', 'Haryana'], ['punjab', 'Punjab'],
    ['odisha', 'Odisha'], ['telangana', 'Telangana'], ['hyderabad', 'Telangana'],
    ['andhra pradesh', 'Andhra Pradesh'], ['kerala', 'Kerala'],
    ['jharkhand', 'Jharkhand'], ['chhattisgarh', 'Chhattisgarh'],
    ['uttarakhand', 'Uttarakhand'], ['assam', 'Assam']
];

function detectState(text) {
    if (!text) return 'National';
    const lower = text.toLowerCase();
    for (const [kw, st] of STATE_KEYWORDS) {
        if (lower.includes(kw)) return st;
    }
    return 'National';
}

function loadCursor() {
    try {
        if (fs.existsSync(CURSOR_FILE)) {
            return JSON.parse(fs.readFileSync(CURSOR_FILE, 'utf8'));
        }
    } catch (e) {}
    return { page: 1, cycle: 1, total_harvested: 0, slice_index: 0, slice_pages: {} };
}

function saveCursor(cursor) {
    try {
        if (!fs.existsSync(path.dirname(CURSOR_FILE))) {
            fs.mkdirSync(path.dirname(CURSOR_FILE), { recursive: true });
        }
        cursor.updated_at = new Date().toISOString();
        const tmp = CURSOR_FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(cursor, null, 2), 'utf8');
        fs.renameSync(tmp, CURSOR_FILE);
    } catch (e) {}
}

function loadGlobalActiveKeys() {
    const knownKeys = new Set();
    const dataDir = path.dirname(MASS_DB_PATH);
    const allFiles = [
        'tenders_db_mass.json', 'tenders_db_psu.json',
        'tenders_db_auto_1.json', 'tenders_db_auto_2.json', 'tenders_db_auto_3.json', 'tenders_db_bihar.json'
    ];
    for (const f of allFiles) {
        const fp = path.join(dataDir, f);
        if (!fs.existsSync(fp)) continue;
        try {
            const raw = JSON.parse(fs.readFileSync(fp, 'utf8'));
            const arr = Array.isArray(raw) ? raw : Object.values(raw);
            for (const t of arr) {
                if (!t || typeof t !== 'object') continue;
                const k1 = String(t.tender_id || '').trim().toUpperCase();
                const k2 = String(t.gov_tender_id || '').trim().toUpperCase();
                const k3 = String(t.tender_ref || '').trim().toUpperCase();
                if (k1) knownKeys.add(k1);
                if (k2) knownKeys.add(k2);
                if (k3 && k3.length >= 6) knownKeys.add(k3);
            }
        } catch (e) {}
    }
    return knownKeys;
}

async function openGemSession(profileDir) {
    let browser = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
        try {
            browser = await puppeteer.launch({
                headless: 'new',
                executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
                ...(process.platform === 'linux' ? { userDataDir: profileDir } : {}),
                args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--single-process']
            });
            const page = await browser.newPage();
            await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36');

            // Capture GeM's initial auto-loaded /all-bids-data response for free (0 extra requests!)
            let initialDocs = [];
            let initialTotal = 0;
            page.on('response', async (res) => {
                if (res.url().includes('/all-bids-data') && res.status() === 200) {
                    try {
                        const j = await res.json();
                        if (j?.response?.response?.docs) {
                            initialDocs = j.response.response.docs;
                            initialTotal = j.response.response.numFound || 0;
                        }
                    } catch (e) {}
                }
            });

            await page.goto('https://bidplus.gem.gov.in/all-bids', { waitUntil: 'networkidle2', timeout: 45000 });
            const cookies = await page.cookies();
            const csrfCookie = cookies.find(x => x.name === 'csrf_gem_cookie');
            const csrfToken = csrfCookie ? csrfCookie.value : '';
            return { browser, page, csrfToken, initialDocs, initialTotal };
        } catch (err) {
            if (browser) { try { await browser.close(); } catch (e) {} browser = null; }
            if (attempt === 2) throw err;
            await sleep(4000);
        }
    }
}

async function fetchOnePageInBrowser(page, csrfToken, pageNum, slice) {
    return page.evaluate(async (tok, p, sObj) => {
        const payload = {
            page: p,
            param: { searchBid: sObj.searchBid || '', searchType: 'fullText' },
            filter: {
                bidStatusType: 'ongoing_bids',
                byType: sObj.byType || 'all',
                highBidValue: sObj.highBidValue || '',
                byEndDate: sObj.byEndDate || { from: '', to: '' },
                sort: sObj.sort || 'Bid-Start-Date-Latest'
            }
        };
        const formBody = new URLSearchParams();
        formBody.append('payload', JSON.stringify(payload));
        formBody.append('csrf_bd_gem_nk', tok);
        try {
            const r = await fetch('https://bidplus.gem.gov.in/all-bids-data', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                    'X-Requested-With': 'XMLHttpRequest'
                },
                body: formBody.toString()
            });
            if (r.status === 403 || r.status === 429 || r.status === 503) {
                return { ok: false, rateLimited: true, status: r.status };
            }
            if (!r.ok) {
                return { ok: false, transient: true, status: r.status };
            }
            const j = await r.json();
            if (j && j.response && j.response.response) {
                return { ok: true, data: j.response.response };
            }
            if (j && j.status === 0 && /no data/i.test(String(j.message || ''))) {
                return { ok: true, data: { numFound: 0, docs: [] } };
            }
            return { ok: false, transient: true, msg: j?.message || 'invalid_payload' };
        } catch (e) {
            return { ok: false, transient: true, msg: e.message };
        }
    }, csrfToken, pageNum, slice);
}

async function harvestLiveTenders() {
    console.log('================================================================');
    console.log('🚀 TradeOS Real-Time Live Tenders Harvester (Human-Paced v3)');
    console.log('🎯 Target: GeM Ongoing Bids (45,000+ Live Central & State Tenders)');
    console.log('================================================================');

    const cursor = loadCursor();
    if (cursor.cooldown_until && Date.now() < cursor.cooldown_until) {
        const minsLeft = Math.ceil((cursor.cooldown_until - Date.now()) / 60000);
        console.log(`🛡️ [Polite Cooldown Active] Sleeping ${minsLeft}m more to protect GeM IP reputation.`);
        return;
    }

    const knownKeys = loadGlobalActiveKeys();
    console.log(`🧠 Cross-DB Guard initialized (${knownKeys.size.toLocaleString()} normalized unique keys protected).`);

    const tempProfileDir = path.join('/tmp', `gem_live_prof_${process.pid}_${Date.now()}`);
    let session = null;

    try {
        console.log('Connecting to GeM portal...');
        session = await openGemSession(tempProfileDir);
        if (!session.csrfToken) {
            console.error('❌ Could not retrieve GeM CSRF token.');
            return;
        }
        console.log(`✅ Session active. CSRF: ${session.csrfToken.slice(0, 8)}... (Initial auto-load: ${session.initialTotal.toLocaleString()} ongoing)`);

        if (!cursor.slice_pages || typeof cursor.slice_pages !== 'object') cursor.slice_pages = {};
        let sliceIdx = Number.isInteger(cursor.slice_index) ? cursor.slice_index : 0;
        if (sliceIdx < 0 || sliceIdx >= GEM_LIVE_SLICES.length) sliceIdx = 0;

        const collected = [...(session.initialDocs || [])];
        let globalNumFound = session.initialTotal || 0;
        let rateLimited = false;
        let rateLimitStatus = 0;
        let sessionRefreshes = 0;
        let pagesFetched = 0;
        const slicesSummary = [];

        // Wait a calm 6.5–8.5s after page load's own /all-bids-data call so Akamai never sees a burst!
        await jitter(6500, 8500);

        // Polite 14-page budget at 6.5–9.5s spacing ≈ ~110–130s total (~7 req/min = 100% human speed!)
        const MAX_PAGES_THIS_SHIFT = 14;
        const startSliceIdx = sliceIdx;
        let sliceHops = 0;

        while (pagesFetched < MAX_PAGES_THIS_SHIFT && sliceHops < 4 && !rateLimited) {
            const slice = GEM_LIVE_SLICES[sliceIdx];
            let p = Math.min(480, Math.max(1, Number(cursor.slice_pages[slice.name]) || 1));
            let sliceFound = 0;
            let sliceDocs = 0;
            let sliceCompleted = false;
            let pausedOnTransient = false;

            console.log(`📍 Starting Slice [${sliceIdx + 1}/${GEM_LIVE_SLICES.length}]: ${slice.name} | Page ${p} | Cycle #${cursor.cycle || 1}`);

            while (pagesFetched < MAX_PAGES_THIS_SHIFT && !rateLimited) {
                let res = await fetchOnePageInBrowser(session.page, session.csrfToken, p, slice);

                // If Akamai dropped TCP (Failed to fetch / ERR_EMPTY_RESPONSE), pause 15s & open fresh session ONCE!
                if (!res.ok && res.transient && sessionRefreshes < 1) {
                    sessionRefreshes++;
                    console.log(`  ⏳ Transient hiccup (${res.msg || res.status}) on Page ${p}. Waiting 15s & refreshing clean session...`);
                    try { await session.browser.close(); } catch (e) {}
                    await sleep(15000);
                    session = await openGemSession(tempProfileDir);
                    if (!session.csrfToken) { pausedOnTransient = true; break; }
                    await jitter(6500, 8500);
                    res = await fetchOnePageInBrowser(session.page, session.csrfToken, p, slice);
                }

                if (res.rateLimited) {
                    rateLimited = true;
                    rateLimitStatus = res.status;
                    break;
                }
                if (!res.ok) {
                    pausedOnTransient = true;
                    break; // Keep exact page `p` saved — NEVER reset to 1!
                }

                pagesFetched++;
                const d = res.data;
                if (d.numFound > sliceFound) sliceFound = d.numFound;
                if (d.numFound > globalNumFound) globalNumFound = d.numFound;
                const docs = d.docs || [];

                if (docs.length === 0) {
                    sliceCompleted = true;
                    break;
                }

                collected.push(...docs);
                sliceDocs += docs.length;
                p++;

                const maxRealPage = d.numFound > 0 ? Math.min(480, Math.ceil(d.numFound / 10)) : 480;
                if (p > maxRealPage) {
                    sliceCompleted = true;
                    break;
                }

                // Human-paced 6.5s–9.5s wait between page clicks
                if (pagesFetched < MAX_PAGES_THIS_SHIFT) {
                    await jitter(6500, 9500);
                }
            }

            slicesSummary.push(`${slice.name}(found:${sliceFound},got:${sliceDocs},nextP:${sliceCompleted ? 1 : p},${pausedOnTransient ? 'PAUSED' : (sliceCompleted ? 'DONE' : 'OK')})`);

            if (pausedOnTransient || rateLimited) {
                cursor.slice_pages[slice.name] = p;
                break;
            }

            cursor.slice_pages[slice.name] = sliceCompleted ? 1 : p;
            sliceIdx = (sliceIdx + 1) % GEM_LIVE_SLICES.length;
            sliceHops++;
        }

        if (rateLimited) {
            cursor.cooldown_until = Date.now() + 30 * 60 * 1000;
            saveCursor(cursor);
            console.warn(`🛡️ [Polite Cooldown] GeM returned HTTP ${rateLimitStatus}! Entering 30-min cooldown automatically.`);
        } else {
            cursor.cooldown_until = 0;
        }

        if (globalNumFound > 0) cursor.gem_live_numFound = globalNumFound;
        console.log(`🏛️ GeM Ongoing: ${globalNumFound.toLocaleString()} | Pages: ${pagesFetched} | Slices: ${slicesSummary.join(' | ')}`);

        // Build deduplicated fresh records
        const newRecords = [];
        for (const doc of collected) {
            const id = String(doc.id || '').trim();
            const bid_no = String(doc.b_bid_number ? doc.b_bid_number[0] : `GEM/${id}`).trim();
            const kBid = bid_no.toUpperCase();
            const kId = id.toUpperCase();
            if (!kBid || knownKeys.has(kBid) || (kId && knownKeys.has(kId))) continue;

            const title = (doc.b_category_name && doc.b_category_name[0]) ||
                          (doc.bd_category_name && doc.bd_category_name[0]) ||
                          'Government Procurement';
            const dept = (doc.ba_official_details_deptName && doc.ba_official_details_deptName[0]) || '';
            const min = (doc.ba_official_details_minName && doc.ba_official_details_minName[0]) || 'Government of India';
            const buyerOrg = dept ? `${min} -> ${dept}` : min;
            const state = detectState(dept || min);
            const startDate = doc.final_start_date_sort ? doc.final_start_date_sort[0] : new Date().toISOString();
            const endDate = doc.final_end_date_sort ? doc.final_end_date_sort[0] : '';
            const qty = doc.b_total_quantity ? doc.b_total_quantity[0] : 1;

            newRecords.push({
                tender_id: bid_no,
                gov_tender_id: bid_no,
                tender_ref: bid_no,
                title,
                work_title: title,
                work_description: `Official Government Procurement for ${title}. Total quantity: ${qty} units.`,
                tender_type: 'Open E-Tender',
                tender_category: 'Goods & Services',
                contract_type: 'Procurement Supply & Services',
                org_chain: buyerOrg,
                organization_chain: buyerOrg,
                state,
                location: state,
                published_date: startDate.replace('T', ' ').slice(0, 19),
                closing_date: endDate ? endDate.replace('T', ' ').slice(0, 19) : '',
                bid_submission_end_date: endDate ? endDate.replace('T', ' ').slice(0, 19) : '',
                nit_document: 'Bid_Document.pdf',
                boq_document: 'BOQ_Specification.pdf',
                detail_url: `https://bidplus.gem.gov.in/showbidDocument/${id}`,
                source: 'GeM Live Procurement',
                force_accepted: true
            });
            knownKeys.add(kBid);
            if (kId) knownKeys.add(kId);
        }

        if (sliceIdx < startSliceIdx) cursor.cycle = (cursor.cycle || 1) + 1;
        cursor.slice_index = sliceIdx;
        cursor.page = cursor.slice_pages[GEM_LIVE_SLICES[cursor.slice_index]?.name] || 1;
        cursor.total_harvested = (cursor.total_harvested || 0) + newRecords.length;
        saveCursor(cursor);

        // Race-safe reload-before-write into tenders_db_mass.json
        if (newRecords.length > 0) {
            let latestMassDb = [];
            if (fs.existsSync(MASS_DB_PATH)) {
                try {
                    const parsed = JSON.parse(fs.readFileSync(MASS_DB_PATH, 'utf8'));
                    latestMassDb = Array.isArray(parsed) ? parsed : Object.values(parsed);
                } catch (e) {}
            }
            const latestIds = new Set(latestMassDb.map(t => String(t?.tender_id || '').trim().toUpperCase()).filter(Boolean));
            const finalFresh = newRecords.filter(r => !latestIds.has(r.tender_id.toUpperCase()));

            if (finalFresh.length > 0) {
                console.log(`💾 Flushing ${finalFresh.length} fresh live tenders to disk (Retrieved ${collected.length} bids)...`);
                const merged = [...finalFresh, ...latestMassDb];
                const tmpFile = MASS_DB_PATH + '.tmp';
                fs.writeFileSync(tmpFile, JSON.stringify(merged), 'utf8');
                fs.renameSync(tmpFile, MASS_DB_PATH);
                console.log(`✅ Success! Updated ${MASS_DB_PATH} with ${merged.length} total live tenders.`);
            }
        } else {
            console.log(`ℹ️ Retrieved ${collected.length} bids (0 new — all already in DB).`);
        }

    } catch (err) {
        console.error('Harvester error:', err.message);
    } finally {
        if (session && session.browser) { try { await session.browser.close(); } catch (e) {} }
        if (process.platform === 'linux') {
            try { fs.rmSync(tempProfileDir, { recursive: true, force: true }); } catch (e) {}
        }
    }
}

if (require.main === module) {
    harvestLiveTenders().then(() => {
        console.log('Live harvester pass finished cleanly.');
        process.exit(0);
    }).catch(e => {
        console.error('Fatal:', e);
        process.exit(1);
    });
}

module.exports = { harvestLiveTenders };
