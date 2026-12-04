/**
 * TradeOS Integrated B2B Marketplace Client Engine
 * Handles all 4 modules: Equipment Rental, Construction Services, Agri Logistics, Industrial Surplus
 */

let currentMarketplaceModule = 'all';
let currentMarketplaceListings = [];
let activeInspectionOrderId = null;

// Show temporary toast message
function showMarketplaceToast(msg, isSuccess = true) {
    const toast = document.getElementById('toastNotification');
    const msgEl = document.getElementById('toastMessage');
    if (!toast || !msgEl) return;
    
    msgEl.innerText = msg;
    toast.className = `fixed bottom-5 right-5 z-50 text-white px-4 py-2.5 rounded-xl shadow-2xl border text-xs font-bold flex items-center gap-2 transition-all duration-300 ${isSuccess ? 'bg-slate-900 border-cyan-500/60' : 'bg-rose-900 border-rose-500/60'}`;
    toast.style.opacity = '1';
    toast.style.transform = 'translateY(0)';
    toast.style.pointerEvents = 'auto';

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(20px)';
        toast.style.pointerEvents = 'none';
    }, 3500);
}

// Close any marketplace modal
function closeMktModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.classList.add('hidden');
}

// Module filter selector
function setMarketplaceModule(mod) {
    currentMarketplaceModule = mod;
    const modules = ['all', 'equipment_rental', 'construction_services', 'agri_services', 'industrial_surplus'];
    
    modules.forEach(m => {
        const btn = document.getElementById(`mktTab-${m}`);
        if (!btn) return;
        if (m === mod) {
            btn.className = 'px-4 py-2 rounded-xl text-xs font-black transition flex items-center space-x-2 bg-cyan-600 text-white shadow-md';
        } else {
            btn.className = 'px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 text-slate-600 hover:bg-slate-100';
        }
    });

    loadMarketplaceListings();
}

// Search debounce
let mktSearchTimer = null;
function onMarketplaceSearchInput() {
    clearTimeout(mktSearchTimer);
    mktSearchTimer = setTimeout(() => {
        loadMarketplaceListings();
    }, 300);
}

// Fetch stats and badge counts
async function loadMarketplaceStats() {
    try {
        const res = await fetch('/api/marketplace/stats');
        const stats = await res.json();

        if (document.getElementById('statMktTotalListings')) {
            document.getElementById('statMktTotalListings').innerText = stats.total_listings || '0';
        }
        if (document.getElementById('statMktTotalRfqs')) {
            document.getElementById('statMktTotalRfqs').innerText = stats.total_rfqs || '0';
        }
        if (document.getElementById('badgeOpenRfqs')) {
            document.getElementById('badgeOpenRfqs').innerText = stats.total_rfqs || '0';
        }
        if (document.getElementById('navBadgeRfqs')) {
            document.getElementById('navBadgeRfqs').innerText = stats.total_rfqs || '0';
        }
        if (document.getElementById('statMktActiveOrders')) {
            document.getElementById('statMktActiveOrders').innerText = stats.active_orders || '0';
        }
        if (document.getElementById('badgeActiveOrders')) {
            document.getElementById('badgeActiveOrders').innerText = stats.active_orders || '0';
        }
        if (document.getElementById('navBadgeOrders')) {
            document.getElementById('navBadgeOrders').innerText = stats.active_orders || '0';
        }
        if (document.getElementById('statMktGmv')) {
            document.getElementById('statMktGmv').innerText = stats.total_gmv_formatted || '₹ 0';
        }
        if (document.getElementById('statMktCommission')) {
            document.getElementById('statMktCommission').innerText = stats.total_commission_formatted || '₹ 0';
        }

        // Module badges
        if (stats.by_module) {
            if (document.getElementById('badgeModuleAll')) document.getElementById('badgeModuleAll').innerText = stats.total_listings;
            if (document.getElementById('badgeModuleEq')) document.getElementById('badgeModuleEq').innerText = stats.by_module.equipment_rental || 0;
            if (document.getElementById('badgeModuleCs')) document.getElementById('badgeModuleCs').innerText = stats.by_module.construction_services || 0;
            if (document.getElementById('badgeModuleAg')) document.getElementById('badgeModuleAg').innerText = stats.by_module.agri_services || 0;
            if (document.getElementById('badgeModuleIs')) document.getElementById('badgeModuleIs').innerText = stats.by_module.industrial_surplus || 0;
        }
    } catch (e) {
        console.error('Error loading marketplace stats:', e);
    }
}

