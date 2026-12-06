/**
 * TradeOS Dedicated Primary NIC Portals Harvester (nic_primary_harvester.js)
 *
 * Mandatory Primary Coverage:
 *   1. https://eprocure.gov.in  (/eprocure/app + /cppp/)
 *   2. https://etenders.gov.in  (/eprocure/app)
 *
 * Capabilities:
 *  - Full 100% Institution / Organisation Discovery (NO 60-tender cap — full pagination!)
 *  - Automatic capture of newly published active tenders (FrontEndLatestActiveTenders + by-Org)
 *  - In-place Corrigenda, Deadline Extension, Amendment & Cancellation Updater
 *    (FrontEndLatestActiveCorrigendums + FrontEndCancelledTenders)
 *  - Official source notice links, NIT/BOQ document metadata & deep specifications
 *  - Public non-CAPTCHA Awarded / ResultOfTenders collector (strictly respects CAPTCHA gates)
 *  - 302 Redirect & NIC Emergency Maintenance Auto-Detector (detects Announcement.html,
 *    sleeps politely at 0% CPU, and auto-resumes full sync the instant NIC restores service!)
 *  - Real-time Institution-Wise Reconciliation Report -> data/nic_reconciliation_report.json
 */

const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cheerio = require('cheerio');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
let CRAWLER_DATA_DIR = path.join(ROOT, 'tradeos2', 'php_crawler_module', 'data');
if (!fs.existsSync(CRAWLER_DATA_DIR)) {
    CRAWLER_DATA_DIR = path.join(ROOT, 'tradeos2', 'tradeos2', 'php_crawler_module', 'data');
}

const MASS_DB_PATH = path.join(CRAWLER_DATA_DIR, 'tenders_db_mass.json');
const AWARDED_STREAM_PATH = path.join(DATA_DIR, 'awarded_tenders_stream.jsonl');
const AWARDED_KEYS_PATH = path.join(DATA_DIR, 'awarded_keys.json');
const RECON_REPORT_PATH = path.join(DATA_DIR, 'nic_reconciliation_report.json');
const CURSOR_PATH = path.join(DATA_DIR, 'crawler_cursor_nic_primary.json');
const SYNC_LOG_PATH = path.join(DATA_DIR, 'nic_primary_sync.log');

const REQUEST_DELAY_MS = 180;
const MAINTENANCE_RETRY_MS = 3 * 60 * 1000; // Check every 3 mins during NIC outage
const NORMAL_CYCLE_PAUSE_MS = 2 * 60 * 1000; // Pause 2 mins between full continuous cycles
const MAX_PAGES_PER_ORG = 250; // Full pagination even for mega-orgs (MES/CPWD/Railways 2,500+ tenders)
const MAX_DETAIL_FETCHES_PER_BATCH = 25;

function logAudit(msg) {
    const line = `[${new Date().toISOString()}] ${msg}`;
    console.log(msg);
    try {
        let lines = [];
        if (fs.existsSync(SYNC_LOG_PATH)) {
            lines = fs.readFileSync(SYNC_LOG_PATH, 'utf8').split('\n').filter(Boolean);
        }
        lines.push(line);
        if (lines.length > 200) lines = lines.slice(-200);
        const tmp = SYNC_LOG_PATH + '.tmp';
        fs.writeFileSync(tmp, lines.join('\n') + '\n', 'utf8');
        fs.renameSync(tmp, SYNC_LOG_PATH);
    } catch {}
}

const PRIMARY_PORTALS = [
    {
        id: 'eprocure',
        name: 'Central Public Procurement Portal (eprocure.gov.in)',
        sourceTag: 'Central_Govt_CPPP (eprocure.gov.in)',
        origin: 'https://eprocure.gov.in',
        appUrl: 'https://eprocure.gov.in/eprocure/app',
        cpppUrl: 'https://eprocure.gov.in/cppp/'
    },
    {
        id: 'etenders',
        name: 'Central eTenders Portal (etenders.gov.in)',
        sourceTag: 'Central_Govt_eTenders (etenders.gov.in)',
        origin: 'https://etenders.gov.in',
        appUrl: 'https://etenders.gov.in/eprocure/app',
        cpppUrl: ''
    }
];

const httpsAgent = new https.Agent({
    rejectUnauthorized: false,
    keepAlive: true,
    secureOptions: crypto.constants.SSL_OP_LEGACY_SERVER_CONNECT
});

process.on('uncaughtException', (err) => {
    console.error('[NIC-Primary] Uncaught exception:', err.message);
});
process.on('unhandledRejection', (reason) => {
    console.error('[NIC-Primary] Unhandled rejection:', reason && reason.message ? reason.message : reason);
});

function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

function nowIso() {
    return new Date().toISOString();
}

function sanitizeText(str, maxLen = 400) {
    return String(str || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxLen);
}

function mergeCookies(existing, setCookieHeaders) {
    const map = new Map();
    for (const part of String(existing || '').split(';')) {
        const eq = part.indexOf('=');
        if (eq > 0) map.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
    }
    for (const raw of (Array.isArray(setCookieHeaders) ? setCookieHeaders : [])) {
        const first = String(raw || '').split(';')[0];
        const eq = first.indexOf('=');
        if (eq > 0) map.set(first.slice(0, eq).trim(), first.slice(eq + 1).trim());
    }
    return Array.from(map.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
}

/**
 * HTTP GET with clean 301/302 redirect following, cookie jar, and NIC Maintenance detection
 */
async function fetchNicUrl(url, cookies = '', referer = '', maxHops = 5) {
    let currentUrl = url;
    let currentCookies = cookies;
    let lastStatus = 0;

    for (let hop = 0; hop <= maxHops; hop++) {
        const res = await new Promise((resolve) => {
            let done = false;
            const finish = (v) => { if (!done) { done = true; resolve(v); } };
            try {
                const u = new URL(currentUrl);
                const req = https.request({
                    hostname: u.hostname,
                    port: u.port || 443,
                    path: u.pathname + u.search,
                    method: 'GET',
                    agent: httpsAgent,
                    timeout: 18000,
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                        'Accept-Language': 'en-US,en;q=0.9',
                        'Connection': 'keep-alive',
                        ...(referer ? { 'Referer': referer } : {}),
                        ...(currentCookies ? { 'Cookie': currentCookies } : {})
                    }
                }, (resp) => {
                    let body = '';
                    resp.on('data', c => body += c);
                    resp.on('end', () => finish({
                        status: resp.statusCode || 0,
                        location: resp.headers.location || '',
                        setCookies: resp.headers['set-cookie'] || [],
                        body,
                        error: null
                    }));
                });
                req.on('timeout', () => { req.destroy(); finish({ status: 0, body: '', error: 'Connection timed out' }); });
                req.on('error', (e) => { req.destroy(); finish({ status: 0, body: '', error: e.message }); });
                req.end();
            } catch (err) {
                finish({ status: 0, body: '', error: err.message });
            }
        });

        lastStatus = res.status;
        if (res.setCookies && res.setCookies.length) {
            currentCookies = mergeCookies(currentCookies, res.setCookies);
        }

        if (res.error) {
            return { ok: false, status: 0, finalUrl: currentUrl, cookies: currentCookies, html: '', maintenance: false, error: res.error };
        }

        if ([301, 302, 303, 307, 308].includes(res.status) && res.location) {
            const nextUrl = res.location.startsWith('http')
                ? res.location
                : new URL(res.location, currentUrl).toString();
            if (/Announcement\.html|maintenance/i.test(nextUrl)) {
                return {
                    ok: false,
                    status: res.status,
                    finalUrl: nextUrl,
                    cookies: currentCookies,
                    html: res.body || '',
                    maintenance: true,
                    maintenanceMessage: 'Portal redirected to official NIC maintenance notice (Announcement.html)',
                    error: 'NIC_MAINTENANCE'
                };
            }
            currentUrl = nextUrl;
            continue;
        }

        const html = res.body || '';
        const isMaint = /currently under maintenance|emergency situation.*maintenance|System Malfunctioning Process/i.test(html);
        if (isMaint) {
            return {
                ok: false,
                status: res.status,
                finalUrl: currentUrl,
                cookies: currentCookies,
                html,
                maintenance: true,
                maintenanceMessage: 'Official NIC Notice: Due to an emergency situation, the portal is currently under maintenance.',
                error: 'NIC_MAINTENANCE'
            };
        }

        const isCaptcha = /enter\s*captcha|captcha\s*text|captchaImage/i.test(html);
        const isSessionRestricted = /class=["']exceptionBox["']|Your session in the client area has expired|Stale Session|does not support javascript/i.test(html);
        return {
            ok: res.status >= 200 && res.status < 400,
            status: res.status,
            finalUrl: currentUrl,
            cookies: currentCookies,
            html,
            maintenance: false,
            captchaGated: isCaptcha,
            sessionRestricted: isSessionRestricted,
            error: null
        };
    }

    return { ok: false, status: lastStatus, finalUrl: currentUrl, cookies: currentCookies, html: '', maintenance: false, error: 'Too many redirects' };
}

function loadMassDb() {
    try {
        if (!fs.existsSync(MASS_DB_PATH)) return [];
        const parsed = JSON.parse(fs.readFileSync(MASS_DB_PATH, 'utf8'));
        return Array.isArray(parsed) ? parsed : Object.values(parsed);
    } catch {
        return [];
    }
}

function saveMassDbAtomic(list) {
    const tmp = MASS_DB_PATH + '.nic.tmp';
    fs.writeFileSync(tmp, JSON.stringify(list), 'utf8');
    fs.renameSync(tmp, MASS_DB_PATH);
}

function loadCursor() {
    try {
        if (fs.existsSync(CURSOR_PATH)) return JSON.parse(fs.readFileSync(CURSOR_PATH, 'utf8'));
    } catch {}
    return { portals: {}, updated_at: '' };
}

function saveCursor(c) {
    c.updated_at = nowIso();
    const tmp = CURSOR_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(c, null, 2), 'utf8');
    fs.renameSync(tmp, CURSOR_PATH);
}

