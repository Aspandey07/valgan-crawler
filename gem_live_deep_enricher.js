/**
 * TradeOS GeM Live Bid Document Deep PDF Enricher (gem_live_deep_enricher.js)
 *
 * Extracts 100% of officially published fields from each live GeM Bid Document PDF
 * (https://bidplus.gem.gov.in/showbidDocument/<id>) using a single sequential
 * Puppeteer session + native `pdftotext -layout` (zero CAPTCHA bypass, low CPU):
 *   - Estimated Bid Value (when publicly disclosed in Bid PDF)
 *   - EMD Amount, Advisory Bank, Beneficiary, EMD Exemption
 *   - ePBG Percentage (%) & Duration (Months)
 *   - Bid Opening Date/Time, Bid Offer Validity (Days), Contract Period / Delivery Days
 *   - Exact Ministry, Department, Organisation, Office Name, Buyer Email, HOD Email
 *   - Real Consignee Address, City, State & 6-Digit Pincode (replaces generic "National")
 *   - Min Bidder Turnover, OEM Turnover, Past Experience, MSE/Startup Relaxation,
 *     MII/MSE Purchase Preference, Evaluation Method, Type of Bid, Bid to RA,
 *     and Exact Seller Required Documents List
 *
 * Strictly polite & 1-vCPU safe:
 *   - Single sequential browser session, 1.3s-2.2s jitter between PDFs
 *   - Enriches up to 25 newest un-enriched live tenders per 3-min rotator shift
 *   - Immediately deletes every temporary /tmp PDF after parsing
 *   - Race-safe reload-before-write atomic flush into tenders_db_mass.json
 */

const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

let MASS_DB_PATH = path.join(__dirname, 'tradeos2', 'tradeos2', 'php_crawler_module', 'data', 'tenders_db_mass.json');
if (!fs.existsSync(path.dirname(MASS_DB_PATH))) {
    MASS_DB_PATH = path.join(__dirname, 'tradeos2', 'php_crawler_module', 'data', 'tenders_db_mass.json');
}
if (!fs.existsSync(path.dirname(MASS_DB_PATH))) {
    MASS_DB_PATH = path.join(__dirname, '..', 'tradeos2', 'php_crawler_module', 'data', 'tenders_db_mass.json');
}

const STATE_FILE = path.join(__dirname, 'data', 'gem_live_enricher_state.json');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (min, max) => sleep(min + Math.floor(Math.random() * (max - min)));