// Load listings with filters
async function loadMarketplaceListings() {
    const grid = document.getElementById('marketplaceListingsGrid');
    if (!grid) return;

    grid.innerHTML = `
        <div class="col-span-full py-16 text-center text-slate-400">
            <i class="fa-solid fa-circle-notch fa-spin text-3xl text-cyan-500 mb-3"></i>
            <p class="font-bold">Fetching verified listings across TradeOS network...</p>
        </div>
    `;

    try {
        const searchInput = document.getElementById('mktSearchInput');
        const stateSelect = document.getElementById('mktFilterState');

        const params = new URLSearchParams();
        if (currentMarketplaceModule && currentMarketplaceModule !== 'all') {
            params.set('module', currentMarketplaceModule);
        }
        if (searchInput && searchInput.value.trim()) {
            params.set('search', searchInput.value.trim());
        }
        if (stateSelect && stateSelect.value !== 'all') {
            params.set('state', stateSelect.value);
        }

        const res = await fetch(`/api/marketplace/listings?${params.toString()}`);
        const data = await res.json();
        currentMarketplaceListings = data.items || [];
        renderMarketplaceListings(currentMarketplaceListings);
    } catch (e) {
        grid.innerHTML = `
            <div class="col-span-full py-12 text-center text-rose-500 font-bold">
                Failed to load marketplace listings. Please check server connection.
            </div>
        `;
    }
}

// Module display badges
function getModuleBadge(mod) {
    switch (mod) {
        case 'equipment_rental':
            return { name: 'Equipment Rental', icon: '', color: 'bg-amber-100 text-amber-900 border-amber-300' };
        case 'construction_services':
            return { name: 'Construction Services', icon: '', color: 'bg-indigo-100 text-indigo-900 border-indigo-300' };
        case 'agri_services':
            return { name: 'Agri Logistics', icon: '', color: 'bg-emerald-100 text-emerald-900 border-emerald-300' };
        case 'industrial_surplus':
            return { name: 'Industrial Surplus', icon: '', color: 'bg-rose-100 text-rose-900 border-rose-300' };
        default:
            return { name: 'Marketplace', icon: '', color: 'bg-slate-100 text-slate-800 border-slate-300' };
    }
}

