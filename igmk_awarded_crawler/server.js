const express = require('express');
const cors = require('cors');
const path = require('path');
const storage = require('./igmk_storage');
const crawler = require('./igmk_crawler');
const UNITS = require('./spmcil_units');

const app = express();
const PORT = process.env.PORT || 5070;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// List all SPMCIL units
app.get('/api/units', (req, res) => {
    const stats = storage.getStats();
    const unitList = Object.values(UNITS).map(u => ({
        ...u,
        stats: stats.unit_stats[u.id] || { count: 0, value: 0, crores: '0.00', formatted: '₹ 0' }
    }));
    res.json({
        total_units: unitList.length,
        units: unitList
    });
});

// Query SPMCIL Tenders
app.get('/api/tenders', (req, res) => {
    const { search = '', limit = 50, page = 1, sortBy = 'date_desc', unit = '' } = req.query;
    const result = storage.query({
        search,
        limit: parseInt(limit, 10) || 50,
        page: parseInt(page, 10) || 1,
        sortBy,
        unit
    });
    res.json(result);
});

// SPMCIL Stats
app.get('/api/stats', (req, res) => {
    const stats = storage.getStats();
    res.json({
        ...stats,
        crawler_status: crawler.stats,
        is_running: crawler.isRunning
    });
});

// Trigger SPMCIL / Govt Unit Crawler
app.post('/api/crawl/trigger', async (req, res) => {
    const { unit = 'igmk', limit = 50, forceRefresh = false } = req.body;
    if (crawler.isRunning) {
        return res.json({ message: 'A crawler is already running', status: crawler.stats });
    }

    if (unit === 'hudco') {
        const { importHUDCO } = require('./import_hudco');
        importHUDCO().catch(err => console.error('HUDCO import error:', err.message));
        return res.json({ message: 'HUDCO India awarded tenders import triggered', status: 'started', unit: 'hudco' });
    }

    if (unit === 'hartron') {
        const { importHartron } = require('./hartron_crawler');
        importHartron().catch(err => console.error('HARTRON import error:', err.message));
        return res.json({ message: 'HARTRON Haryana awarded tenders import triggered', status: 'started', unit: 'hartron' });
    }

    const targetUnit = UNITS[unit] ? unit : 'igmk';
    crawler.startCrawl({ unit: targetUnit, limit: parseInt(limit, 10) || 50, forceRefresh })
        .catch(err => console.error('SPMCIL crawl error:', err.message));
    res.json({ message: `SPMCIL (${UNITS[targetUnit]?.name || targetUnit}) crawler triggered`, status: 'started', unit: targetUnit });
});

// Export CSV
app.get('/api/export/csv', (req, res) => {
    const csvPath = path.join(__dirname, 'data', 'igmk_awarded_tenders.csv');
    if (!require('fs').existsSync(csvPath)) {
        storage.getStats(); // triggers export
    }
    res.download(csvPath, `SPMCIL_Awarded_Tenders_${new Date().toISOString().slice(0, 10)}.csv`);
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n===============================================================`);
    console.log(`🏛️  SPMCIL Awarded Tenders Engine LIVE! (IGMK, SPM, ISP & Sisters)`);
    console.log(`🌐 Dashboard URL: http://localhost:${PORT}`);
    console.log(`📡 API URL:       http://localhost:${PORT}/api/tenders`);
    console.log(`📊 Stats URL:     http://localhost:${PORT}/api/stats`);
    console.log(`===============================================================\n`);
});
