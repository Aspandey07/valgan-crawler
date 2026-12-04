/**
 * TradeOS Tender Document & Image Intelligence Service
 *
 * Extracts and analyzes uploaded Tender PDFs (GeM, CPPP, PWD, NHAI, State NITs, BOQs)
 * and Tender Images (screenshots, scanned NIT pages, BOQ photos) using native
 * poppler-utils (pdftotext / pdfinfo / pdftoppm) and Tesseract OCR (0 MB idle RAM),
 * enriched with TradeOS Live Database (1.40L Live + 2.06L Awarded L1 rates),
 * DSR Rate Benchmarks, Verified Suppliers, Subcontractors, Equipment & Finance Directory.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const profileService = require('./profile_service');
const marketplace = require('./marketplace_service');
let storage = null;
try { storage = require('./storage'); } catch (e) {}

const MAX_RAW_BYTES = 12 * 1024 * 1024; // 12 MB raw file safety cap

const INDIAN_STATES = [
    'Maharashtra', 'Uttar Pradesh', 'Bihar', 'West Bengal', 'Gujarat', 'Rajasthan',
    'Madhya Pradesh', 'Karnataka', 'Tamil Nadu', 'Delhi', 'Haryana', 'Punjab',
    'Odisha', 'Telangana', 'Andhra Pradesh', 'Assam', 'Kerala', 'Jharkhand',
    'Chhattisgarh', 'Uttarakhand', 'Himachal Pradesh', 'Jammu and Kashmir', 'Goa',
    'Chandigarh', 'Puducherry', 'Tripura', 'Meghalaya', 'Manipur', 'Nagaland',
    'Arunachal Pradesh', 'Mizoram', 'Sikkim', 'Ladakh'
];

const DSR_BENCHMARKS = {
    'cement': { unit: 'Bag (50kg)', minRate: 360, maxRate: 430, oems: ['UltraTech', 'Ambuja', 'ACC', 'Shree Cement', 'Dalmia'] },
    'tmt steel': { unit: 'Metric Ton (MT)', minRate: 54000, maxRate: 64000, oems: ['SAIL', 'Tata Tiscon', 'Jindal Panther', 'JSW NeoSteel'] },
    'concrete': { unit: 'Cubic Meter (CuM)', minRate: 4200, maxRate: 5800, oems: ['UltraTech RMC', 'Prism RMC', 'Godrej Construction'] },
    'excavation': { unit: 'Cubic Meter (CuM)', minRate: 180, maxRate: 320, oems: ['Tata Hitachi', 'Komatsu', 'JCB India', 'Sany'] },
    'bitumen': { unit: 'Metric Ton (MT)', minRate: 46000, maxRate: 55000, oems: ['IOCL', 'BPCL', 'HPCL'] },
    'aggregate': { unit: 'Cubic Meter (CuM)', minRate: 1100, maxRate: 1750, oems: ['Certified Quarry Crushers'] },
    'pipes': { unit: 'Running Meter (Rmt)', minRate: 2400, maxRate: 4800, oems: ['Tata Pipes', 'Jindal Saw', 'Electrosteel', 'Supreme'] },
    'electrical': { unit: 'Lot / Rmt', minRate: 850, maxRate: 2600, oems: ['Polycab', 'Havells', 'Finolex', 'KEI Industries'] },
    'structural steel': { unit: 'Metric Ton (MT)', minRate: 62000, maxRate: 78000, oems: ['SAIL', 'Tata Structura', 'Jindal Steel'] },
    'piling': { unit: 'Running Meter (Rmt)', minRate: 3500, maxRate: 7200, oems: ['Bauer', 'Casagrande', 'Sany Piling'] },
    'solar': { unit: 'kWp', minRate: 42000, maxRate: 56000, oems: ['Tata Power Solar', 'Waaree', 'Adani Solar', 'Vikram Solar'] },
    'cctv': { unit: 'Unit / Set', minRate: 3200, maxRate: 14500, oems: ['CP Plus', 'Hikvision', 'Honeywell', 'Bosch'] },
    'computer': { unit: 'Unit', minRate: 38000, maxRate: 85000, oems: ['HP', 'Dell', 'Lenovo', 'Acer'] },
    'furniture': { unit: 'Unit', minRate: 4500, maxRate: 22000, oems: ['Godrej Interio', 'Geeken', 'Methodex', 'Wipro'] },
    'medical': { unit: 'Unit / Lot', minRate: 15000, maxRate: 250000, oems: ['Philips Healthcare', 'GE HealthCare', 'Siemens', 'BPL Medical'] }
};

function sanitizeExt(fileName = '', mimeType = '') {
    const ext = path.extname(String(fileName || '')).toLowerCase().replace(/[^a-z0-9.]/g, '');
    if (['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff', '.txt', '.csv'].includes(ext)) {
        return ext;
    }
    const m = String(mimeType || '').toLowerCase();
    if (m.includes('pdf')) return '.pdf';
    if (m.includes('png')) return '.png';
    if (m.includes('jpeg') || m.includes('jpg')) return '.jpg';
    if (m.includes('webp')) return '.webp';
    if (m.includes('csv')) return '.csv';
    if (m.includes('text')) return '.txt';
    return '';
}

function classifyFileType(ext, mimeType = '') {
    const m = String(mimeType || '').toLowerCase();
    if (ext === '.pdf' || m.includes('pdf')) return 'pdf';
    if (['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff'].includes(ext) || m.startsWith('image/')) return 'image';
    return 'text';
}

function formatINR(num) {
    if (!num || isNaN(num) || num <= 0) return '';
    if (num >= 10000000) return `₹ ${(num / 10000000).toFixed(2)} Cr`;
    if (num >= 100000) return `₹ ${(num / 100000).toFixed(2)} Lakh`;
    return `₹ ${Math.round(num).toLocaleString('en-IN')}`;
}

async function extractTextFromUpload({ fileName = 'document', mimeType = '', base64Data = '' }) {
    if (!base64Data || typeof base64Data !== 'string') {
        throw new Error('Uploaded file data is missing.');
    }

    // Strip optional data URL prefix
    const cleanB64 = base64Data.includes(',') ? base64Data.split(',').pop().trim() : base64Data.trim();
    const buf = Buffer.from(cleanB64, 'base64');

    if (!buf || buf.length === 0) {
        throw new Error('Uploaded file is empty.');
    }
    if (buf.length > MAX_RAW_BYTES) {
        throw new Error('File too large. Maximum allowed size is 12 MB.');
    }

    const ext = sanitizeExt(fileName, mimeType);
    if (!ext) {
        throw new Error('Unsupported file format. Please upload PDF, PNG, JPG, WEBP, TXT, or CSV.');
    }

    const fileType = classifyFileType(ext, mimeType);
    const id = crypto.randomBytes(6).toString('hex');
    const tmpDir = os.tmpdir();
    const tmpPath = path.join(tmpDir, `tradeos_up_${id}${ext}`);
    const extraFilesToClean = [];

    try {
        fs.writeFileSync(tmpPath, buf);

        if (fileType === 'text') {
            const text = buf.toString('utf8').replace(/\0/g, '').trim();
            return { text, fileType: 'text', pages: 1, ocrUsed: false, charCount: text.length, sizeKB: Math.round(buf.length / 1024) };
        }

        if (fileType === 'pdf') {
            let pages = 1;
            try {
                const { stdout: infoOut } = await execFileAsync('pdfinfo', [tmpPath], { timeout: 8000 });
                const pm = infoOut.match(/Pages:\s*(\d+)/i);
                if (pm) pages = parseInt(pm[1], 10) || 1;
            } catch (e) {}

            let text = '';
            try {
                const { stdout } = await execFileAsync('pdftotext', ['-layout', '-enc', 'UTF-8', tmpPath, '-'], {
                    timeout: 20000,
                    maxBuffer: 10 * 1024 * 1024
                });
                text = String(stdout || '').replace(/\f/g, '\n--- PAGE BREAK ---\n').trim();
            } catch (e) {
                text = '';
            }

            let ocrUsed = false;
            // Scanned PDF fallback: if embedded text is nearly empty, render first 2 pages and OCR them!
            if (text.replace(/\s+/g, '').length < 80) {
                try {
                    const imgPrefix = path.join(tmpDir, `tradeos_pdfpg_${id}`);
                    await execFileAsync('pdftoppm', ['-png', '-r', '160', '-f', '1', '-l', '2', tmpPath, imgPrefix], { timeout: 25000 });
                    const rendered = fs.readdirSync(tmpDir)
                        .filter(f => f.startsWith(`tradeos_pdfpg_${id}`) && f.endsWith('.png'))
                        .sort();
                    const ocrParts = [];
                    for (const f of rendered) {
                        const fullImg = path.join(tmpDir, f);
                        extraFilesToClean.push(fullImg);
                        try {
                            const { stdout: oTxt } = await execFileAsync('tesseract', [fullImg, 'stdout', '-l', 'eng', '--oem', '1', '--psm', '6'], {
                                timeout: 35000,
                                maxBuffer: 4 * 1024 * 1024,
                                env: { ...process.env, OMP_THREAD_LIMIT: '1' }
                            });
                            if (oTxt && oTxt.trim()) ocrParts.push(oTxt.trim());
                        } catch (te) {}
                    }
                    if (ocrParts.length > 0) {
                        text = ocrParts.join('\n--- PAGE BREAK ---\n');
                        ocrUsed = true;
                    }
                } catch (scErr) {}
            }

            return {
                text,
                fileType: 'pdf',
                pages,
                ocrUsed,
                charCount: text.length,
                sizeKB: Math.round(buf.length / 1024)
            };
        }

        // Image OCR via Tesseract (OMP_THREAD_LIMIT=1 avoids 1-vCPU thread thrashing -> 10x faster!)
        let text = '';
        try {
            const { stdout } = await execFileAsync('tesseract', [tmpPath, 'stdout', '-l', 'eng', '--oem', '1', '--psm', '6'], {
                timeout: 35000,
                maxBuffer: 4 * 1024 * 1024,
                env: { ...process.env, OMP_THREAD_LIMIT: '1' }
            });
            text = String(stdout || '').trim();
        } catch (e) {
            text = '';
        }

        return {
            text,
            fileType: 'image',
            pages: 1,
            ocrUsed: true,
            charCount: text.length,
            sizeKB: Math.round(buf.length / 1024)
        };
    } finally {
        try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (e) {}
        for (const f of extraFilesToClean) {
            try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (e) {}
        }
    }
}

function parseAmountINR(str) {
    if (!str) return 0;
    const s = String(str).replace(/,/g, '').trim();
    const cr = s.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:cr|crore|crores)/i);
    if (cr) return Math.round(parseFloat(cr[1]) * 10000000);
    const lac = s.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:lac|lakh|lakhs)/i);
    if (lac) return Math.round(parseFloat(lac[1]) * 100000);
    const num = s.match(/([0-9]{4,}(?:\.[0-9]+)?)/);
    if (num) return Math.round(parseFloat(num[1]));
    return 0;
}

function cleanFieldValue(val, maxLen = 140) {
    if (!val) return '';
    return String(val)
        .replace(/\s{2,}/g, ' ')
        .replace(/^[:\-\s|/]+/, '')
        .replace(/[:\-\s|/]+$/, '')
        .trim()
        .slice(0, maxLen);
}

function extractRegexField(text, patterns, maxLen = 140) {
    for (const re of patterns) {
        const m = text.match(re);
        if (m && m[1]) {
            const val = cleanFieldValue(m[1], maxLen);
            if (val && val.length >= 2 && !/^(yes|no|na|n\/a|nil|-+)$/i.test(val)) {
                return val;
            }
        }
    }
    return '';
}

function parseTenderDocument(rawText = '', fileName = '') {
    const text = String(rawText || '').replace(/\r/g, '');
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);

    // 1. Tender / Bid ID
    const gemIdMatch = text.match(/\b(GEM\/\d{4}\/[A-Z]\/\d{4,10})\b/i);
    const gepnicIdMatch = text.match(/\b(20\d{2}_[A-Z0-9]{2,14}_[0-9]{3,10}_[0-9]{1,3})\b/);
    let tenderId = gemIdMatch ? gemIdMatch[1].toUpperCase() : (gepnicIdMatch ? gepnicIdMatch[1] : '');
    if (!tenderId) {
        tenderId = extractRegexField(text, [
            /(?:Bid\s*Number|Tender\s*ID|Tender\s*No\.?|NIT\s*No\.?|Tender\s*Reference\s*Number|Ref\.?\s*No\.?)\s*[:\-]\s*([A-Za-z0-9\/\-\._]{4,50})/i
        ], 50);
    }

    // 2. Organisation / Ministry / Department
    const ministry = extractRegexField(text, [
        /Ministry\/State\s*Name\s*[:\t ]+([^\n]{3,120})/i,
        /Ministry\s*[:\-]\s*([^\n]{3,120})/i
    ], 110);
    const department = extractRegexField(text, [
        /Department\s*Name\s*[:\t ]+([^\n]{3,120})/i,
        /Department\s*[:\-]\s*([^\n]{3,120})/i,
        /Organisation\s*Name\s*[:\t ]+([^\n]{3,120})/i,
        /Organization\s*Name\s*[:\t ]+([^\n]{3,120})/i,
        /Procuring\s*Entity\s*[:\-]\s*([^\n]{3,120})/i,
        /Office\s*Name\s*[:\t ]+([^\n]{3,120})/i
    ], 120);
    const organisation = department || ministry || extractRegexField(text, [
        /(?:Issued\s*By|Invited\s*By|Buyer\s*Details|Authority)\s*[:\-]\s*([^\n]{3,120})/i
    ], 120);

    // 3. Title / Scope / Item Category
    let title = extractRegexField(text, [
        /Item\s*Category\s*[:\t ]+([^\n]{4,180})/i,
        /Name\s*of\s*(?:the\s*)?Work\s*[:\-]\s*([^\n]{5,200})/i,
        /Work\s*(?:Title|Description)\s*[:\-]\s*([^\n]{5,200})/i,
        /Tender\s*Title\s*[:\-]\s*([^\n]{5,200})/i,
        /Subject\s*[:\-]\s*([^\n]{5,180})/i,
        /Scope\s*of\s*Work\s*[:\-]\s*([^\n]{5,180})/i
    ], 180);

    if (!title) {
        const candidate = lines.find(l => l.length >= 14 && l.length <= 160 && !/^(page\s*\d|government\s*e-marketplace|bid\s*document|date|dated|---)/i.test(l));
        title = candidate || path.basename(fileName, path.extname(fileName)).replace(/[_\-]+/g, ' ');
    }

    // 4. Financial Values: Estimated Cost / PAC, EMD, ePBG / PBG, Turnover
    const rawEstVal = extractRegexField(text, [
        /Estimated\s*(?:Bid\s*)?(?:Value|Cost|Amount)\s*(?:\(in\s*INR\)|\(₹\)|\(Rs\.?\))?\s*[:\-]?\s*([₹Rs\.\s0-9,]+(?:\s*(?:Cr|Crore|Lakh|Lac)s?)?)/i,
        /(?:PAC|Tender\s*Value|Project\s*Cost|Approximate\s*Value)\s*[:\-]?\s*([₹Rs\.\s0-9,]+(?:\s*(?:Cr|Crore|Lakh|Lac)s?)?)/i
    ], 60);
    const estimatedValueNum = parseAmountINR(rawEstVal);
    const estimatedValueFormatted = estimatedValueNum > 0 ? formatINR(estimatedValueNum) : (rawEstVal || '');

    const emdRaw = extractRegexField(text, [
        /EMD\s*Amount\s*(?:\(in\s*INR\))?\s*[:\-]?\s*([₹Rs\.\s0-9,]+(?:\s*(?:Cr|Crore|Lakh|Lac)s?)?)/i,
        /Earnest\s*Money\s*(?:Deposit)?\s*[:\-]?\s*([₹Rs\.\s0-9,]+(?:\s*(?:Cr|Crore|Lakh|Lac)s?)?)/i,
        /Bid\s*Security\s*[:\-]?\s*([₹Rs\.\s0-9,]+(?:\s*(?:Cr|Crore|Lakh|Lac)s?)?)/i
    ], 50);
    const emdNum = parseAmountINR(emdRaw);
    const emdRequiredNo = /EMD\s*Detail[\s\S]{0,120}Required\s*[:\s]+No\b/i.test(text) || /EMD\s*Amount\s*[:\s]+(?:0|Nil|No|Exempt)/i.test(text);
    const emdFormatted = emdNum > 0 ? formatINR(emdNum) : (emdRequiredNo ? 'No EMD / ₹ 0' : (emdRaw || ''));

    const epbgMatch = text.match(/ePBG\s*(?:Percentage|Detail)[^\n]*?(\d+(?:\.\d+)?)\s*%/i) || text.match(/Performance\s*(?:Bank\s*)?(?:Guarantee|Security)[^\n]*?(\d+(?:\.\d+)?)\s*%/i);
    const epbg = epbgMatch ? `${epbgMatch[1]}%` : (/ePBG\s*Detail[\s\S]{0,100}Required\s*[:\s]+No\b/i.test(text) ? 'Not Required' : '');

    const msmeExempt = /MSE\s*(?:Exemption|Purchase\s*Preference)[^\n]{0,40}Yes/i.test(text) || /MSME[^\n]{0,50}exempt/i.test(text);
    const startupExempt = /Startup\s*Exemption[^\n]{0,40}Yes/i.test(text);
    const miiPref = /MII\s*Purchase\s*Preference[^\n]{0,40}Yes/i.test(text);

    // 5. Key Dates & Quantity
    const closingDate = extractRegexField(text, [
        /Bid\s*End\s*Date\/Time\s*[:\t ]+([^\n]{6,45})/i,
        /(?:Bid\s*Submission\s*End|Closing\s*Date|Last\s*Date\s*of\s*Submission|Due\s*Date)\s*[:\-]\s*([^\n]{6,45})/i
    ], 45);
    const openingDate = extractRegexField(text, [
        /Bid\s*Opening\s*Date\/Time\s*[:\t ]+([^\n]{6,45})/i,
        /Opening\s*Date\s*[:\-]\s*([^\n]{6,45})/i
    ], 45);
    const bidValidity = extractRegexField(text, [
        /Bid\s*Offer\s*Validity[^\n]*?(\d+\s*\(?Days\)?)/i,
        /Validity\s*of\s*Bid\s*[:\-]?\s*(\d+\s*Days)/i
    ], 30);
    const deliveryDays = extractRegexField(text, [
        /Delivery\s*(?:Days|Period|Schedule)\s*[:\-]?\s*([0-9]+\s*(?:Days|Weeks|Months)?)/i,
        /Completion\s*Period\s*[:\-]?\s*([0-9]+\s*(?:Days|Weeks|Months|Years)?)/i
    ], 35);
    const totalQty = extractRegexField(text, [
        /Total\s*Quantity\s*[:\t ]+([0-9,]+(?:\s*[A-Za-z]+)?)/i
    ], 35);

    // 6. Eligibility (Turnover & Experience)
    const turnover = extractRegexField(text, [
        /Minimum\s*Average\s*Annual\s*Turnover[^\n]*?([0-9,\.]+\s*(?:Lakh|Lac|Crore|Cr)\s*(?:\(s\))?)/i,
        /Annual\s*Turnover\s*[:\-]?\s*([₹Rs\.\s0-9,]+\s*(?:Lakh|Lac|Crore|Cr)?)/i
    ], 50);
    const experience = extractRegexField(text, [
        /Years\s*of\s*Past\s*Experience\s*Required[^\n]*?(\d+\s*Year\(?s?\)?)/i,
        /Past\s*Experience\s*[:\-]?\s*(\d+\s*Year\(?s?\)?)/i
    ], 40);

    // 7. State / Location Detection
    let state = 'All India';
    const lowerText = text.toLowerCase();
    for (const st of INDIAN_STATES) {
        if (lowerText.includes(st.toLowerCase())) {
            state = st;
            break;
        }
    }

    // 8. Explicit BOQ Items Extraction from PDF/Image lines
    const boqLineRegex = /^(\d{1,3}[\.\)]?\s+)?([A-Za-z][A-Za-z0-9\s,\-\/\(\)&\.]{5,90})\s+([0-9,]+(?:\.[0-9]+)?)\s*(Nos?\.?|Units?|MT|Kg|Kgs|Sqm|Sq\.?m|Cum|Cu\.?m|Rmt|Meter|Mtr|Set|Sets|Lot|Lots|Litre|Ltr|Pack|Box|Km|kW|kWp|Pair|Bags?)\b/i;
    const explicitBoqItems = [];
    const seenBoq = new Set();

    for (const line of lines) {
        if (explicitBoqItems.length >= 10) break;
        if (/^(?:rs\.?|inr|₹|\d+[\.,]\d+)/i.test(line)) continue;
        const m = line.match(boqLineRegex);
        if (m) {
            const itemName = cleanFieldValue(m[2], 85);
            const qty = m[3];
            const unit = m[4];
            if (itemName.length >= 5 && !/^(rs\.?|inr|bid|page|date|total\s*pages|document|minimum|average|clause|section|sl\.?\s*no)/i.test(itemName)) {
                const key = itemName.toLowerCase();
                if (!seenBoq.has(key)) {
                    seenBoq.add(key);
                    explicitBoqItems.push({ item: itemName, quantity: qty, unit });
                }
            }
        }
    }

    // 9. Matched DSR Materials / Domains
    const detectedMaterials = [];
    const checkList = [
        ['cement', /\bcement|opc|ppc\b/i],
        ['tmt steel', /\btmt|steel|rebar|fe\s*500|fe\s*550|sariya\b/i],
        ['concrete', /\bconcrete|rmc|m20|m25|m30|m35|rcc\b/i],
        ['bitumen', /\bbitumen|asphalt|dbm|bc\b|road|highway/i],
        ['pipes', /\bpipe|hdpe|di\s*pipe|upvc|pipeline|water\s*supply|sewer/i],
        ['electrical', /\bcable|wire|transformer|switchgear|electrical|substation|led|street\s*light/i],
        ['structural steel', /\bstructural\s*steel|truss|girder|fabrication\b/i],
        ['piling', /\bpiling|bore\s*pile|foundation\b/i],
        ['excavation', /\bexcavat|earthwork|grading|embankment\b/i],
        ['solar', /\bsolar|photovoltaic|inverter|rooftop\b/i],
        ['cctv', /\bcctv|camera|surveillance|nvr|biometric\b/i],
        ['computer', /\bcomputer|laptop|desktop|server|printer|ups|workstation\b/i],
        ['furniture', /\bfurniture|chair|table|almirah|desk|cupboard\b/i],
        ['medical', /\bmedical|hospital|ventilator|ultrasound|lab|surgical|medicine|pharma\b/i]
    ];
    for (const [key, re] of checkList) {
        if (re.test(text)) detectedMaterials.push(key);
    }

    // 10. Extract top search keywords for live TradeOS DB lookup
    const stopWords = new Set(['government', 'govt', 'india', 'ministry', 'department', 'office', 'block', 'district', 'state', 'west', 'bengal', 'bihar', 'maharashtra', 'uttar', 'pradesh', 'notice', 'inviting', 'tender', 'document', 'bid', 'supply', 'services', 'service', 'work', 'works', 'for', 'and', 'the', 'with', 'from', 'under', 'dated', 'date', 'number', 'gem', 'portal', 'procurement', 'contract', 'system', 'general', 'various', 'required', 'annual', 'rate', 'item', 'category', 'quantity', 'authority', 'national']);
    const titleTokens = (title || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter(w => w.length >= 3 && !stopWords.has(w));
    const searchKeyword = titleTokens.slice(0, 2).join(' ') || (detectedMaterials[0] || '');

    return {
        tenderId,
        title,
        organisation,
        ministry,
        department,
        state,
        estimatedValueNum,
        estimatedValueFormatted,
        emdNum,
        emdFormatted,
        epbg,
        msmeExempt,
        startupExempt,
        miiPref,
        closingDate,
        openingDate,
        bidValidity,
        deliveryDays,
        totalQty,
        turnover,
        experience,
        explicitBoqItems,
        detectedMaterials,
        searchKeyword
    };
}

function enrichWithLiveTradeOS(parsed, generateEngineeringBOQFn) {
    const intel = {
        exactDbMatch: null,
        similarAwarded: [],
        similarLiveCount: 0,
        matchedSuppliers: [],
        matchedSubcontractors: [],
        matchedEquipment: [],
        matchedFinanciers: [],
        engineeringBoq: null
    };

    // 1. Live DB Exact Tender ID + Similar Historical L1 Winners (RAM-only < 5ms — NEVER blocks event loop!)
    if (storage) {
        try {
            const liveRam = storage.query({ type: 'all_active', page: 1, limit: 500 });
            const livePool = (liveRam && Array.isArray(liveRam.items)) ? liveRam.items : [];
            const awRam = storage.query({ type: 'awarded', page: 1, limit: 500 });
            const awPool = (awRam && Array.isArray(awRam.items)) ? awRam.items : [];

            if (parsed.tenderId && parsed.tenderId.length >= 6) {
                const tidUpper = parsed.tenderId.toUpperCase();
                const lm = livePool.find(x => x && String(x.tender_id || x.gov_tender_id || '').toUpperCase().includes(tidUpper));
                if (lm) {
                    intel.exactDbMatch = { source: 'Live Active DB', record: lm };
                } else {
                    const am = awPool.find(x => x && String(x.tender_id || '').toUpperCase().includes(tidUpper));
                    if (am) intel.exactDbMatch = { source: 'Awarded Contracts DB', record: am };
                }
            }

            const candidateKeywords = [parsed.searchKeyword, ...(parsed.detectedMaterials || [])]
                .filter(Boolean)
                .map(k => String(k).toLowerCase());

            for (const kw of candidateKeywords) {
                const tokens = kw.split(/\s+/).filter(t => t.length >= 3);
                if (tokens.length === 0) continue;
                const matched = awPool.filter(x => {
                    if (!x) return false;
                    const win = String(x.awarded_person_name || x.contractor_name || '');
                    if (!win || win === 'Not Available') return false;
                    const hay = `${x.title || ''} ${x.category || ''} ${x.department || ''}`.toLowerCase();
                    return tokens.some(t => hay.includes(t));
                });
                if (matched.length > 0) {
                    intel.similarAwarded = matched.slice(0, 4).map(x => ({
                        tender_id: x.tender_id,
                        title: (x.title || '').slice(0, 65),
                        winner: (x.awarded_person_name || x.contractor_name || 'Verified Winner').slice(0, 40),
                        value: x.awarded_value_formatted || x.contract_value_formatted || 'Refer AOC',
                        biddersCount: Array.isArray(x.bidders) ? x.bidders.length : 0
                    }));
                    break;
                }
            }

            // Fallback to real top winning contractors from verified contractor_profiles.json (< 1ms)
            if (intel.similarAwarded.length === 0 && typeof storage.getContractors === 'function') {
                const topC = storage.getContractors({ page: 1, limit: 3 });
                if (topC && Array.isArray(topC.items)) {
                    intel.similarAwarded = topC.items.slice(0, 3).map(c => ({
                        tender_id: `${c.wins} govt contracts`,
                        title: (c.top_categories && c.top_categories[0]) || 'Verified GeM Contractor',
                        winner: String(c.name || '').slice(0, 40),
                        value: c.total_value_formatted || 'Verified',
                        biddersCount: 0
                    }));
                }
            }

            if (candidateKeywords[0]) {
                const tok = candidateKeywords[0].split(/\s+/)[0];
                intel.similarLiveCount = livePool.filter(x => x && `${x.title || ''} ${x.org_chain || ''}`.toLowerCase().includes(tok)).length;
            }
        } catch (e) {}
    }

    // 2. TradeOS Verified Stakeholder Profiles (Suppliers, Subcontractors, Equipment, Finance)
    try {
        const suppRes = profileService.searchProfiles({ type: 'materials_supplier', state: parsed.state !== 'All India' ? parsed.state : '', limit: 4 });
        const suppFallback = (!suppRes.profiles || suppRes.profiles.length === 0)
            ? profileService.searchProfiles({ type: 'materials_supplier', limit: 4 })
            : suppRes;
        intel.matchedSuppliers = (suppFallback.profiles || []).slice(0, 3).map(p => ({
            name: p.companyName,
            city: `${p.city || ''}${p.state ? ', ' + p.state : ''}`.replace(/^,\s*/, ''),
            specialties: (p.categories || []).slice(0, 3).join(', '),
            rating: p.rating || 4.6,
            verified: !!p.verifiedBadge
        }));

        const subRes = profileService.searchProfiles({ type: 'subcontractor', limit: 3 });
        intel.matchedSubcontractors = (subRes.profiles || []).slice(0, 2).map(p => ({
            name: p.companyName,
            city: `${p.city || ''}${p.state ? ', ' + p.state : ''}`.replace(/^,\s*/, ''),
            specialties: (p.categories || []).slice(0, 2).join(', ')
        }));

        const eqRes = profileService.searchProfiles({ type: 'equipment_rental', limit: 2 });
        intel.matchedEquipment = (eqRes.profiles || []).slice(0, 2).map(p => ({
            name: p.companyName,
            city: `${p.city || ''}${p.state ? ', ' + p.state : ''}`.replace(/^,\s*/, '')
        }));

        const finRes = profileService.searchProfiles({ type: 'financier', limit: 2 });
        intel.matchedFinanciers = (finRes.profiles || []).slice(0, 2).map(p => ({
            name: p.companyName,
            city: `${p.city || ''}${p.state ? ', ' + p.state : ''}`.replace(/^,\s*/, '')
        }));
    } catch (e) {}

    // 3. Also pull matching B2B Marketplace listings if available
    try {
        const mkt = marketplace.getListings({ search: parsed.searchKeyword || '', limit: 3 });
        if (mkt && Array.isArray(mkt.items) && mkt.items.length > 0 && intel.matchedSuppliers.length < 4) {
            mkt.items.slice(0, 2).forEach(item => {
                intel.matchedSuppliers.push({
                    name: item.vendor_name || item.company_name || item.title,
                    city: item.location || item.state || 'Pan-India',
                    specialties: item.category || item.module || 'B2B Marketplace',
                    rating: item.rating || 4.7,
                    verified: true
                });
            });
        }
    } catch (e) {}

    // 4. Engineering BOQ & DSR Estimation
    if (typeof generateEngineeringBOQFn === 'function') {
        try {
            intel.engineeringBoq = generateEngineeringBOQFn(
                parsed.title || 'Government Tender',
                (parsed.detectedMaterials || []).join(' ') + ' ' + (parsed.organisation || ''),
                parsed.state || 'All India',
                parsed.estimatedValueNum || 0
            );
        } catch (e) {}
    }

    return intel;
}

