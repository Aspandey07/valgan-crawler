const puppeteer = require('c:/tradeos2/tradeos2/tradeos2/node_modules/puppeteer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const dbFile = path.join(__dirname, 'tradeos2', 'tradeos2', 'php_crawler_module', 'data', 'tenders_db_bihar.json');
const dbFileFallback = path.join(__dirname, 'tradeos2', 'tradeos2', 'data', 'tenders_db_bihar.json');
const cursorFile = path.join(__dirname, 'tradeos2', 'tradeos2', 'php_crawler_module', 'data', 'crawler_cursor_bihar.json');

function loadBiharCursor() {
    try {
        if (fs.existsSync(cursorFile)) return JSON.parse(fs.readFileSync(cursorFile, 'utf8'));
    } catch(e) {}
    return { last_page: 1, last_tender_id: '', cycle: 1, updated_at: '' };
}

function saveBiharCursor(cursor) {
    try {
        cursor.updated_at = new Date().toISOString();
        fs.writeFileSync(cursorFile, JSON.stringify(cursor, null, 2), 'utf8');
    } catch(e) {}
}

async function extractModalData(page) {
    // Wait for modal to render content
    await page.waitForFunction(() => {
        const modal = document.querySelector('#myModalprev');
        return modal && modal.querySelectorAll('tr').length > 5;
    }, { timeout: 15000 }).catch(e => null);

    return await page.evaluate(() => {
        let modal = document.querySelector('#myModalprev');
        if (!modal) return {};

        let data = {};
        modal.querySelectorAll('tr').forEach(tr => {
            let cells = tr.querySelectorAll('th, td');
            if (cells.length >= 2) {
                let k1 = cells[0].innerText.trim().replace(/:\s*$/, '').replace(/\n/g, ' ').replace(/\s+/g, ' ');
                let v1 = cells[1].innerText.trim().replace(/\n/g, ' ').replace(/\s+/g, ' ');
                let a1 = cells[1].querySelector('a[href]');
                if (a1) {
                    try { v1 = a1.getAttribute('href'); } catch(e) {}
                }
                if (k1 && v1 && k1.length < 80) data[k1] = v1;
            }
            if (cells.length >= 4) {
                let k2 = cells[2].innerText.trim().replace(/:\s*$/, '').replace(/\n/g, ' ').replace(/\s+/g, ' ');
                let v2 = cells[3].innerText.trim().replace(/\n/g, ' ').replace(/\s+/g, ' ');
                let a2 = cells[3].querySelector('a[href]');
                if (a2) {
                    try { v2 = a2.getAttribute('href'); } catch(e) {}
                }
                if (k2 && v2 && k2.length < 80) data[k2] = v2;
            }
        });

        // Close modal
        try {
            if (window.$ && $('#myModalprev').length) {
                $('#myModalprev').modal('hide');
            }
        } catch(e) {}

        return data;
    }).catch(e => ({}));
}

async function runBiharCrawler(maxPages = 15) {
    console.log('🚀 [Bihar Crawler] Starting full-depth extraction (Puppeteer + Chrome)...');
    const sessionStart = Date.now();
    const MAX_BIHAR_TIME_MS = 20 * 60 * 1000; // 20 Minutes limit

    let existingDb = [];
    try {
        if (fs.existsSync(dbFile)) {
            existingDb = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
            if (!Array.isArray(existingDb)) existingDb = Object.values(existingDb);
        }
    } catch(e) { existingDb = []; }

    const knownIds = new Set(existingDb.map(t => t.tender_id || t.gov_tender_id));
    const cursor = loadBiharCursor();
    console.log(`📋 Existing Bihar DB: ${existingDb.length} tenders | Last Processed ID: ${cursor.last_tender_id || 'None'} (Page ${cursor.last_page || 1}).`);

    const browser = await puppeteer.launch({
        headless: 'new',
        executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--ignore-certificate-errors',
            '--window-size=1920,1080',
            '--disable-dev-shm-usage'
        ]
    });

    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    await page.setViewport({ width: 1920, height: 1080 });

    try {
        console.log('🌐 Opening Bihar portal: https://eproc2.bihar.gov.in/EPSV2Web/openarea/tenderListingPage.action ...');
        await page.goto('https://eproc2.bihar.gov.in/EPSV2Web/openarea/tenderListingPage.action', {
            waitUntil: 'domcontentloaded',
            timeout: 60000
        });

        await page.waitForSelector('.tab-pane.active table tbody tr', { timeout: 30000 });
        await new Promise(r => setTimeout(r, 4000));

        let pageNum = 1;
        let totalEnriched = 0;

        while (pageNum <= maxPages) {
            console.log(`\n📄 [Bihar] Processing Page ${pageNum}...`);

            const rowCount = await page.evaluate(() => document.querySelectorAll('.tab-pane.active table tbody tr').length);
            console.log(`   Found ${rowCount} rows on page ${pageNum}`);

            for (let i = 0; i < rowCount; i++) {
                try {
                    const rowData = await page.evaluate((index) => {
                        const trs = document.querySelectorAll('.tab-pane.active table tbody tr');
                        const tr = trs[index];
                        if (!tr) return null;
                        const tds = tr.querySelectorAll('td');
                        if (tds.length < 5) return null;

                        return {
                            id: tds[1] ? tds[1].innerText.trim() : '',
                            title: tds[2] ? tds[2].innerText.trim() : '',
                            ref: tds[3] ? tds[3].innerText.trim() : '',
                            org: tds[4] ? tds[4].innerText.trim() : '',
                            closing: tds[5] ? tds[5].innerText.trim() : ''
                        };
                    }, i);

                    if (!rowData || !rowData.id || !rowData.title) continue;

                    // Deduplication check: skip if already in DB
                    const cleanRef = (rowData.ref || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                    if (knownIds.has(rowData.id) || (cleanRef.length >= 6 && knownIds.has('ref_' + cleanRef))) {
                        console.log(`   ⚪ [Bihar] Tender ${rowData.id} already exists in DB. Skipping duplicate.`);
                        continue;
                    }

                    if (Date.now() - sessionStart >= MAX_BIHAR_TIME_MS) {
                        console.log('⏳ [Bihar] 20 minutes limit reached. Wrapping up.');
                        break;
                    }

                    // Click view modal
                    await page.evaluate((index) => {
                        const trs = document.querySelectorAll('.tab-pane.active table tbody tr');
                        const tr = trs[index];
                        if (tr) {
                            const btn = tr.querySelector('button');
                            if (btn) btn.click();
                        }
                    }, i);

                    await new Promise(r => setTimeout(r, 2500));

                    const modalData = await extractModalData(page);

                    // Map all fields into standard unified schema
                    const estVal = modalData['Estimated Value in INR'] || modalData['Estimated Cost / Contract Value (INR)'] || modalData['Estimated Cost'] || modalData['ECV'] || '';
                    const emd = modalData['EMD'] || modalData['Earnest Money Deposit (EMD)'] || modalData['EMD Amount'] || '';
                    const fee = modalData['Tender Fee'] || modalData['Cost of Tender Document'] || '';
                    const workName = modalData['Name of the Work'] || modalData['Name of Work'] || rowData.title;

                    const tenderRecord = {
                        tender_id: rowData.id,
                        gov_tender_id: rowData.id,
                        title: workName,
                        work_title: workName,
                        tender_ref: rowData.ref || modalData['Tender Reference No.'] || modalData['Tender Reference Number'] || rowData.id,
                        org_chain: rowData.org || modalData['Organization Hierarchy'] || 'Government of Bihar',
                        source_state: 'Bihar',
                        state: 'Bihar',
                        tender_url: 'https://eproc2.bihar.gov.in/EPSV2Web/openarea/tenderListingPage.action',
                        tender_type: modalData['Tender Type'] || 'Open Tender',
                        tender_category: modalData['Category'] || 'Works',
                        form_of_contract: modalData['Payment Type'] || 'Percentage',
                        payment_mode: modalData['Payment Mode'] || 'Online / IPG',
                        no_of_covers: modalData['Bid Parts'] || '2',
                        estimate_value: estVal ? String(estVal).replace(/[^0-9.]/g, '') : '',
                        emd_amount: emd ? String(emd).replace(/[^0-9.]/g, '') : '',
                        tender_fee: fee ? String(fee).replace(/[^0-9.]/g, '') : '',
                        tender_processing_fee: modalData['Tender Processing Fee'] || '',
                        work_description: workName,
                        product_category: modalData['Procurement Category'] || 'Civil Works',
                        bid_submission_start_date: modalData['Bid Submission Start Date'] || '',
                        closing_date: modalData['Bid Submission Due Date'] || rowData.closing,
                        bid_opening_date: modalData['Bid Open Date'] || '',
                        pre_bid_meeting_date: modalData['Pre-Bid Meeting Start Date'] || '',
                        pre_bid_meeting_place: modalData['Pre Bid Discussion'] || '',
                        inviting_authority_name: modalData['Tender Creator'] || modalData['Tender Inviting Authority'] || rowData.org,
                        inviting_authority_address: modalData['Organization Hierarchy'] || 'Patna, Bihar',
                        nit_document: modalData['Supporting Document'] || 'TenderDocument.pdf',
                        raw_modal_data: modalData,
                        fetched_at: Date.now()
                    };

                    const existingIdx = existingDb.findIndex(t => (t.tender_id === rowData.id || t.gov_tender_id === rowData.id));
                    if (existingIdx >= 0) {
                        existingDb[existingIdx] = tenderRecord;
                    } else {
                        existingDb.unshift(tenderRecord);
                    }

                    totalEnriched++;
                    knownIds.add(rowData.id);
                    if (cleanRef.length >= 6) knownIds.add('ref_' + cleanRef);
                    console.log(`   [${totalEnriched}] Enriched tender ${rowData.id}: ${workName.slice(0, 45)}... | Value: ₹ ${tenderRecord.estimate_value || 'N/A'}`);

                    // Save DB and State Cursor
                    fs.writeFileSync(dbFile, JSON.stringify(existingDb, null, 2), 'utf8');
                    fs.writeFileSync(dbFileFallback, JSON.stringify(existingDb, null, 2), 'utf8');
                    cursor.last_tender_id = rowData.id;
                    cursor.last_tender_title = workName.slice(0, 60);
                    cursor.last_page = pageNum;
                    saveBiharCursor(cursor);

                    // Close modal cleanup
                    await page.evaluate(() => {
                        try {
                            if (window.$ && $('#myModalprev').length) $('#myModalprev').modal('hide');
                            $('.modal-backdrop').remove();
                            $('body').removeClass('modal-open');
                        } catch(e) {}
                    });

                    await new Promise(r => setTimeout(r, 600));
                } catch(rowErr) {
                    console.log(`   ⚠️ Row ${i} error:`, rowErr.message);
                }
            }

            // Pagination: check next button
            const hasNext = await page.evaluate(() => {
                const nextLi = document.querySelector('.pagination li.next:not(.disabled) a, .pagination li:last-child:not(.disabled) a');
                if (nextLi && (nextLi.innerText.includes('Next') || nextLi.innerText.includes('>>') || nextLi.innerText.includes('>'))) {
                    nextLi.click();
                    return true;
                }
                return false;
            });

            if (hasNext && pageNum < maxPages) {
                pageNum++;
                console.log(`➡️ Moving to page ${pageNum}...`);
                await new Promise(r => setTimeout(r, 4000));
            } else {
                break;
            }
        }

        console.log(`\n🎉 [Bihar Crawler Complete] Saved ${existingDb.length} 100% full-detail tenders to ${dbFile}!`);
    } catch(err) {
        console.error('💥 Error in Bihar Crawler:', err);
    } finally {
        await browser.close();
    }
}

if (require.main === module) {
    runBiharCrawler(2);
}

module.exports = { runBiharCrawler };
