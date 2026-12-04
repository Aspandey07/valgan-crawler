const fs = require('fs');

const awFile = '/var/www/tradeos/data/awarded_tenders.json';
const z1File = '/var/www/tradeos/tradeos2/php_crawler_module/data/tenders_db_auto_1.json';
const z2File = '/var/www/tradeos/tradeos2/php_crawler_module/data/tenders_db_auto_2.json';
const z3File = '/var/www/tradeos/tradeos2/php_crawler_module/data/tenders_db_auto_3.json';
const massFile = '/var/www/tradeos/tradeos2/php_crawler_module/data/tenders_db_mass.json';
const biharFile = '/var/www/tradeos/tradeos2/php_crawler_module/data/tenders_db_bihar.json';

function getCount(p) {
    if (!fs.existsSync(p)) return 0;
    try {
        const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
        return Array.isArray(raw) ? raw.length : Object.keys(raw).length;
    } catch (e) {
        return 'err: ' + e.message;
    }
}

console.log('--- Current Live Counts on VPS ---');
console.log('Zone 1 (East & NE):', getCount(z1File));
console.log('Zone 2 (North & Central):', getCount(z2File));
console.log('Zone 3 (South & West):', getCount(z3File));
console.log('Central Mass:', getCount(massFile));
console.log('Bihar Nextenders:', getCount(biharFile));
console.log('Awarded Contracts Hub:', getCount(awFile));