const INDIAN_STATE_PATTERNS = [
    ['andhra pradesh', 'Andhra Pradesh'], ['visakhapatnam', 'Andhra Pradesh'], ['vijayawada', 'Andhra Pradesh'], ['tirupati', 'Andhra Pradesh'], ['amaravati', 'Andhra Pradesh'],
    ['arunachal pradesh', 'Arunachal Pradesh'], ['itanagar', 'Arunachal Pradesh'],
    ['assam', 'Assam'], ['guwahati', 'Assam'], ['dibrugarh', 'Assam'], ['silchar', 'Assam'], ['tezpur', 'Assam'],
    ['bihar', 'Bihar'], ['patna', 'Bihar'], ['muzaffarpur', 'Bihar'], ['bhagalpur', 'Bihar'], ['gaya', 'Bihar'],
    ['chandigarh', 'Chandigarh'],
    ['chhattisgarh', 'Chhattisgarh'], ['raipur', 'Chhattisgarh'], ['bilaspur', 'Chhattisgarh'], ['bhilai', 'Chhattisgarh'],
    ['new delhi', 'Delhi'], ['delhi', 'Delhi'],
    ['goa', 'Goa'], ['panaji', 'Goa'], ['vasco', 'Goa'],
    ['gujarat', 'Gujarat'], ['ahmedabad', 'Gujarat'], ['vadodara', 'Gujarat'], ['surat', 'Gujarat'], ['rajkot', 'Gujarat'], ['gandhinagar', 'Gujarat'], ['jamnagar', 'Gujarat'],
    ['haryana', 'Haryana'], ['gurugram', 'Haryana'], ['gurgaon', 'Haryana'], ['faridabad', 'Haryana'], ['ambala', 'Haryana'], ['hisar', 'Haryana'], ['panchkula', 'Haryana'],
    ['himachal pradesh', 'Himachal Pradesh'], ['shimla', 'Himachal Pradesh'], ['dharamshala', 'Himachal Pradesh'], ['mandi', 'Himachal Pradesh'],
    ['jammu & kashmir', 'Jammu & Kashmir'], ['jammu and kashmir', 'Jammu & Kashmir'], ['jammu', 'Jammu & Kashmir'], ['srinagar', 'Jammu & Kashmir'], ['udhampur', 'Jammu & Kashmir'], ['leh', 'Jammu & Kashmir'],
    ['jharkhand', 'Jharkhand'], ['ranchi', 'Jharkhand'], ['jamshedpur', 'Jharkhand'], ['dhanbad', 'Jharkhand'], ['bokaro', 'Jharkhand'],
    ['karnataka', 'Karnataka'], ['bengaluru', 'Karnataka'], ['bangalore', 'Karnataka'], ['mysuru', 'Karnataka'], ['mysore', 'Karnataka'], ['mangalore', 'Karnataka'], ['hubli', 'Karnataka'], ['belagavi', 'Karnataka'],
    ['kerala', 'Kerala'], ['thiruvananthapuram', 'Kerala'], ['trivandrum', 'Kerala'], ['kochi', 'Kerala'], ['cochin', 'Kerala'], ['kozhikode', 'Kerala'],
    ['madhya pradesh', 'Madhya Pradesh'], ['bhopal', 'Madhya Pradesh'], ['indore', 'Madhya Pradesh'], ['jabalpur', 'Madhya Pradesh'], ['gwalior', 'Madhya Pradesh'], ['ujjain', 'Madhya Pradesh'],
    ['maharashtra', 'Maharashtra'], ['mumbai', 'Maharashtra'], ['pune', 'Maharashtra'], ['nagpur', 'Maharashtra'], ['nashik', 'Maharashtra'], ['thane', 'Maharashtra'], ['aurangabad', 'Maharashtra'], ['navi mumbai', 'Maharashtra'],
    ['manipur', 'Manipur'], ['imphal', 'Manipur'],
    ['meghalaya', 'Meghalaya'], ['shillong', 'Meghalaya'],
    ['mizoram', 'Mizoram'], ['aizawl', 'Mizoram'],
    ['nagaland', 'Nagaland'], ['kohima', 'Nagaland'], ['dimapur', 'Nagaland'],
    ['odisha', 'Odisha'], ['orissa', 'Odisha'], ['bhubaneswar', 'Odisha'], ['cuttack', 'Odisha'], ['rourkela', 'Odisha'],
    ['puducherry', 'Puducherry'], ['pondicherry', 'Puducherry'],
    ['punjab', 'Punjab'], ['ludhiana', 'Punjab'], ['amritsar', 'Punjab'], ['jalandhar', 'Punjab'], ['patiala', 'Punjab'], ['bathinda', 'Punjab'], ['pathankot', 'Punjab'], ['mohali', 'Punjab'],
    ['rajasthan', 'Rajasthan'], ['jaipur', 'Rajasthan'], ['jodhpur', 'Rajasthan'], ['udaipur', 'Rajasthan'], ['kota', 'Rajasthan'], ['bikaner', 'Rajasthan'], ['ajmer', 'Rajasthan'],
    ['sikkim', 'Sikkim'], ['gangtok', 'Sikkim'],
    ['tamil nadu', 'Tamil Nadu'], ['chennai', 'Tamil Nadu'], ['coimbatore', 'Tamil Nadu'], ['madurai', 'Tamil Nadu'], ['tiruchirappalli', 'Tamil Nadu'], ['trichy', 'Tamil Nadu'], ['salem', 'Tamil Nadu'],
    ['telangana', 'Telangana'], ['hyderabad', 'Telangana'], ['secunderabad', 'Telangana'], ['warangal', 'Telangana'],
    ['tripura', 'Tripura'], ['agartala', 'Tripura'],
    ['uttar pradesh', 'Uttar Pradesh'], ['lucknow', 'Uttar Pradesh'], ['kanpur', 'Uttar Pradesh'], ['varanasi', 'Uttar Pradesh'], ['prayagraj', 'Uttar Pradesh'], ['allahabad', 'Uttar Pradesh'], ['noida', 'Uttar Pradesh'], ['ghaziabad', 'Uttar Pradesh'], ['agra', 'Uttar Pradesh'], ['meerut', 'Uttar Pradesh'], ['gorakhpur', 'Uttar Pradesh'], ['bareilly', 'Uttar Pradesh'],
    ['uttarakhand', 'Uttarakhand'], ['dehradun', 'Uttarakhand'], ['haridwar', 'Uttarakhand'], ['roorkee', 'Uttarakhand'], ['haldwani', 'Uttarakhand'],
    ['west bengal', 'West Bengal'], ['kolkata', 'West Bengal'], ['howrah', 'West Bengal'], ['durgapur', 'West Bengal'], ['siliguri', 'West Bengal'], ['kharagpur', 'West Bengal'], ['asansol', 'West Bengal']
];

