const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, 'data', 'awarded_tenders.json');
if (!fs.existsSync(dbPath)) {
    console.log('Database file not found:', dbPath);
    process.exit(1);
}

const data = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
const list = Array.isArray(data) ? data : Object.values(data);
console.log(`Total Awarded Tenders in DB: ${list.length}`);

const ministries = {};
const departments = {};
const states = {};

for (const t of list) {
    const min = (t.ministry || 'Unknown').trim();
    const dept = (t.department || 'Unknown').trim();
    const st = (t.state || t.source_state || 'Unknown').trim();

    ministries[min] = (ministries[min] || 0) + 1;
    departments[dept] = (departments[dept] || 0) + 1;
    states[st] = (states[st] || 0) + 1;
}

console.log('\n--- Top 15 Ministries ---');
Object.entries(ministries)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .forEach(([k, v]) => console.log(`  ${k.padEnd(45)}: ${v}`));

console.log('\n--- Top 15 Departments ---');
Object.entries(departments)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .forEach(([k, v]) => console.log(`  ${k.padEnd(45)}: ${v}`));

console.log('\n--- Top 15 States ---');
Object.entries(states)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .forEach(([k, v]) => console.log(`  ${k.padEnd(45)}: ${v}`));