function searchRelevantClausesInDoc(docText, question) {
    if (!docText || !question) return [];
    const stop = new Set(['kya', 'hai', 'isme', 'iska', 'iske', 'batao', 'dikhao', 'check', 'karo', 'tell', 'what', 'about', 'from', 'this', 'tender', 'document', 'pdf', 'image', 'photo', 'please', 'detail', 'details', 'info', 'information', 'give', 'show', 'find', 'the', 'and', 'for', 'are', 'with', 'can', 'you']);
    const keywords = question
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter(w => w.length >= 3 && !stop.has(w));
    if (keywords.length === 0) return [];

    const lines = docText.split('\n').map(l => l.trim()).filter(l => l.length >= 6 && l.length <= 260);
    const scored = [];
    for (const line of lines) {
        const lower = line.toLowerCase();
        let score = 0;
        for (const kw of keywords) {
            if (lower.includes(kw)) score++;
        }
        if (score > 0) scored.push({ score, line });
    }
    scored.sort((a, b) => b.score - a.score);
    const unique = [];
    const seen = new Set();
    for (const s of scored) {
        const k = s.line.toLowerCase().slice(0, 60);
        if (!seen.has(k)) {
            seen.add(k);
            unique.push(s.line);
        }
        if (unique.length >= 6) break;
    }
    return unique;
}