function loadReconciliationReport() {
    try {
        if (fs.existsSync(RECON_REPORT_PATH)) return JSON.parse(fs.readFileSync(RECON_REPORT_PATH, 'utf8'));
    } catch {}
    return {
        engine: 'TradeOS Dedicated Primary NIC Portals Harvester',
        mandatory_portals: ['https://eprocure.gov.in', 'https://etenders.gov.in'],
        updated_at: '',
        portals: {}
    };
}

function saveReconciliationReport(report) {
    report.updated_at = nowIso();
    const tmp = RECON_REPORT_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(report, null, 2), 'utf8');
    fs.renameSync(tmp, RECON_REPORT_PATH);
}

function buildDbIndex(list) {
    const byId = new Map();
    const byRef = new Map();
    list.forEach((t, idx) => {
        if (!t || typeof t !== 'object') return;
        const id1 = String(t.tender_id || '').trim().toUpperCase();
        const id2 = String(t.gov_tender_id || '').trim().toUpperCase();
        const ref = String(t.tender_ref || '').trim().toUpperCase();
        if (id1) byId.set(id1, idx);
        if (id2) byId.set(id2, idx);
        if (ref && ref.length >= 6) byRef.set(ref, idx);
    });
    return { byId, byRef };
}

function normalizeOrgKey(name) {
    return String(name || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function computeLocalPortalStats(portalId, list) {
    const now = Date.now();
    let total = 0;
    let open = 0;
    let corrigendaTracked = 0;
    let cancelled = 0;
    const orgs = new Set();
    const orgOpenCounts = new Map();

    for (const t of list) {
        if (!t || typeof t !== 'object') continue;
        const src = `${t.source || ''} ${t.detail_url || ''} ${t.tender_url || ''} ${t.state || ''}`.toLowerCase();
        const match = portalId === 'eprocure'
            ? (src.includes('eprocure.gov.in') || src.includes('central_govt_cppp'))
            : (src.includes('etenders.gov.in') || src.includes('central_govt_etenders'));
        if (!match) continue;
        total++;
        const closeMs = Date.parse(t.closing_date || t.bid_submission_end_date || '') || 0;
        const isOpen = closeMs > now;
        if (isOpen) open++;
        if (Number(t.corrigendum_count || 0) > 0) corrigendaTracked++;
        if (String(t.tender_status || '').toUpperCase() === 'CANCELLED') cancelled++;
        const orgTop = String(t.org_chain || t.organization_chain || t.organization || '').split('||')[0].trim();
        if (orgTop) {
            orgs.add(orgTop);
            if (isOpen) {
                const nk = normalizeOrgKey(orgTop);
                if (nk) orgOpenCounts.set(nk, (orgOpenCounts.get(nk) || 0) + 1);
            }
        }
    }

    return {
        db_total_records: total,
        db_open_active: open,
        db_distinct_orgs: orgs.size,
        db_corrigenda_updated: corrigendaTracked,
        db_cancelled_tracked: cancelled,
        _orgOpenCounts: orgOpenCounts
    };
}

/**
 * Parse GePNIC Detail Page (non-CAPTCHA public specifications & NIT/BOQ metadata)
 */
async function enrichTenderDetail(portal, detailHref, cookies, referer, tenderObj) {
    const fullUrl = detailHref.startsWith('http') ? detailHref : new URL(detailHref, portal.origin).toString();
    const res = await fetchNicUrl(fullUrl, cookies, referer);
    if (!res.ok || !res.html || res.html.length < 400 || res.html.includes('Stale Session')) {
        return { cookies: res.cookies || cookies, enriched: false };
    }

    const $ = cheerio.load(res.html);
    $('script, style').remove();

    const kv = {};
    $('table tr').each((_, tr) => {
        const tds = $(tr).find('td');
        for (let j = 0; j < tds.length - 1; j++) {
            const k = sanitizeText($(tds[j]).text(), 70).replace(/:\s*$/, '');
            const vTd = $(tds[j + 1]);
            if (k && !vTd.hasClass('td_caption')) {
                const v = sanitizeText(vTd.text(), 300);
                if (v && v !== 'NA' && v !== 'N/A') kv[k.toLowerCase()] = v;
            }
        }
    });

    const pick = (keys) => {
        for (const want of keys) {
            const lw = want.toLowerCase();
            for (const [k, v] of Object.entries(kv)) {
                if (k.includes(lw) && v) return v;
            }
        }
        return '';
    };

    const govId = pick(['tender id']);
    if (govId) {
        tenderObj.tender_id = govId;
        tenderObj.gov_tender_id = govId;
    }
    tenderObj.org_chain = pick(['organisation chain', 'organization chain']) || tenderObj.org_chain;
    tenderObj.organization_chain = tenderObj.org_chain;
    tenderObj.tender_ref = pick(['tender reference number', 'nit no']) || tenderObj.tender_ref;
    tenderObj.tender_type = pick(['tender type']) || tenderObj.tender_type || 'Open Tender';
    tenderObj.tender_category = pick(['tender category', 'procurement category']) || tenderObj.tender_category || 'Works / Goods';
    tenderObj.form_of_contract = pick(['form of contract']) || tenderObj.form_of_contract || '';
    tenderObj.tender_fee = pick(['tender fee in', 'tender fee']).replace(/,/g, '') || tenderObj.tender_fee || '';
    tenderObj.emd_amount = pick(['emd amount in', 'emd amount']).replace(/,/g, '') || tenderObj.emd_amount || '';
    tenderObj.emd_exemption_allowed = pick(['emd exemption allowed']) || tenderObj.emd_exemption_allowed || '';
    tenderObj.estimate_value = pick(['tender value in', 'estimated value']).replace(/,/g, '') || tenderObj.estimate_value || '';
    tenderObj.work_title = pick(['title', 'name of work']) || tenderObj.title;
    tenderObj.title = tenderObj.work_title;
    tenderObj.work_description = pick(['work description', 'description']) || tenderObj.work_description || '';
    tenderObj.location = pick(['location']) || tenderObj.location || 'India';
    tenderObj.pincode = pick(['pincode']) || tenderObj.pincode || '';
    tenderObj.period_of_work = pick(['period of work']) || tenderObj.period_of_work || '';
    tenderObj.published_date = pick(['published date']) || tenderObj.published_date || '';
    tenderObj.closing_date = pick(['bid submission end date']) || tenderObj.closing_date || '';
    tenderObj.bid_submission_end_date = tenderObj.closing_date;
    tenderObj.bid_opening_date = pick(['bid opening date']) || tenderObj.bid_opening_date || '';
    tenderObj.inviting_authority_name = pick(['tender inviting authority', 'name']) || tenderObj.inviting_authority_name || '';
    tenderObj.inviting_authority_address = pick(['address']) || tenderObj.inviting_authority_address || '';

    // Capture official NIT PDF & BOQ Excel filenames (non-CAPTCHA metadata)
    $('a').each((_, a) => {
        const txt = sanitizeText($(a).text(), 120);
        const href = $(a).attr('href') || '';
        if (/\.pdf$/i.test(txt) || /\.pdf/i.test(href)) tenderObj.nit_document = txt || 'TenderNotice.pdf';
        if (/boq|\.xlsx?$/i.test(txt) || /boq/i.test(href)) tenderObj.boq_document = txt || 'BOQ.xls';
    });

    tenderObj.detail_url = portal.appUrl;
    tenderObj.official_source_portal = portal.origin;
    tenderObj.force_accepted = true;
    tenderObj.updated_at = nowIso();
    return { cookies: res.cookies, enriched: true };
}

/**
 * Parse GePNIC active tender listing table rows + detect Next pagination link
 */
function parseTenderListTable($, portal, defaultOrgName = '') {
    const rows = [];
    $('table#table tr.even, table#table tr.odd, table.list_table tr.even, table.list_table tr.odd').each((_, tr) => {
        const tds = $(tr).find('td');
        if (tds.length < 5) return;
        const linkEl = $(tr).find('a[href*="DirectLink"], a[href*="service=direct"]').first();
        const rawTitleCol = sanitizeText($(tds[4]).text() || $(tds[1]).text(), 280);
        const refMatch = rawTitleCol.match(/\[([^\]]{3,80})\]/g) || [];
        let title = rawTitleCol;
        let tenderId = '';
        let tenderRef = '';

        // Standard NIC GePNIC cell format: [Title][RefNo][TenderID]
        if (refMatch.length >= 2) {
            title = refMatch[0].replace(/^\[|\]$/g, '').trim();
            tenderRef = refMatch[1].replace(/^\[|\]$/g, '').trim();
            if (refMatch[2]) tenderId = refMatch[2].replace(/^\[|\]$/g, '').trim();
        }
        const idFromText = rawTitleCol.match(/\b(20\d{2}_[A-Z0-9]{2,14}_[0-9]{3,10}_[0-9]{1,3})\b/);
        if (idFromText) tenderId = idFromText[1];
        if (!tenderId) tenderId = tenderRef || `NIC_${portal.id.toUpperCase()}_${crypto.createHash('md5').update(rawTitleCol).digest('hex').slice(0, 10).toUpperCase()}`;

        rows.push({
            tender_id: tenderId,
            gov_tender_id: tenderId,
            tender_ref: tenderRef || tenderId,
            title: title || rawTitleCol,
            work_title: title || rawTitleCol,
            published_date: sanitizeText($(tds[1]).text(), 40),
            closing_date: sanitizeText($(tds[2]).text(), 40),
            bid_submission_end_date: sanitizeText($(tds[2]).text(), 40),
            bid_opening_date: sanitizeText($(tds[3]).text(), 40),
            org_chain: sanitizeText($(tds[5]).text(), 180) || defaultOrgName,
            organization_chain: sanitizeText($(tds[5]).text(), 180) || defaultOrgName,
            source: portal.sourceTag,
            state: portal.id === 'eprocure' ? 'Central_Govt_CPPP' : 'Central_Govt_eTenders',
            detail_url: portal.appUrl,
            official_source_portal: portal.origin,
            tender_status: 'ACTIVE',
            detailHref: linkEl.attr('href') || '',
            force_accepted: true
        });
    });

    // Detect "Next >" pagination link (GePNIC Tapestry linkFwd)
    let nextHref = '';
    $('a#linkFwd, a[id*="linkFwd"], a:contains("Next")').each((_, a) => {
        const href = $(a).attr('href') || '';
        if (href && (href.includes('service=direct') || href.includes('DirectLink'))) {
            nextHref = href;
        }
    });

    return { rows, nextHref };
}

/**
 * Sync Corrigenda, Deadline Extensions & Cancellations in-place against existing records!
 */
async function syncCorrigendaAndCancellations(portal, cookies, list, idx) {
    let updatedCount = 0;
    let cancelledCount = 0;
    const recentUpdates = [];

    // 1. Active Corrigenda & Deadline Extensions
    const corrUrl = `${portal.appUrl}?page=FrontEndLatestActiveCorrigendums&service=page`;
    const rCorr = await fetchNicUrl(corrUrl, cookies, portal.appUrl);
    if (rCorr.ok && rCorr.html && !rCorr.captchaGated) {
        cookies = rCorr.cookies;
        const $ = cheerio.load(rCorr.html);
        $('table#table tr.even, table#table tr.odd, table.list_table tr.even, table.list_table tr.odd').each((_, tr) => {
            const tds = $(tr).find('td');
            if (tds.length < 4) return;
            const rowText = sanitizeText($(tr).text(), 400);
            const idMatch = rowText.match(/\b(20\d{2}_[A-Z0-9]{2,14}_[0-9]{3,10}_[0-9]{1,3})\b/);
            if (!idMatch) return;
            const tid = idMatch[1].toUpperCase();
            const existingIdx = idx.byId.get(tid);
            if (existingIdx === undefined) return;

            const existing = list[existingIdx];
            const corrTitle = sanitizeText($(tds[1]).text(), 140) || 'Official Corrigendum Issued';
            const newClosing = sanitizeText($(tds[3]).text(), 40);
            const isCancel = /cancel|withdraw|dropped/i.test(corrTitle + ' ' + rowText);

            if (!Array.isArray(existing.corrigenda_history)) existing.corrigenda_history = [];
            const alreadyLogged = existing.corrigenda_history.some(c => c.title === corrTitle && c.new_closing_date === newClosing);
            if (!alreadyLogged) {
                const prevClosing = existing.closing_date || '';
                if (newClosing && existing.closing_date && newClosing !== existing.closing_date) {
                    existing.previous_closing_date = existing.closing_date;
                    existing.closing_date = newClosing;
                    existing.bid_submission_end_date = newClosing;
                }
                existing.corrigendum_count = (existing.corrigendum_count || 0) + 1;
                existing.corrigenda_history.push({
                    title: corrTitle,
                    new_closing_date: newClosing,
                    type: isCancel ? 'CANCELLATION' : 'CORRIGENDUM_EXTENSION',
                    synced_at: nowIso()
                });
                existing.tender_status = isCancel ? 'CANCELLED' : 'CORRIGENDUM_EXTENDED';
                existing.updated_at = nowIso();
                updatedCount++;
                if (isCancel) cancelledCount++;
                if (recentUpdates.length < 20) {
                    recentUpdates.push({
                        tender_id: tid,
                        type: isCancel ? 'CANCELLED' : 'CORRIGENDUM_EXTENDED',
                        title: corrTitle,
                        previous_closing_date: prevClosing,
                        new_closing_date: newClosing,
                        updated_at: nowIso()
                    });
                }
            }
        });
    }

    // 2. Cancelled Tenders dedicated page (if publicly exposed)
    const cancelUrl = `${portal.appUrl}?page=FrontEndCancelledTenders&service=page`;
    const rCan = await fetchNicUrl(cancelUrl, cookies, portal.appUrl);
    if (rCan.ok && rCan.html && !rCan.captchaGated) {
        cookies = rCan.cookies;
        const $ = cheerio.load(rCan.html);
        $('table#table tr.even, table#table tr.odd, table.list_table tr.even, table.list_table tr.odd').each((_, tr) => {
            const rowText = sanitizeText($(tr).text(), 350);
            const idMatch = rowText.match(/\b(20\d{2}_[A-Z0-9]{2,14}_[0-9]{3,10}_[0-9]{1,3})\b/);
            if (!idMatch) return;
            const tid = idMatch[1].toUpperCase();
            const existingIdx = idx.byId.get(tid);
            if (existingIdx !== undefined && list[existingIdx].tender_status !== 'CANCELLED') {
                list[existingIdx].tender_status = 'CANCELLED';
                list[existingIdx].cancelled_at = nowIso();
                list[existingIdx].updated_at = nowIso();
                cancelledCount++;
                updatedCount++;
                if (recentUpdates.length < 20) {
                    recentUpdates.push({
                        tender_id: tid,
                        type: 'CANCELLED',
                        title: 'Cancelled on Official NIC Portal',
                        updated_at: nowIso()
                    });
                }
            }
        });
    }

    return { cookies, updatedCount, cancelledCount, recentUpdates };
}

/**
 * Sync Public Non-CAPTCHA Awarded Results (ResultOfTenders) if exposed without CAPTCHA
 */
async function syncAwardedResultsIfPublic(portal, cookies) {
    const resUrl = `${portal.appUrl}?page=ResultOfTenders&service=page`;
    const r = await fetchNicUrl(resUrl, cookies, portal.appUrl);
    if (!r.ok) return { cookies: r.cookies || cookies, status: r.maintenance ? 'UNDER_MAINTENANCE' : 'UNAVAILABLE', added: 0 };
    if (r.sessionRestricted) {
        return { cookies: r.cookies, status: 'PUBLIC_DATA_UNAVAILABLE', added: 0 };
    }
    if (r.captchaGated) {
        return { cookies: r.cookies, status: 'CAPTCHA_PROTECTED_BY_NIC', added: 0 };
    }

    // Parse any publicly listed AOC rows without CAPTCHA
    const $ = cheerio.load(r.html);
    if ($('table#table, table.list_table').length === 0) {
        return { cookies: r.cookies, status: 'NO_PUBLIC_TABLE_EXPOSED', added: 0 };
    }
    let keys = new Set();
    try {
        if (fs.existsSync(AWARDED_KEYS_PATH)) {
            keys = new Set(JSON.parse(fs.readFileSync(AWARDED_KEYS_PATH, 'utf8')).map(k => String(k).trim()));
        }
    } catch {}

    const freshAwarded = [];
    $('table#table tr.even, table#table tr.odd, table.list_table tr.even, table.list_table tr.odd').each((_, tr) => {
        const tds = $(tr).find('td');
        if (tds.length < 4) return;
        const rowText = sanitizeText($(tr).text(), 400);
        const idMatch = rowText.match(/\b(20\d{2}_[A-Z0-9]{2,14}_[0-9]{3,10}_[0-9]{1,3})\b/);
        if (!idMatch) return;
        const tid = idMatch[1];
        if (keys.has(tid)) return;
        keys.add(tid);
        freshAwarded.push({
            tender_id: tid,
            title: sanitizeText($(tds[1]).text(), 180) || 'Awarded Central Government Contract',
            department: sanitizeText($(tds[2]).text(), 120) || portal.name,
            ministry: portal.name,
            organization: sanitizeText($(tds[2]).text(), 120) || portal.name,
            awarded_person_name: sanitizeText($(tds[3]).text(), 100) || 'Refer Official AOC',
            awarded_value: 0,
            awarded_value_formatted: 'Refer Official AOC',
            award_date: nowIso(),
            detail_url: portal.appUrl,
            award_result_url: resUrl,
            source: portal.sourceTag,
            created_at: nowIso(),
            updated_at: nowIso()
        });
    });

    if (freshAwarded.length > 0) {
        const lines = freshAwarded.map(x => JSON.stringify(x)).join('\n') + '\n';
        fs.appendFileSync(AWARDED_STREAM_PATH, lines, 'utf8');
        const tmpK = AWARDED_KEYS_PATH + '.tmp';
        fs.writeFileSync(tmpK, JSON.stringify(Array.from(keys)), 'utf8');
        fs.renameSync(tmpK, AWARDED_KEYS_PATH);
    }

    return { cookies: r.cookies, status: 'SYNCED', added: freshAwarded.length };
}

/**
 * Next-Gen NG-GePNIC Public JSON Microservice Engine (v1.09.24+)
 * Automatically handles NIC portals migrated from legacy Tapestry HTML to
 * /nggepnic_home_service/ JSON APIs (e.g. etenders.gov.in as of Dec 2026).
 * Strictly uses public non-CAPTCHA endpoints and respects NIC CAPTCHA gates
 * on bulk search (#/TendersByOrganisation & #/ActiveTenders).
 */
function fetchNgJson(portalOrigin, apiPath, method = 'GET', bodyStr = '', cookie = '') {
    return new Promise((resolve) => {
        try {
            const u = new URL(apiPath, portalOrigin);
            const headers = {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
                'Accept': 'application/json, text/plain, */*',
                'Origin': portalOrigin,
                'Referer': portalOrigin + '/',
                ...(cookie ? { Cookie: cookie } : {}),
                ...(bodyStr ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(bodyStr) } : {})
            };
            const req = https.request({
                hostname: u.hostname,
                port: u.port || 443,
                path: u.pathname + u.search,
                method,
                agent: httpsAgent,
                timeout: 15000,
                headers
            }, (res) => {
                let raw = '';
                res.on('data', c => { if (raw.length < 2 * 1024 * 1024) raw += c; });
                res.on('end', () => {
                    const setCookie = (res.headers['set-cookie'] || []).map(x => x.split(';')[0]).join('; ');
                    let json = null;
                    try { json = JSON.parse(raw); } catch {}
                    resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, cookie: setCookie || cookie, raw, json });
                });
            });
            req.on('timeout', () => { req.destroy(); resolve({ ok: false, status: 0, error: 'timeout' }); });
            req.on('error', (e) => resolve({ ok: false, status: 0, error: e.message }));
            if (bodyStr) req.write(bodyStr);
            req.end();
        } catch (err) {
            resolve({ ok: false, status: 0, error: err.message });
        }
    });
}

