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
    { name: 'State_Maharashtra', searchBid: 'Maharashtra', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Uttar_Pradesh', searchBid: 'Uttar Pradesh', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Bihar', searchBid: 'Bihar', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Gujarat', searchBid: 'Gujarat', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Rajasthan', searchBid: 'Rajasthan', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Tamil_Nadu', searchBid: 'Tamil Nadu', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Karnataka', searchBid: 'Karnataka', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_West_Bengal', searchBid: 'West Bengal', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Madhya_Pradesh', searchBid: 'Madhya Pradesh', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Delhi', searchBid: 'Delhi', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Haryana', searchBid: 'Haryana', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Punjab', searchBid: 'Punjab', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Odisha', searchBid: 'Odisha', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Telangana', searchBid: 'Telangana', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Andhra_Pradesh', searchBid: 'Andhra Pradesh', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Kerala', searchBid: 'Kerala', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Assam', searchBid: 'Assam', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
    { name: 'State_Jharkhand', searchBid: 'Jharkhand', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' },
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

    let existingDb = [];
    const knownKeys = new Set();

    if (fs.existsSync(MASS_DB_PATH)) {
        try {
            const raw = fs.readFileSync(MASS_DB_PATH, 'utf8');
            existingDb = JSON.parse(raw);
            if (!Array.isArray(existingDb)) existingDb = Object.values(existingDb);
            existingDb.forEach(t => {
                if (t.tender_id) knownKeys.add(String(t.tender_id));
                if (t.gov_tender_id) knownKeys.add(String(t.gov_tender_id));
            });
            console.log(`Loaded ${existingDb.length} existing live tenders in memory.`);
        } catch(e) {
            console.error('Error loading mass DB:', e.message);
        }
    }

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

        const PAGES_PER_SLICE_SHIFT = 25; // 25 pages/shift (250 bids) + 2 front latest pages = up to 270 bids/shift!
        console.log(`📍 Slice [${sliceIdx + 1}/${GEM_LIVE_SLICES.length}]: ${activeSlice.name} | Page ${currentPage} | Cycle #${cursor.cycle || 1}`);

        const fetchRes = await page.evaluate(async (tok, slice, startPage, pageCount) => {
            const collected = [];
            let numFound = 0;
            let emptyStreak = 0;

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
                    const j = await r.json();
                    return j.response?.response || null;
                } catch (e) {
                    return null;
                }
            }

            // Always grab newest 2 pages from unfiltered Latest_All for real-time freshness
            for (const fp of [1, 2]) {
                const resp = await fetchOne(fp, { searchBid: '', byType: 'all', highBidValue: '', sort: 'Bid-Start-Date-Latest' });
                if (resp?.numFound && resp.numFound > numFound) numFound = resp.numFound;
                if (resp?.docs?.length) collected.push(...resp.docs);
                await new Promise(r => setTimeout(r, 120));
            }

            // Now deep-harvest current slice
            let sliceNumFound = 0;
            let lastFetchedPage = startPage;
            for (let offset = 0; offset < pageCount; offset++) {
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
                await new Promise(r => setTimeout(r, 130));
            }
            return { collected, numFound, sliceNumFound, lastFetchedPage, reachedEnd: emptyStreak >= 2 };
        }, csrfToken, activeSlice, currentPage, PAGES_PER_SLICE_SHIFT);

        const docs = fetchRes.collected || [];
        if (fetchRes.numFound > 0) cursor.gem_live_numFound = fetchRes.numFound;
        console.log(`🏛️ GeM Total Ongoing: ${(fetchRes.numFound || 0).toLocaleString()} | Slice [${activeSlice.name}] Found: ${(fetchRes.sliceNumFound || 0).toLocaleString()}`);

        if (docs && docs.length > 0) {
            let batchFresh = 0;
            for (const doc of docs) {
                const id = doc.id;
                const bid_no = doc.b_bid_number ? doc.b_bid_number[0] : `GEM/${id}`;

                if (knownKeys.has(String(bid_no)) || knownKeys.has(String(id))) {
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
                knownKeys.add(String(bid_no));
                knownKeys.add(String(id));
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
