const crawler = require('./igmk_crawler');
const storage = require('./igmk_storage');
const UNITS = require('./spmcil_units');

const args = process.argv.slice(2);
let limit = 0;
let unitsArg = 'spmnarmadapuram,ispnashik,bnpdewas,cnpnashik,igmmumbai,igmhyderabad';

args.forEach(arg => {
    if (arg.startsWith('--limit=')) {
        limit = parseInt(arg.split('=')[1], 10);
    } else if (arg.startsWith('--units=')) {
        unitsArg = arg.split('=')[1];
    } else if (arg === '--all') {
        unitsArg = 'igmk,spmnarmadapuram,ispnashik,bnpdewas,cnpnashik,igmmumbai,igmhyderabad,hudco,hartron';
    }
});

const targetUnits = unitsArg.split(',').map(u => u.trim()).filter(u => UNITS[u] || u === 'hudco' || u === 'hartron');

async function run() {
    console.log('====================================================');
    console.log('🏛️  SPMCIL Multi-Unit Awarded Tenders Batch Runner');
    console.log(`📋 Target Units: ${targetUnits.join(', ')}`);
    console.log(`🎯 Limit Per Unit: ${limit > 0 ? limit : 'ALL TENDERS'}`);
    console.log('====================================================\n');

    for (let i = 0; i < targetUnits.length; i++) {
        const uKey = targetUnits[i];
        if (uKey === 'hudco') {
            console.log(`\n[${i + 1}/${targetUnits.length}] Starting import for: HUDCO India...`);
            try {
                const { importHUDCO } = require('./import_hudco');
                await importHUDCO();
                console.log(`✅ [HUDCO India] Completed successfully.`);
            } catch (err) {
                console.error(`❌ [HUDCO India] Error:`, err.message);
            }
            continue;
        }

        if (uKey === 'hartron') {
            console.log(`\n[${i + 1}/${targetUnits.length}] Starting import for: HARTRON Haryana...`);
            try {
                const { importHartron } = require('./hartron_crawler');
                await importHartron();
                console.log(`✅ [HARTRON Haryana] Completed successfully.`);
            } catch (err) {
                console.error(`❌ [HARTRON Haryana] Error:`, err.message);
            }
            continue;
        }

        const uObj = UNITS[uKey];
        console.log(`\n[${i + 1}/${targetUnits.length}] Starting crawl for: ${uObj.name} (${uObj.shortName})...`);

        try {
            await crawler.startCrawl({ unit: uKey, limit, forceRefresh: false });
            console.log(`✅ [${uObj.shortName}] Completed successfully.`);
        } catch (err) {
            console.error(`❌ [${uObj.shortName}] Error:`, err.message);
        }

        // Polite pause between units
        await new Promise(r => setTimeout(r, 2000));
    }

    const finalStats = storage.getStats();
    console.log('\n====================================================');
    console.log('✨ [ALL REQUESTED SPMCIL UNITS BATCH COMPLETED!]');
    console.log(`📊 Total Awarded Tenders in DB: ${finalStats.total_awarded}`);
    console.log(`💰 Total Contract Value: ${finalStats.total_value_formatted} (₹${finalStats.total_value_crores} Crores)`);
    console.log('====================================================\n');
}

run();
