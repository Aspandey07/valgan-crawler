const puppeteer = require('/var/www/tradeos/node_modules/puppeteer');
(async () => {
    const b = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--ignore-certificate-errors'] });
    const p = await b.newPage();
    p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.type(), m.text()); });
    p.on('pageerror', e => console.log('PAGEERROR:', e.message));
    p.on('response', r => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url()); });
    await p.goto('http://127.0.0.1:5050/live-tenders', { waitUntil: 'networkidle2', timeout: 25000 }).catch(e => console.log('GOTO ERR:', e.message));
    await new Promise(r => setTimeout(r, 3000));
    const state = await p.evaluate(() => ({
        statTab: document.getElementById('statTabTenders')?.innerText,
        tbodyText: document.getElementById('tendersTableBody')?.innerText?.slice(0, 150),
        rowsCount: document.querySelectorAll('#tendersTableBody tr').length,
        controlBarHidden: document.getElementById('tendersControlBar')?.classList.contains('hidden'),
        tendersViewHidden: document.getElementById('tendersView')?.classList.contains('hidden'),
        marketplaceHidden: document.getElementById('marketplaceView')?.classList.contains('hidden')
    }));
    console.log('DOM STATE:', JSON.stringify(state, null, 2));
    await b.close();
})();
