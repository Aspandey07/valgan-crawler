/**
 * TradeOS Technical BOQ & RFQ Studio Controller
 * Powers Technical BOQ Estimation, Gap Analysis, RFQ Generation & Quote Comparison
 */

let currentAiTender = {
    title: 'Construction of 4-Lane Elevated Highway Corridor with RCC Box Culverts',
    description: 'Rigid pavement, RCC foundation, earthwork, structural steel piers, drainage network and sensor street lighting for 14.5 KM stretch under State PWD.',
    estimatedValue: 45000000,
    tenderId: 'TDR-2026-DSR-01'
};

let currentExtractedBOQ = null;
let currentGeneratedRFQ = null;
let currentComparison = null;

function openAiStudio(tender = null) {
    if (tender) {
        currentAiTender = {
            title: tender.title || tender.work_description || tender.tender_title || 'Infrastructure Construction Package',
            description: tender.description || tender.org_name || tender.work_location || '',
            estimatedValue: Number(tender.value || tender.contract_value || tender.tender_value) || 25000000,
            tenderId: tender.id || tender.tender_id || 'TDR-SELECTED'
        };
    }

    const inputTitle = document.getElementById('aiTenderTitleInput');
    const inputDesc = document.getElementById('aiTenderDescInput');
    const inputValue = document.getElementById('aiTenderValueInput');

    if (inputTitle) inputTitle.value = currentAiTender.title;
    if (inputDesc) inputDesc.value = currentAiTender.description;
    if (inputValue) inputValue.value = currentAiTender.estimatedValue ? Math.round(currentAiTender.estimatedValue / 100000) : 250;

    const modal = document.getElementById('aiStudioModal');
    if (modal) {
        modal.classList.remove('hidden');
        document.body.classList.add('overflow-hidden');
    }

    switchAiStudioTab('boq');

    // Auto run extraction if not yet extracted
    if (!currentExtractedBOQ) {
        runAiBoqExtraction();
    }
}

function closeAiStudio() {
    const modal = document.getElementById('aiStudioModal');
    if (modal) {
        modal.classList.add('hidden');
        document.body.classList.remove('overflow-hidden');
    }
}

function switchAiStudioTab(tab) {
    const tabs = ['boq', 'rfq', 'compare', 'chat'];
    tabs.forEach(t => {
        const btn = document.getElementById(`aiTabBtn-${t}`);
        const pane = document.getElementById(`aiTabPane-${t}`);
        if (btn) {
            if (t === tab) {
                btn.className = 'px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 bg-slate-900 text-white shadow-sm';
            } else {
                btn.className = 'px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100';
            }
        }
        if (pane) {
            if (t === tab) pane.classList.remove('hidden');
            else pane.classList.add('hidden');
        }
    });
}

