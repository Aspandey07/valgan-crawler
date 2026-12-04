const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'igmk_awarded_tenders.json');
const CSV_FILE = path.join(DATA_DIR, 'igmk_awarded_tenders.csv');

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

let cache = {};

function loadData() {
    if (fs.existsSync(DB_FILE)) {
        try {
            cache = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
        } catch (e) {
            console.error('Error loading IGMK DB:', e.message);
            cache = {};
        }
    }
    return cache;
}

function saveData() {
    try {
        const tmp = DB_FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(cache, null, 2), 'utf8');
        fs.renameSync(tmp, DB_FILE);
        exportCSV();
    } catch (e) {
        console.error('Error saving IGMK DB:', e.message);
    }
}

function normalizeUnit(t) {
    if (!t) return;
    const name = (t.unit_name || '').toLowerCase();
    const short = (t.unit_short_name || '').toLowerCase();
    const id = (t.unit_id || '').toLowerCase();
    const url = (t.detail_url || '').toLowerCase();
    
    if (id === 'spmnarmadapuram' || url.includes('spmnarmadapuram') || name.includes('narmadapuram') || name.includes('security paper') || short.includes('narmadapuram')) {
        t.unit_id = 'spmnarmadapuram';
        t.unit_short_name = 'SPM Narmadapuram';
        t.unit_name = 'Security Paper Mill, Narmadapuram';
    } else if (id === 'cnpnashik' || url.includes('cnpnashik') || name.includes('currency note') || short.includes('cnp')) {
        t.unit_id = 'cnpnashik';
        t.unit_short_name = 'CNP Nashik';
        t.unit_name = 'Currency Note Press, Nashik';
    } else if (id === 'ispnashik' || url.includes('ispnasik') || name.includes('security press') || short.includes('isp') || name.includes('nashik') || name.includes('nasik')) {
        t.unit_id = 'ispnashik';
        t.unit_short_name = 'ISP Nashik';
        t.unit_name = 'India Security Press, Nashik';
    } else if (id === 'bnpdewas' || url.includes('bnpdewas') || name.includes('dewas') || name.includes('bank note') || short.includes('bnp')) {
        t.unit_id = 'bnpdewas';
        t.unit_short_name = 'BNP Dewas';
        t.unit_name = 'Bank Note Press, Dewas';
    } else if (id === 'igmmumbai' || url.includes('igmmumbai') || (name.includes('mumbai') && name.includes('mint')) || short.includes('mumbai')) {
        t.unit_id = 'igmmumbai';
        t.unit_short_name = 'IGM Mumbai';
        t.unit_name = 'India Government Mint, Mumbai';
    } else if (id === 'igmhyderabad' || url.includes('igmhyderabad') || (name.includes('hyderabad') && name.includes('mint')) || short.includes('hyderabad')) {
        t.unit_id = 'igmhyderabad';
        t.unit_short_name = 'IGM Hyderabad';
        t.unit_name = 'India Government Mint, Hyderabad';
    } else if (id === 'hudco' || url.includes('hudco') || name.includes('hudco') || short.includes('hudco')) {
        t.unit_id = 'hudco';
        t.unit_short_name = 'HUDCO India';
        t.unit_name = 'Housing and Urban Development Corporation (HUDCO)';
    } else if (id === 'hartron' || url.includes('hartron') || name.includes('hartron') || short.includes('hartron')) {
        t.unit_id = 'hartron';
        t.unit_short_name = 'HARTRON Haryana';
        t.unit_name = 'Haryana State Electronics Development Corporation Limited (HARTRON)';
    } else {
        t.unit_id = 'igmk';
        t.unit_short_name = 'IGM Kolkata';
        t.unit_name = 'India Government Mint, Kolkata';
    }
}

function parseCurrency(str) {
    if (!str) return 0;
    const match = str.match(/([0-9]+(?:,[0-9]+)*(?:\.[0-9]+)?)/);
    if (!match) return 0;
    const clean = match[1].replace(/,/g, '');
    let num = parseFloat(clean);
    if (isNaN(num)) return 0;
    if (str.toLowerCase().includes('euro') || str.toLowerCase().includes('eur')) {
        num = num * 90;
    } else if (str.toLowerCase().includes('usd') || str.toLowerCase().includes('$')) {
        num = num * 85;
    }
    return num;
}

