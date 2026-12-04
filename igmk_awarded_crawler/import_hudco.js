const cheerio = require('cheerio');
const storage = require('./igmk_storage');

async function importHUDCO() {
    const urls = [
        'https://hudco.org.in/TenderAwarded',
        'https://hudco.org.in/TenderAwardedArchive'
    ];

    let count = 0;
    for (const url of urls) {
        console.log(`Fetching HUDCO: ${url}...`);
        try {
            const res = await fetch(url, {
                headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
            });
            const html = await res.text();
            const $ = cheerio.load(html);

            $('table tbody tr, table tr').each((i, row) => {
                const tds = $(row).find('td');
                if (tds.length >= 10) {
                    const tenderId = $(tds[1]).text().trim();
                    const title = $(tds[2]).text().replace(/\s+/g, ' ').trim();
                    const pubDate = $(tds[3]).text().trim();
                    const bidType = $(tds[4]).text().trim();
                    const closeDate = $(tds[5]).text().trim();
                    const bidsRecd = $(tds[6]).text().trim();
                    const qualified = $(tds[7]).text().replace(/\s+/g, ' ').trim();
                    const awardDate = $(tds[8]).text().trim();
                    const winner = $(tds[9]).text().replace(/\s+/g, ' ').trim();
                    const val = $(tds[10]).text().replace(/\s+/g, ' ').trim();

                    if (tenderId && winner && tenderId !== 'Tender ID') {
                        storage.saveTender({
                            tender_no: tenderId,
                            title,
                            unit_name: 'Housing and Urban Development Corporation Limited (HUDCO)',
                            unit_id: 'hudco',
                            unit_short_name: 'HUDCO India',
                            contractor_name: winner,
                            contract_value: val,
                            mode_of_enquiry: 'Open / E-Wizard',
                            bidding_type: bidType ? (bidType + ' Bid') : '1 Bid',
                            nit_date: pubDate,
                            last_date: closeDate,
                            tenders_received: bidsRecd,
                            qualified_parties: qualified,
                            award_date: awardDate,
                            awarded_to_lowest: 'Yes',
                            detail_url: url
                        });
                        count++;
                    }
                }
            });
        } catch (e) {
            console.error(`HUDCO fetch error for ${url}:`, e.message);
        }
    }

    console.log('\n✅ Successfully imported HUDCO tenders into DB:', count);
    const stats = storage.getStats();
    console.log('HUDCO Stats:', stats.unit_stats.hudco);
    console.log(`📊 Updated All-Units Total: ${stats.total_awarded} tenders (₹${stats.total_value_crores} Crores)`);
    return count;
}

if (require.main === module) {
    importHUDCO();
}

module.exports = { importHUDCO };