async function runAiBoqExtraction() {
    const title = (document.getElementById('aiTenderTitleInput')?.value || currentAiTender.title).trim();
    const desc = (document.getElementById('aiTenderDescInput')?.value || currentAiTender.description).trim();
    const valueInLakhs = Number(document.getElementById('aiTenderValueInput')?.value) || 250;
    const estVal = valueInLakhs * 100000;

    const btn = document.getElementById('btnRunAiExtraction');
    const loadingState = document.getElementById('aiBoqLoading');
    const resultState = document.getElementById('aiBoqResults');

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin text-xs"></i> <span>Analyzing BOQ Specs...</span>`;
    }
    if (loadingState) loadingState.classList.remove('hidden');
    if (resultState) resultState.classList.add('hidden');

    try {
        const res = await fetch('/api/ai/boq/extract', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title,
                description: desc,
                estimatedValue: estVal
            })
        });

        const data = await res.json();
        currentExtractedBOQ = data;
        renderExtractedBOQ(data);

        if (loadingState) loadingState.classList.add('hidden');
        if (resultState) resultState.classList.remove('hidden');

    } catch (e) {
        console.error('Error running BOQ extraction:', e);
        alert('Failed to extract BOQ. Please check server logs.');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<i class="fa-solid fa-calculator text-xs"></i> <span>Generate Technical BOQ</span>`;
        }
    }
}

function renderExtractedBOQ(data) {
    // Engine badge
    const engineBadge = document.getElementById('aiEngineBadge');
    if (engineBadge) {
        engineBadge.innerText = data.engine || 'DSR Engineering Estimation Engine';
    }

    // Category
    const catBadge = document.getElementById('aiCategoryBadge');
    if (catBadge) {
        catBadge.innerText = data.category || 'Civil Infrastructure';
    }

    // Summary
    const summaryEl = document.getElementById('aiTenderSummaryText');
    if (summaryEl) {
        summaryEl.innerText = data.tender_summary?.value || 'Comprehensive technical scope analysis completed.';
    }

    // Financial Cards
    const finContainer = document.getElementById('aiFinancialCardsContainer');
    if (finContainer && Array.isArray(data.financial_requirements)) {
        finContainer.innerHTML = data.financial_requirements.map(f => `
            <div class="p-3 rounded-xl bg-white border border-slate-200 shadow-xs space-y-1">
                <span class="text-[10px] font-bold uppercase tracking-wider text-slate-500">${f.label}</span>
                <p class="text-sm font-black text-slate-900 font-mono">${f.formatted || ('₹ ' + (f.amount ? Number(f.amount).toLocaleString('en-IN') : '0'))}</p>
                ${f.notes ? `<p class="text-[10px] text-emerald-700 font-medium">${f.notes}</p>` : ''}
            </div>
        `).join('');
    }

    // BOQ Items Table
    const tableBody = document.getElementById('aiBoqTableBody');
    if (tableBody && Array.isArray(data.boq_items)) {
        tableBody.innerHTML = data.boq_items.map((item, idx) => {
            const isGap = item.is_inferred || item.source_type === 'ai_inferred_gap';
            const badgeClass = isGap
                ? 'bg-amber-50 text-amber-800 border-amber-300 font-bold'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200 font-bold';
            const badgeLabel = isGap ? 'Technical Gap Item' : 'Explicit BOQ';

            return `
                <tr class="hover:bg-slate-50/80 transition text-xs border-b border-slate-100">
                    <td class="py-2.5 px-3 text-slate-400 font-mono font-bold">${idx + 1}</td>
                    <td class="py-2.5 px-3">
                        <div class="space-y-0.5">
                            <span class="font-bold text-slate-900">${item.item_name}</span>
                            ${item.description ? `<p class="text-[11px] text-slate-500 leading-tight">${item.description}</p>` : ''}
                            ${item.oem_mapping && item.oem_mapping.length > 0 ? `
                                <p class="text-[10px] text-indigo-700 font-medium">
                                    <i class="fa-solid fa-certificate text-[9px]"></i> Approved OEMs: ${item.oem_mapping.join(', ')}
                                </p>
                            ` : ''}
                        </div>
                    </td>
                    <td class="py-2.5 px-3 whitespace-nowrap">
                        <span class="px-2 py-0.5 rounded text-[10px] border ${badgeClass}">${badgeLabel}</span>
                    </td>
                    <td class="py-2.5 px-3 text-right font-mono font-bold text-slate-800">
                        ${Number(item.quantity || 0).toLocaleString('en-IN')} <span class="text-[10px] text-slate-500 font-normal">${item.unit || 'Units'}</span>
                    </td>
                    <td class="py-2.5 px-3 text-right font-mono text-slate-700">
                        ₹ ${Number(item.estimated_unit_price_min || 0).toLocaleString('en-IN')} - ${Number(item.estimated_unit_price_max || 0).toLocaleString('en-IN')}
                    </td>
                    <td class="py-2.5 px-3 text-right font-mono font-black text-slate-900">
                        ₹ ${Number(item.total_estimated_amount || 0).toLocaleString('en-IN')}
                    </td>
                </tr>
            `;
        }).join('');
    }

    // Risk Flags
    const risksContainer = document.getElementById('aiRisksList');
    if (risksContainer && Array.isArray(data.risk_flags)) {
        risksContainer.innerHTML = data.risk_flags.map(r => `
            <li class="flex items-start gap-2 text-xs text-slate-700">
                <i class="fa-solid fa-triangle-exclamation text-amber-500 shrink-0 mt-0.5 text-xs"></i>
                <span>${r}</span>
            </li>
        `).join('');
    }
}

async function runAiRfqGeneration() {
    if (!currentExtractedBOQ || !currentExtractedBOQ.boq_items) {
        alert('Please run BOQ extraction first.');
        return;
    }

    const title = (document.getElementById('aiTenderTitleInput')?.value || currentAiTender.title).trim();
    const btn = document.getElementById('btnGenerateAiRfq');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin text-xs"></i> <span>Matching Suppliers...</span>`;
    }

    try {
        const res = await fetch('/api/ai/rfq/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                tenderId: currentAiTender.tenderId,
                projectName: title,
                location: 'All India',
                boqItems: currentExtractedBOQ.boq_items
            })
        });

        const data = await res.json();
        currentGeneratedRFQ = data.rfq;
        renderGeneratedRFQ(data.rfq);
        switchAiStudioTab('rfq');

    } catch (e) {
        console.error('Error generating RFQ:', e);
        alert('Failed to generate RFQ.');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<i class="fa-solid fa-paper-plane text-xs"></i> <span>Generate RFQ & Match Suppliers</span>`;
        }
    }
}

function renderGeneratedRFQ(rfq) {
    const rfqIdEl = document.getElementById('aiRfqIdDisplay');
    if (rfqIdEl) rfqIdEl.innerText = rfq.id;

    const rfqProjectEl = document.getElementById('aiRfqProjectDisplay');
    if (rfqProjectEl) rfqProjectEl.innerText = rfq.projectName;

    const rfqItemsCountEl = document.getElementById('aiRfqItemsCount');
    if (rfqItemsCountEl) rfqItemsCountEl.innerText = `${rfq.itemsCount} Packages`;

    // Suppliers Grid
    const suppliersGrid = document.getElementById('aiMatchedSuppliersGrid');
    if (suppliersGrid && Array.isArray(rfq.matchedSuppliers)) {
        suppliersGrid.innerHTML = rfq.matchedSuppliers.map(s => `
            <div class="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-2.5 hover:border-indigo-400 transition">
                <div class="flex items-start justify-between gap-2">
                    <div>
                        <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-${s.badgeColor || 'indigo'}-50 text-${s.badgeColor || 'indigo'}-800 border border-${s.badgeColor || 'indigo'}-200">
                            ${s.stakeholderBadge}
                        </span>
                        <h4 class="font-bold text-xs text-slate-900 mt-1">${s.companyName}</h4>
                        <p class="text-[11px] text-slate-500">${s.city}, ${s.state}</p>
                    </div>
                    <div class="text-right">
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                            ${s.matchScore} pts match
                        </span>
                        <div class="flex items-center justify-end gap-1 text-[11px] text-amber-500 font-bold mt-1">
                            <i class="fa-solid fa-star text-[10px]"></i>
                            <span>${s.rating}</span>
                        </div>
                    </div>
                </div>
                <div class="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                    <span class="text-emerald-700 font-bold flex items-center gap-1">
                        <i class="fa-solid fa-circle-check text-[10px]"></i> Verified Identity
                    </span>
                    <button onclick="alert('Quotation invitation sent to ${s.companyName}')" class="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold hover:bg-slate-800 transition">
                        Dispatch RFQ
                    </button>
                </div>
            </div>
        `).join('');
    }
}

async function runAiQuoteComparison() {
    if (!currentGeneratedRFQ) {
        await runAiRfqGeneration();
    }
    if (!currentGeneratedRFQ) return;

    try {
        const res = await fetch('/api/ai/rfq/compare', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rfq: currentGeneratedRFQ })
        });

        const data = await res.json();
        currentComparison = data.comparison;
        renderQuoteComparison(data.comparison);
        switchAiStudioTab('compare');

    } catch (e) {
        console.error('Error running comparison:', e);
        alert('Failed to run quote comparison.');
    }
}

function renderQuoteComparison(comp) {
    const l1Name = document.getElementById('aiCompL1Name');
    if (l1Name) l1Name.innerText = comp.l1Winner?.companyName || 'L1 Vendor';

    const l1Quote = document.getElementById('aiCompL1Quote');
    if (l1Quote) l1Quote.innerText = comp.l1Winner?.formattedQuote || '₹ 0';

    const l1Savings = document.getElementById('aiCompL1Savings');
    if (l1Savings) l1Savings.innerText = `${comp.l1Winner?.formattedSavings} (${comp.l1Winner?.savingsPercentage} savings)`;

    const benchmark = document.getElementById('aiCompBenchmark');
    if (benchmark) benchmark.innerText = comp.formattedBenchmark;

    const spread = document.getElementById('aiCompSpread');
    if (spread) spread.innerText = `${comp.spreadPercentage} (${comp.l1ToL2SpreadINR ? '₹ ' + Number(comp.l1ToL2SpreadINR).toLocaleString('en-IN') : '0'})`;

    const recEl = document.getElementById('aiCompRecommendation');
    if (recEl) recEl.innerText = comp.recommendation;

    // Quotes Table
    const tableBody = document.getElementById('aiQuotesTableBody');
    if (tableBody && Array.isArray(comp.allQuotes)) {
        tableBody.innerHTML = comp.allQuotes.map((q, idx) => {
            const isL1 = idx === 0;
            const rankLabel = isL1 ? 'L1 Winner' : (idx === 1 ? 'L2 Bidder' : (idx === 2 ? 'L3 Bidder' : `L${idx + 1}`));
            const rankBadge = isL1
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 font-black'
                : 'bg-slate-100 text-slate-700 border-slate-200 font-bold';

            return `
                <tr class="hover:bg-slate-50 transition text-xs border-b border-slate-100 ${isL1 ? 'bg-emerald-50/30' : ''}">
                    <td class="py-2.5 px-3">
                        <span class="px-2 py-0.5 rounded text-[10px] border ${rankBadge}">${rankLabel}</span>
                    </td>
                    <td class="py-2.5 px-3 font-bold text-slate-900">${q.companyName}</td>
                    <td class="py-2.5 px-3 text-slate-600">${q.location}</td>
                    <td class="py-2.5 px-3 text-slate-600">${q.paymentTerms}</td>
                    <td class="py-2.5 px-3 text-slate-600">${q.deliveryDays} Days</td>
                    <td class="py-2.5 px-3 text-right font-mono font-black text-slate-900 ${isL1 ? 'text-emerald-700' : ''}">
                        ${q.formattedQuote}
                    </td>
                </tr>
            `;
        }).join('');
    }
}

async function sendAiChatMessage() {
    const input = document.getElementById('aiChatInput');
    const msg = (input?.value || '').trim();
    if (!msg) return;

    input.value = '';
    const chatContainer = document.getElementById('aiChatMessages');
    if (!chatContainer) return;

    // Append user message
    chatContainer.innerHTML += `
        <div class="flex items-start gap-2.5 justify-end">
            <div class="bg-slate-900 text-white rounded-2xl rounded-tr-xs p-3 text-xs max-w-[80%] space-y-1">
                <p>${msg}</p>
            </div>
            <div class="w-7 h-7 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 text-xs">
                <i class="fa-solid fa-user"></i>
            </div>
        </div>
    `;
    chatContainer.scrollTop = chatContainer.scrollHeight;

    // Loading indicator
    const loadingId = 'aiLoading-' + Date.now();
    chatContainer.innerHTML += `
        <div id="${loadingId}" class="flex items-start gap-2.5">
            <div class="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0 text-xs">
                <i class="fa-solid fa-headset"></i>
            </div>
            <div class="bg-white border border-slate-200 rounded-2xl rounded-tl-xs p-3 text-xs max-w-[80%] text-slate-500 flex items-center gap-2">
                <i class="fa-solid fa-circle-notch fa-spin text-xs text-indigo-600"></i>
                <span>Thinking...</span>
            </div>
        </div>
    `;
    chatContainer.scrollTop = chatContainer.scrollHeight;

    try {
        const res = await fetch('/api/ai/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                message: msg,
                tenderContext: currentAiTender.title + ' - ' + currentAiTender.description
            })
        });

        const data = await res.json();
        const loadEl = document.getElementById(loadingId);
        if (loadEl) loadEl.remove();

        const formattedReply = (data.reply || 'No response').replace(/\n/g, '<br>');

        chatContainer.innerHTML += `
            <div class="flex items-start gap-2.5">
                <div class="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0 text-xs shadow-sm">
                    <i class="fa-solid fa-headset"></i>
                </div>
                <div class="bg-white border border-slate-200 shadow-xs rounded-2xl rounded-tl-xs p-3.5 text-xs text-slate-800 max-w-[85%] leading-relaxed space-y-1">
                    <p>${formattedReply}</p>
                </div>
            </div>
        `;
        chatContainer.scrollTop = chatContainer.scrollHeight;

    } catch (e) {
        console.error('Chat error:', e);
        const loadEl = document.getElementById(loadingId);
        if (loadEl) loadEl.remove();
    }
}


function openAiStudioFromModal() {
    const titleEl = document.getElementById('modalTitle') || document.getElementById('modalTenderTitle') || document.getElementById('modalTenderId');
    const descEl = document.getElementById('modalCategory') || document.getElementById('modalOrg');
    const valueEl = document.getElementById('modalTenderValue') || document.getElementById('modalContractValue');

    const title = titleEl ? titleEl.innerText.trim() : 'Infrastructure Construction Tender';
    const desc = descEl ? descEl.innerText.trim() : '';

    openAiStudio({
        title,
        description: desc,
        estimatedValue: 35000000
    });
}