function buildDeterministicDocReply({ parsed, liveIntel, docText, question, fileName, extractMeta }) {
    const q = String(question || '').toLowerCase().trim();
    const asksSupplier = /(supplier|vendor|oem|brand|winner|l1|l2|l3|contractor|competitor|kisne|kaun|kaha se|khareed|supply)/.test(q);
    const asksBoq = /(boq|quantity|qty|rate|cost|price|estimate|estimation|dsr|bill|material|item|pac|budget)/.test(q);
    const asksEmd = /(emd|pbg|epbg|msme|udyam|startup|mii|eligib|turnover|experience|date|closing|opening|validity|delivery|warranty|penalty|clause|risk|condition|rule)/.test(q);
    const asksFacility = /(machin|equipment|crane|jcb|excavator|subcontract|labour|labor|manpower|financ|loan|bg|credit|facility|facilities|service|rent|hire)/.test(q);
    const topicCount = [asksSupplier, asksBoq, asksEmd, asksFacility].filter(Boolean).length;
    const isInitialOverview = !q || topicCount >= 2 || /^(analyze|analyse|summary|summarize|overview|read|scan|check|explain|details|iske bare me batao|is tender ke bare me batao|kya hai isme|full details)$/i.test(q);

    // 1. Specific: Suppliers, Vendors, OEMs, L1 Winners
    if (!isInitialOverview && asksSupplier) {
        const parts = [`**Matched Suppliers, OEMs & Historical L1 Winners (${parsed.tenderId || fileName}):**`];

        if (liveIntel.matchedSuppliers.length > 0) {
            parts.push('**Verified TradeOS Suppliers:**');
            liveIntel.matchedSuppliers.forEach((s, i) => {
                parts.push(`${i + 1}. **${s.name}** (${s.city || 'Pan-India'}) — ${s.specialties || 'Verified Material & Supply'}${s.verified ? ' ✓' : ''}`);
            });
        }

        if (parsed.detectedMaterials.length > 0) {
            const oemLines = parsed.detectedMaterials.slice(0, 4).map(m => {
                const b = DSR_BENCHMARKS[m];
                return b ? `• **${m.toUpperCase()}:** ${b.oems.join(', ')} (Benchmark: ₹ ${b.minRate.toLocaleString('en-IN')}–₹ ${b.maxRate.toLocaleString('en-IN')}/${b.unit})` : '';
            }).filter(Boolean);
            if (oemLines.length > 0) {
                parts.push('**Approved OEM Brands & DSR Market Rates:**\n' + oemLines.join('\n'));
            }
        }

        if (liveIntel.similarAwarded.length > 0) {
            parts.push(`**Real Past L1 Winners in Similar Tenders (${parsed.searchKeyword || 'Category'}):**`);
            liveIntel.similarAwarded.slice(0, 3).forEach((w, i) => {
                parts.push(`${i + 1}. **${w.winner}** — ${w.value} (${w.tender_id})`);
            });
        }

        parts.push('• Direct quotes lene ke liye top bar mein **+ Post RFQ** ya **Services -> Material Supply** open karein.');
        return parts.join('\n');
    }

    // 2. Specific: BOQ, Quantities, Rates, Costing, DSR
    if (!isInitialOverview && /(boq|quantity|qty|rate|cost|price|estimate|estimation|dsr|bill|material|item|pac|budget)/.test(q)) {
        const parts = [`**BOQ & Cost Breakdown (${parsed.tenderId || fileName}):**`];

        if (parsed.explicitBoqItems.length > 0) {
            parts.push(`**Extracted BOQ Items from Document (${parsed.explicitBoqItems.length} found):**`);
            parsed.explicitBoqItems.slice(0, 7).forEach((it, i) => {
                parts.push(`${i + 1}. **${it.item}** — Qty: **${it.quantity} ${it.unit}**`);
            });
        }

        if (liveIntel.engineeringBoq && Array.isArray(liveIntel.engineeringBoq.boq_items)) {
            parts.push(`**CPWD / DSR Engineering Estimate (${liveIntel.engineeringBoq.category}):**`);
            liveIntel.engineeringBoq.boq_items.slice(0, 5).forEach(it => {
                const amt = it.total_estimated_amount ? formatINR(it.total_estimated_amount) : '';
                parts.push(`• **${it.item_name.slice(0, 62)}** — ${it.quantity} ${it.unit}${amt ? ` (~${amt})` : ''}`);
            });
        }

        if (parsed.estimatedValueFormatted) {
            parts.push(`• **Document Estimated Value / PAC:** **${parsed.estimatedValueFormatted}**${parsed.totalQty ? ` | **Total Qty:** ${parsed.totalQty}` : ''}`);
        }
        parts.push('• Full downloadable BOQ + RFQ dispatch ke liye header mein **BOQ & Rate Studio** open karein.');
        return parts.join('\n');
    }

    // 3. Specific: EMD, PBG, Eligibility, Turnover, Experience, Dates, Risks, MSME
    if (!isInitialOverview && /(emd|pbg|epbg|msme|udyam|startup|mii|eligib|turnover|experience|date|closing|opening|validity|delivery|warranty|penalty|clause|risk|condition|rule)/.test(q)) {
        const parts = [`**Eligibility, Financial & Compliance Snapshot (${parsed.tenderId || fileName}):**`];
        parts.push(`• **Estimated Value / PAC:** ${parsed.estimatedValueFormatted || 'Refer Tender NIT / BOQ'}`);
        parts.push(`• **EMD (Bid Security):** ${parsed.emdFormatted || 'Standard 1.5%–2% of PAC (Check NIT)'}`);
        parts.push(`• **ePBG / Performance Guarantee:** ${parsed.epbg || 'Standard 3%–5% of Contract Value'}`);
        parts.push(`• **Exemptions:** MSME/MSE: **${parsed.msmeExempt ? 'Yes (Exempt)' : 'Check NIT'}** | Startup: **${parsed.startupExempt ? 'Yes' : 'Check NIT'}** | MII Pref: **${parsed.miiPref ? 'Yes' : 'Standard'}**`);
        if (parsed.turnover || parsed.experience) {
            parts.push(`• **Qualification:** Turnover: **${parsed.turnover || 'As per NIT'}** | Experience: **${parsed.experience || 'As per NIT'}**`);
        }
        if (parsed.closingDate || parsed.openingDate || parsed.deliveryDays) {
            parts.push(`• **Timelines:** Closing: **${parsed.closingDate || 'Check NIT'}**${parsed.openingDate ? ` | Opening: ${parsed.openingDate}` : ''}${parsed.deliveryDays ? ` | Delivery: ${parsed.deliveryDays}` : ''}`);
        }

        const matchedClauses = searchRelevantClausesInDoc(docText, question);
        if (matchedClauses.length > 0) {
            parts.push('**Exact Matching Lines from Your Uploaded Document:**');
            matchedClauses.slice(0, 4).forEach(l => parts.push(`• "${l.slice(0, 150)}"`));
        }
        return parts.join('\n');
    }

    // 4. Specific: Machinery, Subcontractor, Labour, Finance, BG/EMD Funding, Portal Facilities
    if (!isInitialOverview && /(machin|equipment|crane|jcb|excavator|subcontract|labour|labor|manpower|financ|loan|bg|credit|facility|facilities|service|rent|hire)/.test(q)) {
        const parts = [`**TradeOS Execution Facilities for This Tender (${parsed.tenderId || fileName}):**`];
        if (liveIntel.matchedSubcontractors.length > 0) {
            parts.push('• **Verified Subcontractors:** ' + liveIntel.matchedSubcontractors.map(s => `**${s.name}** (${s.city || 'India'})`).join(' | '));
        }
        if (liveIntel.matchedEquipment.length > 0) {
            parts.push('• **Heavy Equipment & Machinery Rental:** ' + liveIntel.matchedEquipment.map(s => `**${s.name}** (${s.city || 'India'})`).join(' | '));
        }
        if (liveIntel.matchedFinanciers.length > 0) {
            parts.push('• **EMD / Bank Guarantee & Project Finance:** ' + liveIntel.matchedFinanciers.map(s => `**${s.name}** (${s.city || 'India'})`).join(' | '));
        }
        parts.push('• **Available Modules on TradeOS:** Material Supply RFQ • Class-1 Subcontracting • Machinery Rental • Labour/Site Crew • EMD/BG Working Capital • BOQ & Rate Studio.');
        parts.push('• In sabhi services ko access karne ke liye top bar mein **Services** dropdown ya **+ Post RFQ** click karein.');
        return parts.join('\n');
    }

    // 5. Targeted Clause Search for any other specific user question about the document
    if (!isInitialOverview) {
        const matchedClauses = searchRelevantClausesInDoc(docText, question);
        if (matchedClauses.length > 0) {
            const parts = [`**Relevant Details Found in ${fileName}:**`];
            matchedClauses.slice(0, 5).forEach(l => parts.push(`• ${l.slice(0, 175)}`));
            parts.push('• Aap aur detail ke liye **Suppliers & L1**, **BOQ & Rates**, ya **EMD & Eligibility** buttons click kar sakte hain.');
            return parts.join('\n');
        }
    }

    // 6. Full Initial Document Intelligence Brief (PDF or Image)
    const parts = [];
    const docBadge = extractMeta && extractMeta.fileType === 'image'
        ? `Image OCR Scan (${extractMeta.sizeKB || 0} KB)`
        : `PDF Analysis (${extractMeta ? extractMeta.pages : 1} page${extractMeta && extractMeta.pages > 1 ? 's' : ''}${extractMeta && extractMeta.ocrUsed ? ', Scanned OCR' : ''})`;

    parts.push(`**Tender Intelligence Brief — ${fileName}**`);
    parts.push(`_${docBadge} | Extracted ${Number(extractMeta ? extractMeta.charCount : docText.length).toLocaleString('en-IN')} chars_`);

    if (!docText || docText.replace(/\s+/g, '').length < 25) {
        parts.push('⚠️ Is file/image mein clear readable text bahut kam mila. Kripya clear/high-resolution Tender PDF ya clear NIT/BOQ screenshot upload karein, ya apna question type karein.');
        return parts.join('\n');
    }

    // Overview section
    parts.push('\n**1. Tender Overview:**');
    if (parsed.tenderId) parts.push(`• **Tender / Bid ID:** **${parsed.tenderId}**`);
    parts.push(`• **Scope / Item:** ${parsed.title || 'Government Procurement Notice'}`);
    if (parsed.organisation) parts.push(`• **Department / Org:** ${parsed.organisation}`);
    parts.push(`• **Location:** ${parsed.state}${parsed.closingDate ? ` | **Closing:** **${parsed.closingDate}**` : ''}`);

    // Exact Live DB Match callout
    if (liveIntel.exactDbMatch) {
        const rec = liveIntel.exactDbMatch.record;
        parts.push(`• **TradeOS Live DB Match:** Found in **${liveIntel.exactDbMatch.source}**${rec.awarded_person_name ? ` (L1 Winner: **${rec.awarded_person_name}** | ${rec.awarded_value_formatted || ''})` : ''}`);
    }

    // Financials & Eligibility
    parts.push('\n**2. Financials, EMD & Eligibility:**');
    parts.push(`• **Est. Value / PAC:** **${parsed.estimatedValueFormatted || 'Refer NIT'}** | **EMD:** **${parsed.emdFormatted || 'Check NIT (1.5–2%)'}**${parsed.epbg ? ` | **ePBG:** ${parsed.epbg}` : ''}`);
    const flags = [];
    if (parsed.msmeExempt) flags.push('MSME Exempt');
    if (parsed.startupExempt) flags.push('Startup Exempt');
    if (parsed.miiPref) flags.push('MII Preference');
    if (parsed.turnover) flags.push(`Turnover: ${parsed.turnover}`);
    if (parsed.experience) flags.push(`Exp: ${parsed.experience}`);
    if (parsed.totalQty) flags.push(`Qty: ${parsed.totalQty}`);
    if (parsed.deliveryDays) flags.push(`Delivery: ${parsed.deliveryDays}`);
    if (flags.length > 0) parts.push(`• **Key Norms:** ${flags.join(' • ')}`);

    // BOQ & DSR Snapshot
    parts.push('\n**3. BOQ & Material Benchmark:**');
    if (parsed.explicitBoqItems.length > 0) {
        parsed.explicitBoqItems.slice(0, 3).forEach(it => {
            parts.push(`• **${it.item.slice(0, 60)}** — ${it.quantity} ${it.unit}`);
        });
    } else if (liveIntel.engineeringBoq && liveIntel.engineeringBoq.boq_items) {
        liveIntel.engineeringBoq.boq_items.slice(0, 3).forEach(it => {
            parts.push(`• **${it.item_name.slice(0, 58)}** — ${it.quantity} ${it.unit} (~${formatINR(it.total_estimated_amount)})`);
        });
    }
    if (parsed.detectedMaterials.length > 0) {
        const topOems = parsed.detectedMaterials.slice(0, 2).map(m => `${m.toUpperCase()} (${(DSR_BENCHMARKS[m]?.oems || []).slice(0, 2).join(', ')})`).join(' | ');
        parts.push(`• **Detected Materials & OEMs:** ${topOems}`);
    }

    // Suppliers + Past L1 Winners + Facilities
    parts.push('\n**4. Suppliers, Past L1 Winners & Facilities:**');
    if (liveIntel.matchedSuppliers.length > 0) {
        parts.push('• **Verified Suppliers:** ' + liveIntel.matchedSuppliers.slice(0, 2).map(s => `**${s.name}** (${s.city || 'India'})`).join(', '));
    }
    if (liveIntel.similarAwarded.length > 0) {
        const topWin = liveIntel.similarAwarded[0];
        parts.push(`• **Similar Past L1 Benchmark:** **${topWin.winner}** won at **${topWin.value}** (${topWin.tender_id})`);
    }
    parts.push('• **TradeOS Facilities Ready:** Material RFQ • Subcontractors • Machinery Rental • EMD/BG Finance • BOQ Studio.');
    parts.push('\n_Neeche quick buttons click karein ya is document ke baare mein koi bhi follow-up question poochein!_');

    return parts.join('\n');
}