function formatINR(val) {
    if (!val || isNaN(val)) return '₹ 0';
    return '₹ ' + Number(val).toLocaleString('en-IN');
}

function exportCSV() {
    const list = Object.values(cache);
    const headers = [
        'Tender No',
        'Title / Item Nature',
        'Unit Name',
        'Unit Short Name',
        'Awarded Contractor Name',
        'Contract Value (INR)',
        'Contract Value Formatted',
        'Contract No',
        'Contract Date',
        'Scheduled Completion Date',
        'Actual Start Date',
        'Actual Completion Date',
        'Award Date',
        'Award Upload Date',
        'NIT Date',
        'Last Date of Receipt',
        'Mode of Enquiry',
        'Bidding Type',
        'Tenders Received',
        'Parties Qualified Count',
        'Parties Disqualified Count',
        'Qualified Parties List',
        'Disqualified Parties List',
        'Awarded to Lowest',
        'Reasons for Delay',
        'Remarks',
        'Detail URL'
    ];

    const escape = (v) => {
        if (v === null || v === undefined) return '""';
        return `"${String(v).replace(/"/g, '""')}"`;
    };

    const rows = list.map(t => [
        escape(t.tender_no),
        escape(t.title || t.item_nature),
        escape(t.unit_name),
        escape(t.unit_short_name),
        escape(t.contractor_name),
        t.contract_value_numeric || 0,
        escape(t.contract_value_formatted),
        escape(t.contract_no),
        escape(t.contract_date),
        escape(t.scheduled_completion_date),
        escape(t.actual_start_date),
        escape(t.actual_completion_date),
        escape(t.award_date),
        escape(t.award_upload_date),
        escape(t.nit_date),
        escape(t.last_date),
        escape(t.mode_of_enquiry),
        escape(t.bidding_type),
        escape(t.tenders_received),
        escape(t.parties_qualified_count),
        escape(t.parties_disqualified_count),
        escape(t.qualified_parties),
        escape(t.disqualified_parties),
        escape(t.awarded_to_lowest),
        escape(t.delay_reasons),
        escape(t.remarks),
        escape(t.detail_url)
    ].join(','));

    const content = [headers.join(','), ...rows].join('\r\n');
    fs.writeFileSync(CSV_FILE, content, 'utf8');
}

loadData();

