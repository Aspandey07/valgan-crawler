/**
 * TradeOS GeM Real-Time Ongoing Bids Harvester
 * 
 * Harvests active live tenders from https://bidplus.gem.gov.in (40,000+ live bids available)
 * Continuous cursor-based crawler with in-page batch fetching.
 * Flushes directly to tenders_db_mass.json so live active tenders count increases continuously.
 */

const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

// Resolve path to tenders_db_mass.json
let MASS_DB_PATH = path.join(__dirname, 'tradeos2', 'tradeos2', 'php_crawler_module', 'data', 'tenders_db_mass.json');
if (!fs.existsSync(path.dirname(MASS_DB_PATH))) {
    MASS_DB_PATH = path.join(__dirname, 'tradeos2', 'php_crawler_module', 'data', 'tenders_db_mass.json');
}
if (!fs.existsSync(path.dirname(MASS_DB_PATH))) {
    MASS_DB_PATH = path.join(__dirname, '..', 'tradeos2', 'php_crawler_module', 'data', 'tenders_db_mass.json');
}

const CURSOR_FILE = path.join(__dirname, 'data', 'crawler_cursor_gem_live.json');

// Multi-slice queries unlock ALL 47,000+ live ongoing GeM bids past GeM's 500-page Solr cap!
const GEM_LIVE_SLICES = [
    { name: 'Latest_All', searchBid: '', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Closing_Soonest', searchBid: '', byType: 'all', highBidValue: '', sort: 'Bid-End-Date-Oldest' },
    { name: 'Closing_Latest', searchBid: '', byType: 'all', highBidValue: '', sort: 'Bid-End-Date-Latest' },
    { name: 'High_Value_Bids', searchBid: '', byType: 'all', highBidValue: 'highValue', sort: 'Bid-Start-Date-Latest' },
    { name: 'Product_Bids', searchBid: '', byType: 'product', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Service_Bids', searchBid: '', byType: 'service', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'BOQ_Bids', searchBid: '', byType: 'boq', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Custom_Bids', searchBid: '', byType: 'custom', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Computer_IT', searchBid: 'Computer', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Printer_Office', searchBid: 'Printer', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Furniture', searchBid: 'Furniture', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Vehicle_Hiring', searchBid: 'Vehicle', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Cable_Wire', searchBid: 'Cable', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Battery_UPS', searchBid: 'Battery', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_CCTV_Camera', searchBid: 'Camera', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Pump_Motor', searchBid: 'Pump', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Pipe_Plumbing', searchBid: 'Pipe', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Hospital_Lab', searchBid: 'Hospital', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Water_Supply', searchBid: 'Water', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_LED_Lighting', searchBid: 'LED', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_AC_HVAC', searchBid: 'Air Conditioner', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Generator_DG', searchBid: 'Generator', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Security_Guard', searchBid: 'Security', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Cleaning_Sanitation', searchBid: 'Cleaning', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Software_AMC', searchBid: 'Software', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Supply_Goods', searchBid: 'Supply', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Construction', searchBid: 'Construction', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Civil', searchBid: 'Civil', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Electrical', searchBid: 'Electrical', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Medical', searchBid: 'Medical', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Solar', searchBid: 'Solar', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Road', searchBid: 'Road', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Steel_Cement', searchBid: 'Steel', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Maintenance', searchBid: 'Maintenance', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Manpower', searchBid: 'Manpower', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'Sector_Equipment', searchBid: 'Equipment', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' }
];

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
    } catch(e) {}
    return { page: 1, cycle: 1, total_harvested: 0 };
}

function saveCursor(cursor) {
    try {
        if (!fs.existsSync(path.dirname(CURSOR_FILE))) {
            fs.mkdirSync(path.dirname(CURSOR_FILE), { recursive: true });
        }
        cursor.updated_at = new Date().toISOString();
        fs.writeFileSync(CURSOR_FILE, JSON.stringify(cursor, null, 2), 'utf8');
    } catch(e) {}
}

