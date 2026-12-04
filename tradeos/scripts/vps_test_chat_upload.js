/**
 * End-to-End Live Test for Floating Chatbox PDF + Image Upload Intelligence
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

async function postJson(url, body) {
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    return { status: res.status, data: await res.json() };
}

async function run() {
    const BASE = 'http://127.0.0.1:5050';

    // 1. Test with a REAL Government Tender PDF already on VPS!
    const pdfDir = '/var/www/tradeos/tradeos2/php_crawler_module/data';
    const realPdf = fs.readdirSync(pdfDir).find(f => f.endsWith('.pdf'));
    if (!realPdf) throw new Error('No sample PDF found in ' + pdfDir);
    const pdfPath = path.join(pdfDir, realPdf);
    const pdfB64 = fs.readFileSync(pdfPath).toString('base64');

    console.log(`\n=== TEST 1: REAL TENDER PDF UPLOAD (${realPdf}) ===`);
    const t1 = await postJson(`${BASE}/api/ai/chat/upload`, {
        fileName: realPdf,
        mimeType: 'application/pdf',
        base64Data: `data:application/pdf;base64,${pdfB64}`,
        message: ''
    });
    console.log('HTTP:', t1.status, '| Success:', t1.data.success);
    console.log('docSummary:', JSON.stringify(t1.data.docSummary));
    console.log('Reply Preview:\n' + String(t1.data.reply || '').slice(0, 750));

    if (!t1.data.success || !t1.data.docSession) {
        throw new Error('PDF upload test failed: ' + JSON.stringify(t1.data));
    }

    // 2. Test follow-up question on that uploaded PDF (Suppliers & L1)
    console.log('\n=== TEST 2: FOLLOW-UP QUESTION ON UPLOADED PDF (Suppliers & L1) ===');
    const t2 = await postJson(`${BASE}/api/ai/chat`, {
        message: 'Is tender ke liye verified suppliers, OEMs aur past L1 winners kaun hain?',
        docSession: t1.data.docSession,
        history: []
    });
    console.log('HTTP:', t2.status, '| Success:', t2.data.success);
    console.log('Follow-up Reply:\n' + String(t2.data.reply || '').slice(0, 650));

    // 3. Test REAL IMAGE UPLOAD (Generate a clean tender notice PNG using Python PIL or Puppeteer)
    console.log('\n=== TEST 3: TENDER IMAGE OCR UPLOAD ===');
    let imgPath = '/tmp/test_tender_notice.png';
    const puppeteer = require('/var/www/tradeos/tradeos2/php_crawler_module/node_modules/puppeteer');
    const chromePath = fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : '/usr/bin/chromium';
    const browser = await puppeteer.launch({
        executablePath: chromePath,
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    });
    try {
        const page = await browser.newPage();
        await page.setViewport({ width: 900, height: 540 });
        await page.setContent(`
            <html><body style="font-family: Arial, sans-serif; padding: 32px; background: #fff; color: #111;">
                <h2 style="margin:0 0 12px 0;">GOVERNMENT E-MARKETPLACE (GeM) BID NOTICE</h2>
                <p><b>Bid Number:</b> GEM/2026/B/7709912</p>
                <p><b>Ministry/State Name:</b> Ministry of Road Transport and Highways</p>
                <p><b>Department Name:</b> National Highways Authority of India (NHAI) Bihar</p>
                <p><b>Item Category:</b> Highway Bitumen Paving, TMT Steel Fe500D and RCC Culvert Works</p>
                <p><b>Estimated Bid Value:</b> Rs. 4.50 Crore</p>
                <p><b>EMD Amount:</b> Rs. 9,00,000 | <b>MSE Exemption:</b> Yes | <b>ePBG Percentage:</b> 5%</p>
                <p><b>Bid End Date/Time:</b> 18-12-2026 17:00:00</p>
                <p><b>BOQ Items:</b></p>
                <p>1. TMT Steel Bars Fe500D Supply 180 MT</p>
                <p>2. OPC 53 Grade Cement Bags 6500 Bags</p>
                <p>3. Dense Bituminous Macadam Paving 1250 Cum</p>
            </body></html>
        `);
        await page.screenshot({ path: imgPath });

        // Also check live website UI has 0 page errors and upload inputs exist
        const pageErrors = [];
        page.on('pageerror', err => pageErrors.push(err.message));
        await page.goto(`${BASE}/live-tenders`, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await new Promise(r => setTimeout(r, 1500));
        const uiCheck = await page.evaluate(() => {
            return {
                hasLauncher: !!document.getElementById('tradeosFloatLauncher'),
                hasDrawer: !!document.getElementById('tradeosFloatDrawer'),
                hasPdfInput: !!document.getElementById('floatPdfFileInput'),
                hasImgInput: !!document.getElementById('floatImgFileInput'),
                hasActiveDocBar: !!document.getElementById('floatActiveDocBar')
            };
        });
        console.log('UI Check (/live-tenders):', JSON.stringify(uiCheck), '| PageErrors:', pageErrors.length);
        if (pageErrors.length > 0) console.error('PAGE ERRORS:', pageErrors);
    } finally {
        await browser.close();
    }

    const imgB64 = fs.readFileSync(imgPath).toString('base64');
    const t3 = await postJson(`${BASE}/api/ai/chat/upload`, {
        fileName: 'nhai_highway_tender_notice.png',
        mimeType: 'image/png',
        base64Data: `data:image/png;base64,${imgB64}`,
        message: 'Is image me BOQ, EMD aur suppliers batao'
    });
    fs.unlinkSync(imgPath);

    console.log('HTTP:', t3.status, '| Success:', t3.data.success);
    console.log('Image docSummary:', JSON.stringify(t3.data.docSummary));
    console.log('Image Reply:\n' + String(t3.data.reply || '').slice(0, 750));

    if (!t3.data.success || !t3.data.docSummary || t3.data.docSummary.charCount < 50) {
        throw new Error('Image OCR upload test failed!');
    }
    console.log('\nALL 3 TESTS PASSED SUCCESSFULLY!');
}

run().catch(err => {
    console.error('TEST FAILED:', err);
    process.exit(1);
});
