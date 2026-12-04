const crawler = require('./igmk_crawler');
const storage = require('./igmk_storage');
const UNITS = require('./spmcil_units');

const args = process.argv.slice(2);
let limit = 0;
let refresh = false;
let unit = 'igmk';

args.forEach(arg => {
    if (arg.startsWith('--limit=')) {
        limit = parseInt(arg.split('=')[1], 10);
    } else if (arg.startsWith('--unit=')) {
        unit = arg.split('=')[1];
    } else if (arg === '--refresh') {
        refresh = true;
    }
});

const unitObj = UNITS[unit] || UNITS.igmk;

console.log('----------------------------------------------------');
console.log(`🏛️  SPMCIL Unit: ${unitObj.name}`);
console.log('⚡ Zero-Captcha • Zero-Login • Human-Paced Crawler');
console.log('----------------------------------------------------');

const currentStats = storage.getStats();
console.log(`📁 Currently in Storage: ${currentStats.total_awarded} tenders (Total Value: ${currentStats.total_value_formatted})`);
if (limit > 0) console.log(`🎯 Limit: First ${limit} tenders`);

crawler.startCrawl({ unit, limit, forceRefresh: refresh })
    .then(() => {
        const finalStats = storage.getStats();
        console.log('\n📊 Updated Summary:');
        console.log(`- Total Awarded Tenders Saved: ${finalStats.total_awarded}`);
        console.log(`- Total Value: ${finalStats.total_value_formatted} (₹${finalStats.total_value_crores} Crores)`);
        console.log(`- CSV File: c:\\tradeos2\\igmk_awarded_crawler\\data\\igmk_awarded_tenders.csv`);
        process.exit(0);
    })
    .catch(err => {
        console.error('Crawler failed:', err);
        process.exit(1);
    });