async function harvestLiveTenders() {
    console.log('================================================================');
    console.log('🚀 TradeOS Real-Time Live Tenders Harvester Starting');
    console.log(`📁 Target DB: ${MASS_DB_PATH}`);
    console.log('================================================================');

    const cursorPre = loadCursor();
    if (cursorPre.cooldown_until && Date.now() < cursorPre.cooldown_until) {
        const minsLeft = Math.ceil((cursorPre.cooldown_until - Date.now()) / 60000);
        console.log(`🛡️ [Anti-Block Cooldown] GeM active crawler cooling down politely for ${minsLeft} more min(s) to avoid WAF rate-limiting.`);
        return;
    }

    let existingDb = [];
    const knownKeys = new Set();

    function indexActiveFile(filePath, loadIntoMain = false) {
        if (!fs.existsSync(filePath)) return;
        try {
            const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            const arr = Array.isArray(raw) ? raw : Object.values(raw);
            if (loadIntoMain) existingDb = arr;
            for (const t of arr) {
                if (!t || typeof t !== 'object') continue;
                const k1 = String(t.tender_id || '').trim().toUpperCase();
                const k2 = String(t.gov_tender_id || '').trim().toUpperCase();
                const k3 = String(t.tender_ref || '').trim().toUpperCase();
                if (k1) knownKeys.add(k1);
                if (k2) knownKeys.add(k2);
                if (k3 && k3.length >= 6) knownKeys.add(k3);
            }
        } catch (e) {
            if (loadIntoMain) console.error('Error loading mass DB:', e.message);
        }
    }

    indexActiveFile(MASS_DB_PATH, true);
    // Cross-DB Active Duplicate Guard across ALL zone & state files
    const candidateDirs = [
        path.dirname(MASS_DB_PATH),
        path.join(__dirname, 'tradeos2', 'php_crawler_module', 'data'),
        path.join(__dirname, 'tradeos2', 'tradeos2', 'php_crawler_module', 'data')
    ];
    const otherActiveFiles = [
        'tenders_db_auto_1.json', 'tenders_db_auto_2.json', 'tenders_db_auto_3.json', 'tenders_db_bihar.json',
        'tenders_db_zone1.json', 'tenders_db_zone2.json', 'tenders_db_zone3.json', 'bihar_tenders_db.json'
    ];
    for (const d of new Set(candidateDirs)) {
        for (const f of otherActiveFiles) {
            indexActiveFile(path.join(d, f), false);
        }
    }
    console.log(`Loaded ${existingDb.length} mass live tenders (${knownKeys.size} normalized cross-DB unique keys protected).`);

    let browser;
    const tempProfileDir = path.join('/tmp', `gem_live_prof_${process.pid}_${Date.now()}`);
    try {
        let page;
        for (let attempt = 1; attempt <= 2; attempt++) {
            try {
                browser = await puppeteer.launch({
                    headless: 'new',
                    ...(process.platform === 'linux' ? { userDataDir: tempProfileDir } : {}),
                    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
                });
                page = await browser.newPage();
                break;
            } catch (launchErr) {
                if (browser) { try { await browser.close(); } catch(e) {} browser = null; }
                if (attempt === 2) throw launchErr;
                console.log(`Browser launch retry (${attempt}/2): ${launchErr.message}`);
                await new Promise(r => setTimeout(r, 4000));
            }
        }
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36');
        
        console.log('Connecting to GeM portal...');
        await page.goto('https://bidplus.gem.gov.in/all-bids', { waitUntil: 'networkidle2', timeout: 45000 });

        const cookies = await page.cookies();
        const csrfCookie = cookies.find(x => x.name === 'csrf_gem_cookie');
        const csrfToken = csrfCookie ? csrfCookie.value : '';

        if (!csrfToken) {
            console.error('❌ Could not retrieve GeM CSRF token.');
            return;
        }
        console.log(`✅ Session active. CSRF: ${csrfToken.slice(0, 8)}...`);

        const cursor = loadCursor();
        let sliceIdx = Number.isInteger(cursor.slice_index) ? cursor.slice_index : 1; // Start with Closing_Soonest / fresh slices!
        if (sliceIdx < 0 || sliceIdx >= GEM_LIVE_SLICES.length) sliceIdx = 0;
        const activeSlice = GEM_LIVE_SLICES[sliceIdx];
        let currentPage = (cursor.slice_pages && cursor.slice_pages[activeSlice.name]) || 1;
        if (currentPage > 480) currentPage = 1;
        let freshTendersCount = 0;

        const PAGES_PER_SLICE_SHIFT = 15; // Polite 15 slice pages + 2 front pages = up to 170 bids/shift (safe under GeM WAF!)
        console.log(`📍 Slice [${sliceIdx + 1}/${GEM_LIVE_SLICES.length}]: ${activeSlice.name} | Page ${currentPage} | Cycle #${cursor.cycle || 1}`);

        const fetchRes = await page.evaluate(async (tok, slice, startPage, pageCount) => {
            const collected = [];
            let numFound = 0;
            let emptyStreak = 0;
            let rateLimited = false;
            let rateLimitStatus = 0;

            const jitter = (min, max) => new Promise(r => setTimeout(r, min + Math.floor(Math.random() * (max - min))));

            async function fetchOne(p, sObj) {
                const payload = {
                    page: p,
                    param: { searchBid: sObj.searchBid || '', searchType: 'fullText' },
                    filter: {
                        bidStatusType: 'ongoing_bids',
                        byType: sObj.byType || 'all',
                        highBidValue: sObj.highBidValue || '',
                        byEndDate: { from: '', to: '' },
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
                        rateLimited = true;
                        rateLimitStatus = r.status;
                        return null;
                    }
                    const j = await r.json();
                    return j.response?.response || null;
                } catch (e) {
                    return null;
                }
            }

            // Always grab newest 2 pages from unfiltered Latest_All for real-time freshness
            for (const fp of [1, 2]) {
                if (rateLimited) break;
                const resp = await fetchOne(fp, { searchBid: '', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' });
                if (resp?.numFound && resp.numFound > numFound) numFound = resp.numFound;
                if (resp?.docs?.length) collected.push(...resp.docs);
                await jitter(650, 1250);
            }

            // Now deep-harvest current slice with polite randomized human-like pacing (700-1350 ms)
            let sliceNumFound = 0;
            let lastFetchedPage = startPage;
            for (let offset = 0; offset < pageCount; offset++) {
                if (rateLimited) break;
                const p = startPage + offset;
                lastFetchedPage = p;
                const resp = await fetchOne(p, slice);
                if (resp?.numFound && resp.numFound > sliceNumFound) sliceNumFound = resp.numFound;
                const pageDocs = resp?.docs || [];
                if (pageDocs.length > 0) {
                    collected.push(...pageDocs);
                    emptyStreak = 0;
                } else {
                    emptyStreak++;
                    if (emptyStreak >= 2) break;
                }
                await jitter(700, 1350);
            }
            return { collected, numFound, sliceNumFound, lastFetchedPage, reachedEnd: emptyStreak >= 2, rateLimited, rateLimitStatus };
        }, csrfToken, activeSlice, currentPage, PAGES_PER_SLICE_SHIFT);

        if (fetchRes.rateLimited) {
            cursor.cooldown_until = Date.now() + 15 * 60 * 1000;
            saveCursor(cursor);
            console.warn(`🛡️ [Anti-Block] GeM returned HTTP ${fetchRes.rateLimitStatus}! Entering polite 15-min cooldown automatically.`);
        } else {
            cursor.cooldown_until = 0;
        }

        const docs = fetchRes.collected || [];
        if (fetchRes.numFound > 0) cursor.gem_live_numFound = fetchRes.numFound;
        console.log(`🏛️ GeM Total Ongoing: ${(fetchRes.numFound || 0).toLocaleString()} | Slice [${activeSlice.name}] Found: ${(fetchRes.sliceNumFound || 0).toLocaleString()}`);

        if (docs && docs.length > 0) {
            let batchFresh = 0;
            for (const doc of docs) {
                const id = String(doc.id || '').trim();
                const bid_no = String(doc.b_bid_number ? doc.b_bid_number[0] : `GEM/${id}`).trim();
                const kBid = bid_no.toUpperCase();
                const kId = id.toUpperCase();

                if (!kBid || knownKeys.has(kBid) || (kId && knownKeys.has(kId))) {
                    continue;
                }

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

                const tenderObj = {
                    tender_id: bid_no,
                    gov_tender_id: bid_no,
                    tender_ref: bid_no,
                    title: title,
                    work_title: title,
                    work_description: `Official Government Procurement for ${title}. Total quantity: ${qty} units.`,
                    tender_type: 'Open E-Tender',
                    tender_category: 'Goods & Services',
                    contract_type: 'Procurement Supply & Services',
                    org_chain: buyerOrg,
                    organization_chain: buyerOrg,
                    state: state,
                    location: state,
                    published_date: startDate.replace('T', ' ').slice(0, 19),
                    closing_date: endDate ? endDate.replace('T', ' ').slice(0, 19) : '',
                    bid_submission_end_date: endDate ? endDate.replace('T', ' ').slice(0, 19) : '',
                    nit_document: 'Bid_Document.pdf',
                    boq_document: 'BOQ_Specification.pdf',
                    detail_url: `https://bidplus.gem.gov.in/showbidDocument/${id}`,
                    source: 'GeM Live Procurement',
                    force_accepted: true
                };

                existingDb.unshift(tenderObj);
                knownKeys.add(kBid);
                if (kId) knownKeys.add(kId);
                freshTendersCount++;
                batchFresh++;
            }
            console.log(`  -> Retrieved ${docs.length} bids (${batchFresh} fresh added).`);
        }

        // Advance slice cursor & rotate to next slice every shift for maximum state/category diversity!
        if (!cursor.slice_pages) cursor.slice_pages = {};
        const nextSlicePage = (fetchRes.reachedEnd || (currentPage + PAGES_PER_SLICE_SHIFT > 480))
            ? 1
            : (currentPage + PAGES_PER_SLICE_SHIFT);
        cursor.slice_pages[activeSlice.name] = nextSlicePage;
        cursor.slice_index = (sliceIdx + 1) % GEM_LIVE_SLICES.length;
        if (cursor.slice_index === 0) cursor.cycle = (cursor.cycle || 1) + 1;
        cursor.page = nextSlicePage;
        cursor.total_harvested = (cursor.total_harvested || 0) + freshTendersCount;
        saveCursor(cursor);

        if (freshTendersCount > 0) {
            console.log(`\n💾 Flushing ${freshTendersCount} fresh live tenders to disk...`);
            const tmpFile = MASS_DB_PATH + '.tmp';
            fs.writeFileSync(tmpFile, JSON.stringify(existingDb), 'utf8');
            fs.renameSync(tmpFile, MASS_DB_PATH);
            console.log(`✅ Success! Updated ${MASS_DB_PATH} with ${existingDb.length} total live tenders.`);
        } else {
            console.log('\nAll tenders on these pages were already up to date.');
        }

    } catch (err) {
        console.error('Harvester error:', err.message);
    } finally {
        if (browser) { try { await browser.close(); } catch(e) {} }
        if (process.platform === 'linux') {
            try { fs.rmSync(tempProfileDir, { recursive: true, force: true }); } catch(e) {}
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
