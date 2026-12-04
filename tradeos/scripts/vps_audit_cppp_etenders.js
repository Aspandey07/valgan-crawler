/**
 * Read-only audit of:
 * 1. Exact current TradeOS DB counts for eprocure.gov.in & etenders.gov.in (Active + Awarded)
 * 2. Live HTTP probe of official organisation list & tender totals on BOTH portals right now
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const cheerio = require('cheerio');

const agent = new https.Agent({ rejectUnauthorized: false, keepAlive: true });

function fetchPage(url, cookie = '') {
    return new Promise((resolve, reject) => {
        const u = new URL(url);
        const req = https.request({
            hostname: u.hostname,
            path: u.pathname + u.search,
            method: 'GET',
            agent,
            timeout: 15000,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9',
                ...(cookie ? { 'Cookie': cookie } : {})
            }
        }, (res) => {
            const setCookies = res.headers['set-cookie'] || [];
            let body = '';
            res.on('data', c => body += c);
            res.on('end', () => resolve({
                status: res.statusCode,
                location: res.headers.location || '',
                cookies: setCookies.map(c => c.split(';')[0]).join('; '),
                body
            }));
        });
        req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
        req.on('error', reject);
        req.end();
    });
}

async function probePortal(name, baseUrl) {
    console.log(`\n=== PROBING ${name} (${baseUrl}) ===`);
    try {
        // Step 1: Home page to get JSESSIONID
        let r1 = await fetchPage(baseUrl);
        let cookies = r1.cookies;
        if ((r1.status === 301 || r1.status === 302) && r1.location) {
            const nextUrl = r1.location.startsWith('http') ? r1.location : new URL(r1.location, baseUrl).toString();
            r1 = await fetchPage(nextUrl, cookies);
            if (r1.cookies) cookies = [cookies, r1.cookies].filter(Boolean).join('; ');
        }
        console.log(`Home status: ${r1.status} | BodyLen: ${r1.body.length} | Cookie: ${cookies ? 'YES' : 'NO'}`);

        // Step 2: Tenders by Organisation page
        const orgUrl = `${baseUrl}?page=FrontEndTendersByOrganisation&service=page`;
        const r2 = await fetchPage(orgUrl, cookies);
        const $ = cheerio.load(r2.body);
        const title = $('title').text().trim();
        let orgRows = 0;
        let totalActiveTenders = 0;
        const sampleOrgs = [];
        $('table#table tr, table.list_table tr').each((i, tr) => {
            const tds = $(tr).find('td');
            if (tds.length >= 3) {
                const orgName = $(tds[1]).text().trim();
                const cntText = $(tds[2]).text().trim().replace(/,/g, '');
                const cnt = parseInt(cntText, 10);
                if (orgName && !isNaN(cnt)) {
                    orgRows++;
                    totalActiveTenders += cnt;
                    if (sampleOrgs.length < 5) sampleOrgs.push(`${orgName} (${cnt})`);
                }
            }
        });
        const hasCaptcha = /captcha/i.test(r2.body);
        console.log(`Org Page status: ${r2.status} | Title: "${title}" | HasCaptchaWord: ${hasCaptcha}`);
        console.log(`Live Orgs Found: ${orgRows} | Official Active Tenders Sum: ${totalActiveTenders}`);
        if (sampleOrgs.length) console.log(`Sample Orgs: ${sampleOrgs.join(' | ')}`);

        // Step 3: Check Corrigenda page & Results of Tenders page
        const corrUrl = `${baseUrl}?page=FrontEndLatestActiveCorrigendums&service=page`;
        const r3 = await fetchPage(corrUrl, cookies);
        const $3 = cheerio.load(r3.body);
        const corrRows = $3('table#table tr, table.list_table tr').length;
        console.log(`Corrigenda Page status: ${r3.status} | BodyLen: ${r3.body.length} | TableRows: ${corrRows} | Captcha: ${/captcha/i.test(r3.body)}`);

        const resUrl = `${baseUrl}?page=ResultOfTenders&service=page`;
        const r4 = await fetchPage(resUrl, cookies);
        console.log(`Results/Awarded Page status: ${r4.status} | BodyLen: ${r4.body.length} | Captcha: ${/captcha/i.test(r4.body)}`);
    } catch (e) {
        console.log(`ERROR probing ${name}: ${e.message}`);
    }
}

async function auditLocalDb() {
    console.log('\n=== AUDITING CURRENT TRADEOS DB COVERAGE FOR EPROCURE & ETENDERS ===');
    const dir = '/var/www/tradeos/tradeos2/php_crawler_module/data';
    const files = ['tenders_db_mass.json', 'tenders_db_auto_1.json', 'tenders_db_auto_2.json', 'tenders_db_auto_3.json', 'tenders_db_bihar.json'];
    let eprocTotal = 0, eprocOpen = 0, etendTotal = 0, etendOpen = 0;
    const eprocOrgs = new Set(), etendOrgs = new Set();
    const now = Date.now();

    for (const f of files) {
        const p = path.join(dir, f);
        if (!fs.existsSync(p)) continue;
        const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
        const arr = Array.isArray(raw) ? raw : Object.values(raw);
        let fe = 0, ft = 0;
        for (const t of arr) {
            if (!t || typeof t !== 'object') continue;
            const src = `${t.source || ''} ${t.detail_url || ''} ${t.tender_url || ''} ${t.state || ''}`.toLowerCase();
            const closeStr = t.closing_date || t.bid_submission_end_date || '';
            const closeMs = Date.parse(closeStr) || 0;
            const isOpen = closeMs > now;
            const orgTop = String(t.org_chain || t.organization_chain || '').split('||')[0].trim();

            if (src.includes('eprocure.gov.in') || src.includes('central_govt_cppp')) {
                eprocTotal++; fe++;
                if (isOpen) eprocOpen++;
                if (orgTop) eprocOrgs.add(orgTop);
            } else if (src.includes('etenders.gov.in') || src.includes('central_govt_etenders')) {
                etendTotal++; ft++;
                if (isOpen) etendOpen++;
                if (orgTop) etendOrgs.add(orgTop);
            }
        }
        console.log(`  ${f.padEnd(25)} | total:${arr.length} | eprocure:${fe} | etenders:${ft}`);
    }
    console.log(`SUMMARY eprocure.gov.in : Total=${eprocTotal} | StillOpen=${eprocOpen} | DistinctOrgs=${eprocOrgs.size}`);
    console.log(`SUMMARY etenders.gov.in : Total=${etendTotal} | StillOpen=${etendOpen} | DistinctOrgs=${etendOrgs.size}`);
}

async function main() {
    await auditLocalDb();
    await probePortal('eprocure.gov.in (eProcure)', 'https://eprocure.gov.in/eprocure/app');
    await probePortal('etenders.gov.in (eTenders)', 'https://etenders.gov.in/eprocure/app');
    await probePortal('eprocure.gov.in (CPPP ePublishing)', 'https://eprocure.gov.in/cppp/');
}

main();