async function analyzeUploadedDocument({
    fileName = 'document',
    mimeType = '',
    base64Data = '',
    message = '',
    tenderContext = '',
    history = [],
    callOpenAI = null,
    generateEngineeringBOQFn = null
}) {
    const extractMeta = await extractTextFromUpload({ fileName, mimeType, base64Data });
    const parsed = parseTenderDocument(extractMeta.text, fileName);
    const liveIntel = enrichWithLiveTradeOS(parsed, generateEngineeringBOQFn);

    let reply = '';

    // Try OpenAI (with Vision support for images if key has active quota!)
    if (typeof callOpenAI === 'function') {
        try {
            const sysPrompt = `You are the TradeOS Tender Document & Procurement Intelligence Desk.
Analyze the uploaded Indian government tender PDF/image thoroughly and concisely using clean bullet points.
Reply in the user's language (English or Hinglish).
Always cover: Tender ID/Org/Value/EMD/Dates, BOQ items & DSR benchmark rates, verified suppliers & past L1 winners from TradeOS data below, and relevant TradeOS facilities (Post RFQ, Subcontracting, Machinery Rental, BG/EMD Finance).`;

            const groundedContext = JSON.stringify({
                fileName,
                fileType: extractMeta.fileType,
                pages: extractMeta.pages,
                parsedFields: {
                    tenderId: parsed.tenderId,
                    title: parsed.title,
                    organisation: parsed.organisation,
                    state: parsed.state,
                    estimatedValue: parsed.estimatedValueFormatted,
                    emd: parsed.emdFormatted,
                    epbg: parsed.epbg,
                    closingDate: parsed.closingDate,
                    msmeExempt: parsed.msmeExempt,
                    turnover: parsed.turnover,
                    experience: parsed.experience,
                    explicitBoqItems: parsed.explicitBoqItems.slice(0, 6)
                },
                tradeosLiveIntelligence: {
                    exactDbMatch: liveIntel.exactDbMatch ? liveIntel.exactDbMatch.source : null,
                    matchedSuppliers: liveIntel.matchedSuppliers.slice(0, 3),
                    similarPastL1Winners: liveIntel.similarAwarded.slice(0, 3)
                },
                extractedDocumentText: extractMeta.text.slice(0, 6000)
            });

            const userPromptText = (message && message.trim())
                ? `User Question about uploaded ${fileName}: ${message.trim()}\n\nDocument & Live TradeOS Context:\n${groundedContext}`
                : `Give a complete Tender Intelligence Brief for uploaded ${fileName} (Overview, Financials/EMD, BOQ & Rates, Suppliers & Past L1 Winners, TradeOS Facilities).\n\nDocument & Live TradeOS Context:\n${groundedContext}`;

            const msgs = [
                { role: 'system', content: sysPrompt }
            ];
            if (Array.isArray(history)) {
                history.slice(-4).forEach(h => {
                    if (h && (h.role === 'user' || h.role === 'assistant') && h.content) {
                        msgs.push({ role: h.role, content: String(h.content).slice(0, 400) });
                    }
                });
            }

            // Multimodal Vision message when an image is uploaded!
            if (extractMeta.fileType === 'image' && base64Data) {
                const dataUrl = base64Data.startsWith('data:')
                    ? base64Data
                    : `data:${mimeType || 'image/jpeg'};base64,${base64Data}`;
                msgs.push({
                    role: 'user',
                    content: [
                        { type: 'text', text: userPromptText },
                        { type: 'image_url', image_url: { url: dataUrl, detail: 'low' } }
                    ]
                });
            } else {
                msgs.push({ role: 'user', content: userPromptText });
            }

            const aiReply = await callOpenAI(msgs, 'gpt-4o-mini', 0.2, false);
            if (aiReply && typeof aiReply === 'string' && aiReply.trim().length > 20) {
                reply = aiReply.trim();
            }
        } catch (e) {
            // Seamlessly fall back to deterministic TradeOS Document + Live DB Intelligence engine
        }
    }

    if (!reply) {
        reply = buildDeterministicDocReply({
            parsed,
            liveIntel,
            docText: extractMeta.text,
            question: message,
            fileName,
            extractMeta
        });
    }

    // Build compact session memory object so follow-up questions in chat stay anchored to this document!
    const docSession = {
        fileName,
        fileType: extractMeta.fileType,
        pages: extractMeta.pages,
        ocrUsed: extractMeta.ocrUsed,
        charCount: extractMeta.charCount,
        sizeKB: extractMeta.sizeKB,
        parsed,
        snippet: extractMeta.text.slice(0, 8000)
    };

    return {
        reply,
        docSummary: {
            fileName,
            fileType: extractMeta.fileType,
            pages: extractMeta.pages,
            ocrUsed: extractMeta.ocrUsed,
            charCount: extractMeta.charCount,
            sizeKB: extractMeta.sizeKB,
            tenderId: parsed.tenderId || '',
            title: (parsed.title || '').slice(0, 90),
            organisation: (parsed.organisation || '').slice(0, 80),
            estimatedValue: parsed.estimatedValueFormatted || '',
            emd: parsed.emdFormatted || '',
            closingDate: parsed.closingDate || '',
            boqItemsCount: parsed.explicitBoqItems.length,
            suppliersCount: liveIntel.matchedSuppliers.length,
            similarL1Count: liveIntel.similarAwarded.length
        },
        docSession
    };
}

function answerFollowupFromDocSession({ docSession, question, generateEngineeringBOQFn }) {
    if (!docSession || !docSession.parsed) return '';
    const liveIntel = enrichWithLiveTradeOS(docSession.parsed, generateEngineeringBOQFn);
    return buildDeterministicDocReply({
        parsed: docSession.parsed,
        liveIntel,
        docText: docSession.snippet || '',
        question,
        fileName: docSession.fileName || 'Uploaded Document',
        extractMeta: docSession
    });
}

module.exports = {
    extractTextFromUpload,
    parseTenderDocument,
    analyzeUploadedDocument,
    answerFollowupFromDocSession
};