const PINCODE_PREFIX_STATE = {
    '11': 'Delhi', '12': 'Haryana', '13': 'Haryana', '14': 'Punjab', '15': 'Punjab', '16': 'Chandigarh',
    '17': 'Himachal Pradesh', '18': 'Jammu & Kashmir', '19': 'Jammu & Kashmir',
    '20': 'Uttar Pradesh', '21': 'Uttar Pradesh', '22': 'Uttar Pradesh', '23': 'Uttar Pradesh',
    '24': 'Uttarakhand', '25': 'Uttar Pradesh', '26': 'Uttarakhand', '27': 'Uttar Pradesh', '28': 'Uttar Pradesh',
    '30': 'Rajasthan', '31': 'Rajasthan', '32': 'Rajasthan', '33': 'Rajasthan', '34': 'Rajasthan',
    '36': 'Gujarat', '37': 'Gujarat', '38': 'Gujarat', '39': 'Gujarat',
    '40': 'Maharashtra', '41': 'Maharashtra', '42': 'Maharashtra', '43': 'Maharashtra', '44': 'Maharashtra',
    '45': 'Madhya Pradesh', '46': 'Madhya Pradesh', '47': 'Madhya Pradesh', '48': 'Madhya Pradesh',
    '49': 'Chhattisgarh', '50': 'Telangana', '51': 'Andhra Pradesh', '52': 'Andhra Pradesh', '53': 'Andhra Pradesh',
    '56': 'Karnataka', '57': 'Karnataka', '58': 'Karnataka', '59': 'Karnataka',
    '60': 'Tamil Nadu', '61': 'Tamil Nadu', '62': 'Tamil Nadu', '63': 'Tamil Nadu', '64': 'Tamil Nadu',
    '67': 'Kerala', '68': 'Kerala', '69': 'Kerala',
    '70': 'West Bengal', '71': 'West Bengal', '72': 'West Bengal', '73': 'West Bengal', '74': 'West Bengal',
    '75': 'Odisha', '76': 'Odisha', '77': 'Odisha', '78': 'Assam', '79': 'Assam',
    '80': 'Bihar', '81': 'Bihar', '82': 'Bihar', '83': 'Jharkhand', '84': 'Bihar', '85': 'Bihar'
};

function detectStateFromTextOrPin(text, pincode = '') {
    const low = String(text || '').toLowerCase();
    for (const [kw, st] of INDIAN_STATE_PATTERNS) {
        if (low.includes(kw)) return st;
    }
    const pin = String(pincode || '').trim();
    if (/^[1-9]\d{5}$/.test(pin)) {
        const mapped = PINCODE_PREFIX_STATE[pin.slice(0, 2)];
        if (mapped) return mapped;
    }
    return '';
}

function cleanVal(v) {
    const s = String(v || '').replace(/\s+/g, ' ').trim();
    if (!s || /^(\*+|n\/?a|nil|none|-+|not applicable)$/i.test(s)) return '';
    return s;
}

function extractRightColumn(lines, labelRegex, maxLookAhead = 3) {
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!labelRegex.test(line)) continue;
        // Split by 2+ spaces after the English label match
        const m = line.match(labelRegex);
        if (m) {
            const after = line.slice(m.index + m[0].length).replace(/^[:\s-]+/, '').trim();
            if (after && !/^\/|\*+$/.test(after)) {
                return cleanVal(after);
            }
        }
        // Check adjacent lines where pdftotext split 2-line label and 1-line right-column value
        for (let offset of [-1, 1, 2]) {
            const idx = i + offset;
            if (idx < 0 || idx >= lines.length) continue;
            const seg = lines[idx];
            // Right column in GeM PDFs starts around col 42+
            if (seg.length > 42) {
                const rightPart = seg.slice(42).trim();
                if (rightPart && !/^\d+\s*\/\s*\d+$/.test(rightPart) && !/Bid Details|EMD Detail|ePBG Detail/i.test(rightPart)) {
                    const c = cleanVal(rightPart);
                    if (c) return c;
                }
            }
        }
    }
    return '';
}

