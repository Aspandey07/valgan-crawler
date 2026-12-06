/**
 * TradeOS Direct PSU & Non-GePNIC Public Tender Harvester (psu_state_direct_harvester.js)
 *
 * Strictly harvests ONLY verified, 100% public, non-login, non-CAPTCHA Indian PSU
 * and Government tender portals using pure Node HTTPS + Cheerio (< 60 MB RAM, zero Chromium):
 *   1. BHEL (tenders.bhel.com/tenders) - Multi-page catalog (~8,800+ listings across 353 pages)
 *   2. SPMCIL Corporate + All 8 India Govt Mints & Security Presses (9 portals)
 *   3. GAIL (India) Limited (gailtenders.in - 133+ active tenders across all pages)
 *   4. ISRO (isro.gov.in/Tenders.html - SDSC-SHAR, URSC, VSSC, SAC, LPSC, NRSC, etc.)
 *   5. EIL - Engineers India Limited (tenders.eil.co.in/NewTenders/nit$open$mr - Open Tenders + RFQs)
 *   6. BPCL - Bharat Petroleum Corporation Ltd (bharatpetroleum.in/tenders/view-tenders.aspx)
 *
 * Security & Ethics:
 * - ZERO CAPTCHA bypass, ZERO login scraping, ZERO WAF evasion
 * - Polite 1.2s-1.8s jitter between sequential requests
 * - Strict Cross-DB Normalized Duplicate Guard across ALL 5 TradeOS active DB files
 *   (including GeM bid ID extraction so cross-listed GeM tenders never duplicate)
 */

const https = require('https');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Resolve cheerio from root or php_crawler_module
let cheerio;
try {
    cheerio = require('cheerio');
} catch {
    const alt1 = path.join(__dirname, 'tradeos2', 'tradeos2', 'php_crawler_module', 'node_modules', 'cheerio');
    const alt2 = path.join(__dirname, 'tradeos2', 'php_crawler_module', 'node_modules', 'cheerio');
    cheerio = require(fs.existsSync(alt1) ? alt1 : alt2);
}

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
let ACTIVE_DATA_DIR = path.join(ROOT, 'tradeos2', 'tradeos2', 'php_crawler_module', 'data');
if (!fs.existsSync(ACTIVE_DATA_DIR)) {
    ACTIVE_DATA_DIR = path.join(ROOT, 'tradeos2', 'php_crawler_module', 'data');
}

const PSU_DB_PATH = path.join(ACTIVE_DATA_DIR, 'tenders_db_psu.json');
const ALL_ACTIVE_DB_FILES = [
    'tenders_db_psu.json',
    'tenders_db_mass.json',
    'tenders_db_auto_1.json',
    'tenders_db_auto_2.json',
    'tenders_db_auto_3.json',
    'tenders_db_bihar.json'
];
const CURSOR_PATH = path.join(DATA_DIR, 'psu_state_direct_cursor.json');
const REPORT_PATH = path.join(DATA_DIR, 'psu_state_direct_report.json');