module.exports = {
    getAll() {
        loadData();
        return Object.values(cache);
    },

    getById(tenderNo) {
        loadData();
        return cache[tenderNo] || null;
    },

    has(tenderNo) {
        loadData();
        return !!cache[tenderNo];
    },

    saveTender(tender) {
        loadData();
        if (!tender || !tender.tender_no) return false;
        normalizeUnit(tender);
        const valNum = parseCurrency(tender.contract_value);
        const record = {
            ...tender,
            contract_value_numeric: valNum,
            contract_value_formatted: formatINR(valNum),
            updated_at: new Date().toISOString()
        };
        const isNew = !cache[tender.tender_no];
        cache[tender.tender_no] = record;
        saveData();
        return isNew;
    },

    getStats() {
        loadData();
        const list = Object.values(cache);
        let totalVal = 0;
        const contractors = {};
        const unitStats = {
            all: { name: 'All SPMCIL Units', count: list.length, value: 0, crores: '0.00', formatted: '₹ 0' },
            igmk: { name: 'IGM Kolkata', count: 0, value: 0, crores: '0.00', formatted: '₹ 0' },
            spmnarmadapuram: { name: 'SPM Narmadapuram', count: 0, value: 0, crores: '0.00', formatted: '₹ 0' },
            ispnashik: { name: 'ISP Nashik', count: 0, value: 0, crores: '0.00', formatted: '₹ 0' },
            bnpdewas: { name: 'BNP Dewas', count: 0, value: 0, crores: '0.00', formatted: '₹ 0' },
            cnpnashik: { name: 'CNP Nashik', count: 0, value: 0, crores: '0.00', formatted: '₹ 0' },
            igmmumbai: { name: 'IGM Mumbai', count: 0, value: 0, crores: '0.00', formatted: '₹ 0' },
            igmhyderabad: { name: 'IGM Hyderabad', count: 0, value: 0, crores: '0.00', formatted: '₹ 0' },
            hudco: { name: 'HUDCO India', count: 0, value: 0, crores: '0.00', formatted: '₹ 0' },
            hartron: { name: 'HARTRON Haryana', count: 0, value: 0, crores: '0.00', formatted: '₹ 0' }
        };

        list.forEach(t => {
            normalizeUnit(t);
            if (!t.contract_value_numeric || t.contract_value_numeric === 0) {
                t.contract_value_numeric = parseCurrency(t.contract_value);
                if (t.contract_value_numeric > 0 && (!t.contract_value_formatted || t.contract_value_formatted === '₹ 0')) {
                    t.contract_value_formatted = formatINR(t.contract_value_numeric);
                }
            }
            const val = t.contract_value_numeric || 0;
            totalVal += val;
            unitStats.all.value += val;

            const uId = t.unit_id || 'igmk';
            if (!unitStats[uId]) {
                unitStats[uId] = { name: t.unit_short_name || uId, count: 0, value: 0, crores: '0.00', formatted: '₹ 0' };
            }
            unitStats[uId].count++;
            unitStats[uId].value += val;

            if (t.contractor_name && t.contractor_name !== 'Not Disclosed') {
                contractors[t.contractor_name] = (contractors[t.contractor_name] || 0) + 1;
            }
        });

        Object.keys(unitStats).forEach(k => {
            unitStats[k].crores = (unitStats[k].value / 10000000).toFixed(2);
            unitStats[k].formatted = formatINR(unitStats[k].value);
        });

        const topContractors = Object.entries(contractors)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 10)
            .map(([name, count]) => ({ name, count }));

        return {
            total_awarded: list.length,
            total_value: totalVal,
            total_value_crores: (totalVal / 10000000).toFixed(2),
            total_value_formatted: formatINR(totalVal),
            unit_stats: unitStats,
            top_contractors: topContractors
        };
    },

    query({ search = '', limit = 50, page = 1, sortBy = 'date_desc', unit = '' }) {
        loadData();
        let list = Object.values(cache);

        // Normalize units in list
        list.forEach(normalizeUnit);

        // Filter by unit if selected
        if (unit && unit !== 'all') {
            const u = unit.toLowerCase();
            list = list.filter(t => (t.unit_id || '').toLowerCase() === u || (t.unit_short_name || '').toLowerCase().includes(u));
        }

        if (search && search.trim()) {
            const s = search.trim().toLowerCase();
            list = list.filter(t => {
                const no = (t.tender_no || '').toLowerCase();
                const title = (t.title || t.item_nature || '').toLowerCase();
                const contractor = (t.contractor_name || '').toLowerCase();
                const unitName = (t.unit_name || '').toLowerCase();
                const unitShort = (t.unit_short_name || '').toLowerCase();
                return no.includes(s) || title.includes(s) || contractor.includes(s) || unitName.includes(s) || unitShort.includes(s);
            });
        }

        list.sort((a, b) => {
            if (sortBy === 'value_desc') return (b.contract_value_numeric || 0) - (a.contract_value_numeric || 0);
            if (sortBy === 'value_asc') return (a.contract_value_numeric || 0) - (b.contract_value_numeric || 0);
            const dA = new Date(a.award_date || a.contract_date || 0).getTime();
            const dB = new Date(b.award_date || b.contract_date || 0).getTime();
            return dB - dA;
        });

        const total = list.length;
        const totalPages = Math.ceil(total / limit) || 1;
        const validPage = Math.max(1, Math.min(page, totalPages));
        const items = list.slice((validPage - 1) * limit, validPage * limit);

        return {
            items,
            pagination: {
                total,
                page: validPage,
                limit,
                totalPages
            }
        };
    },

    exportCSV() {
        loadData();
        exportCSV();
        return CSV_FILE;
    }
};