function parseGemBidPdfText(rawText) {
    if (!rawText || rawText.length < 150) return null;
    const lines = rawText.split(/\r?\n/);
    // Restrict Bid Details / EMD / ePBG table parsing to the structured header section (before Buyer ATC/Terms prose)
    const atcIdx = lines.findIndex(l => /Buyer Added Bid Specific Terms|Technical Specifications|Disclaimer/i.test(l));
    const tableLines = lines.slice(0, atcIdx > 40 ? Math.min(atcIdx, 280) : Math.min(lines.length, 260));
    const out = {};

    // 1. Dates & Validity
    const bidEnd = extractRightColumn(tableLines, /Bid End Date\/Time/i);
    const bidOpen = extractRightColumn(tableLines, /Bid Opening\s*(?:Date\/Time)?/i);
    const validity = extractRightColumn(tableLines, /Bid Offer\s*Validity\s*\(From End Date\)|Validity\s*\(From End Date\)/i);
    const datedM = rawText.match(/Dated\s*:\s*(\d{2}-\d{2}-\d{4})/i);
    if (bidOpen && /\d{2}-\d{2}-\d{4}/.test(bidOpen)) out.bid_opening_date = bidOpen;
    if (bidEnd && /\d{2}-\d{2}-\d{4}/.test(bidEnd)) out.pdf_bid_end_date = bidEnd;
    if (datedM) out.nit_date = datedM[1];
    if (validity) {
        const vm = validity.match(/(\d+)/);
        if (vm) out.bid_validity_days = vm[1];
    }

    // 2. Organisation Hierarchy & Office
    const ministry = extractRightColumn(tableLines, /Ministry\/State Name/i);
    const dept = extractRightColumn(tableLines, /Department Name/i);
    const orgName = extractRightColumn(tableLines, /Organisation Name/i);
    const officeName = extractRightColumn(tableLines, /Office Name/i);
    if (ministry) out.ministry = ministry;
    if (dept) out.department = dept;
    if (orgName) out.organization = orgName;
    if (officeName) out.office_name = officeName;

    const chainParts = [ministry, dept, orgName, officeName].filter(Boolean);
    if (chainParts.length > 0) {
        out.org_chain = chainParts.join(' -> ');
        out.organization_chain = out.org_chain;
    }

    // 3. Emails (Buyer + HOD)
    const buyerEmailM = rawText.match(/Buyer Email id\s*:\s*([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/i);
    const hodEmailM = rawText.match(/HOD Email id\s*:\s*([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/i);
    if (buyerEmailM) out.buyer_email = buyerEmailM[1].trim();
    if (hodEmailM) out.hod_email = hodEmailM[1].trim();

    // 4. Financial Details: Estimated Bid Value, EMD Amount, ePBG %, Duration, Advisory Bank, Beneficiary
    const estRaw = extractRightColumn(tableLines, /Estimated Bid Value/i);
    if (estRaw) {
        const estNum = parseFloat(estRaw.replace(/[^0-9.]/g, ''));
        if (!isNaN(estNum) && estNum > 0) out.estimate_value = Math.round(estNum);
    }

    const emdRaw = extractRightColumn(tableLines, /EMD Amount/i);
    if (emdRaw) {
        const emdNum = parseFloat(emdRaw.replace(/[^0-9.]/g, ''));
        if (!isNaN(emdNum) && emdNum > 0) out.emd_amount = Math.round(emdNum);
    }

    const advBank = extractRightColumn(tableLines, /Advisory Bank/i);
    if (advBank) out.bank_details = advBank;

    const epbgPct = extractRightColumn(tableLines, /ePBG Percentage\s*\(%\)/i);
    if (epbgPct) {
        const pm = epbgPct.match(/(\d+(?:\.\d+)?)/);
        if (pm) out.epbg_percentage = pm[1];
    }
    const epbgDur = extractRightColumn(tableLines, /Duration of ePBG/i);
    if (epbgDur) {
        const dm = epbgDur.match(/(\d+)/);
        if (dm) out.epbg_duration_months = dm[1];
    }

    // Beneficiary block (contains real inviting authority + full office/city/state!)
    const benIdx = tableLines.findIndex(l => /Beneficiary\s*:/i.test(l));
    let beneficiaryText = '';
    if (benIdx >= 0) {
        const benLines = [];
        for (let j = benIdx + 1; j < Math.min(tableLines.length, benIdx + 6); j++) {
            const bl = tableLines[j].trim();
            if (!bl || /Bid splitting|MII Purchase|MSE Purchase|^\d+\s*\/\s*\d+$/i.test(bl)) break;
            benLines.push(bl);
        }
        beneficiaryText = cleanVal(benLines.join(', '));
        if (beneficiaryText) {
            out.emd_payable_to = beneficiaryText.slice(0, 180);
            out.inviting_authority_name = benLines[0] ? cleanVal(benLines[0]) : (officeName || orgName || dept || ministry);
            out.inviting_authority_address = beneficiaryText.slice(0, 240);
        }
    }
    if (!out.inviting_authority_name && (officeName || orgName || dept)) {
        out.inviting_authority_name = officeName || orgName || dept;
    }

    // 5. Quantity, Contract Period, Type of Bid, Evaluation Method, Bid to RA, RA Rule, Clarifications, Inspection, Clauses
    const qtyRaw = extractRightColumn(tableLines, /Total Quantity/i);
    if (qtyRaw) {
        const qm = qtyRaw.match(/(\d+)/);
        if (qm) out.quantity = Number(qm[1]);
    }
    const contractPeriod = extractRightColumn(tableLines, /Contract Period/i);
    if (contractPeriod) out.period_of_work = contractPeriod;

    const bidType = extractRightColumn(tableLines, /Type of Bid/i);
    if (bidType) {
        out.bidding_type = bidType;
        out.no_of_covers = /single/i.test(bidType) ? 1 : 2;
    }
    const evalMethod = extractRightColumn(tableLines, /Evaluation Method/i);
    if (evalMethod) out.evaluation_method = evalMethod;

    const bidToRa = extractRightColumn(tableLines, /Bid to RA enabled/i);
    if (bidToRa) out.bid_to_ra = bidToRa;

    const raRule = extractRightColumn(tableLines, /RA Quali(?:fi|ﬁ)cation Rule/i);
    if (raRule) out.ra_qualification_rule = raRule;

    const techClar = extractRightColumn(tableLines, /Time allowed for Technical/i);
    if (techClar && /\d+\s*day/i.test(techClar)) out.tech_clarification_time = techClar;

    const inspReq = extractRightColumn(tableLines, /Inspection Required/i);
    if (inspReq && /^(yes|no)\b/i.test(inspReq)) out.inspection_required = inspReq;

    const arbClause = extractRightColumn(tableLines, /Arbitration Clause/i);
    if (arbClause && /^(yes|no)\b/i.test(arbClause)) out.arbitration_clause = arbClause;

    const medClause = extractRightColumn(tableLines, /Mediation Clause/i);
    if (medClause && /^(yes|no)\b/i.test(medClause)) out.mediation_clause = medClause;

    const autoExtDays = extractRightColumn(tableLines, /Number of days for which Bid/i);
    if (autoExtDays && /^\d+$/.test(autoExtDays)) out.auto_extension_days = `${autoExtDays} Days`;

    // 6. Eligibility: Turnover, OEM Turnover, Past Experience, MSE/Startup Relaxation, MII/MSE Preference
    // Strict validation: turnover values MUST contain numeric/Lakh/Crore units (never match boilerplate prose!)
    const minTurnover = extractRightColumn(tableLines, /Minimum Average Annual\s*(?:Financial\s*)?Turnover/i);
    if (minTurnover && /\d/.test(minTurnover) && minTurnover.length <= 45) out.min_bidder_turnover = minTurnover;

    const oemTurnover = extractRightColumn(tableLines, /OEM Average Turnover/i);
    if (oemTurnover && /\d/.test(oemTurnover) && oemTurnover.length <= 45) out.oem_turnover = oemTurnover;

    const pastExp = extractRightColumn(tableLines, /Years of Past Experience Required/i);
    if (pastExp && /\d/.test(pastExp) && pastExp.length <= 40) out.past_experience_years = pastExp;

    const mseRelax = extractRightColumn(tableLines, /MSE\s*Relaxation for Years\s*Of/i);
    if (mseRelax && /^(yes|no)\b/i.test(mseRelax)) {
        out.mse_relaxation = mseRelax;
        if (/^yes/i.test(mseRelax)) out.emd_exemption_allowed = 'Yes';
    }
    const startupRelax = extractRightColumn(tableLines, /Startup\s*Relaxation for Years\s*Of/i);
    if (startupRelax && /^(yes|no)\b/i.test(startupRelax)) out.startup_relaxation = startupRelax;

    const miiPref = extractRightColumn(tableLines, /MII Purchase Preference/i);
    if (miiPref && /^(yes|no)\b/i.test(miiPref)) out.mii_purchase_preference = miiPref;

    const msePref = extractRightColumn(tableLines, /MSE Purchase Preference/i);
    if (msePref && /^(yes|no)\b/i.test(msePref)) out.mse_purchase_preference = msePref;

    if (/EMD EXEMPTION/i.test(rawText) && !out.emd_exemption_allowed) {
        out.emd_exemption_allowed = 'Yes';
    }

    // 7. Required Seller Documents (strictly stop before the *In case any bidder footnote!)
    const docIdx = tableLines.findIndex(l => /Document required\s*from seller/i.test(l) || /Document required$/i.test(l.trim()));
    if (docIdx >= 0) {
        const docChunks = [];
        for (let j = Math.max(0, docIdx - 3); j <= Math.min(tableLines.length - 1, docIdx + 4); j++) {
            const seg = tableLines[j];
            if (seg.length <= 46) continue;
            // Detect right column cleanly (after 2+ spaces following col 42)
            const rightMatch = seg.slice(42).match(/\s{2,}(.+)$/) || [null, seg.slice(48)];
            const rp = String(rightMatch[1] || '').trim();
            if (!rp) continue;
            if (rp.startsWith('*') || /In case any bidder|supporting documents to prove|eligibility for exemption|evaluation by|the buyer$/i.test(rp)) {
                break; // Stop immediately at the standard GeM exemption footnote!
            }
            if (/^\d+\s*\/\s*\d+$|Bid Details/i.test(rp)) continue;
            docChunks.push(rp);
        }
        const joinedDocs = docChunks.join(' ').replace(/\s+/g, ' ').trim();
        if (joinedDocs.length > 3) {
            const docList = joinedDocs.split(',').map(s => s.trim()).filter(s => s.length >= 3 && s.length <= 90 && !/^\*/.test(s));
            if (docList.length > 0) out.required_documents = Array.from(new Set(docList)).slice(0, 12);
        }
    }

    // 8. Consignee Officer, Clean Address, Delivery Days & Pincode (strictly skip header rows!)
    const consIdx = lines.findIndex(l => /Consignees\/Reporting Officer and Quantity/i.test(l));
    let consigneeBlock = '';
    if (consIdx >= 0) {
        // Advance past the multi-line table header (find the "Reporting/Officer" or "Delivery Days" line)
        let dataStart = consIdx + 1;
        for (let j = consIdx + 1; j < Math.min(lines.length, consIdx + 10); j++) {
            if (/Reporting\/Officer|Delivery\s*Days|पता\/Address/i.test(lines[j])) {
                dataStart = j + 1;
            }
        }
        const blockLines = [];
        for (let j = dataStart; j < Math.min(lines.length, dataStart + 16); j++) {
            const l = lines[j];
            if (/Buyer Added|Special Terms|Disclaimer|^\s*\d+\s*\/\s*\d+\s*$/i.test(l)) break;
            if (l.trim()) blockLines.push(l);
        }
        consigneeBlock = blockLines.join('\n');
        // Extract 6-digit Indian pincode from consignee table
        const pinM = consigneeBlock.match(/\b([1-9]\d{5})\b/);
        if (pinM) out.pincode = pinM[1];
        // Extract Delivery Days if present (last numeric column in consignee row e.g. 15, 30, 45, 60, 150)
        const delivM = consigneeBlock.match(/\s(\d{1,3})\s*$/m);
        if (delivM && Number(delivM[1]) >= 5 && Number(delivM[1]) <= 730 && !out.period_of_work) {
            out.period_of_work = `${delivM[1]} Days`;
        }
        // Extract clean Address column (chars ~34..72) & Officer column (chars ~12..34) cleanly without header fragments!
        const addrParts = [];
        const officerParts = [];
        for (const l of blockLines) {
            const offCol = l.slice(10, 36).replace(/\*+/g, '').trim();
            const addrCol = l.slice(36, 74).replace(/\*+/g, '').trim();
            if (offCol && !/^\d+$/.test(offCol)) officerParts.push(offCol);
            if (addrCol && !/^\d+$/.test(addrCol)) addrParts.push(addrCol);
        }
        const cleanOfficer = cleanVal(officerParts.join(' '));
        const cleanAddr = cleanVal(addrParts.join(' ').replace(/,\s*,/g, ',').replace(/^,\s*/, ''));
        if (cleanOfficer && cleanOfficer.length >= 3) out.consignee_officer = cleanOfficer.slice(0, 100);
        if (cleanAddr && cleanAddr.length >= 6) {
            out.consignee_address = cleanAddr.slice(0, 220);
            if (!out.inviting_authority_address) out.inviting_authority_address = out.consignee_address;
        }
    }

    // 9. Scope of Supply (from Buyer Added Bid Specific Terms, when published)
    const scopeM = rawText.match(/Scope of supply\s*\([^)]*\)\s*:\s*([^\n]+(?:\n\s+[^\n]+)?)/i);
    if (scopeM) {
        const sc = cleanVal(scopeM[1]);
        if (sc && sc.length >= 8) out.scope_of_supply = sc.slice(0, 260);
    }

    // Also scan full top 250 lines for pincode if not in consignee block
    if (!out.pincode) {
        const topPin = lines.slice(0, 220).join(' ').match(/\b([1-9]\d{5})\b/);
        if (topPin) out.pincode = topPin[1];
    }

    // Determine accurate real Location & State
    const locSource = [out.consignee_address, officeName, beneficiaryText, orgName, dept, ministry].filter(Boolean).join(' | ');
    const detectedState = detectStateFromTextOrPin(locSource, out.pincode);
    if (detectedState) {
        out.state = detectedState;
        out.source_state = detectedState;
    }
    if (officeName) {
        out.location = out.pincode ? `${officeName} (${out.pincode})` : officeName;
    } else if (out.consignee_address) {
        out.location = out.consignee_address.slice(0, 120);
    } else if (detectedState) {
        out.location = out.pincode ? `${detectedState} - ${out.pincode}` : detectedState;
    }

    // Build rich work description summarizing extracted specifications
    const descParts = [];
    if (out.scope_of_supply) descParts.push(`Scope: ${out.scope_of_supply}`);
    if (out.org_chain) descParts.push(`Authority: ${out.org_chain}`);
    if (out.quantity) descParts.push(`Quantity: ${out.quantity}`);
    if (out.period_of_work) descParts.push(`Delivery / Period: ${out.period_of_work}`);
    if (out.min_bidder_turnover) descParts.push(`Min Bidder Turnover: ${out.min_bidder_turnover}`);
    if (out.past_experience_years) descParts.push(`Past Experience: ${out.past_experience_years}`);
    if (out.epbg_percentage) descParts.push(`ePBG: ${out.epbg_percentage}%${out.epbg_duration_months ? ` (${out.epbg_duration_months} months)` : ''}`);
    if (out.evaluation_method) descParts.push(`Evaluation: ${out.evaluation_method}`);
    if (out.ra_qualification_rule) descParts.push(`RA Rule: ${out.ra_qualification_rule}`);
    if (descParts.length > 0) out._rich_specs_summary = descParts.join(' | ');

    return out;
}

function loadState() {
    try {
        if (fs.existsSync(STATE_FILE)) return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    } catch {}
    return { total_enriched: 0, total_with_est_value: 0, total_with_emd: 0, total_with_real_state: 0, cooldown_until: 0 };
}

function saveState(st) {
    try {
        fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
        st.updated_at = new Date().toISOString();
        const tmp = STATE_FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(st, null, 2), 'utf8');
        fs.renameSync(tmp, STATE_FILE);
    } catch {}
}

async function runDeepEnrichmentShift() {
    console.log('================================================================');
    console.log('🔍 TradeOS GeM Live Deep Bid-PDF Enricher (1-vCPU Safe Mode)');
    console.log('================================================================');

    const st = loadState();
    if (st.cooldown_until && Date.now() < st.cooldown_until) {
        const mins = Math.ceil((st.cooldown_until - Date.now()) / 60000);
        console.log(`🛡️ Polite cooldown active (${mins}m remaining). Skipping shift.`);
        return;
    }

    if (!fs.existsSync(MASS_DB_PATH)) {
        console.log('⚠️ Mass DB not found:', MASS_DB_PATH);
        return;
    }

    let dbArr = [];
    try {
        const parsed = JSON.parse(fs.readFileSync(MASS_DB_PATH, 'utf8'));
        dbArr = Array.isArray(parsed) ? parsed : Object.values(parsed);
    } catch (e) {
        console.error('❌ Failed reading mass DB:', e.message);
        return;
    }

    // Pick newest un-enriched GeM Live /B/ tenders that have a showbidDocument/<id> URL
    // (Skip /R/ Reverse Auctions on showbidDocument — they use a separate RA PDF endpoint)
    // Polite cadence: 1 clean PDF per browser visit, spaced 32s+ apart (respecting server Max-Age=30)
    const MAX_PER_SHIFT = Number(process.env.ENRICH_BATCH_SIZE || 3);
    const MAX_SHIFT_MS = 165 * 1000;
    const shiftStart = Date.now();

    const primaryCandidates = [];
    const defenceCandidates = [];
    for (const t of dbArr) {
        if (!t || t._deep_enriched) continue;
        const tid = String(t.tender_id || '');
        if (!/^GEM\/\d{4}\/B\//i.test(tid)) continue;
        const url = String(t.detail_url || t.tender_url || '');
        const m = url.match(/showbidDocument\/(\d+)/i);
        if (!m) continue;
        const entry = { tender_id: tid, bid_internal_id: m[1], title: t.title || '' };
        // Prioritize civil/non-masked ministries first so unmasked locations, pincodes, EMD & estimates populate fastest
        if (/Ministry of Defence|Department of Military Affairs/i.test(String(t.org_chain || t.organization || ''))) {
            if (defenceCandidates.length < MAX_PER_SHIFT) defenceCandidates.push(entry);
        } else {
            primaryCandidates.push(entry);
            if (primaryCandidates.length >= MAX_PER_SHIFT) break;
        }
    }
    const candidates = primaryCandidates.concat(defenceCandidates).slice(0, MAX_PER_SHIFT);

    if (candidates.length === 0) {
        console.log('✅ All GeM Live /B/ tenders are already deep-enriched!');
        return;
    }

    console.log(`🎯 Selected ${candidates.length} newest un-enriched GeM Live /B/ tenders for Bid-PDF extraction.`);

    const enrichedById = new Map();
    let estCount = 0, emdCount = 0, stateCount = 0, rateLimited = false;

    for (let i = 0; i < candidates.length; i++) {
        if ((Date.now() - shiftStart) >= MAX_SHIFT_MS) break;
        const c = candidates[i];
        const tmpPdf = path.join('/tmp', `gem_bid_${process.pid}_${c.bid_internal_id}.pdf`);
        const profileDir = path.join('/tmp', `gem_live_enricher_prof_${process.pid}_${i}_${Date.now()}`);
        let browser = null;
        try {
            browser = await puppeteer.launch({
                headless: 'new',
                executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)),
                ...(process.platform === 'linux' ? { userDataDir: profileDir } : {}),
                args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
            });
            const page = await browser.newPage();
            await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36');
            await page.goto('https://bidplus.gem.gov.in/all-bids', { waitUntil: 'networkidle2', timeout: 40000 });

            const resp = await page.evaluate(async (bidId) => {
                const r = await fetch('https://bidplus.gem.gov.in/showbidDocument/' + bidId, { credentials: 'include' });
                const ct = (r.headers.get('content-type') || '').toLowerCase();
                if (r.status === 403 || r.status === 429 || r.status === 503) {
                    return { status: r.status, rateLimited: true };
                }
                if (!r.ok || !ct.includes('pdf')) {
                    return { status: r.status, ct, ok: false };
                }
                const ab = await r.arrayBuffer();
                const bytes = new Uint8Array(ab);
                if (bytes.length > 6 * 1024 * 1024) return { status: 200, ok: false, tooLarge: true };
                let bin = '';
                const chunk = 8192;
                for (let p = 0; p < bytes.length; p += chunk) {
                    bin += String.fromCharCode.apply(null, bytes.subarray(p, p + chunk));
                }
                return { status: 200, ok: true, len: bytes.length, b64: btoa(bin) };
            }, c.bid_internal_id);

            if (resp.rateLimited || (!resp.ok && String(resp.ct || '').includes('html'))) {
                console.log(`🛡️ Server guard (${resp.status || 'HTML'}). Stopping shift politely & entering 30m cooldown.`);
                rateLimited = true;
                st.cooldown_until = Date.now() + 30 * 60 * 1000;
                break;
            }

            if (resp.ok && resp.b64) {
                fs.writeFileSync(tmpPdf, Buffer.from(resp.b64, 'base64'));
                const pdfText = execFileSync('pdftotext', ['-layout', tmpPdf, '-'], {
                    encoding: 'utf8',
                    timeout: 12000,
                    maxBuffer: 8 * 1024 * 1024
                });
                const parsed = parseGemBidPdfText(pdfText);
                if (parsed) {
                    enrichedById.set(c.tender_id, parsed);
                    if (parsed.estimate_value > 0) estCount++;
                    if (parsed.emd_amount > 0) emdCount++;
                    if (parsed.state && parsed.state !== 'National') stateCount++;
                    console.log(`  ✅ [${i + 1}/${candidates.length}] ${c.tender_id} | Est:${parsed.estimate_value || '-'} | EMD:${parsed.emd_amount || '-'} | ePBG:${parsed.epbg_percentage || '-'}% | State:${parsed.state || '-'} | Pin:${parsed.pincode || '-'} | Open:${parsed.bid_opening_date || '-'} | Docs:${(parsed.required_documents || []).length}`);
                }
            } else {
                enrichedById.set(c.tender_id, { _pdf_unavailable: true });
            }
        } catch (err) {
            console.log(`  ⚠️ [${i + 1}/${candidates.length}] ${c.tender_id} skipped: ${err.message.slice(0, 70)}`);
        } finally {
            if (browser) { try { await browser.close(); } catch {} }
            try { if (fs.existsSync(tmpPdf)) fs.unlinkSync(tmpPdf); } catch {}
            if (process.platform === 'linux') { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {} }
        }
        // Respect server Max-Age=30 between PDF downloads (low CPU sleep)
        if (i + 1 < candidates.length && (Date.now() - shiftStart) < (MAX_SHIFT_MS - 35000)) {
            await jitter(31000, 35000);
        }
    }

    if (enrichedById.size > 0) {
        // Race-safe reload before writing back to tenders_db_mass.json
        let freshDb = [];
        try {
            const parsed = JSON.parse(fs.readFileSync(MASS_DB_PATH, 'utf8'));
            freshDb = Array.isArray(parsed) ? parsed : Object.values(parsed);
        } catch (e) {
            console.error('❌ Failed reloading mass DB for flush:', e.message);
            return;
        }

        let updatedCount = 0;
        for (const t of freshDb) {
            if (!t || !enrichedById.has(t.tender_id)) continue;
            const enr = enrichedById.get(t.tender_id);
            if (!enr._pdf_unavailable) {
                for (const [k, v] of Object.entries(enr)) {
                    if (k.startsWith('_')) continue;
                    if (v !== undefined && v !== null && v !== '') {
                        t[k] = v;
                    }
                }
                if (enr._rich_specs_summary) {
                    t.work_description = `${t.title || t.work_title || 'Government Procurement'} — ${enr._rich_specs_summary}`;
                }
            }
            if (t.detail_url && !t.tender_url) t.tender_url = t.detail_url;
            t._deep_enriched = true;
            t._deep_enriched_at = new Date().toISOString();
            updatedCount++;
        }

        const tmpDb = MASS_DB_PATH + '.tmp';
        fs.writeFileSync(tmpDb, JSON.stringify(freshDb), 'utf8');
        fs.renameSync(tmpDb, MASS_DB_PATH);

        st.total_enriched = (st.total_enriched || 0) + updatedCount;
        st.total_with_est_value = (st.total_with_est_value || 0) + estCount;
        st.total_with_emd = (st.total_with_emd || 0) + emdCount;
        st.total_with_real_state = (st.total_with_real_state || 0) + stateCount;
        if (!rateLimited) st.cooldown_until = 0;
        saveState(st);

        console.log(`💾 Flushing ${updatedCount} deep-enriched GeM Live tenders (EstVal: ${estCount}, EMD: ${emdCount}, RealState: ${stateCount}) | Lifetime enriched: ${st.total_enriched}`);
    } else if (rateLimited) {
        saveState(st);
    }
}

runDeepEnrichmentShift()
    .then(() => process.exit(0))
    .catch((e) => {
        console.error('💥 Enricher error:', e.message);
        process.exit(1);
    });
