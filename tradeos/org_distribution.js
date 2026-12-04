const fs = require('fs');

const raw = JSON.parse(fs.readFileSync('/var/www/tradeos/data/awarded_tenders.json', 'utf8'));
const items = Array.isArray(raw) ? raw : Object.values(raw);

const depts = {};
const ministries = {};

items.forEach(t => {
    const d = t.department || t.ministry || 'Unknown';
    const m = t.ministry || 'Unknown';
    depts[d] = (depts[d] || 0) + 1;
    ministries[m] = (ministries[m] || 0) + 1;
});

console.log('--- Top 15 Ministries in DB ---');
console.log(Object.entries(ministries).sort((a,b) => b[1] - a[1]).slice(0, 15));

console.log('\n--- Top 15 Departments in DB ---');
console.log(Object.entries(depts).sort((a,b) => b[1] - a[1]).slice(0, 15));
