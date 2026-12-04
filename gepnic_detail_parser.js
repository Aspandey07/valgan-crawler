const cheerio = require('cheerio');

function parseGePnictenderDetails(html) {
    if (!html || typeof html !== 'string') return {};
    const $ = cheerio.load(html);
    $('script, style').remove();

    const data = {};

    // 1. General Key-Value extraction across all 2-column and multi-column tables
    $('table tr').each((i, tr) => {
        const tds = $(tr).find('td, th');
        for (let j = 0; j < tds.length - 1; j++) {
            const rawK = $(tds[j]).text().trim().replace(/[:\*\s]+$/, '').replace(/\s+/g, ' ');
            const valTd = $(tds[j+1]);
            if (valTd.length && !valTd.hasClass('td_caption') && !valTd.hasClass('caption')) {
                const rawV = valTd.text().trim().replace(/\s+/g, ' ');
                if (rawK && rawV && rawK.length < 90 && rawV.length < 5000 && !data[rawK]) {
                    data[rawK] = rawV;
                    j++; // Skip value cell
                }
            }
        }
    });

    function get(keys) {
        for (const k of keys) {
            for (const dk in data) {
                if (dk.toLowerCase() === k.toLowerCase() || dk.toLowerCase().includes(k.toLowerCase())) {
                    const val = data[dk];
                    if (val && val !== 'NA' && val !== 'N/A' && val !== 'Nil' && val !== 'None' && val !== '-') {
                        return val;
                    }
                    if (val === 'NA' || val === 'Nil' || val === 'No' || val === 'Yes') {
                        return val;
                    }
                }
            }
        }
        return '';
    }

    // 2. Parse Covers Information Table
    const covers = [];
    $('table').each((i, tb) => {
        const text = $(tb).text();
        if (text.includes('Cover No') && text.includes('Cover Type') && text.includes('Document Type') && !text.includes('Screen Reader Access')) {
            $(tb).find('tr').each((rIdx, tr) => {
                const tds = $(tr).find('td');
                if (tds.length >= 4) {
                    const cNo = $(tds[0]).text().replace(/\s+/g, ' ').trim();
                    const cType = $(tds[1]).text().replace(/\s+/g, ' ').trim();
                    const desc = $(tds[2]).text().replace(/\s+/g, ' ').trim();
                    const docType = $(tds[3]).text().replace(/\s+/g, ' ').trim();
                    if (/^\d+$/.test(cNo) && cType && cType.length > 2 && docType.startsWith('.')) {
                        covers.push({
                            cover_no: cNo,
                            cover_type: cType,
                            description: desc,
                            document_type: docType
                        });
                    }
                }
            });
        }
    });

    // 3. Parse Payment Instruments Table (Online Bankers)
    const paymentInstruments = [];
    $('table').each((i, tb) => {
        const text = $(tb).text();
        if (text.includes('Online Bankers') && text.includes('Bank Name') && !text.includes('Screen Reader Access')) {
            $(tb).find('tr').each((rIdx, tr) => {
                const tds = $(tr).find('td');
                if (tds.length >= 2) {
                    const bSno = $(tds[0]).text().trim();
                    const bName = $(tds[1]).text().trim();
                    if (/^\d+$/.test(bSno) && bName && bName !== 'Bank Name' && bName.length > 2 && !bName.includes('Screen Reader')) {
                        paymentInstruments.push(bName);
                    }
                }
            });
        }
    });

    // 4. Parse Tender Inviting Authority cleanly (avoid 'S.No' bug)
    let authName = '';
    let authAddress = '';
    $('table').each((i, tb) => {
        const text = $(tb).text();
        if (text.includes('Tender Inviting Authority') && !text.includes('Screen Reader Access')) {
            $(tb).find('tr').each((rIdx, tr) => {
                const tds = $(tr).find('td');
                for (let j = 0; j < tds.length - 1; j++) {
                    const k = $(tds[j]).text().trim().toLowerCase();
                    const v = $(tds[j+1]).text().trim();
                    if (k === 'name' && v && v !== 'S.No' && v.length > 2 && !authName) {
                        authName = v;
                    }
                    if (k === 'address' && v && v.length > 3 && !authAddress) {
                        authAddress = v;
                    }
                }
            });
        }
    });

    // 5. Official Documents (NIT Document & Work Item Documents / BOQ)
    const documents = [];
    $('table').each((i, tb) => {
        const text = $(tb).text();
        if ((text.includes('NIT Document') || text.includes('Work Item Documents')) && !text.includes('Screen Reader Access')) {
            $(tb).find('tr').each((rIdx, tr) => {
                const tds = $(tr).find('td');
                if (tds.length >= 4) {
                    const dSno = $(tds[0]).text().trim();
                    const dName = $(tds[1]).text().trim();
                    const dDesc = $(tds[2]).text().trim();
                    const dSize = $(tds[3]).text().trim();
                    if (/^\d+$/.test(dSno) && dName && (dName.endsWith('.pdf') || dName.endsWith('.xls') || dName.endsWith('.xlsx') || dName.endsWith('.zip'))) {
                        documents.push({ name: dName, desc: dDesc, size: dSize });
                    }
                }
            });
        }
    });

    // Clean monetary values
    function cleanVal(v) {
        if (!v) return '';
        return String(v).replace(/[^0-9.]/g, '');
    }

    return {
        // --- 1. Basic Details ---
        org_chain: get(['Organisation Chain', 'Organization Chain']),
        tender_ref: get(['Tender Reference Number', 'NIT No', 'Reference No']),
        gov_tender_id: get(['Tender ID']),
        withdrawal_allowed: get(['Withdrawal Allowed']) || 'Yes',
        tender_type: get(['Tender Type']) || 'Open Tender',
        form_of_contract: get(['Form Of Contract', 'Payment Type']) || 'Works',
        tender_category: get(['Tender Category', 'Procurement Category']) || 'Works',
        no_of_covers: get(['No. of Covers']) || (covers.length > 0 ? String(covers.length) : '2'),
        general_tech_eval_allowed: get(['General Technical Evaluation Allowed']) || 'No',
        itemwise_tech_eval_allowed: get(['ItemWise Technical Evaluation Allowed']) || 'No',
        payment_mode: get(['Payment Mode', 'Mode of Payment']) || 'Online',
        multi_currency_boq: get(['Is Multi Currency Allowed For BOQ']) || 'No',
        multi_currency_fee: get(['Is Multi Currency Allowed For Fee']) || 'No',
        two_stage_bidding: get(['Allow Two Stage Bidding']) || 'No',

        // --- 2. Payment Instruments & Covers ---
        payment_instruments: paymentInstruments,
        covers: covers,

        // --- 3. Tender Fee Details ---
        tender_fee: cleanVal(get(['Tender Fee in', 'Cost of Tender Document', 'Processing Fee', 'Tender Fee', 'Total Fee'])),
        fee_payable_to: get(['Fee Payable To']),
        fee_payable_at: get(['Fee Payable At']),
        tender_fee_exemption: get(['Tender Fee Exemption Allowed']) || 'No',

        // --- 4. EMD Fee Details ---
        emd_amount: cleanVal(get(['EMD Amount in', 'Earnest Money Deposit', 'EMD Amount', 'EMD Value'])),
        emd_fee_type: get(['EMD Fee Type']) || 'fixed',
        emd_exemption_allowed: get(['EMD Exemption Allowed']) || 'No',
        emd_percentage: get(['EMD Percentage']),
        emd_payable_to: get(['EMD Payable To']),
        emd_payable_at: get(['EMD Payable At']),
        bg_required: get(['BG Required']) || 'No',
        min_direct_emd_payment: cleanVal(get(['Minimum Direct EMD Payment in', 'Minimum Direct EMD'])),

        // --- 5. Work Item Details ---
        work_title: get(['Title', 'Name of Work']),
        work_description: get(['Work Description', 'Description']),
        nda_pre_qualification: get(['NDA/Pre Qualification', 'Pre Qualification']),
        independent_external_monitor: get(['Independent External Monitor/Remarks', 'Independent External Monitor']),
        estimate_value: cleanVal(get(['Tender Value in', 'Estimated Value', 'Estimated Contract Value', 'Estimated Cost', 'Tender Value'])),
        product_category: get(['Product Category']),
        sub_category: get(['Sub category', 'Sub Category']),
        contract_type: get(['Contract Type']) || 'Tender',
        bid_validity_days: get(['Bid Validity(Days)', 'Bid Validity']),
        period_of_work: get(['Period Of Work(Days)', 'Completion Period']),
        location: get(['Location']),
        pincode: get(['Pincode']),
        pre_bid_meeting_place: get(['Pre Bid Meeting Place']),
        pre_bid_meeting_address: get(['Pre Bid Meeting Address']),
        pre_bid_meeting_date: get(['Pre Bid Meeting Date']),
        bid_opening_place: get(['Bid Opening Place']),
        should_allow_nda_tender: get(['Should Allow NDA Tender']) || 'No',
        allow_preferential_bidder: get(['Allow Preferential Bidder']) || 'No',
        tenderer_class: get(['Tenderer Class']) || 'Not Applicable',

        // --- 6. Critical Dates ---
        published_date: get(['Published Date']),
        document_download_start_date: get(['Document Download / Sale Start Date']),
        document_download_end_date: get(['Document Download / Sale End Date']),
        clarification_start_date: get(['Clarification Start Date']),
        clarification_end_date: get(['Clarification End Date']),
        bid_submission_start_date: get(['Bid Submission Start Date']),
        closing_date: get(['Bid Submission End Date']),
        bid_opening_date: get(['Bid Opening Date']),

        // --- 7. Inviting Authority ---
        inviting_authority_name: authName || get(['Tender Inviting Authority', 'Name']),
        inviting_authority_address: authAddress || get(['Address']),

        // --- 8. Documents ---
        documents: documents
    };
}

module.exports = { parseGePnictenderDetails };
