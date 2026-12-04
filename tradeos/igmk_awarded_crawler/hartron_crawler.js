const https = require('https');
const http = require('http');
const cheerio = require('cheerio');
const { URL } = require('url');
const storage = require('./igmk_storage');

function fetchUrl(targetUrl) {
    return new Promise((resolve, reject) => {
        let u;
        try { u = new URL(targetUrl); } catch (e) { return reject(e); }
        const client = u.protocol === 'https:' ? https : http;
        const options = {
            hostname: u.hostname,
            path: u.pathname + u.search,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
            },
            rejectUnauthorized: false,
            timeout: 10000
        };

        const req = client.request(options, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                let redirectUrl = res.headers.location;
                if (!redirectUrl.startsWith('http')) {
                    redirectUrl = new URL(redirectUrl, targetUrl).toString();
                }
                return fetchUrl(redirectUrl).then(resolve).catch(reject);
            }

            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve({ status: res.statusCode, html: data, finalUrl: targetUrl }));
        });

        req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
        req.on('error', reject);
        req.end();
    });
}

async function importHartron() {
    const targetUrl = 'https://www.hartron.org.in/tenders-more-than-rs-5-crores/';
    console.log(`\n======================================================`);
    console.log(`🌾 Crawling HARTRON Haryana State Tenders...`);
    console.log(`URL: ${targetUrl}`);

    try {
        const res = await fetchUrl(targetUrl);
        const $ = cheerio.load(res.html);
        let count = 0;

        $('table tr').each((i, tr) => {
            const tds = $(tr).find('td');
            if (tds.length >= 6) {
                const sno = $(tds[0]).text().trim();
                const entity = $(tds[1]).text().trim();
                const description = $(tds[2]).text().trim().replace(/\s+/g, ' ');
                const valCr = $(tds[3]).text().trim().replace(/,/g, '');
                const winner = $(tds[4]).text().trim().replace(/\s+/g, ' ');
                const dateStr = $(tds[5]).text().trim().replace(/\s+/g, ' ');

                if (sno && winner && sno !== 'S#' && !sno.toLowerCase().includes('serial')) {
                    // Convert value in crores to exact numeric string
                    const crNum = parseFloat(valCr);
                    const inrVal = !isNaN(crNum) ? (crNum * 10000000).toLocaleString('en-IN') : valCr;

                    // Parse a date string if possible
                    let cleanDate = dateStr;
                    const dateMatch = dateStr.match(/\b(\d{1,2}[-\/\.]\d{1,2}[-\/\.]\d{4})\b/);
                    if (dateMatch) {
                        cleanDate = dateMatch[1];
                    }

                    const tenderRecord = {
                        tender_no: `HARTRON/HPPC/WO-${sno.padStart(3, '0')}`,
                        title: description,
                        unit_name: 'Haryana State Electronics Development Corporation Limited (HARTRON)',
                        unit_id: 'hartron',
                        unit_short_name: 'HARTRON Haryana',
                        contractor_name: winner,
                        contract_value: `₹ ${inrVal} (${valCr} Cr)`,
                        mode_of_enquiry: 'High Powered Purchase Committee (HPPC) Haryana',
                        bidding_type: '2 Bid System',
                        award_date: cleanDate,
                        contract_date: cleanDate,
                        awarded_to_lowest: 'Yes',
                        scheduled_completion_date: 'As per Work Order Terms',
                        remarks: `Order details: ${dateStr}`,
                        detail_url: targetUrl
                    };

                    storage.saveTender(tenderRecord);
                    count++;
                    console.log(`  ✅ [HARTRON] [${sno}] ${winner} | ₹ ${valCr} Cr | ${description.slice(0, 50)}...`);
                }
            }
        });

        console.log(`\n🎉 Successfully imported ${count} state contracts from HARTRON Haryana!`);
        const stats = storage.getStats();
        console.log(`📊 Updated All-Units Total: ${stats.total_awarded} tenders (₹${stats.total_value_crores} Crores)`);
        return count;
    } catch (e) {
        console.error('Error fetching HARTRON:', e.message);
        return 0;
    }
}

if (require.main === module) {
    importHartron();
}

module.exports = { importHartron };