async function trySyncNgGepnicPublicApi(portal, reconReport) {
    const tok = await fetchNgJson(portal.origin, '/nggepnic_home_service/home/getToken', 'GET');
    if (!tok.ok || !String(tok.raw || '').toLowerCase().includes('server is up')) {
        return { detected: false };
    }

    const cookie = tok.cookie || '';
    const [actRes, featRes] = await Promise.all([
        fetchNgJson(portal.origin, '/nggepnic_home_service/home/get-home-page-active-tenders', 'POST', '1', cookie),
        fetchNgJson(portal.origin, '/nggepnic_home_service/home/get-home-page-featured-content', 'POST', '2', cookie)
    ]);

    if (!actRes.ok || !actRes.json) {
        return { detected: false };
    }

    const latestTenders = actRes.json?.latestTenders?.latestTendersList || [];
    const latestCorrs = actRes.json?.latestCorregendum?.latestCorregendumList || [];
    const curMonthCal = featRes.json?.tendersCalendar?.calendar?.currentMonth?.tendersCount || [];
    const nextMonthCal = featRes.json?.tendersCalendar?.calendar?.nextMonth?.tendersCount || [];
    const officialCalendarActive = [...curMonthCal, ...nextMonthCal].reduce((sum, x) => sum + (parseInt(x.count, 10) || 0), 0);
    const countList = featRes.json?.tendersCountList?.countList || [];
    const lifetimePublishedObj = countList.find(x => /Total Tenders Published/i.test(x.name || ''));
    const lifetimePublished = lifetimePublishedObj ? parseInt(String(lifetimePublishedObj.count || '0').replace(/,/g, ''), 10) : 0;

    const list = loadMassDb();
    const idx = buildDbIndex(list);
    let newlyAdded = 0;
    let corrUpdated = 0;
    const recentCorrs = [];

    for (const item of latestTenders) {
        const ref = sanitizeText(item.referenceNo || '', 120);
        const title = sanitizeText(item.tenderTitle || '', 260);
        const ngId = String(item.id || '').trim();
        const tid = ref || (ngId ? `ETEND_NG_${ngId.slice(0, 14)}` : '');
        if (!tid || !title) continue;
        const k = tid.toUpperCase();
        if (!idx.byId.has(k) && !idx.byRef.has(k)) {
            const closeDate = sanitizeText(item.closingDate || '', 40);
            const openDate = sanitizeText(item.BidOpeningDate || item.bidOpeningDate || '', 40);
            list.unshift({
                tender_id: tid,
                gov_tender_id: tid,
                tender_ref: ref || tid,
                ng_gepnic_id: ngId,
                title,
                work_title: title,
                closing_date: closeDate,
                bid_submission_end_date: closeDate,
                bid_opening_date: openDate,
                published_date: nowIso().slice(0, 10),
                org_chain: portal.name,
                organization_chain: portal.name,
                source: portal.sourceTag,
                state: portal.id === 'eprocure' ? 'Central_Govt_CPPP' : 'Central_Govt_eTenders',
                detail_url: `${portal.origin}/#/`,
                official_source_portal: portal.origin,
                tender_status: 'ACTIVE',
                fetched_at: Date.now(),
                force_accepted: true
            });
            idx.byId.set(k, 0);
            idx.byRef.set(k, 0);
            newlyAdded++;
        }
    }

    for (const c of latestCorrs) {
        const ref = sanitizeText(c.referenceNo || '', 120);
        const cTitle = sanitizeText(c.corrigendumTitle || c.corrigendumType || 'Corrigendum', 160);
        const newClose = sanitizeText(c.closingDate || '', 40);
        const cType = sanitizeText(c.corrigendumType || 'CORRIGENDUM', 60);
        const isCancel = /cancel|withdraw/i.test(cType + ' ' + cTitle);
        if (ref) {
            const existingIdx = idx.byId.get(ref.toUpperCase()) ?? idx.byRef.get(ref.toUpperCase());
            if (existingIdx !== undefined) {
                const ex = list[existingIdx];
                if (!Array.isArray(ex.corrigenda_history)) ex.corrigenda_history = [];
                const already = ex.corrigenda_history.some(h => h.title === cTitle && h.new_closing_date === newClose);
                if (!already) {
                    if (newClose && ex.closing_date !== newClose) {
                        ex.previous_closing_date = ex.closing_date;
                        ex.closing_date = newClose;
                        ex.bid_submission_end_date = newClose;
                    }
                    ex.corrigendum_count = (ex.corrigendum_count || 0) + 1;
                    ex.corrigenda_history.push({ title: cTitle, new_closing_date: newClose, type: isCancel ? 'CANCELLATION' : 'CORRIGENDUM_EXTENSION', synced_at: nowIso() });
                    ex.tender_status = isCancel ? 'CANCELLED' : 'CORRIGENDUM_EXTENDED';
                    ex.updated_at = nowIso();
                    corrUpdated++;
                }
            }
            if (recentCorrs.length < 15) {
                recentCorrs.push({
                    tender_id: ref,
                    type: isCancel ? 'CANCELLED' : cType,
                    title: cTitle,
                    new_closing_date: newClose,
                    synced_at: nowIso()
                });
            }
        }
    }

    if (newlyAdded > 0 || corrUpdated > 0) {
        saveMassDbAtomic(list);
    }

    const finalStatsRaw = computeLocalPortalStats(portal.id, list);
    const { _orgOpenCounts: _unusedNg, ...finalStats } = finalStatsRaw;
    const covPct = officialCalendarActive > 0
        ? Number(Math.min(100, (finalStats.db_open_active / officialCalendarActive) * 100).toFixed(1))
        : null;

    const prevPortal = reconReport.portals[portal.id] || {};
    const prevHistory = Array.isArray(prevPortal.sync_history)
        ? prevPortal.sync_history.filter(h => h && h.orgs_synced_range !== '1-0/0')
        : [];

    const syncEntry = {
        timestamp: nowIso(),
        mode: 'NG_GEPNIC_PUBLIC_JSON_FEED',
        latest_tenders_checked: latestTenders.length,
        new_tenders_added: newlyAdded,
        corrigenda_checked: latestCorrs.length,
        corrigenda_updated: corrUpdated,
        official_calendar_active_tenders: officialCalendarActive,
        active_tender_coverage_pct: covPct
    };

    const statusMsg = `NG-GePNIC v1.09.24 live public JSON feed active (+${newlyAdded} new tenders, ${latestCorrs.length} live corrigenda tracked; official calendar active=${officialCalendarActive}, lifetime=${lifetimePublished}). Full institution bulk search (#/TendersByOrganisation & #/ActiveTenders) is CAPTCHA-gated by NIC and respected without bypass.`;

    reconReport.portals[portal.id] = {
        portal_name: portal.name,
        portal_url: portal.origin,
        portal_architecture: 'NG_GEPNIC_SPA_JSON',
        verification_status: 'PARTIAL_NG_GEPNIC_PUBLIC_FEED_BULK_CAPTCHA_GATED',
        live_status: 'LIVE_PUBLIC_FEED_BULK_CAPTCHA_GATED',
        pipeline_stages: {
            crawler_process_running: true,
            portal_reachable: true,
            data_successfully_fetched: true,
            institution_discovery_completed: false,
            tender_synchronisation_completed: false,
            coverage_independently_calculated: officialCalendarActive > 0 && covPct !== null
        },
        status_message: statusMsg,
        last_checked_at: nowIso(),
        last_successful_sync_at: nowIso(),
        maintenance_checks_logged: prevPortal.maintenance_checks_logged || 0,
        official_orgs_listed: 0,
        official_orgs_note: 'NIC NG-GePNIC #/TendersByOrganisation requires human CAPTCHA verification (nggepnic_home_service/captcha/generate); TradeOS does not bypass CAPTCHAs.',
        official_active_tenders_listed: officialCalendarActive,
        official_lifetime_tenders_published: lifetimePublished,
        institution_coverage_pct: null,
        coverage_pct: covPct,
        missing_institutions_count: null,
        missing_tenders_total: officialCalendarActive > 0 ? Math.max(0, officialCalendarActive - finalStats.db_open_active) : null,
        ...finalStats,
        awarded_sync_status: 'CAPTCHA_PROTECTED_BY_NIC',
        corrigenda_last_updated: corrUpdated,
        recent_corrigenda_updates: recentCorrs,
        missing_institutions: [],
        organisations_breakdown: [],
        sync_history: [syncEntry, ...prevHistory].slice(0, 15)
    };
    saveReconciliationReport(reconReport);
    logAudit(`[${portal.id}] NG-GePNIC live public feed synced: +${newlyAdded} new active tenders, ${latestCorrs.length} live corrigenda observed, Active Coverage ${finalStats.db_open_active}/${officialCalendarActive} (${covPct}%). Bulk org search CAPTCHA-gated by NIC.`);
    return { detected: true, added: newlyAdded, updated: corrUpdated };
}