const httpsAgent = new https.Agent({
    rejectUnauthorized: false,
    keepAlive: true,
    secureOptions: crypto.constants.SSL_OP_LEGACY_SERVER_CONNECT
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (minMs = 1100, maxMs = 1750) => sleep(minMs + Math.floor(Math.random() * (maxMs - minMs)));

function sanitize(str, maxLen = 280) {
    return String(str || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function extractGemId(text) {
    const m = String(text || '').toUpperCase().match(/GEM\/\d{4}\/[A-Z]\/\d{5,9}/);
    return m ? m[0] : '';
}

function normKey(v) {
    return String(v || '').trim().toUpperCase();
}

function httpRequest(url, opts = {}, maxRedirects = 5) {
    return new Promise((resolve) => {
        try {
            const u = new URL(url);
            const isHttps = u.protocol === 'https:';
            const lib = isHttps ? https : http;
            const bodyBuf = opts.body ? Buffer.from(opts.body, 'utf8') : null;
            const headers = {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language': 'en-IN,en;q=0.9',
                ...(bodyBuf ? { 'Content-Length': bodyBuf.length } : {}),
                ...(opts.headers || {})
            };

            const req = lib.request({
                hostname: u.hostname,
                port: u.port || (isHttps ? 443 : 80),
                path: u.pathname + u.search,
                method: opts.method || 'GET',
                agent: isHttps ? httpsAgent : undefined,
                timeout: opts.timeout || 16000,
                headers
            }, (res) => {
                if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && maxRedirects > 0) {
                    const nextUrl = new URL(res.headers.location, url).href;
                    res.resume();
                    return resolve(httpRequest(nextUrl, { ...opts, method: 'GET', body: undefined }, maxRedirects - 1));
                }
                const chunks = [];
                let totalLen = 0;
                const maxBytes = opts.maxBytes || 2 * 1024 * 1024;
                res.on('data', (c) => {
                    if (totalLen < maxBytes) {
                        chunks.push(c);
                        totalLen += c.length;
                    }
                });
                res.on('end', () => {
                    const body = Buffer.concat(chunks).toString('utf8');
                    const cookies = (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
                    resolve({
                        ok: res.statusCode >= 200 && res.statusCode < 300,
                        status: res.statusCode,
                        url,
                        cookies,
                        headers: res.headers,
                        body
                    });
                });
            });

            req.on('timeout', () => {
                req.destroy();
                resolve({ ok: false, status: 0, url, error: 'TIMEOUT', body: '', cookies: '' });
            });
            req.on('error', (err) => {
                resolve({ ok: false, status: 0, url, error: err.message, body: '', cookies: '' });
            });
            if (bodyBuf) req.write(bodyBuf);
            req.end();
        } catch (err) {
            resolve({ ok: false, status: 0, url, error: err.message, body: '', cookies: '' });
        }
    });
}

// Flexible Indian date parser to check whether a closing/opening date is still active
function parseLooseDate(dateStr) {
    const s = sanitize(dateStr, 80);
    if (!s) return null;

    // 1. YYYY-MM-DD (SPMCIL)
    let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59);

    // 2. DD-MM-YYYY or DD/MM/YYYY (BHEL)
    m = s.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 23, 59, 59);

    // 3. DD-MMM-YYYY or DD MMM YYYY (EIL, BPCL)
    const months = {
        jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
        jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
    };
    m = s.match(/(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{4})/);
    if (m) {
        const mon = months[m[2].slice(0, 3).toLowerCase()];
        if (mon !== undefined) return new Date(Number(m[3]), mon, Number(m[1]), 23, 59, 59);
    }

    // 4. Month DD, YYYY (ISRO / GAIL: "January 15, 2027" or "December 8, 2026")
    m = s.match(/([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/);
    if (m) {
        const mon = months[m[1].slice(0, 3).toLowerCase()];
        if (mon !== undefined) return new Date(Number(m[3]), mon, Number(m[2]), 23, 59, 59);
    }

    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
}

function isFutureOrToday(dateStr) {
    const d = parseLooseDate(dateStr);
    if (!d) return true; // Keep if unparseable rather than silently dropping valid active tenders
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    return d.getTime() >= startOfToday.getTime();
}

function inferStateFromUnit(text, fallback = 'Central India') {
    const t = String(text || '').toLowerCase();
    if (/haridwar|rudrapur|uttarakhand/.test(t)) return 'Uttarakhand';
    if (/jagdishpur|jhansi|noida|varanasi|lucknow|uttar pradesh|kanpur/.test(t)) return 'Uttar Pradesh';
    if (/bhopal|dewas|narmadapuram|hoshangabad|madhya pradesh|indore/.test(t)) return 'Madhya Pradesh';
    if (/trichy|tiruchirappalli|ranipet|chennai|iprc|mahendragiri|tamil nadu/.test(t)) return 'Tamil Nadu';
    if (/hyderabad|ramachandrapuram|nrsc|telangana/.test(t)) return 'Telangana';
    if (/visakhapatnam|vizag|sdsc|shar|sriharikota|andhra/.test(t)) return 'Andhra Pradesh';
    if (/bengaluru|bangalore|ursc|isac|istrac|hsfc|karnataka/.test(t)) return 'Karnataka';
    if (/mumbai|nashik|nasik|nagpur|pune|maharashtra|bhandara/.test(t)) return 'Maharashtra';
    if (/kolkata|durgapur|west bengal/.test(t)) return 'West Bengal';
    if (/thiruvananthapuram|trivandrum|vssc|lpsc|iisu|kochi|kerala/.test(t)) return 'Kerala';
    if (/ahmedabad|vadodara|dahej|sac|gujarat|hazira/.test(t)) return 'Gujarat';
    if (/goindwal|punjab|chandigarh/.test(t)) return 'Punjab';
    if (/delhi|new delhi|corp|corporate|pshq|eil - he|gurugram|gurgaon/.test(t)) return 'Delhi';
    if (/shillong|nesac|meghalaya/.test(t)) return 'Meghalaya';
    if (/assam|guwahati|agartala/.test(t)) return 'Assam';
    if (/odisha|bhubaneswar/.test(t)) return 'Odisha';
    if (/rajasthan|jaipur/.test(t)) return 'Rajasthan';
    if (/bihar|patna|barauni/.test(t)) return 'Bihar';
    return fallback;
}

function loadCursor() {
    try {
        if (fs.existsSync(CURSOR_PATH)) return JSON.parse(fs.readFileSync(CURSOR_PATH, 'utf8'));
    } catch {}
    return { bhelNextPage: 3 };
}

function saveCursor(cursor) {
    try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.writeFileSync(CURSOR_PATH, JSON.stringify(cursor, null, 2), 'utf8');
    } catch {}
}

// =========================================================================
// 1. BHEL (https://tenders.bhel.com/tenders) — 353 pages (~8,800+ tenders)
// =========================================================================
async function fetchBhel(cursor) {
    const items = [];
    const baseQuery = 'https://tenders.bhel.com/tenders?field_notification_no__value=&field_reference_number_value=&field_nit_no__value=&field_tender_types_value=All&field_tender_unit_name_value=All&field_brief_work_description=&field_email_value=&field_publish_in_newspaper_value=&title=&field_notification_date_value=';

    // Always scan latest 3 pages (0, 1, 2) + 12 rolling catalog pages per shift
    const startDeep = Math.max(3, Number(cursor.bhelNextPage) || 3);
    const pagesToFetch = [0, 1, 2];
    for (let i = 0; i < 12; i++) pagesToFetch.push(startDeep + i);

    let maxDetectedPage = 352;
    let pagesFetched = 0;
    let stopDeep = false;

    for (const p of pagesToFetch) {
        if (p >= 3 && stopDeep) break;
        const url = `${baseQuery}&page=${p}`;
        const res = await httpRequest(url);
        if (!res.ok || !res.body) continue;
        pagesFetched++;

        const $ = cheerio.load(res.body);
        if (p === 0) {
            const lastHref = $('a[title*="last"], .pager__item--last a, a:contains("Last")').attr('href') || '';
            const lm = lastHref.match(/page=(\d+)/);
            if (lm) maxDetectedPage = parseInt(lm[1], 10);
        }

        const rows = $('table.views-table tbody tr');
        if (rows.length === 0) {
            if (p >= 3) stopDeep = true;
            continue;
        }

        let activeOnPage = 0;
        rows.each((_, tr) => {
            const tds = $(tr).find('td');
            if (tds.length < 4) return;
            const nitNo = sanitize($(tds[0]).text(), 40);
            const descCell = $(tds[1]);
            const rawDesc = sanitize(descCell.text(), 400);
            const linkEl = descCell.find('a').first();
            const linkText = sanitize(linkEl.text(), 240);
            const href = linkEl.attr('href') || '';
            const unit = sanitize($(tds[2]).text(), 100);
            const openDate = sanitize($(tds[3]).text(), 50);

            if (!nitNo || (!linkText && !rawDesc)) return;
            if (!isFutureOrToday(openDate)) return;
            activeOnPage++;

            // Extract Reference Number if present in description
            const refM = rawDesc.match(/Reference Number\s*:\s*([^\s]+(?:\s+[^\s]+){0,3}?)(?=\s+Tender|$)/i);
            const refNo = refM ? sanitize(refM[1], 80) : `BHEL_NIT_${nitNo}`;
            const title = linkText || rawDesc.replace(/Tender NIT Number\s*:\s*\d+/i, '').trim();
            const detailUrl = href ? new URL(href, 'https://tenders.bhel.com/').href : 'https://tenders.bhel.com/tenders';

            items.push({
                tender_id: `BHEL_${nitNo}`,
                gov_tender_id: refNo,
                tender_ref: refNo,
                title: sanitize(title, 260),
                work_title: sanitize(title, 260),
                closing_date: openDate,
                bid_submission_end_date: openDate,
                bid_opening_date: openDate,
                published_date: new Date().toISOString().slice(0, 10),
                org_chain: `Bharat Heavy Electricals Limited (BHEL) — ${unit || 'Corporate'}`,
                organization_chain: `Bharat Heavy Electricals Limited (BHEL) — ${unit || 'Corporate'}`,
                state: inferStateFromUnit(unit, 'Delhi'),
                location: unit || 'India',
                source: 'PSU Direct (BHEL)',
                detail_url: detailUrl,
                official_source_portal: 'https://tenders.bhel.com',
                tender_status: 'ACTIVE'
            });
        });

        // If a deep page has 0 future/active tenders (BHEL is sorted by date), wrap cursor cleanly back to 3!
        if (p >= 3 && activeOnPage === 0) {
            cursor.bhelNextPage = 3;
            stopDeep = true;
        }
        await jitter(1050, 1550);
    }

    if (!stopDeep) {
        const nextP = startDeep + 12;
        cursor.bhelNextPage = nextP > maxDetectedPage ? 3 : nextP;
    }

    return {
        portal: 'BHEL (tenders.bhel.com)',
        status: pagesFetched > 0 ? 'LIVE_OK' : 'UNREACHABLE',
        pages_scanned: pagesFetched,
        max_catalog_pages: maxDetectedPage + 1,
        active_parsed: items.length,
        items
    };
}

// =========================================================================
// 2. SPMCIL Corporate + ALL 8 Mints & Security Presses (9 portals)
// =========================================================================
const SPMCIL_UNITS = [
    { name: 'SPMCIL Corporate HQ', state: 'Delhi', url: 'https://www.spmcil.com/en/tenders/' },
    { name: 'IGM Mumbai (SPMCIL)', state: 'Maharashtra', url: 'https://igmmumbai.spmcil.com/en/latest-tenders/' },
    { name: 'IGM Kolkata (SPMCIL)', state: 'West Bengal', url: 'https://igmkolkata.spmcil.com/en/latest-tenders/' },
    { name: 'IGM Hyderabad (SPMCIL)', state: 'Telangana', url: 'https://igmhyderabad.spmcil.com/en/latest-tenders/' },
    { name: 'CNP Nashik (SPMCIL)', state: 'Maharashtra', url: 'https://cnpnashik.spmcil.com/en/latest-tenders/' },
    { name: 'BNP Dewas (SPMCIL)', state: 'Madhya Pradesh', url: 'https://bnpdewas.spmcil.com/en/latest-tenders/' },
    { name: 'ISP Nashik (SPMCIL)', state: 'Maharashtra', url: 'https://ispnasik.spmcil.com/en/latest-tenders/' },
    { name: 'SPP Hyderabad (SPMCIL)', state: 'Telangana', url: 'https://spphyderabad.spmcil.com/en/latest-tenders/' },
    { name: 'SPM Narmadapuram (SPMCIL)', state: 'Madhya Pradesh', url: 'https://spmnarmadapuram.spmcil.com/en/latest-tenders/' }
];

async function fetchSpmcil() {
    const items = [];
    let unitsOk = 0;

    for (const unit of SPMCIL_UNITS) {
        const res = await httpRequest(unit.url);
        if (!res.ok || !res.body) continue;
        unitsOk++;

        const $ = cheerio.load(res.body);
        const table = $('table.posts-data-table').first();
        if (!table.length) {
            await jitter(700, 1100);
            continue;
        }

        // Map column indices dynamically from <thead>
        const headers = table.find('thead th').map((_, th) => sanitize($(th).text(), 40).toLowerCase()).get();
        const idxUnit = headers.findIndex((h) => h.includes('unit'));
        const idxNum = headers.findIndex((h) => h.includes('number') || h.includes('nit'));
        const idxTitle = headers.findIndex((h) => h.includes('title'));
        const idxPub = headers.findIndex((h) => h.includes('publish'));
        const idxClose = headers.findIndex((h) => h.includes('closing'));
        const idxDl = headers.findIndex((h) => h.includes('download'));

        table.find('tbody tr').each((_, tr) => {
            const tds = $(tr).find('td');
            if (tds.length < 5) return;

            const unitText = idxUnit >= 0 ? sanitize($(tds[idxUnit]).text(), 100) : unit.name;
            const rawNum = idxNum >= 0 ? sanitize($(tds[idxNum]).text(), 100) : '';
            const title = idxTitle >= 0 ? sanitize($(tds[idxTitle]).text(), 260) : '';
            const pubDate = idxPub >= 0 ? sanitize($(tds[idxPub]).text(), 40) : '';
            const closeDate = idxClose >= 0 ? sanitize($(tds[idxClose]).text(), 40) : '';

            if (!title) return;
            if (closeDate && !isFutureOrToday(closeDate)) return;

            let pdfHref = '';
            if (idxDl >= 0) pdfHref = $(tds[idxDl]).find('a').first().attr('href') || '';
            if (!pdfHref) pdfHref = $(tr).find('a[href*=".pdf"], a').first().attr('href') || '';
            const detailUrl = pdfHref ? new URL(pdfHref, unit.url).href : unit.url;

            const gemId = extractGemId(rawNum) || extractGemId(title);
            const canonicalId = gemId || rawNum || `SPMCIL_${crypto.createHash('md5').update(unit.name + title + closeDate).digest('hex').slice(0, 12).toUpperCase()}`;

            items.push({
                tender_id: canonicalId,
                gov_tender_id: rawNum || canonicalId,
                tender_ref: rawNum || canonicalId,
                title,
                work_title: title,
                published_date: pubDate ? pubDate.slice(0, 10) : new Date().toISOString().slice(0, 10),
                closing_date: closeDate,
                bid_submission_end_date: closeDate,
                org_chain: `SPMCIL — ${unitText || unit.name}`,
                organization_chain: `SPMCIL — ${unitText || unit.name}`,
                state: inferStateFromUnit(unitText, unit.state),
                location: unitText || unit.name,
                source: 'PSU Direct (SPMCIL)',
                detail_url: detailUrl,
                official_source_portal: unit.url,
                tender_status: 'ACTIVE'
            });
        });

        await jitter(850, 1300);
    }

    return {
        portal: 'SPMCIL (Corporate + 8 Mints/Presses)',
        status: unitsOk > 0 ? 'LIVE_OK' : 'UNREACHABLE',
        units_ok: `${unitsOk}/${SPMCIL_UNITS.length}`,
        active_parsed: items.length,
        items
    };
}

// =========================================================================
// 3. GAIL (India) Ltd (https://gailtenders.in/tender_report.asp) — 133+ active
// =========================================================================
async function fetchGail() {
    const items = [];
    const home = await httpRequest('https://gailtenders.in/');
    if (!home.ok) {
        return { portal: 'GAIL (gailtenders.in)', status: 'UNREACHABLE', active_parsed: 0, items };
    }
    const cookie = home.cookies || '';
    let pagesScanned = 0;

    // Fetch Page 1 via POST val=4, then detect pagination links (Page 2..7)
    const parseGailPage = (html) => {
        const $ = cheerio.load(html);
        const found = [];
        $('tr').each((_, tr) => {
            const tds = $(tr).children('td');
            if (tds.length < 4) return;
            const sr = sanitize($(tds[0]).text(), 12);
            if (!/^\d+\.?$/.test(sr)) return;
            const closeDate = sanitize($(tds[1]).text(), 60);
            const subjectCell = $(tds[2]);
            const subject = sanitize(subjectCell.text().replace(/Corrigendum Available/gi, ''), 260);
            const refNo = sanitize($(tds[3]).text(), 100);
            const href = subjectCell.find('a').first().attr('href') || $(tr).find('a[href*="tender"], a[href*=".pdf"], a[href*="asp"]').first().attr('href') || '';

            if (!subject || !refNo) return;
            const gemId = extractGemId(refNo) || extractGemId(subject);
            const tid = gemId || refNo;
            const detailUrl = href && !href.startsWith('javascript') && !href.startsWith('#')
                ? new URL(href, 'https://gailtenders.in/').href
                : 'https://gailtenders.in/';

            found.push({
                tender_id: tid,
                gov_tender_id: refNo,
                tender_ref: refNo,
                title: subject,
                work_title: subject,
                published_date: new Date().toISOString().slice(0, 10),
                closing_date: closeDate,
                bid_submission_end_date: closeDate,
                org_chain: 'GAIL (India) Limited — Ministry of Petroleum & Natural Gas',
                organization_chain: 'GAIL (India) Limited — Ministry of Petroleum & Natural Gas',
                state: inferStateFromUnit(subject + ' ' + refNo, 'Delhi'),
                location: 'Pan India (GAIL)',
                source: 'PSU Direct (GAIL)',
                detail_url: detailUrl,
                official_source_portal: 'https://gailtenders.in',
                tender_status: 'ACTIVE'
            });
        });
        return { $, found };
    };

    const p1 = await httpRequest('https://gailtenders.in/tender_report.asp', {
        method: 'POST',
        body: 'val=4',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Referer': 'https://gailtenders.in/',
            ...(cookie ? { Cookie: cookie } : {})
        }
    });

    if (p1.ok && p1.body) {
        pagesScanned++;
        const { $, found } = parseGailPage(p1.body);
        items.push(...found);

        // Extract remaining page URLs (Pages 2..10)
        const pageLinks = [];
        $('a[href*="tender_report.asp"]').each((_, a) => {
            const href = $(a).attr('href');
            if (href && /page|pageno|curpage/i.test(href) && !pageLinks.includes(href)) {
                pageLinks.push(href);
            }
        });

        for (const rel of pageLinks.slice(0, 9)) {
            await jitter(1000, 1500);
            const nextUrl = new URL(rel, 'https://gailtenders.in/').href;
            const pr = await httpRequest(nextUrl, {
                headers: {
                    'Referer': 'https://gailtenders.in/tender_report.asp',
                    ...(cookie ? { Cookie: cookie } : {})
                }
            });
            if (pr.ok && pr.body) {
                pagesScanned++;
                const parsed = parseGailPage(pr.body);
                items.push(...parsed.found);
            }
        }
    }

    return {
        portal: 'GAIL (gailtenders.in)',
        status: pagesScanned > 0 ? 'LIVE_OK' : 'UNREACHABLE',
        pages_scanned: pagesScanned,
        active_parsed: items.length,
        items
    };
}

// =========================================================================
// 4. ISRO (https://www.isro.gov.in/Tenders.html) — All Space Centres
// =========================================================================
async function fetchIsro() {
    const items = [];
    const res = await httpRequest('https://www.isro.gov.in/Tenders.html');
    if (!res.ok || !res.body) {
        return { portal: 'ISRO (isro.gov.in)', status: 'UNREACHABLE', active_parsed: 0, items };
    }

    const $ = cheerio.load(res.body);
    $('table tbody tr, table tr').each((_, tr) => {
        const tds = $(tr).find('td');
        if (tds.length < 5) return;
        const centre = sanitize($(tds[0]).text(), 60);
        const advertiser = sanitize($(tds[1]).text(), 150);
        const advtNo = sanitize($(tds[2]).text(), 120);
        const dateRange = sanitize($(tds[3]).text(), 140);
        const descCell = $(tds[4]);
        const desc = sanitize(descCell.text(), 260);
        const href = descCell.find('a').first().attr('href') || $(tr).find('a[href*=".pdf"]').first().attr('href') || '';

        if (!advtNo && !desc) return;
        // Extract end date from "Friday, November 27, 2026 - to Tuesday, January 12, 2027"
        const parts = dateRange.split(/\s*-\s*to\s*/i);
        const startDate = parts[0] ? parts[0].trim() : '';
        const endDate = parts[1] ? parts[1].trim() : dateRange;

        if (endDate && !isFutureOrToday(endDate)) return;

        const cleanId = `ISRO_${centre.replace(/[^A-Za-z0-9]/g, '')}_${crypto.createHash('md5').update(advtNo + desc).digest('hex').slice(0, 10).toUpperCase()}`;
        const detailUrl = href ? new URL(href, 'https://www.isro.gov.in/').href : 'https://www.isro.gov.in/Tenders.html';
        const title = desc.length >= 15 ? desc : `${centre} — ${advtNo}`;

        items.push({
            tender_id: advtNo.length >= 8 && advtNo.length <= 75 ? advtNo : cleanId,
            gov_tender_id: advtNo || cleanId,
            tender_ref: advtNo || cleanId,
            title: sanitize(`${centre}: ${title}`, 260),
            work_title: sanitize(`${centre}: ${title}`, 260),
            published_date: startDate || new Date().toISOString().slice(0, 10),
            closing_date: endDate,
            bid_submission_end_date: endDate,
            org_chain: `ISRO — ${centre}${advertiser ? ' (' + advertiser.slice(0, 70) + ')' : ''}`,
            organization_chain: `ISRO — ${centre}${advertiser ? ' (' + advertiser.slice(0, 70) + ')' : ''}`,
            state: inferStateFromUnit(centre + ' ' + advertiser, 'Karnataka'),
            location: centre || 'ISRO',
            source: 'PSU Direct (ISRO)',
            detail_url: detailUrl,
            official_source_portal: 'https://www.isro.gov.in/Tenders.html',
            tender_status: 'ACTIVE'
        });
    });

    return {
        portal: 'ISRO (isro.gov.in)',
        status: 'LIVE_OK',
        active_parsed: items.length,
        items
    };
}

// =========================================================================
// 5. EIL — Engineers India Ltd (https://tenders.eil.co.in/NewTenders/nit$open$mr)
// =========================================================================
async function fetchEil() {
    const items = [];
    const url = 'https://tenders.eil.co.in/NewTenders/nit$open$mr';
    const res = await httpRequest(url);
    if (!res.ok || !res.body) {
        return { portal: 'EIL (tenders.eil.co.in)', status: 'UNREACHABLE', active_parsed: 0, items };
    }

    const $ = cheerio.load(res.body);
    $('table').each((_, tbl) => {
        const rows = $(tbl).find('tr');
        if (rows.length < 2) return;
        const headerText = sanitize($(rows[0]).text(), 200).toLowerCase();
        if (!headerText.includes('item description') || !headerText.includes('due date')) return;

        rows.slice(1).each((__, tr) => {
            const tds = $(tr).find('td');
            if (tds.length < 7) return;
            const sr = sanitize($(tds[0]).text(), 10);
            if (!/^\d+$/.test(sr)) return;

            const desc = sanitize($(tds[1]).text(), 260);
            const tenderNo = sanitize($(tds[2]).text(), 90);
            const client = sanitize($(tds[3]).text(), 90);
            const project = sanitize($(tds[4]).text(), 160);
            const issueDate = sanitize($(tds[5]).text(), 40);
            const dueDate = sanitize($(tds[6]).text(), 45);
            const href = $(tr).find('a').first().attr('href') || '';

            if (!desc || !tenderNo) return;
            if (dueDate && !isFutureOrToday(dueDate)) return;

            const detailUrl = href && !href.startsWith('javascript')
                ? new URL(href, 'https://tenders.eil.co.in/NewTenders/').href
                : url;

            items.push({
                tender_id: tenderNo,
                gov_tender_id: tenderNo,
                tender_ref: tenderNo,
                title: sanitize(project ? `${desc} (${project})` : desc, 260),
                work_title: sanitize(project ? `${desc} (${project})` : desc, 260),
                published_date: issueDate || new Date().toISOString().slice(0, 10),
                closing_date: dueDate,
                bid_submission_end_date: dueDate,
                org_chain: `Engineers India Limited (EIL) — Client: ${client || 'EIL'}`,
                organization_chain: `Engineers India Limited (EIL) — Client: ${client || 'EIL'}`,
                state: inferStateFromUnit(client + ' ' + project, 'Delhi'),
                location: client || 'EIL',
                source: 'PSU Direct (EIL)',
                detail_url: detailUrl,
                official_source_portal: 'https://tenders.eil.co.in',
                tender_status: 'ACTIVE'
            });
        });
    });

    return {
        portal: 'EIL (tenders.eil.co.in)',
        status: 'LIVE_OK',
        active_parsed: items.length,
        items
    };
}

// =========================================================================
// 6. BPCL (https://www.bharatpetroleum.in/tenders/view-tenders.aspx)
// =========================================================================
async function fetchBpcl() {
    const items = [];
    const baseUrl = 'https://www.bharatpetroleum.in/tenders/view-tenders.aspx';
    const res = await httpRequest(baseUrl);
    if (!res.ok || !res.body) {
        return { portal: 'BPCL (bharatpetroleum.in)', status: 'UNREACHABLE', active_parsed: 0, items };
    }

    const $ = cheerio.load(res.body);
    $('table[id*="gvTender"] tr').each((_, tr) => {
        const text = sanitize($(tr).text(), 900);
        if (!text.includes('Tender Ref no') || !text.includes('Tender name')) return;

        const refM = text.match(/Tender Ref no\s*:\s*([^\s]+)/i);
        const nameM = text.match(/Tender name\s*:\s*([\s\S]*?)(?=Tender invited by|Printed Document|Open Date|$)/i);
        const deptM = text.match(/Department\s*:\s*([\s\S]*?)(?=Tender Ref no|$)/i);
        const openM = text.match(/Open Date\s*:\s*([\d]{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i);
        const dueM = text.match(/Due Date\s*:\s*([\d]{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i);
        const href = $(tr).find('a[href*="view-tenders-details"]').first().attr('href') || '';

        const refNo = refM ? sanitize(refM[1], 60) : '';
        const title = nameM ? sanitize(nameM[1], 260) : '';
        const dept = deptM ? sanitize(deptM[1], 80) : 'BPCL';
        const openDate = openM ? sanitize(openM[1], 30) : '';
        const dueDate = dueM ? sanitize(dueM[1], 30) : '';

        if (!refNo || !title) return;
        if (dueDate && !isFutureOrToday(dueDate)) return;

        const detailUrl = href ? new URL(href, baseUrl).href : baseUrl;

        items.push({
            tender_id: `BPCL_${refNo}`,
            gov_tender_id: refNo,
            tender_ref: refNo,
            title,
            work_title: title,
            published_date: openDate || new Date().toISOString().slice(0, 10),
            closing_date: dueDate,
            bid_submission_end_date: dueDate,
            org_chain: `Bharat Petroleum Corporation Limited (BPCL) — ${dept}`,
            organization_chain: `Bharat Petroleum Corporation Limited (BPCL) — ${dept}`,
            state: inferStateFromUnit(title + ' ' + dept, 'Maharashtra'),
            location: dept,
            source: 'PSU Direct (BPCL)',
            detail_url: detailUrl,
            official_source_portal: 'https://www.bharatpetroleum.in/tenders/view-tenders.aspx',
            tender_status: 'ACTIVE'
        });
    });

    return {
        portal: 'BPCL (bharatpetroleum.in)',
        status: 'LIVE_OK',
        active_parsed: items.length,
        items
    };
}

// =========================================================================
// MAIN ORCHESTRATOR WITH CROSS-DB NORMALIZED DUPLICATE GUARD
// =========================================================================
async function runPsuStateDirectHarvester() {
    const startTs = Date.now();
    console.log('================================================================');
    console.log('🏛️ TradeOS Direct PSU & Non-GePNIC Public Tender Harvester');
    console.log('🛡️ Strictly Non-Login, Non-CAPTCHA Public Feeds | Polite Pacing');
    console.log('================================================================');

    // 1. Build global normalized key set across ALL 6 active DB files (0 duplicates guarantee!)
    const globalKeys = new Set();
    let psuDb = [];
    for (const fileName of ALL_ACTIVE_DB_FILES) {
        const fullPath = path.join(ACTIVE_DATA_DIR, fileName);
        if (!fs.existsSync(fullPath)) continue;
        try {
            const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
            const arr = Array.isArray(raw) ? raw : Object.values(raw);
            if (fileName === 'tenders_db_psu.json') psuDb = arr;
            for (const t of arr) {
                if (!t || typeof t !== 'object') continue;
                const k1 = normKey(t.tender_id);
                const k2 = normKey(t.gov_tender_id);
                const k3 = normKey(t.tender_ref);
                if (k1) globalKeys.add(k1);
                if (k2) globalKeys.add(k2);
                if (k3 && k3.length >= 6) globalKeys.add(k3);
                const g = extractGemId(k1) || extractGemId(k2) || extractGemId(k3);
                if (g) globalKeys.add(g);
            }
        } catch (err) {
            console.error(`⚠️ Failed reading ${fileName}: ${err.message}`);
        }
    }
    console.log(`🧠 Cross-DB Duplicate Guard initialized: ${globalKeys.size.toLocaleString()} existing unique keys protected.`);

    const cursor = loadCursor();

    // 2. Harvest each verified portal cleanly & independently (isolated error handling)
    const tasks = [
        () => fetchBhel(cursor),
        () => fetchSpmcil(),
        () => fetchGail(),
        () => fetchIsro(),
        () => fetchEil(),
        () => fetchBpcl()
    ];

    const portalReports = [];
    let totalFreshAdded = 0;
    let totalDupSkipped = 0;

    for (const fn of tasks) {
        try {
            const res = await fn();
            let fresh = 0;
            let dup = 0;

            for (const item of res.items) {
                const keysToCheck = [
                    normKey(item.tender_id),
                    normKey(item.gov_tender_id),
                    normKey(item.tender_ref),
                    extractGemId(item.tender_id),
                    extractGemId(item.gov_tender_id),
                    extractGemId(item.title)
                ].filter((k) => k && k.length >= 5);

                if (keysToCheck.length === 0) continue;
                if (keysToCheck.some((k) => globalKeys.has(k))) {
                    dup++;
                    totalDupSkipped++;
                    continue;
                }

                psuDb.unshift({
                    ...item,
                    fetched_at: Date.now(),
                    force_accepted: true
                });
                keysToCheck.forEach((k) => globalKeys.add(k));
                fresh++;
                totalFreshAdded++;
            }

            console.log(`  ✅ [${res.portal}] ${res.status} | Active parsed: ${res.active_parsed} | +${fresh} fresh added | ${dup} duplicates skipped`);
            portalReports.push({
                portal: res.portal,
                status: res.status,
                active_parsed: res.active_parsed,
                fresh_added: fresh,
                duplicates_skipped: dup,
                ...(res.pages_scanned !== undefined ? { pages_scanned: res.pages_scanned } : {}),
                ...(res.max_catalog_pages !== undefined ? { max_catalog_pages: res.max_catalog_pages } : {}),
                ...(res.units_ok !== undefined ? { units_ok: res.units_ok } : {})
            });
        } catch (err) {
            console.error(`  ⚠️ Portal error: ${err.message}`);
            portalReports.push({ portal: 'Unknown', status: 'ERROR', error: err.message, active_parsed: 0, fresh_added: 0, duplicates_skipped: 0 });
        }
    }

    saveCursor(cursor);

    // 3. Atomic save to dedicated PSU DB (zero race condition with GeM / NIC crawlers!)
    if (totalFreshAdded > 0) {
        const tmpPath = PSU_DB_PATH + '.tmp';
        fs.writeFileSync(tmpPath, JSON.stringify(psuDb), 'utf8');
        fs.renameSync(tmpPath, PSU_DB_PATH);
        console.log(`💾 Saved +${totalFreshAdded} fresh PSU/Direct tenders! Dedicated PSU DB now has ${psuDb.length.toLocaleString()} records.`);
    } else {
        console.log(`ℹ️ Cycle complete: 0 new tenders (${totalDupSkipped} already in DB).`);
    }

    // 4. Write telemetry report
    const elapsedSec = ((Date.now() - startTs) / 1000).toFixed(1);
    try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        const tmpReport = REPORT_PATH + '.tmp';
        fs.writeFileSync(tmpReport, JSON.stringify({
            engine: 'TradeOS Direct PSU & Non-GePNIC Public Tender Harvester',
            updated_at: new Date().toISOString(),
            elapsed_seconds: Number(elapsedSec),
            portals_monitored: portalReports.length,
            total_fresh_added_last_pass: totalFreshAdded,
            total_duplicates_skipped_last_pass: totalDupSkipped,
            bhel_next_cursor_page: cursor.bhelNextPage,
            portals: portalReports
        }, null, 2), 'utf8');
        fs.renameSync(tmpReport, REPORT_PATH);
    } catch {}

    console.log(`🏁 Finished in ${elapsedSec}s | Fresh: +${totalFreshAdded} | Duplicates blocked: ${totalDupSkipped}`);
}

if (require.main === module) {
    runPsuStateDirectHarvester().then(() => process.exit(0)).catch((err) => {
        console.error('Fatal:', err.message);
        process.exit(1);
    });
}

module.exports = { runPsuStateDirectHarvester };
