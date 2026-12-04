const fs = require('fs');
const path = require('path');

let DATA_DIR = '/var/www/tradeos/tradeos2/tradeos2/php_crawler_module/data';
if (!fs.existsSync(DATA_DIR)) {
    DATA_DIR = '/var/www/tradeos/tradeos2/php_crawler_module/data';
}

const files = [
    { name: 'Zone 1 (East & NE)', file: path.join(DATA_DIR, 'tenders_db_auto_1.json') },
    { name: 'Zone 2 (North & Central)', file: path.join(DATA_DIR, 'tenders_db_auto_2.json') },
    { name: 'Zone 3 (South & West)', file: path.join(DATA_DIR, 'tenders_db_auto_3.json') },
    { name: 'Central Mass', file: path.join(DATA_DIR, 'tenders_db_mass.json') },
    { name: 'Bihar Nextenders', file: path.join(DATA_DIR, 'tenders_db_bihar.json') }
];

console.log('================================================================');
console.log('🔍 TradeOS Global Deduplication & Count Audit Engine');
console.log('================================================================\n');

const globalSeenKeys = new Set();
let totalOriginal = 0;
let totalCleaned = 0;

for (const target of files) {
    if (!fs.existsSync(target.file)) {
        console.log(`⚠️ ${target.name}: File not found (${target.file})`);
        continue;
    }

    try {
        const raw = JSON.parse(fs.readFileSync(target.file, 'utf8'));
        const isArray = Array.isArray(raw);
        const entries = isArray ? raw : Object.entries(raw);
        const originalCount = entries.length;
        totalOriginal += originalCount;

        const uniqueInFile = isArray ? [] : {};
        const localSeen = new Set();
        let dupsInFile = 0;

        for (const item of entries) {
            const t = isArray ? item : item[1];
            const k = isArray ? null : item[0];

            if (!t) continue;
            const primaryId = (t.tender_id || t.gov_tender_id || t.tender_ref || k || '').trim();
            if (!primaryId) continue;

            const normKey = primaryId.toLowerCase().replace(/[^a-z0-9]/g, '');

            if (localSeen.has(normKey)) {
                dupsInFile++;
                continue;
            }

            localSeen.add(normKey);
            globalSeenKeys.add(normKey);

            if (isArray) {
                uniqueInFile.push(t);
            } else {
                uniqueInFile[k || primaryId] = t;
            }
        }

        const cleanCount = isArray ? uniqueInFile.length : Object.keys(uniqueInFile).length;
        totalCleaned += cleanCount;

        console.log(`📁 ${target.name}:`);
        console.log(`   Original Records: ${originalCount.toLocaleString()}`);
        console.log(`   Duplicates Removed: ${dupsInFile.toLocaleString()}`);
        console.log(`   Unique Clean Count: ${cleanCount.toLocaleString()}\n`);

        // If duplicates were found, save clean file atomically
        if (dupsInFile > 0) {
            const tmp = target.file + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(uniqueInFile, null, 2), 'utf8');
            fs.renameSync(tmp, target.file);
            console.log(`   💾 Cleaned file saved to disk.`);
        }
    } catch(err) {
        console.error(`💥 Error processing ${target.name}:`, err.message);
    }
}

console.log('================================================================');
console.log(`📊 TOTAL RECORDS AUDITED: ${totalOriginal.toLocaleString()}`);
console.log(`✅ TOTAL UNIQUE TENDERS:  ${totalCleaned.toLocaleString()}`);
console.log(`🧹 GLOBAL UNIQUE HASHES:  ${globalSeenKeys.size.toLocaleString()}`);
console.log('================================================================\n');
