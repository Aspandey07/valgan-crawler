const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, 'data', 'awarded_tenders.json');
const raw = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
const list = Array.isArray(raw) ? raw : Object.values(raw);

console.log('Total in awarded_tenders.json:', list.length);

const orgs = {};
list.forEach(t => {
    const min = t.ministry || 'Unknown';
    orgs[min] = (orgs[min] || 0) + 1;
});

console.log('\nTop 20 Ministries in awarded_tenders.json:');
Object.entries(orgs).sort((a,b) => b[1] - a[1]).slice(0, 20).forEach(([k, v]) => console.log(`${k.padEnd(45)}: ${v}`));

// Let's check dates of non-military
const nonMil = list.filter(t => !((t.ministry || '').includes('Military')));
console.log('\nTotal Non-Military tenders in DB:', nonMil.length);
nonMil.slice(0, 10).forEach(t => {
    console.log(t.tender_id, '|', (t.ministry || '').slice(0, 30), '|', t.award_date, '|', t.created_at);
});
