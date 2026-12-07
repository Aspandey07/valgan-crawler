/**
 * TradeOS Legal Policies (Terms, Privacy, Refund & Cancellation) + Customer Support Desk UI
 */
(function () {
    const LEGAL_DOCS = {
        terms: {
            title: 'Terms of Service',
            updated: 'Effective: December 2026',
            body: `
                <p>Welcome to <strong>TradeOS India</strong>. By accessing or registering an account on this platform, you agree to the following commercial terms:</p>
                <ul class="list-disc pl-5 space-y-1.5 mt-2">
                    <li><strong>Official Portal Verification:</strong> TradeOS aggregates and indexes public government procurement notices and award records from authorized Central Government, State Government, and Public Sector Undertaking (PSU) procurement portals. Users must verify final corrigenda, BOQ amendments, and submission deadlines on the linked official government portal before submitting bids.</li>
                    <li><strong>Account &amp; Role Accuracy:</strong> Users registering under any of the 6 onboarding roles (Bidder/EPC, Subcontractor, Machinery Owner, Material Supplier, Labour Contractor, Financier) warrant that submitted company, GSTIN, PAN, and bank details belong to an authorized business entity.</li>
                    <li><strong>Permitted Use:</strong> Subscription access is licensed for internal bidding and procurement intelligence. Automated bulk reselling or unauthorized redistribution of exported datasets is prohibited.</li>
                    <li><strong>Governing Law:</strong> Governed by the laws of India, subject to the jurisdiction of courts in Gurugram / New Delhi, India.</li>
                </ul>`
        },
        privacy: {
            title: 'Privacy Policy & Data Protection (DPDP Act, 2023)',
            updated: 'Effective: December 2026',
            body: `
                <p>TradeOS is committed to protecting personal and business information in compliance with India's <strong>Digital Personal Data Protection (DPDP) Act, 2023</strong>:</p>
                <ul class="list-disc pl-5 space-y-1.5 mt-2">
                    <li><strong>Data Minimization &amp; Masking:</strong> We never store raw 12-digit Aadhaar numbers or full bank account numbers in plain text. Only masked references (e.g. <code>XXXX-XXXX-1234</code>) and verification status flags are retained after explicit user consent.</li>
                    <li><strong>Encrypted Transport:</strong> All traffic between your browser and TradeOS servers is encrypted via TLS 1.3 HTTPS. Passwords are stored using salted <code>scrypt</code> cryptographic hashes.</li>
                    <li><strong>Uploaded Tender Documents:</strong> Tender PDFs and images uploaded into the Procurement Desk chatbox are extracted in temporary memory/files and deleted immediately after analysis.</li>
                    <li><strong>Data Deletion Requests:</strong> Users may request account correction or erasure at any time via our Support Desk or <code>support@tradeos.in</code>.</li>
                </ul>`
        },
        refund: {
            title: 'Refund, Cancellation & GST Billing Policy',
            updated: 'Effective: December 2026',
            body: `
                <p>Transparent billing terms for TradeOS commercial plans (Single Tender Unlock, Contractor Pro, Enterprise EPC Suite):</p>
                <ul class="list-disc pl-5 space-y-1.5 mt-2">
                    <li><strong>GST Tax Invoices:</strong> All commercial subscriptions include 18% GST (SAC <code>998314</code> — CGST 9% + SGST 9% intra-state / IGST 18% inter-state). Printable GST invoices are available immediately under <em>My Profile &rarr; Account &amp; Plan</em>.</li>
                    <li><strong>Self-Serve Cancellation:</strong> Monthly plans can be cancelled anytime in one click from <em>My Profile &rarr; Account &amp; Plan &rarr; Cancel Subscription</em> with zero lock-in fees.</li>
                    <li><strong>Refund Eligibility:</strong> Duplicate charges or failed activations where funds were debited are refunded 100% to the original payment source within 5&ndash;7 business days. For first-time monthly subscriptions with zero bulk CSV exports, pro-rata / full refund requests raised within 48 hours via Support Desk are honoured.</li>
                    <li><strong>Sandbox Notice:</strong> During Stage 1/Staging acceptance, checkout operates strictly in Sandbox Test Mode with zero real charges.</li>
                </ul>`
        }
    };

    function esc(s) {
        return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function injectLegalAndSupportModals() {
        if (document.getElementById('tradeosLegalModal')) return;
        const html = `
        <!-- Legal Policies Modal -->
        <div id="tradeosLegalModal" class="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-[70] hidden flex items-center justify-center p-3 sm:p-4" onclick="if(event.target===this) TradeOSLegal.closeLegalModal()">
            <div class="bg-white rounded-3xl max-w-2xl w-full max-h-[86vh] shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
                <div class="bg-slate-950 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
                    <div>
                        <p id="legalDocMeta" class="text-[10px] font-bold uppercase tracking-wider text-emerald-400">Compliance &amp; Policy</p>
                        <h3 id="legalDocTitle" class="text-base font-black tracking-tight mt-0.5">Terms of Service</h3>
                    </div>
                    <button type="button" onclick="TradeOSLegal.closeLegalModal()" class="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white flex items-center justify-center transition"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div class="bg-slate-50 border-b border-slate-200 px-5 py-2 flex items-center gap-2 text-xs font-bold shrink-0">
                    <button type="button" onclick="TradeOSLegal.openLegalModal('terms')" id="legTab-terms" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white">Terms of Service</button>
                    <button type="button" onclick="TradeOSLegal.openLegalModal('privacy')" id="legTab-privacy" class="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700">Privacy Policy</button>
                    <button type="button" onclick="TradeOSLegal.openLegalModal('refund')" id="legTab-refund" class="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700">Refund &amp; GST</button>
                </div>
                <div id="legalDocBody" class="p-6 overflow-y-auto text-xs sm:text-sm text-slate-700 leading-relaxed space-y-2"></div>
            </div>
        </div>

        <!-- Customer Support Ticket Modal -->
        <div id="tradeosSupportModal" class="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-[70] hidden flex items-center justify-center p-3 sm:p-4" onclick="if(event.target===this) TradeOSLegal.closeSupportModal()">
            <div class="bg-white rounded-3xl max-w-2xl w-full max-h-[88vh] shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
                <div class="bg-slate-950 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
                    <div>
                        <p class="text-[10px] font-bold uppercase tracking-wider text-emerald-400">Customer Support Desk • 1800-120-8723</p>
                        <h3 class="text-base font-black tracking-tight mt-0.5">Raise a Support Ticket &amp; Track Resolution</h3>
                    </div>
                    <button type="button" onclick="TradeOSLegal.closeSupportModal()" class="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white flex items-center justify-center transition"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div class="p-5 overflow-y-auto space-y-5 flex-1">
                    <form onsubmit="TradeOSLegal.submitSupportTicket(event)" class="space-y-3">
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Your Name *</label>
                                <input id="supName" type="text" required placeholder="Full Name" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs outline-none focus:border-emerald-500">
                            </div>
                            <div>
                                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Email Address *</label>
                                <input id="supEmail" type="email" required placeholder="name@company.in" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs outline-none focus:border-emerald-500">
                            </div>
                            <div>
                                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Mobile (Optional)</label>
                                <input id="supPhone" type="tel" placeholder="+91 98XXXXXXXX" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs outline-none focus:border-emerald-500">
                            </div>
                            <div>
                                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Category</label>
                                <select id="supCategory" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white outline-none">
                                    <option value="Tender Data / Verification">Tender Data / Verification</option>
                                    <option value="KYC & Profile Verification">KYC &amp; Profile Verification</option>
                                    <option value="Billing, GST Invoice & Refund">Billing, GST Invoice &amp; Refund</option>
                                    <option value="Technical / Account Help">Technical / Account Help</option>
                                </select>
                            </div>
                        </div>
                        <div>
                            <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Subject *</label>
                            <input id="supSubject" type="text" required placeholder="Brief summary of your request" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs outline-none focus:border-emerald-500">
                        </div>
                        <div>
                            <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Details *</label>
                            <textarea id="supMessage" rows="3" required placeholder="Describe your query, Tender ID, or Invoice ID..." class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs outline-none focus:border-emerald-500"></textarea>
                        </div>
                        <button type="submit" class="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-black transition shadow-sm">
                            <i class="fa-solid fa-paper-plane mr-1.5"></i>Submit Support Ticket
                        </button>
                    </form>

                    <div id="supMyTicketsWrap" class="hidden pt-4 border-t border-slate-200 space-y-2">
                        <h4 class="text-xs font-black text-slate-900">My Support Tickets</h4>
                        <div id="supMyTicketsList" class="space-y-2"></div>
                    </div>
                </div>
            </div>
        </div>`;
        document.body.insertAdjacentHTML('beforeend', html);
    }

    function openLegalModal(docKey = 'terms') {
        injectLegalAndSupportModals();
        const doc = LEGAL_DOCS[docKey] || LEGAL_DOCS.terms;
        document.getElementById('legalDocTitle').innerText = doc.title;
        document.getElementById('legalDocMeta').innerText = doc.updated;
        document.getElementById('legalDocBody').innerHTML = doc.body;
        ['terms', 'privacy', 'refund'].forEach(k => {
            const btn = document.getElementById(`legTab-${k}`);
            if (btn) btn.className = k === docKey
                ? 'px-3 py-1.5 rounded-lg bg-slate-900 text-white'
                : 'px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100';
        });
        document.getElementById('tradeosLegalModal').classList.remove('hidden');
    }

    function closeLegalModal() {
        const m = document.getElementById('tradeosLegalModal');
        if (m) m.classList.add('hidden');
    }

    async function openSupportModal() {
        injectLegalAndSupportModals();
        const u = window.TradeOSAuth && window.TradeOSAuth.getCurrentUser ? window.TradeOSAuth.getCurrentUser() : null;
        if (u) {
            if (!document.getElementById('supName').value) document.getElementById('supName').value = u.name || '';
            if (!document.getElementById('supEmail').value) document.getElementById('supEmail').value = u.email || '';
            if (!document.getElementById('supPhone').value) document.getElementById('supPhone').value = u.phone || '';
            loadMyTickets();
        }
        document.getElementById('tradeosSupportModal').classList.remove('hidden');
    }

    function closeSupportModal() {
        const m = document.getElementById('tradeosSupportModal');
        if (m) m.classList.add('hidden');
    }

    async function loadMyTickets() {
        const headers = (window.TradeOSAuth && window.TradeOSAuth.getAuthHeaders) ? window.TradeOSAuth.getAuthHeaders() : {};
        if (!headers.Authorization) return;
        try {
            const res = await fetch('/api/support/tickets/me', { headers });
            if (!res.ok) return;
            const data = await res.json();
            const list = data.tickets || [];
            const wrap = document.getElementById('supMyTicketsWrap');
            const box = document.getElementById('supMyTicketsList');
            if (!wrap || !box) return;
            if (list.length === 0) {
                wrap.classList.add('hidden');
                return;
            }
            wrap.classList.remove('hidden');
            box.innerHTML = list.map(t => `
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div class="flex items-center justify-between gap-2">
                        <span class="font-mono font-bold text-slate-600">${esc(t.id)}</span>
                        <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase ${t.status === 'resolved' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${esc(t.status)}</span>
                    </div>
                    <p class="font-bold text-slate-900">${esc(t.subject)}</p>
                    <p class="text-[11px] text-slate-600">${esc(t.message)}</p>
                    ${t.adminReply ? `<p class="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-2 mt-1"><strong>Admin Reply:</strong> ${esc(t.adminReply)}</p>` : ''}
                </div>
            `).join('');
        } catch {}
    }

    async function submitSupportTicket(e) {
        e.preventDefault();
        const headers = {
            'Content-Type': 'application/json',
            ...((window.TradeOSAuth && window.TradeOSAuth.getAuthHeaders) ? window.TradeOSAuth.getAuthHeaders() : {})
        };
        try {
            const res = await fetch('/api/support/tickets', {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    name: document.getElementById('supName').value.trim(),
                    email: document.getElementById('supEmail').value.trim(),
                    phone: document.getElementById('supPhone').value.trim(),
                    category: document.getElementById('supCategory').value,
                    subject: document.getElementById('supSubject').value.trim(),
                    message: document.getElementById('supMessage').value.trim()
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Could not submit ticket');
            document.getElementById('supSubject').value = '';
            document.getElementById('supMessage').value = '';
            if (window.TradeOSAuth && window.TradeOSAuth.showToast) {
                window.TradeOSAuth.showToast(`Support ticket ${data.ticket.id} created!`, 'success');
            }
            loadMyTickets();
        } catch (err) {
            if (window.TradeOSAuth && window.TradeOSAuth.showToast) {
                window.TradeOSAuth.showToast(err.message, 'error');
            } else alert(err.message);
        }
    }

    window.TradeOSLegal = {
        openLegalModal,
        closeLegalModal,
        openSupportModal,
        closeSupportModal,
        submitSupportTicket
    };

    window.addEventListener('DOMContentLoaded', injectLegalAndSupportModals);
})();