// Render Listings Grid
function renderMarketplaceListings(items) {
    const grid = document.getElementById('marketplaceListingsGrid');
    if (!grid) return;

    if (!items || items.length === 0) {
        grid.innerHTML = `
            <div class="col-span-full py-16 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">
                <i class="fa-solid fa-box-open text-4xl mb-3 text-slate-300"></i>
                <h3 class="text-base font-bold text-slate-700">No Listings Found</h3>
                <p class="text-xs text-slate-400 mt-1 max-w-sm mx-auto">Try clearing search filters or click "Post Custom Demand" to submit an RFQ to verified suppliers.</p>
                <button onclick="openPostRfqModal()" class="mt-4 px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold rounded-xl shadow transition">
                    + Post Custom Requirement (RFQ)
                </button>
            </div>
        `;
        return;
    }

    grid.innerHTML = items.map(item => {
        const badge = getModuleBadge(item.module);
        const photo = item.photos && item.photos[0] ? item.photos[0] : 'https://images.unsplash.com/photo-1581094288338-2314dddb7ece?auto=format&fit=crop&w=800&q=80';
        
        // Attributes highlight chips
        let attrHtml = '';
        if (item.attributes) {
            const keys = Object.keys(item.attributes).slice(0, 3);
            attrHtml = keys.map(k => {
                const label = k.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
                const val = typeof item.attributes[k] === 'boolean' ? (item.attributes[k] ? 'Yes' : 'No') : String(item.attributes[k]);
                return `<span class="bg-slate-100 text-slate-700 text-[10px] px-2 py-0.5 rounded font-medium truncate max-w-[150px]">${label}: <b>${val}</b></span>`;
            }).join(' ');
        }

        const rateFormatted = item.pricing ? (item.pricing.formatted_rate || 'Pricing upon RFQ') : 'Pricing upon RFQ';
        const operatorInfo = item.pricing && item.pricing.operator_included ? 'Operator Included' : 'Self / Client Operator';
        const fuelInfo = item.pricing && item.pricing.fuel_terms ? item.pricing.fuel_terms.slice(0, 32) + '...' : 'Standard terms';

        return `
            <div class="bg-white rounded-2xl border border-slate-200/90 shadow-sm hover:shadow-xl transition-all duration-200 overflow-hidden flex flex-col justify-between group">
                <!-- Card Image Header -->
                <div class="relative h-48 w-full overflow-hidden bg-slate-900">
                    <img src="${photo}" alt="${item.title}" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1578575437130-527eed3abbec?auto=format&fit=crop&w=800&q=80';" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-black/30"></div>
                    
                    <!-- Badges -->
                    <div class="absolute top-3 left-3 flex items-center gap-1.5">
                        <span class="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border shadow-xs ${badge.color}">
                            ${badge.icon} ${badge.name}
                        </span>
                    </div>

                    <div class="absolute top-3 right-3">
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500 text-white shadow-xs flex items-center gap-1">
                            <i class="fa-solid fa-circle-check"></i> Verified
                        </span>
                    </div>

                    <div class="absolute bottom-3 left-3 right-3 text-white">
                        <span class="text-[10px] font-mono text-cyan-300 font-bold uppercase tracking-wider">${item.category}</span>
                        <h3 class="text-sm font-black line-clamp-1 text-white drop-shadow-sm">${item.title}</h3>
                    </div>
                </div>

                <!-- Card Body -->
                <div class="p-4 flex-grow flex flex-col justify-between space-y-3">
                    <div>
                        <!-- Provider & Location -->
                        <div class="flex items-center justify-between text-xs text-slate-600 mb-2">
                            <span class="font-bold text-slate-800 truncate max-w-[170px]" title="${item.company_name}">
                                ${item.company_name}
                            </span>
                            <span class="text-[11px] text-slate-500 flex items-center gap-1">
                                <i class="fa-solid fa-location-dot text-rose-500"></i> ${item.location ? item.location.city + ', ' + item.location.state : 'India'}
                            </span>
                        </div>

                        <p class="text-xs text-slate-500 line-clamp-2 leading-relaxed mb-3">
                            ${item.description || 'Verified industrial & construction supply listing.'}
                        </p>

                        <!-- Attribute Chips -->
                        <div class="flex flex-wrap gap-1.5 mb-2">
                            ${attrHtml}
                        </div>
                    </div>

                    <!-- Pricing Box -->
                    <div class="bg-slate-50 p-2.5 rounded-xl border border-slate-200/80">
                        <div class="flex items-center justify-between">
                            <span class="text-[10px] uppercase font-bold text-slate-400">Standard Rate</span>
                            <span class="text-[10px] font-bold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded">${operatorInfo}</span>
                        </div>
                        <div class="text-sm sm:text-base font-black text-slate-900 mt-0.5 truncate">
                            ${rateFormatted}
                        </div>
                        <div class="text-[10px] text-slate-400 truncate mt-0.5" title="${fuelInfo}">
                            Fuel: ${fuelInfo}
                        </div>
                    </div>
                </div>

                <!-- Card Action Footer -->
                <div class="p-3.5 bg-slate-50/70 border-t border-slate-100 flex items-center gap-2">
                    <button onclick="openListingDetailModal('${item.id}')" class="flex-1 py-2 px-3 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 transition shadow-xs flex items-center justify-center gap-1.5">
                        <i class="fa-solid fa-circle-info text-cyan-600"></i>
                        <span>Details & Terms</span>
                    </button>
                    <button onclick="openPostRfqModal('${item.id}')" class="flex-1 py-2 px-3 rounded-xl text-xs font-black text-white bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 transition shadow-sm flex items-center justify-center gap-1.5">
                        <i class="fa-solid fa-paper-plane"></i>
                        <span>Request Quote</span>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

// Open Listing Detail Modal
async function openListingDetailModal(id) {
    const modal = document.getElementById('mktListingDetailModal');
    if (!modal) return;
    modal.classList.remove('hidden');

    const body = document.getElementById('mktListingDetailBody');
    body.innerHTML = `
        <div class="py-12 text-center text-slate-400">
            <i class="fa-solid fa-circle-notch fa-spin text-3xl text-cyan-500 mb-2"></i>
            <p class="font-bold">Loading detailed specifications & inspection terms...</p>
        </div>
    `;

    try {
        const res = await fetch(`/api/marketplace/listings/${id}`);
        const item = await res.json();

        const badge = getModuleBadge(item.module);
        const photo = item.photos && item.photos[0] ? item.photos[0] : '';

        // Table rows for attributes
        let attrRows = '';
        if (item.attributes) {
            attrRows = Object.entries(item.attributes).map(([k, v]) => {
                const label = k.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
                const val = typeof v === 'boolean' ? (v ? 'Yes / Certified' : 'No') : String(v);
                return `
                    <tr class="border-b border-slate-100 text-xs">
                        <td class="py-2 px-3 font-semibold text-slate-600 bg-slate-50 w-1/3">${label}</td>
                        <td class="py-2 px-3 font-bold text-slate-900">${val}</td>
                    </tr>
                `;
            }).join('');
        }

        // Inspection checklist
        const inspectionList = (item.inspection_checklist_template || [
            'Physical body damage / scratch check',
            'Operating hour meter verification before handover',
            'Hydraulic oil and fluid leakage inspection',
            'Operator driving license verification',
            'Both parties digital sign-off and photo proof'
        ]).map(t => `<li class="flex items-center gap-2"><i class="fa-solid fa-check-circle text-emerald-500 text-xs"></i> <span>${t}</span></li>`).join('');

        body.innerHTML = `
            <div class="space-y-6">
                <!-- Header Card -->
                <div class="flex flex-col md:flex-row gap-5 items-start">
                    <img src="${photo}" class="w-full md:w-64 h-48 object-cover rounded-xl border border-slate-200 shadow-sm">
                    <div class="flex-grow space-y-2">
                        <div class="flex items-center gap-2">
                            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${badge.color}">${badge.icon} ${badge.name}</span>
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">Verified KYC & GST</span>
                        </div>
                        <h2 class="text-xl font-black text-slate-900">${item.title}</h2>
                        <p class="text-xs text-slate-500 leading-relaxed">${item.description}</p>
                        
                        <div class="pt-2 flex flex-wrap gap-4 text-xs">
                            <div><span class="text-slate-400">Provider:</span> <b class="text-slate-800">${item.company_name}</b></div>
                            <div><span class="text-slate-400">Location:</span> <b class="text-slate-800">${item.location ? item.location.city + ', ' + item.location.state : 'All-India'}</b></div>
                            <div><span class="text-slate-400">Availability:</span> <b class="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">Immediate Mobilization</b></div>
                        </div>
                    </div>
                </div>

                <!-- Pricing & Terms Grid -->
                <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div class="p-3.5 bg-cyan-50/60 rounded-xl border border-cyan-200">
                        <p class="text-[10px] font-bold uppercase text-cyan-800">Commercial Rates</p>
                        <h4 class="text-lg font-black text-cyan-950 mt-1">${item.pricing ? (item.pricing.formatted_rate || 'As per RFQ') : 'As per RFQ'}</h4>
                        <p class="text-[11px] text-cyan-700 mt-1">${item.pricing && item.pricing.rate_monthly ? 'Monthly: ₹ ' + item.pricing.rate_monthly.toLocaleString() : 'Negotiable for long-term'}</p>
                    </div>
                    <div class="p-3.5 bg-amber-50/60 rounded-xl border border-amber-200">
                        <p class="text-[10px] font-bold uppercase text-amber-800">Mobilization & Security</p>
                        <h4 class="text-sm font-black text-amber-950 mt-1">Deposit: ₹ ${item.pricing && item.pricing.security_deposit ? item.pricing.security_deposit.toLocaleString() : '25,000'}</h4>
                        <p class="text-[11px] text-amber-700 mt-1">Base mobilization: ₹ ${item.pricing && item.pricing.mobilization_base ? item.pricing.mobilization_base.toLocaleString() : '5,000'}</p>
                    </div>
                    <div class="p-3.5 bg-emerald-50/60 rounded-xl border border-emerald-200">
                        <p class="text-[10px] font-bold uppercase text-emerald-800">Operator & Fuel Policy</p>
                        <h4 class="text-sm font-black text-emerald-950 mt-1">${item.pricing && item.pricing.operator_included ? 'Certified Operator Included' : 'Self-Arranged Operator'}</h4>
                        <p class="text-[11px] text-emerald-700 mt-1">${item.pricing && item.pricing.fuel_terms ? item.pricing.fuel_terms : 'Client provides fuel'}</p>
                    </div>
                </div>

                <!-- Technical Specification Table -->
                <div>
                    <h4 class="text-xs font-black text-slate-800 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                        <i class="fa-solid fa-list-check text-cyan-600"></i> Technical Specifications & Credentials
                    </h4>
                    <div class="overflow-hidden border border-slate-200 rounded-xl">
                        <table class="w-full text-left">
                            <tbody>
                                ${attrRows}
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- Digital Inspection Guarantee -->
                <div class="bg-slate-900 text-white p-4 rounded-xl border border-slate-700 space-y-2">
                    <h4 class="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                        <i class="fa-solid fa-shield-halved"></i> TradeOS Pre-Handover Digital Inspection Guarantee
                    </h4>
                    <p class="text-xs text-slate-300">
                        All rentals and deliveries require digital inspection verification before fund release.
                    </p>
                    <ul class="text-xs text-slate-300 space-y-1.5 pt-1">
                        ${inspectionList}
                    </ul>
                </div>

                <!-- Action Footer -->
                <div class="pt-2 flex justify-end gap-3">
                    <button onclick="closeMktModal('mktListingDetailModal')" class="px-5 py-2.5 rounded-xl text-xs font-bold border border-slate-300 text-slate-700 hover:bg-slate-100">
                        Close
                    </button>
                    <button onclick="closeMktModal('mktListingDetailModal'); openPostRfqModal('${item.id}');" class="px-6 py-2.5 rounded-xl text-xs font-black bg-cyan-600 hover:bg-cyan-500 text-white shadow-lg transition">
                        Proceed to Request Quotation (RFQ)
                    </button>
                </div>
            </div>
        `;
    } catch (e) {
        body.innerHTML = `<p class="text-rose-500 py-6 text-center font-bold">Error loading listing details.</p>`;
    }
}

// Open Post RFQ Modal
function openPostRfqModal(prefillListingId = null) {
    const modal = document.getElementById('mktPostRfqModal');
    if (!modal) return;
    modal.classList.remove('hidden');

    if (prefillListingId && currentMarketplaceListings) {
        const item = currentMarketplaceListings.find(l => l.id === prefillListingId);
        if (item) {
            document.getElementById('rfqModuleSelect').value = item.module;
            document.getElementById('rfqTitleInput').value = `Requirement for ${item.title}`;
            document.getElementById('rfqCategoryInput').value = item.category;
            if (item.location) {
                document.getElementById('rfqCityInput').value = item.location.city || '';
                document.getElementById('rfqStateInput').value = item.location.state || '';
            }
        }
    }
}

// Submit Post RFQ Form
async function submitPostRfqForm(e) {
    e.preventDefault();

    const module = document.getElementById('rfqModuleSelect').value;
    const title = document.getElementById('rfqTitleInput').value.trim();
    const category = document.getElementById('rfqCategoryInput').value.trim();
    const buyerName = document.getElementById('rfqBuyerNameInput').value.trim();
    const buyerContact = document.getElementById('rfqBuyerContactInput').value.trim();
    const city = document.getElementById('rfqCityInput').value.trim();
    const state = document.getElementById('rfqStateInput').value.trim();
    const startDate = document.getElementById('rfqStartDateInput').value;
    const deadline = document.getElementById('rfqDeadlineInput').value;
    const budget = document.getElementById('rfqBudgetInput').value.trim();
    const desc = document.getElementById('rfqDescInput').value.trim();

    if (!title || !buyerName || !city) {
        alert('Please fill in title, your company name, and location.');
        return;
    }

    try {
        const res = await fetch('/api/marketplace/rfq', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                module,
                category: category || 'General',
                title,
                buyer_name: buyerName,
                buyer_contact: buyerContact,
                location: { city, state },
                required_start_date: startDate,
                completion_deadline: deadline,
                budget_range: budget,
                description: desc
            })
        });

        const rfq = await res.json();
        closeMktModal('mktPostRfqModal');
        showMarketplaceToast(`RFQ #${rfq.rfq_no} submitted successfully! Broadcasted to verified providers.`);
        loadMarketplaceStats();
        openRfqWorkspaceModal();
    } catch(err) {
        alert('Error submitting RFQ: ' + err.message);
    }
}

// Open RFQ & Quotations Comparison Workspace Modal
async function openRfqWorkspaceModal() {
    const modal = document.getElementById('mktRfqWorkspaceModal');
    if (!modal) return;
    modal.classList.remove('hidden');

    const body = document.getElementById('mktRfqWorkspaceBody');
    body.innerHTML = `
        <div class="py-12 text-center text-slate-400">
            <i class="fa-solid fa-circle-notch fa-spin text-3xl text-cyan-500 mb-2"></i>
            <p class="font-bold">Loading active RFQs and side-by-side quotations...</p>
        </div>
    `;

    try {
        const res = await fetch('/api/marketplace/rfqs');
        const rfqs = await res.json();

        if (!rfqs || rfqs.length === 0) {
            body.innerHTML = `
                <div class="py-12 text-center text-slate-400">
                    <p class="font-bold">No active RFQs posted yet.</p>
                    <button onclick="closeMktModal('mktRfqWorkspaceModal'); openPostRfqModal();" class="mt-3 px-4 py-2 bg-cyan-600 text-white rounded-xl text-xs font-bold">
                        + Post Your First RFQ
                    </button>
                </div>
            `;
            return;
        }

        body.innerHTML = rfqs.map(rfq => {
            const quotesHtml = (rfq.quotes || []).length > 0 ? (rfq.quotes || []).map(q => `
                <div class="bg-white p-4 rounded-xl border border-cyan-500/30 shadow-md space-y-3">
                    <div class="flex items-center justify-between border-b pb-2">
                        <div>
                            <span class="text-[10px] font-mono text-cyan-600 font-bold uppercase">${q.quote_no}</span>
                            <h4 class="text-sm font-black text-slate-900">${q.company_name}</h4>
                        </div>
                        <span class="px-2 py-0.5 rounded text-[10px] font-bold ${q.status === 'accepted' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'} uppercase">
                            ${q.status}
                        </span>
                    </div>

                    <div class="text-xs space-y-1">
                        <div class="flex justify-between"><span class="text-slate-500">Base Amount:</span> <b class="text-slate-800">₹ ${q.base_amount ? q.base_amount.toLocaleString() : '0'}</b></div>
                        <div class="flex justify-between"><span class="text-slate-500">GST (18%):</span> <b class="text-slate-800">₹ ${q.taxes ? q.taxes.toLocaleString() : '0'}</b></div>
                        <div class="flex justify-between text-sm font-black text-slate-900 border-t pt-1">
                            <span>Total Quote:</span> <span class="text-cyan-700">${q.formatted_total}</span>
                        </div>
                    </div>

                    <div class="text-[11px] text-slate-600 bg-slate-50 p-2 rounded border">
                        <p><b>Timeline:</b> ${q.duration}</p>
                        <p class="mt-0.5"><b>Terms:</b> ${q.terms}</p>
                    </div>

                    ${q.status !== 'accepted' ? `
                        <button onclick="acceptQuoteAction('${rfq.id}', '${q.id}')" class="w-full py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black rounded-xl text-xs shadow transition flex items-center justify-center gap-1.5">
                            <i class="fa-solid fa-check"></i>
                            <span>Accept Quote & Generate Work Order</span>
                        </button>
                    ` : `
                        <div class="text-center py-1.5 bg-emerald-50 text-emerald-700 text-xs font-bold rounded-lg border border-emerald-200">
                            Work Order Issued
                        </div>
                    `}
                </div>
            `).join('') : `
                <div class="col-span-full py-4 px-4 bg-slate-50 rounded-xl text-xs text-slate-500 text-center border">
                    RFQ broadcasted to verified matching providers. Awaiting formal quotations.
                </div>
            `;

            return `
                <div class="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3">
                        <div>
                            <span class="text-xs font-mono font-bold text-cyan-700 uppercase">${rfq.rfq_no}</span>
                            <h3 class="text-base font-black text-slate-900">${rfq.title}</h3>
                            <p class="text-xs text-slate-500 mt-0.5">Buyer: <b>${rfq.buyer_name}</b> | Location: <b>${rfq.location ? rfq.location.city + ', ' + rfq.location.state : 'India'}</b> | Budget: <b>${rfq.budget_range}</b></p>
                        </div>
                        <span class="px-3 py-1 rounded-full text-xs font-bold bg-cyan-100 text-cyan-900 border border-cyan-300 self-start uppercase">
                            ${rfq.quotes_count} Quotations Received
                        </span>
                    </div>

                    <div>
                        <h4 class="text-xs font-black text-slate-700 uppercase tracking-wider mb-2">Side-by-Side Quotation Comparison</h4>
                        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                            ${quotesHtml}
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    } catch (e) {
        body.innerHTML = `<p class="text-rose-500 text-center py-6 font-bold">Error loading RFQ workspace.</p>`;
    }
}

// Accept Quote Action
async function acceptQuoteAction(rfqId, quoteId) {
    if (!confirm('Accept this quotation and generate an official TradeOS digital work order with milestone tracking?')) return;

    try {
        const res = await fetch('/api/marketplace/orders/accept-quote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rfq_id: rfqId, quote_id: quoteId })
        });
        const order = await res.json();
        
        closeMktModal('mktRfqWorkspaceModal');
        showMarketplaceToast(`Quotation Accepted! Work Order #${order.order_no} created.`);
        loadMarketplaceStats();
        openOrdersWorkspaceModal();
    } catch(e) {
        alert('Error accepting quote: ' + e.message);
    }
}

// Open Orders & Work Orders Execution Workspace
async function openOrdersWorkspaceModal() {
    const modal = document.getElementById('mktOrdersWorkspaceModal');
    if (!modal) return;
    modal.classList.remove('hidden');

    const body = document.getElementById('mktOrdersWorkspaceBody');
    body.innerHTML = `
        <div class="py-12 text-center text-slate-400">
            <i class="fa-solid fa-circle-notch fa-spin text-3xl text-emerald-500 mb-2"></i>
            <p class="font-bold">Loading active work orders, inspection sign-offs, and RA bills...</p>
        </div>
    `;

    try {
        const res = await fetch('/api/marketplace/orders');
        const orders = await res.json();

        if (!orders || orders.length === 0) {
            body.innerHTML = `
                <div class="py-12 text-center text-slate-400">
                    <p class="font-bold">No active work orders yet.</p>
                </div>
            `;
            return;
        }

        body.innerHTML = orders.map(ord => {
            const inspection = ord.inspection_checklist || {};
            const milestones = (ord.milestones || []).map(m => `
                <div class="flex items-center justify-between p-2.5 bg-white rounded-lg border text-xs">
                    <div>
                        <span class="font-bold text-slate-800">${m.id}: ${m.title}</span>
                        <div class="text-[11px] text-slate-500">Amount: ₹ ${m.amount.toLocaleString()} ${m.ra_bill ? '| RA Bill: ' + m.ra_bill : ''}</div>
                    </div>
                    <div>
                        ${m.status === 'approved' ? `
                            <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">Approved & Escrow Settled</span>
                        ` : `
                            <button onclick="submitMilestoneAction('${ord.id}', '${m.id}')" class="px-2.5 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold border border-indigo-200">
                                Verify & Approve RA Bill
                            </button>
                        `}
                    </div>
                </div>
            `).join('');

            return `
                <div class="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
                    <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b pb-3">
                        <div>
                            <span class="text-xs font-mono font-bold text-emerald-700 uppercase">${ord.order_no}</span>
                            <h3 class="text-base font-black text-slate-900">${ord.machine_title}</h3>
                            <p class="text-xs text-slate-500">Contractor: <b>${ord.provider_name}</b> | Buyer: <b>${ord.buyer_name}</b></p>
                        </div>
                        <div class="text-right">
                            <span class="text-sm font-black text-slate-900">Total: ₹ ${ord.total_amount ? ord.total_amount.toLocaleString() : '0'}</span>
                            <div class="text-[10px] text-emerald-700 font-bold">Deposit Paid: ₹ ${ord.deposit_paid ? ord.deposit_paid.toLocaleString() : '0'} (Platform Escrow)</div>
                        </div>
                    </div>

                    <!-- Inspection Handover Card -->
                    <div class="bg-cyan-50/60 p-3.5 rounded-xl border border-cyan-200 text-xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                        <div>
                            <span class="font-bold text-cyan-900 uppercase text-[10px] tracking-wide flex items-center gap-1">
                                <i class="fa-solid fa-clipboard-check text-cyan-600"></i> Pre-Handover Digital Inspection Checklist
                            </span>
                            <p class="text-cyan-800 mt-0.5">Starting Hour Meter: <b>${inspection.meter_reading_start || 'Verified'}</b> | Notes: ${inspection.condition_notes || 'All clear'}</p>
                        </div>
                        <button onclick="openInspectionModal('${ord.id}')" class="px-3 py-1.5 rounded-lg bg-cyan-600 text-white font-bold text-xs hover:bg-cyan-500 transition shadow-xs">
                            Update Meter / Handover Sign-off
                        </button>
                    </div>

                    <!-- Milestones & RA Bills -->
                    <div>
                        <h4 class="text-xs font-black text-slate-700 uppercase tracking-wider mb-2">Milestone Execution & RA Bills</h4>
                        <div class="space-y-2">
                            ${milestones}
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    } catch (e) {
        body.innerHTML = `<p class="text-rose-500 text-center py-6 font-bold">Error loading orders workspace.</p>`;
    }
}

// Approve milestone
async function submitMilestoneAction(orderId, milestoneId) {
    const ra = prompt('Enter Running Account (RA) Bill Reference Number:', 'RA-' + Math.floor(10 + Math.random() * 90));
    if (!ra) return;

    try {
        await fetch(`/api/marketplace/orders/${orderId}/milestone`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ milestone_id: milestoneId, status: 'approved', ra_bill: ra })
        });
        showMarketplaceToast(`Milestone ${milestoneId} approved with ${ra}. Escrow released.`);
        openOrdersWorkspaceModal();
        loadMarketplaceStats();
    } catch(e) {
        alert('Error: ' + e.message);
    }
}

// Open inspection modal
function openInspectionModal(orderId) {
    activeInspectionOrderId = orderId;
    const modal = document.getElementById('mktInspectionModal');
    if (modal) modal.classList.remove('hidden');
}

// Submit inspection form
async function submitHandoverInspection(e) {
    e.preventDefault();
    if (!activeInspectionOrderId) return;

    const meter = document.getElementById('inspectMeterInput').value.trim();
    const notes = document.getElementById('inspectNotesInput').value.trim();

    try {
        await fetch(`/api/marketplace/orders/${activeInspectionOrderId}/inspection`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ meter_reading: meter, condition_notes: notes })
        });
        closeMktModal('mktInspectionModal');
        showMarketplaceToast('Pre-handover inspection sign-off completed.');
        openOrdersWorkspaceModal();
    } catch(e) {
        alert('Error saving inspection: ' + e.message);
    }
}

// Open Add Listing Modal (Seller Hub)
function openAddListingModal() {
    const modal = document.getElementById('mktAddListingModal');
    if (modal) modal.classList.remove('hidden');
}

// Submit Add Listing Form
async function submitAddListingForm(e) {
    e.preventDefault();

    const module = document.getElementById('newListingModule').value;
    const title = document.getElementById('newListingTitle').value.trim();
    const category = document.getElementById('newListingCategory').value.trim();
    const company = document.getElementById('newListingCompany').value.trim();
    const city = document.getElementById('newListingCity').value.trim();
    const state = document.getElementById('newListingState').value.trim();
    const hourly = parseFloat(document.getElementById('newListingRateHourly').value) || 0;
    const daily = parseFloat(document.getElementById('newListingRateDaily').value) || 0;
    const desc = document.getElementById('newListingDesc').value.trim();
    const photo = document.getElementById('newListingPhoto').value.trim();

    if (!title || !company || !city) {
        alert('Please fill in title, company name, and location.');
        return;
    }

    try {
        const res = await fetch('/api/marketplace/listings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                module,
                category: category || 'General',
                title,
                company_name: company,
                description: desc,
                location: { city, state },
                pricing: {
                    rate_hourly: hourly,
                    rate_daily: daily,
                    formatted_rate: hourly > 0 ? `₹ ${hourly.toLocaleString()} / hr (or ₹ ${daily.toLocaleString()} / day)` : `₹ ${daily.toLocaleString()} / day`,
                    operator_included: true,
                    fuel_terms: 'As per contract'
                },
                photos: photo ? [photo] : []
            })
        });

        await res.json();
        closeMktModal('mktAddListingModal');
        showMarketplaceToast('New listing published successfully to TradeOS Marketplace!');
        loadMarketplaceStats();
        loadMarketplaceListings();
    } catch(e) {
        alert('Error adding listing: ' + e.message);
    }
}

// Open Platform Commission Ledger Modal
async function openLedgerModal() {
    const modal = document.getElementById('mktLedgerModal');
    if (!modal) return;
    modal.classList.remove('hidden');

    const body = document.getElementById('mktLedgerBody');
    body.innerHTML = `
        <div class="py-8 text-center text-slate-400">
            <i class="fa-solid fa-circle-notch fa-spin text-2xl text-purple-500 mb-2"></i>
            <p>Loading platform commission transactions...</p>
        </div>
    `;

    try {
        const res = await fetch('/api/marketplace/ledger');
        const txns = await res.json();

        if (!txns || txns.length === 0) {
            body.innerHTML = `<p class="text-center text-slate-400 py-6">No commission transactions recorded yet.</p>`;
            return;
        }

        body.innerHTML = `
            <div class="overflow-x-auto">
                <table class="w-full text-left text-xs border-collapse">
                    <thead>
                        <tr class="bg-slate-100 text-slate-700 font-bold border-b">
                            <th class="py-2.5 px-3">Txn ID</th>
                            <th class="py-2.5 px-3">Work Order</th>
                            <th class="py-2.5 px-3">Description</th>
                            <th class="py-2.5 px-3">Commission (3%)</th>
                            <th class="py-2.5 px-3">Invoice No</th>
                            <th class="py-2.5 px-3">Status</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                        ${txns.map(t => `
                            <tr>
                                <td class="py-2 px-3 font-mono font-bold text-slate-700">${t.id}</td>
                                <td class="py-2 px-3 font-mono text-cyan-700 font-bold">${t.order_no}</td>
                                <td class="py-2 px-3 font-medium text-slate-800">${t.title}</td>
                                <td class="py-2 px-3 font-black text-emerald-700">${t.formatted_amount}</td>
                                <td class="py-2 px-3 font-mono text-slate-500">${t.invoice_no}</td>
                                <td class="py-2 px-3"><span class="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 uppercase">${t.status}</span></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    } catch(e) {
        body.innerHTML = `<p class="text-rose-500 text-center py-4">Error loading ledger.</p>`;
    }
}