/**
 * Full Institution-by-Institution + Latest Tenders + Corrigenda Sync for ONE Mandatory Portal
 */
async function syncPrimaryPortal(portal, cursor, reconReport) {
    console.log(`\n====================================================================`);
    console.log(`🏛️ [NIC-Primary] Syncing Mandatory Portal: ${portal.name}`);
    console.log(`   URL: ${portal.appUrl}`);
    console.log(`====================================================================`);

    // Step 1: Probe home & initialize JSESSIONID FIRST (avoids loading 45 MB DB into RAM during NIC maintenance!)
    const homeRes = await fetchNicUrl(portal.appUrl);
    if (!homeRes.ok) {
        const statusCode = homeRes.maintenance ? 'UNDER_MAINTENANCE' : 'UNREACHABLE';
        logAudit(`[${portal.id}] ${statusCode}: ${homeRes.maintenanceMessage || homeRes.error}`);
        const prev = reconReport.portals[portal.id] || {};
        let localStatsBefore;
        if (typeof prev.db_total_records === 'number' && prev.db_total_records > 0) {
            localStatsBefore = {
                db_total_records: prev.db_total_records,
                db_open_active: prev.db_open_active || 0,
                db_distinct_orgs: prev.db_distinct_orgs || 0,
                db_corrigenda_updated: prev.db_corrigenda_updated || 0,
                db_cancelled_tracked: prev.db_cancelled_tracked || 0
            };
        } else {
            const listOnce = loadMassDb();
            localStatsBefore = computeLocalPortalStats(portal.id, listOnce);
        }
        const { _orgOpenCounts: _unused, ...cleanLocalStats } = localStatsBefore;
        const prevChecks = Number(prev.maintenance_checks_logged || 0) + 1;
        const hasRealPrevSync = Boolean(prev.last_successful_sync_at && Number(prev.official_orgs_listed || 0) > 0);
        reconReport.portals[portal.id] = {
            portal_name: portal.name,
            portal_url: portal.origin,
            verification_status: hasRealPrevSync ? 'PAUSED_PORTAL_UNAVAILABLE' : 'UNVERIFIED_WAITING_FOR_NIC_RESTORATION',
            live_status: statusCode,
            pipeline_stages: {
                crawler_process_running: true,
                portal_reachable: false,
                data_successfully_fetched: false,
                institution_discovery_completed: false,
                tender_synchronisation_completed: false,
                coverage_independently_calculated: false
            },
            status_message: homeRes.maintenanceMessage || homeRes.error || 'Connection failed',
            last_checked_at: nowIso(),
            last_successful_sync_at: hasRealPrevSync ? prev.last_successful_sync_at : null,
            maintenance_checks_logged: prevChecks,
            official_orgs_listed: hasRealPrevSync ? (prev.official_orgs_listed || 0) : 0,
            official_active_tenders_listed: hasRealPrevSync ? (prev.official_active_tenders_listed || 0) : 0,
            institution_coverage_pct: hasRealPrevSync ? (prev.institution_coverage_pct ?? null) : null,
            coverage_pct: hasRealPrevSync ? (prev.coverage_pct ?? null) : null,
            missing_institutions_count: hasRealPrevSync ? (prev.missing_institutions_count ?? null) : null,
            missing_tenders_total: hasRealPrevSync ? (prev.missing_tenders_total ?? null) : null,
            ...cleanLocalStats,
            awarded_sync_status: statusCode,
            corrigenda_last_updated: 0,
            recent_corrigenda_updates: prev.recent_corrigenda_updates || [],
            missing_institutions: hasRealPrevSync ? (prev.missing_institutions || []) : [],
            organisations_breakdown: hasRealPrevSync ? (prev.organisations_breakdown || []) : [],
            sync_history: (prev.sync_history || []).filter(h => h && h.orgs_synced_range !== '1-0/0')
        };
        saveReconciliationReport(reconReport);
        return { online: false, added: 0, updated: 0 };
    }

    let cookies = homeRes.cookies;

    // Step 2: Probe FrontEndTendersByOrganisation FIRST BEFORE loading 45 MB DB!
    // Distinguishes "portal HTTP 200 reachable" from "public institution & tender data actually exposed"!
    const orgListUrl = `${portal.appUrl}?page=FrontEndTendersByOrganisation&service=page`;
    const rOrgs = await fetchNicUrl(orgListUrl, cookies, portal.appUrl);
    if (rOrgs.cookies) cookies = rOrgs.cookies;

    const officialOrgs = [];
    let officialActiveSum = 0;

    if (rOrgs.ok && rOrgs.html && !rOrgs.sessionRestricted && !rOrgs.captchaGated) {
        const $orgs = cheerio.load(rOrgs.html);
        $orgs('table#table tr, table.list_table tr').each((_, tr) => {
            const tds = $orgs(tr).find('td');
            if (tds.length < 3) return;
            const orgName = sanitizeText($orgs(tds[1]).text(), 150);
            const linkEl = $orgs(tds[2]).find('a').first();
            const cnt = parseInt(sanitizeText($orgs(tds[2]).text(), 20).replace(/,/g, ''), 10);
            const href = linkEl.attr('href') || '';
            if (orgName && !isNaN(cnt) && cnt > 0 && href) {
                officialActiveSum += cnt;
                officialOrgs.push({
                    orgName,
                    officialCount: cnt,
                    href: href.startsWith('http') ? href : new URL(href, portal.origin).toString()
                });
            }
        });
    }

    // STRICT GUARD: Never report ONLINE_SYNCING or VERIFIED_SYNCHRONIZED when 0 organisations/tenders were exposed!
    // First check if NIC migrated this portal to Next-Gen NG-GePNIC JSON Microservices (/nggepnic_home_service)!
    if (!rOrgs.ok || rOrgs.sessionRestricted || officialOrgs.length === 0 || officialActiveSum === 0) {
        const ngResult = await trySyncNgGepnicPublicApi(portal, reconReport);
        if (ngResult && ngResult.detected) {
            return { online: true, added: ngResult.added, updated: ngResult.updated };
        }

        const diagReason = rOrgs.maintenance
            ? (rOrgs.maintenanceMessage || 'NIC Maintenance Notice')
            : rOrgs.sessionRestricted
                ? 'Portal HTTP 200 reachable (restricted/login-only shell); FrontEndTendersByOrganisation returned NIC session-expired exceptionBox (0 public institutions exposed)'
                : rOrgs.captchaGated
                    ? 'Portal HTTP 200 reachable, but FrontEndTendersByOrganisation is CAPTCHA-gated by NIC'
                    : `Portal HTTP 200 reachable, but 0 official organisations parsed from FrontEndTendersByOrganisation (status=${rOrgs.status}, error=${rOrgs.error || 'empty table'})`;

        logAudit(`[${portal.id}] PORTAL_REACHABLE_PUBLIC_DATA_UNAVAILABLE: ${diagReason}`);

        const prev = reconReport.portals[portal.id] || {};
        let localStatsBefore;
        if (typeof prev.db_total_records === 'number' && prev.db_total_records > 0) {
            localStatsBefore = {
                db_total_records: prev.db_total_records,
                db_open_active: prev.db_open_active || 0,
                db_distinct_orgs: prev.db_distinct_orgs || 0,
                db_corrigenda_updated: prev.db_corrigenda_updated || 0,
                db_cancelled_tracked: prev.db_cancelled_tracked || 0
            };
        } else {
            const listOnce = loadMassDb();
            localStatsBefore = computeLocalPortalStats(portal.id, listOnce);
        }
        const { _orgOpenCounts: _unused2, ...cleanLocalStats2 } = localStatsBefore;
        const hasRealPrevSync = Boolean(prev.last_successful_sync_at && Number(prev.official_orgs_listed || 0) > 0);
        const prevChecks = Number(prev.maintenance_checks_logged || 0) + 1;

        reconReport.portals[portal.id] = {
            portal_name: portal.name,
            portal_url: portal.origin,
            verification_status: hasRealPrevSync ? 'PAUSED_PUBLIC_DATA_UNAVAILABLE' : 'UNVERIFIED_PUBLIC_DATA_UNAVAILABLE',
            live_status: 'PORTAL_REACHABLE_PUBLIC_DATA_UNAVAILABLE',
            pipeline_stages: {
                crawler_process_running: true,
                portal_reachable: true,
                data_successfully_fetched: false,
                institution_discovery_completed: false,
                tender_synchronisation_completed: false,
                coverage_independently_calculated: false
            },
            status_message: diagReason,
            last_checked_at: nowIso(),
            last_successful_sync_at: hasRealPrevSync ? prev.last_successful_sync_at : null,
            maintenance_checks_logged: prevChecks,
            official_orgs_listed: hasRealPrevSync ? (prev.official_orgs_listed || 0) : 0,
            official_active_tenders_listed: hasRealPrevSync ? (prev.official_active_tenders_listed || 0) : 0,
            institution_coverage_pct: hasRealPrevSync ? (prev.institution_coverage_pct ?? null) : null,
            coverage_pct: hasRealPrevSync ? (prev.coverage_pct ?? null) : null,
            missing_institutions_count: hasRealPrevSync ? (prev.missing_institutions_count ?? null) : null,
            missing_tenders_total: hasRealPrevSync ? (prev.missing_tenders_total ?? null) : null,
            ...cleanLocalStats2,
            awarded_sync_status: 'PUBLIC_DATA_UNAVAILABLE',
            corrigenda_last_updated: 0,
            recent_corrigenda_updates: prev.recent_corrigenda_updates || [],
            missing_institutions: hasRealPrevSync ? (prev.missing_institutions || []) : [],
            organisations_breakdown: hasRealPrevSync ? (prev.organisations_breakdown || []) : [],
            sync_history: (prev.sync_history || []).filter(h => h && h.orgs_synced_range !== '1-0/0')
        };
        saveReconciliationReport(reconReport);
        return { online: false, added: 0, updated: 0 };
    }

    // Genuine public institutions discovered! Now load DB and execute full paginated sync.
    const list = loadMassDb();
    const idx = buildDbIndex(list);
    let newlyAdded = 0;
    let detailsEnriched = 0;

    // Step 3: Capture brand-new tenders first via FrontEndLatestActiveTenders
    const latestUrl = `${portal.appUrl}?page=FrontEndLatestActiveTenders&service=page`;
    const rLatest = await fetchNicUrl(latestUrl, cookies, portal.appUrl);
    if (rLatest.ok && rLatest.html && !rLatest.captchaGated && !rLatest.sessionRestricted) {
        cookies = rLatest.cookies;
        const $lat = cheerio.load(rLatest.html);
        const { rows: latestRows } = parseTenderListTable($lat, portal);
        for (const row of latestRows) {
            const k = row.tender_id.toUpperCase();
            if (!idx.byId.has(k)) {
                if (row.detailHref && detailsEnriched < MAX_DETAIL_FETCHES_PER_BATCH) {
                    await sleep(REQUEST_DELAY_MS);
                    const enr = await enrichTenderDetail(portal, row.detailHref, cookies, latestUrl, row);
                    cookies = enr.cookies;
                    if (enr.enriched) detailsEnriched++;
                }
                delete row.detailHref;
                list.unshift(row);
                idx.byId.set(k, 0);
                newlyAdded++;
            }
        }
        console.log(`  ✨ [${portal.id}] Latest Active Feed checked: ${latestRows.length} notices (${newlyAdded} new).`);
    }

    logAudit(`[${portal.id}] Official Live Organisations Discovered: ${officialOrgs.length} | Official Active Tenders: ${officialActiveSum}`);

    if (!cursor.portals[portal.id]) {
        cursor.portals[portal.id] = { org_index: 0, cycle: 1, total_added: 0 };
    }
    const pCur = cursor.portals[portal.id];
    if (pCur.org_index >= officialOrgs.length) {
        pCur.org_index = 0;
        pCur.cycle = (pCur.cycle || 1) + 1;
    }

    // Walk ALL organisations with FULL pagination (NO 60-tender cap!) in safe chunks of 25 orgs/pass
    const ORGS_PER_PASS = 25;
    const startIdx = pCur.org_index;
    const endIdx = Math.min(officialOrgs.length, startIdx + ORGS_PER_PASS);

    for (let oi = startIdx; oi < endIdx; oi++) {
        const org = officialOrgs[oi];
        console.log(`  🏢 [${portal.id} Org ${oi + 1}/${officialOrgs.length}] ${org.orgName.slice(0, 55)} (Official: ${org.officialCount})`);

        let pageUrl = org.href;
        let pageNum = 1;
        let orgAdded = 0;

        while (pageUrl && pageNum <= MAX_PAGES_PER_ORG) {
            await sleep(REQUEST_DELAY_MS);
            const rPage = await fetchNicUrl(pageUrl, cookies, orgListUrl);
            if (!rPage.ok || !rPage.html || rPage.html.includes('Stale Session')) break;
            cookies = rPage.cookies;

            const $p = cheerio.load(rPage.html);
            const { rows, nextHref } = parseTenderListTable($p, portal, org.orgName);
            if (rows.length === 0) break;

            for (const row of rows) {
                const k = row.tender_id.toUpperCase();
                if (!idx.byId.has(k)) {
                    if (row.detailHref && detailsEnriched < MAX_DETAIL_FETCHES_PER_BATCH) {
                        await sleep(REQUEST_DELAY_MS);
                        const enr = await enrichTenderDetail(portal, row.detailHref, cookies, pageUrl, row);
                        cookies = enr.cookies;
                        if (enr.enriched) detailsEnriched++;
                    }
                    delete row.detailHref;
                    list.unshift(row);
                    idx.byId.set(k, 0);
                    newlyAdded++;
                    orgAdded++;
                }
            }

            pageUrl = nextHref ? (nextHref.startsWith('http') ? nextHref : new URL(nextHref, portal.origin).toString()) : '';
            pageNum++;
        }

        if (orgAdded > 0) logAudit(`[${portal.id}] Org ${oi + 1}/${officialOrgs.length} (${org.orgName.slice(0, 50)}): +${orgAdded} tenders across ${pageNum - 1} page(s).`);
        pCur.org_index = oi + 1;
        saveCursor(cursor);
        // Periodic checkpoint save every 10 orgs so progress is never lost mid-pass
        if (newlyAdded > 0 && ((oi - startIdx + 1) % 10 === 0)) {
            saveMassDbAtomic(list);
            logAudit(`[${portal.id}] Checkpoint saved at org ${oi + 1}/${officialOrgs.length} (+${newlyAdded} cumulative new in pass).`);
        }
    }

    // Step 4: Corrigenda, Deadline Extensions & Cancellations in-place update
    const rebuiltIdx = buildDbIndex(list);
    const corrRes = await syncCorrigendaAndCancellations(portal, cookies, list, rebuiltIdx);
    cookies = corrRes.cookies;
    logAudit(`[${portal.id}] Corrigenda/Extensions updated: ${corrRes.updatedCount} (Cancelled: ${corrRes.cancelledCount})`);

    // Step 5: Persist updated DB cleanly if anything was added or updated
    if (newlyAdded > 0 || corrRes.updatedCount > 0) {
        saveMassDbAtomic(list);
        pCur.total_added = (pCur.total_added || 0) + newlyAdded;
        saveCursor(cursor);
        logAudit(`[${portal.id}] Saved atomically to tenders_db_mass.json (+${newlyAdded} new, ~${corrRes.updatedCount} updated).`);
    }

    // Step 6: Public Awarded Results check (non-CAPTCHA)
    const awRes = await syncAwardedResultsIfPublic(portal, cookies);
    logAudit(`[${portal.id}] Awarded Results Sync: ${awRes.status} (+${awRes.added} new)`);

    // Step 7: Save exact Institution-by-Institution Reconciliation Report (including missing institutions & tenders)
    const finalStatsRaw = computeLocalPortalStats(portal.id, list);
    const { _orgOpenCounts, ...finalStats } = finalStatsRaw;

    const orgBreakdown = [];
    const missingInstitutions = [];
    let coveredInstitutions = 0;
    let missingTendersTotal = 0;

    for (const o of officialOrgs) {
        const nk = normalizeOrgKey(o.orgName);
        let dbCnt = _orgOpenCounts.get(nk) || 0;
        if (dbCnt === 0 && nk.length >= 6) {
            for (const [k, cnt] of _orgOpenCounts.entries()) {
                if (k.includes(nk) || nk.includes(k)) {
                    dbCnt += cnt;
                }
            }
        }
        const missingCnt = Math.max(0, o.officialCount - dbCnt);
        const orgCovPct = o.officialCount > 0 ? Number(Math.min(100, (dbCnt / o.officialCount) * 100).toFixed(1)) : 100;
        const st = dbCnt === 0 ? 'MISSING' : (missingCnt === 0 ? 'COVERED' : 'PARTIAL');
        if (dbCnt > 0) coveredInstitutions++;
        else missingInstitutions.push({ organisation: o.orgName, official_active_count: o.officialCount });
        missingTendersTotal += missingCnt;
        orgBreakdown.push({
            organisation: o.orgName,
            official_active_count: o.officialCount,
            tradeos_open_active_count: dbCnt,
            missing_tenders_count: missingCnt,
            org_coverage_pct: orgCovPct,
            status: st
        });
    }

    const instCovPct = officialOrgs.length > 0
        ? Number(((coveredInstitutions / officialOrgs.length) * 100).toFixed(1))
        : null;
    const covPct = officialActiveSum > 0
        ? Number(Math.min(100, (finalStats.db_open_active / officialActiveSum) * 100).toFixed(1))
        : null;

    const prevPortal = reconReport.portals[portal.id] || {};
    const prevHistory = Array.isArray(prevPortal.sync_history)
        ? prevPortal.sync_history.filter(h => h && h.orgs_synced_range !== '1-0/0')
        : [];
    const cycleComplete = officialOrgs.length > 0 && endIdx >= officialOrgs.length;
    const syncDone = officialOrgs.length > 0 && (pCur.cycle > 1 || cycleComplete);
    const covCalculated = officialOrgs.length > 0 && officialActiveSum > 0 && covPct !== null && instCovPct !== null;
    const verStatus = (syncDone && covCalculated) ? 'VERIFIED_SYNCHRONIZED' : 'SYNCING_INITIAL_CYCLE';

    const syncEntry = {
        timestamp: nowIso(),
        cycle: pCur.cycle,
        orgs_synced_range: `${startIdx + 1}-${endIdx}/${officialOrgs.length}`,
        new_tenders_added: newlyAdded,
        corrigenda_updated: corrRes.updatedCount,
        cancelled_tracked: corrRes.cancelledCount,
        awarded_added: awRes.added,
        institution_coverage_pct: instCovPct,
        active_tender_coverage_pct: covPct
    };

    reconReport.portals[portal.id] = {
        portal_name: portal.name,
        portal_url: portal.origin,
        verification_status: verStatus,
        live_status: syncDone ? 'SYNCHRONIZED' : 'ONLINE_SYNCING',
        pipeline_stages: {
            crawler_process_running: true,
            portal_reachable: true,
            data_successfully_fetched: officialOrgs.length > 0 && officialActiveSum > 0,
            institution_discovery_completed: officialOrgs.length > 0,
            tender_synchronisation_completed: syncDone,
            coverage_independently_calculated: covCalculated
        },
        status_message: `Synced Orgs ${startIdx + 1}-${endIdx} of ${officialOrgs.length} (Cycle #${pCur.cycle})`,
        last_checked_at: nowIso(),
        last_successful_sync_at: nowIso(),
        maintenance_checks_logged: prevPortal.maintenance_checks_logged || 0,
        official_orgs_listed: officialOrgs.length,
        official_active_tenders_listed: officialActiveSum,
        institution_coverage_pct: instCovPct,
        coverage_pct: covPct,
        missing_institutions_count: missingInstitutions.length,
        missing_tenders_total: missingTendersTotal,
        ...finalStats,
        awarded_sync_status: awRes.status,
        awarded_last_added: awRes.added,
        corrigenda_last_updated: corrRes.updatedCount,
        recent_corrigenda_updates: [
            ...(corrRes.recentUpdates || []),
            ...(Array.isArray(prevPortal.recent_corrigenda_updates) ? prevPortal.recent_corrigenda_updates : [])
        ].slice(0, 25),
        missing_institutions: missingInstitutions,
        organisations_breakdown: orgBreakdown,
        sync_history: [syncEntry, ...prevHistory].slice(0, 15)
    };
    saveReconciliationReport(reconReport);
    logAudit(`[${portal.id}] Reconciliation updated: Orgs ${coveredInstitutions}/${officialOrgs.length} (${instCovPct}%), Active Tenders ${finalStats.db_open_active}/${officialActiveSum} (${covPct}%), Missing Orgs: ${missingInstitutions.length}`);

    return { online: true, added: newlyAdded, updated: corrRes.updatedCount };
}

async function runContinuousLoop() {
    logAudit('TradeOS Dedicated Primary NIC Portals Engine Started (Targets: eprocure.gov.in & etenders.gov.in)');

    while (true) {
        const cursor = loadCursor();
        const reconReport = loadReconciliationReport();
        let anyOnline = false;

        for (const portal of PRIMARY_PORTALS) {
            try {
                const res = await syncPrimaryPortal(portal, cursor, reconReport);
                if (res && res.online) anyOnline = true;
            } catch (err) {
                console.error(`[NIC-Primary] Error on ${portal.id}:`, err.message);
            }
            await sleep(2000);
        }

        const waitMs = anyOnline ? NORMAL_CYCLE_PAUSE_MS : MAINTENANCE_RETRY_MS;
        console.log(`\n💤 [NIC-Primary] Cycle complete (Any Online: ${anyOnline}). Next check in ${Math.round(waitMs / 60000)} min...`);
        await sleep(waitMs);
    }
}

runContinuousLoop();
