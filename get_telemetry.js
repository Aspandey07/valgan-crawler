const fs = require('fs');

const now = Date.now();
const oneDayAgo = now - 24 * 3600 * 1000;

let liveCount = 0;
let liveTotal = 0;
const liveFiles = [
  '/var/www/tradeos/data/tenders_db_auto_zone1.json',
  '/var/www/tradeos/data/tenders_db_auto_zone2.json',
  '/var/www/tradeos/data/tenders_db_auto_zone3.json',
  '/var/www/tradeos/data/tenders_db_bihar.json',
  '/var/www/tradeos/data/tenders_db_mass.json'
];

for (const f of liveFiles) {
  if (fs.existsSync(f)) {
    try {
      const data = JSON.parse(fs.readFileSync(f, 'utf8'));
      const arr = Array.isArray(data) ? data : (data.tenders || []);
      liveTotal += arr.length;
      for (const t of arr) {
        const dt = new Date(t.crawled_at || t.updated_at || t.published_date || t.date || 0).getTime();
        if (dt >= oneDayAgo) liveCount++;
      }
    } catch(e) {}
  }
}

let awardedCount = 0;
let awardedTotal = 0;
const awFile = '/var/www/tradeos/data/awarded_tenders.json';
if (fs.existsSync(awFile)) {
  try {
    const data = JSON.parse(fs.readFileSync(awFile, 'utf8'));
    const arr = Array.isArray(data) ? data : (data.tenders || []);
    awardedTotal += arr.length;
    for (const t of arr) {
      const dt = new Date(t.crawled_at || t.updated_at || t.award_date || 0).getTime();
      if (dt >= oneDayAgo) awardedCount++;
    }
  } catch(e) {}
}

let cursor = {};
try {
  cursor = JSON.parse(fs.readFileSync('/var/www/tradeos/data/crawler_cursor_gem_state.json', 'utf8'));
} catch(e) {}

console.log(JSON.stringify({
  liveTotal,
  liveCount24h: liveCount,
  awardedTotal,
  awardedCount24h: awardedCount,
  total24h: liveCount + awardedCount,
  grandTotal: liveTotal + awardedTotal,
  awardedCursorUpdated: cursor.updated_at,
  awardedCurrentSegment: cursor.last_target_name,
  awardedCurrentSegmentIndex: cursor.last_target_index,
  awardedCycle: cursor.cycle,
  awardedTotalHarvestedCheckpoint: cursor.total_harvested
}, null, 2));
