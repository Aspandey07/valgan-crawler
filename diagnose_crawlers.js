const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, 'data');
const streamFile = path.join(dataDir, 'awarded_tenders_stream.jsonl');
const awardedDb = path.join(dataDir, 'awarded_tenders.json');
const igmkDb = path.join(__dirname, 'igmk_awarded_crawler', 'data', 'igmk_awarded_tenders.json');

console.log('=== TRADEOS STORAGE & CRAWLER AUDIT ===');

// Check stream file
if (fs.existsSync(streamFile)) {
    const stat = fs.statSync(streamFile);
    console.log(`Stream File: ${(stat.size / (1024 * 1024)).toFixed(2)} MB, Last Modified: ${stat.mtime.toISOString()}`);
    
    const lines = fs.readFileSync(streamFile, 'utf8').trim().split('\n');
    const ids = new Set();
    let invalid = 0;
    for (const l of lines) {
        if (!l.trim()) continue;
        try {
            const t = JSON.parse(l);
            if (t && t.tender_id) ids.add(t.tender_id);
            else invalid++;
        } catch(e) {
            invalid++;
        }
    }
    console.log(`Stream Lines: ${lines.length}, Unique IDs in Stream: ${ids.size}, Invalid: ${invalid}`);
} else {
    console.log('Stream file does not exist.');
}

// Check awarded_tenders.json
if (fs.existsSync(awardedDb)) {
    const stat = fs.statSync(awardedDb);
    console.log(`Awarded CPPP DB: ${(stat.size / (1024 * 1024)).toFixed(2)} MB, Last Modified: ${stat.mtime.toISOString()}`);
    try {
        const raw = JSON.parse(fs.readFileSync(awardedDb, 'utf8'));
        console.log(`Awarded CPPP records: ${Object.keys(raw).length}`);
    } catch(e) {
        console.log('Error reading awardedDb:', e.message);
    }
}

// Check igmk
if (fs.existsSync(igmkDb)) {
    const stat = fs.statSync(igmkDb);
    console.log(`IGMK DB: ${(stat.size / (1024 * 1024)).toFixed(2)} MB, Last Modified: ${stat.mtime.toISOString()}`);
    try {
        const raw = JSON.parse(fs.readFileSync(igmkDb, 'utf8'));
        console.log(`IGMK records: ${Object.keys(raw).length}`);
    } catch(e) {
        console.log('Error reading igmkDb:', e.message);
    }
}

// Check Zone files
let oldDir = path.join(__dirname, 'tradeos2', 'tradeos2', 'php_crawler_module', 'data');
if (!fs.existsSync(oldDir)) {
    oldDir = path.join(__dirname, 'tradeos2', 'php_crawler_module', 'data');
}
console.log('Live Tenders Directory:', oldDir);
const zoneFiles = ['tenders_db_auto_1.json', 'tenders_db_auto_2.json', 'tenders_db_auto_3.json', 'tenders_db_bihar.json', 'tenders_db_mass.json'];
zoneFiles.forEach(f => {
    const p = path.join(oldDir, f);
    if (fs.existsSync(p)) {
        const s = fs.statSync(p);
        try {
            const r = JSON.parse(fs.readFileSync(p, 'utf8'));
            const c = Array.isArray(r) ? r.length : Object.keys(r).length;
            console.log(`  Zone file ${f}: ${c} tenders (${(s.size/(1024*1024)).toFixed(2)} MB), Mod: ${s.mtime.toISOString()}`);
        } catch(e) {
            console.log(`  Zone file ${f}: Error reading - ${e.message}`);
        }
    } else {
        console.log(`  Zone file ${f}: NOT FOUND`);
    }
});

// Check rotator status
const rotStatus = path.join(dataDir, 'crawler_rotator_status.json');
if (fs.existsSync(rotStatus)) {
    console.log('\nCrawler Rotator Status:', fs.readFileSync(rotStatus, 'utf8'));
}

// Check cursor
const curFile = path.join(dataDir, 'gem_state_awarded_cursor.json');
if (fs.existsSync(curFile)) {
    try {
        const c = JSON.parse(fs.readFileSync(curFile, 'utf8'));
        console.log(`Awarded Cursor: last_target_name="${c.last_target_name}", index=${c.last_target_index}, total_harvested=${c.total_harvested}, updated_at=${c.updated_at}`);
    } catch(e) {}
}
