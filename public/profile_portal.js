/**
 * TradeOS 6-Role Onboarding, My Profile & Test-Mode KYC Verification + Public Partner Directory
 *
 * Roles supported:
 *  1. buyer_contractor   - Bidder / EPC Contractor
 *  2. subcontractor      - Specialized Subcontractor
 *  3. equipment_rental   - Machinery / Equipment Owner
 *  4. materials_supplier - Material Supplier
 *  5. labour_contractor  - Labour / Manpower Contractor
 *  6. financier          - Project Financier (EMD / BG)
 */
(function () {
    const ROLE_META = {
        buyer_contractor: { label: 'Bidder / EPC', fullName: 'Bidder / EPC Contractor', icon: 'fa-solid fa-helmet-safety', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
        subcontractor: { label: 'Subcontractor', fullName: 'Specialized Subcontractor', icon: 'fa-solid fa-trowel-bricks', badge: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
        equipment_rental: { label: 'Machinery / Fleet', fullName: 'Machinery / Equipment Owner', icon: 'fa-solid fa-truck-monster', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
        materials_supplier: { label: 'Material Supplier', fullName: 'Building Material Supplier', icon: 'fa-solid fa-cubes-stacked', badge: 'bg-blue-100 text-blue-800 border-blue-200' },
        labour_contractor: { label: 'Labour / Crew', fullName: 'Labour & Manpower Contractor', icon: 'fa-solid fa-users-gear', badge: 'bg-teal-100 text-teal-800 border-teal-200' },
        financier: { label: 'Financier (EMD/BG)', fullName: 'Project Financier & Surety', icon: 'fa-solid fa-hand-holding-dollar', badge: 'bg-purple-100 text-purple-800 border-purple-200' }
    };

    const INDIAN_STATES = [
        'Bihar', 'Delhi', 'Gujarat', 'Haryana', 'Jharkhand', 'Karnataka', 'Kerala',
        'Madhya Pradesh', 'Maharashtra', 'Odisha', 'Punjab', 'Rajasthan',
        'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Assam', 'Chhattisgarh', 'Andhra Pradesh'
    ];

    let activeProfile = null;
    let activeMeta = null;
    let currentProfileTab = 'business';
    let currentDirRole = 'all';

    function esc(s) {
        return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function notify(msg, type = 'info') {
        if (window.TradeOSAuth && typeof window.TradeOSAuth.showToast === 'function') {
            window.TradeOSAuth.showToast(msg, type);
        } else {
            alert(msg);
        }
    }

    function authHeaders() {
        return (window.TradeOSAuth && typeof window.TradeOSAuth.getAuthHeaders === 'function')
            ? window.TradeOSAuth.getAuthHeaders()
            : {};
    }

    function injectModalsOnce() {
        if (document.getElementById('myProfileModal')) return;

        const stateOptions = INDIAN_STATES.map(st => `<option value="${st}">${st}</option>`).join('');
        const roleOptions = Object.entries(ROLE_META).map(([k, v]) => `<option value="${k}">${v.fullName}</option>`).join('');

        const html = `
        <!-- Modal: My Profile, Role Details & Test-Mode KYC Verification -->
        <div id="myProfileModal" class="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-[60] hidden flex items-center justify-center p-2.5 sm:p-4" onclick="if(event.target===this) TradeOSProfile.closeProfileModal()">
            <div class="bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
                <!-- Header -->
                <div class="bg-slate-950 text-white px-5 py-4 flex items-center justify-between gap-3 border-b border-slate-800 shrink-0">
                    <div class="flex items-center gap-3 min-w-0">
                        <div class="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center text-lg font-black shrink-0" id="profHeaderAvatar">U</div>
                        <div class="min-w-0">
                            <div class="flex flex-wrap items-center gap-2">
                                <h3 id="profHeaderName" class="text-sm sm:text-base font-black tracking-tight truncate">My TradeOS Profile</h3>
                                <span id="profHeaderRoleBadge" class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">Bidder / EPC</span>
                                <span id="profHeaderKycBadge" class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/30">Pending Verification</span>
                            </div>
                            <div class="flex items-center gap-3 mt-1 text-[11px] text-slate-400">
                                <span id="profHeaderCompleteness">Profile Completeness: 50%</span>
                                <span>•</span>
                                <span id="profHeaderScore">Trust Score: 50/100</span>
                            </div>
                        </div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                        <button type="button" onclick="TradeOSProfile.closeProfileModal(); TradeOSProfile.openDirectoryModal('all');" class="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-slate-200 transition">
                            <i class="fa-solid fa-address-book text-emerald-400"></i> Partner Directory
                        </button>
                        <button type="button" onclick="TradeOSProfile.closeProfileModal()" class="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white flex items-center justify-center transition">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                </div>

                <!-- Test Mode Notice Banner -->
                <div class="bg-amber-50 border-b border-amber-200 px-5 py-2 flex items-center justify-between gap-2 text-[11px] text-amber-900 shrink-0">
                    <div class="flex items-center gap-2">
                        <span class="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-black text-[9px] uppercase tracking-wider shrink-0">TEST MODE</span>
                        <span class="font-semibold">Format validation, Masked Aadhaar Test OTP (<code class="font-mono font-bold bg-amber-100 px-1 rounded">123456</code>), &amp; Test Bank Verification active for Stage 1 demo. Live UIDAI/NPCI APIs plug in during Stage 3.</span>
                    </div>
                </div>

                <!-- Tabs -->
                <div class="bg-slate-50 border-b border-slate-200 px-4 pt-2 flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
                    <button type="button" id="profTab-business" onclick="TradeOSProfile.switchProfileTab('business')" class="px-3.5 py-2.5 text-xs font-black border-b-2 border-emerald-600 text-emerald-700 whitespace-nowrap transition"><i class="fa-solid fa-building mr-1.5"></i>1. Business Details</button>
                    <button type="button" id="profTab-role" onclick="TradeOSProfile.switchProfileTab('role')" class="px-3.5 py-2.5 text-xs font-bold border-b-2 border-transparent text-slate-500 hover:text-slate-900 whitespace-nowrap transition"><i class="fa-solid fa-toolbox mr-1.5"></i>2. Role Capabilities</button>
                    <button type="button" id="profTab-kyc" onclick="TradeOSProfile.switchProfileTab('kyc')" class="px-3.5 py-2.5 text-xs font-bold border-b-2 border-transparent text-slate-500 hover:text-slate-900 whitespace-nowrap transition"><i class="fa-solid fa-shield-halved mr-1.5"></i>3. KYC &amp; Bank (Test Mode)</button>
                    <button type="button" id="profTab-account" onclick="TradeOSProfile.switchProfileTab('account')" class="px-3.5 py-2.5 text-xs font-bold border-b-2 border-transparent text-slate-500 hover:text-slate-900 whitespace-nowrap transition"><i class="fa-solid fa-crown mr-1.5"></i>4. Account &amp; Plan</button>
                </div>

                <!-- Scrollable Content -->
                <div class="p-5 overflow-y-auto flex-1 space-y-5 bg-white">
                    <!-- TAB 1: BUSINESS DETAILS -->
                    <form id="profPane-business" onsubmit="TradeOSProfile.saveBusinessDetails(event)" class="space-y-4">
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div>
                                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Onboarding Role (6 Categories)</label>
                                <select id="pfStakeholderType" onchange="TradeOSProfile.onRoleChange()" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 bg-slate-50 focus:bg-white focus:border-emerald-500 outline-none">${roleOptions}</select>
                            </div>
                            <div>
                                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Company / Firm / Contractor Name *</label>
                                <input id="pfCompanyName" type="text" required placeholder="e.g. Bharat Infra Projects Pvt Ltd" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium outline-none focus:border-emerald-500">
                            </div>
                            <div>
                                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Contact Person *</label>
                                <input id="pfContactPerson" type="text" required placeholder="Full Name" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium outline-none focus:border-emerald-500">
                            </div>
                            <div>
                                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Designation</label>
                                <input id="pfDesignation" type="text" placeholder="Proprietor / Director / Partner" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium outline-none focus:border-emerald-500">
                            </div>
                            <div>
                                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Mobile Number *</label>
                                <input id="pfPhone" type="tel" required placeholder="+91 98XXXXXXXX" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium outline-none focus:border-emerald-500">
                            </div>
                            <div>
                                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Business Email *</label>
                                <input id="pfEmail" type="email" required placeholder="name@company.in" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium outline-none focus:border-emerald-500">
                            </div>
                            <div>
                                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">City *</label>
                                <input id="pfCity" type="text" required placeholder="Patna / Delhi / Mumbai" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium outline-none focus:border-emerald-500">
                            </div>
                            <div>
                                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">State *</label>
                                <select id="pfState" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white outline-none focus:border-emerald-500">${stateOptions}</select>
                            </div>
                            <div>
                                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Annual Turnover</label>
                                <select id="pfTurnover" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white outline-none focus:border-emerald-500">
                                    <option value="Under ₹ 1 Cr">Under ₹ 1 Cr</option>
                                    <option value="₹ 1 Cr - ₹ 5 Cr">₹ 1 Cr - ₹ 5 Cr</option>
                                    <option value="₹ 5 Cr - ₹ 25 Cr">₹ 5 Cr - ₹ 25 Cr</option>
                                    <option value="₹ 25 Cr - ₹ 100 Cr">₹ 25 Cr - ₹ 100 Cr</option>
                                    <option value="₹ 100 Cr+">₹ 100 Cr+</option>
                                </select>
                            </div>
                            <div>
                                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Established Year</label>
                                <input id="pfEstYear" type="number" min="1950" max="2026" placeholder="2018" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium outline-none focus:border-emerald-500">
                            </div>
                        </div>

                        <div>
                            <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Registered Office / Site Address</label>
                            <input id="pfAddress" type="text" placeholder="Full business address with Pincode" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium outline-none focus:border-emerald-500">
                        </div>

                        <div>
                            <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">Work Scope / Capabilities Summary</label>
                            <textarea id="pfScope" rows="2" placeholder="Describe your primary projects, supply strength, machinery fleet, or finance services..." class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium outline-none focus:border-emerald-500"></textarea>
                        </div>

                        <div>
                            <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1.5">Select Your Specialties (Visible in Partner Directory)</label>
                            <div id="pfCategoriesBox" class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-3 rounded-xl bg-slate-50 border border-slate-200 max-h-40 overflow-y-auto text-xs"></div>
                        </div>

                        <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                            <button type="submit" class="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-black transition shadow-sm">
                                <i class="fa-solid fa-floppy-disk mr-1.5"></i>Save Business Profile
                            </button>
                        </div>
                    </form>

                    <!-- TAB 2: ROLE-SPECIFIC DETAILS -->
                    <form id="profPane-role" onsubmit="TradeOSProfile.saveRoleCapabilities(event)" class="hidden space-y-4">
                        <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                            <div>
                                <p class="text-[10px] font-extrabold uppercase text-slate-400">Active Role Configuration</p>
                                <p id="pfRolePaneTitle" class="text-sm font-black text-slate-900 mt-0.5">Bidder / EPC Contractor</p>
                            </div>
                            <button type="button" onclick="TradeOSProfile.switchProfileTab('business')" class="text-[11px] font-bold text-emerald-700 hover:underline">Change Role</button>
                        </div>
                        <div id="pfRoleFieldsContainer" class="grid grid-cols-1 sm:grid-cols-2 gap-3.5"></div>
                        <div class="flex items-center justify-end pt-2 border-t border-slate-100">
                            <button type="submit" class="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-black transition shadow-sm">
                                <i class="fa-solid fa-check mr-1.5"></i>Save Role Capabilities
                            </button>
                        </div>
                    </form>

                    <!-- TAB 3: KYC & BANK VERIFICATION (TEST MODE) -->
                    <div id="profPane-kyc" class="hidden space-y-4">
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <!-- Card 1: GSTIN & PAN -->
                            <div class="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                                <div class="flex items-center justify-between">
                                    <h4 class="text-xs font-black text-slate-900"><i class="fa-solid fa-file-invoice text-emerald-600 mr-1.5"></i>GSTIN &amp; PAN Check</h4>
                                    <span id="kycBadgeGstin" class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-600">Not Verified</span>
                                </div>
                                <div class="space-y-2">
                                    <input id="kycGstinInput" type="text" maxlength="15" placeholder="15-digit GSTIN (e.g. 10AABCS8912K1Z4)" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono uppercase outline-none">
                                    <input id="kycPanInput" type="text" maxlength="10" placeholder="10-char PAN (e.g. AABCS8912K)" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono uppercase outline-none">
                                    <button type="button" onclick="TradeOSProfile.submitKycTest('gstin_pan')" class="w-full py-2 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold transition">Verify GSTIN &amp; PAN Format</button>
                                </div>
                            </div>

                            <!-- Card 2: Aadhaar Test OTP -->
                            <div class="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                                <div class="flex items-center justify-between">
                                    <h4 class="text-xs font-black text-slate-900"><i class="fa-solid fa-id-card text-indigo-600 mr-1.5"></i>Aadhaar eKYC (Test Mode)</h4>
                                    <span id="kycBadgeAadhaar" class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-600">Not Verified</span>
                                </div>
                                <p id="kycAadhaarMaskedInfo" class="text-[11px] text-slate-500">Only masked last 4 digits (XXXX-XXXX-1234) are stored.</p>
                                <div class="space-y-2">
                                    <div class="flex gap-2">
                                        <input id="kycAadhaarInput" type="text" maxlength="14" placeholder="12-digit Aadhaar No." class="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none">
                                        <button type="button" onclick="TradeOSProfile.sendTestAadhaarOtp()" class="px-3 py-2 rounded-xl bg-indigo-100 hover:bg-indigo-200 text-indigo-800 text-[11px] font-black whitespace-nowrap transition">Send Test OTP</button>
                                    </div>
                                    <div id="kycOtpRow" class="flex gap-2">
                                        <input id="kycAadhaarOtpInput" type="text" maxlength="6" placeholder="Test OTP: 123456" class="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none">
                                        <button type="button" onclick="TradeOSProfile.submitKycTest('aadhaar')" class="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold whitespace-nowrap transition">Verify OTP</button>
                                    </div>
                                </div>
                            </div>

                            <!-- Card 3: Bank Account & IFSC Test Penny-Drop -->
                            <div class="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                                <div class="flex items-center justify-between">
                                    <h4 class="text-xs font-black text-slate-900"><i class="fa-solid fa-building-columns text-blue-600 mr-1.5"></i>Bank Account Verification (Test)</h4>
                                    <span id="kycBadgeBank" class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-600">Not Verified</span>
                                </div>
                                <div class="grid grid-cols-2 gap-2">
                                    <input id="kycBankHolder" type="text" placeholder="Account Holder / Firm Name" class="col-span-2 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none">
                                    <input id="kycBankName" type="text" placeholder="Bank Name (e.g. SBI / HDFC)" class="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none">
                                    <input id="kycBankIfsc" type="text" maxlength="11" placeholder="IFSC (SBIN0001234)" class="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono uppercase outline-none">
                                    <input id="kycBankAcc" type="text" maxlength="20" placeholder="Account Number (masked on save)" class="col-span-2 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none">
                                </div>
                                <button type="button" onclick="TradeOSProfile.submitKycTest('bank')" class="w-full py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition">Run Test Penny-Drop &amp; Save</button>
                            </div>

                            <!-- Card 4: Supporting KYC Document Upload -->
                            <div class="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                                <div class="flex items-center justify-between">
                                    <h4 class="text-xs font-black text-slate-900"><i class="fa-solid fa-file-arrow-up text-amber-600 mr-1.5"></i>Upload Supporting Docs (Admin Review)</h4>
                                    <span id="kycDocsCount" class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700">0 files</span>
                                </div>
                                <select id="kycDocType" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold outline-none">
                                    <option value="GST Registration Certificate">GST Registration Certificate</option>
                                    <option value="Company PAN / Incorporation">Company PAN / Incorporation</option>
                                    <option value="Cancelled Bank Cheque">Cancelled Bank Cheque</option>
                                    <option value="MSME Udyam / EPF / CLRA License">MSME Udyam / EPF / CLRA License</option>
                                </select>
                                <input id="kycDocFile" type="file" accept=".pdf,.png,.jpg,.jpeg" class="w-full text-[11px] text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-[11px] file:font-bold file:bg-slate-900 file:text-white hover:file:bg-emerald-600">
                                <button type="button" onclick="TradeOSProfile.uploadKycDocMeta()" class="w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black transition">Submit Document for Admin Badge</button>
                                <div id="kycDocsList" class="space-y-1 text-[11px] text-slate-600"></div>
                            </div>
                        </div>
                    </div>

                    <!-- TAB 4: ACCOUNT, GST INVOICES & SUBSCRIPTION PLAN -->
                    <div id="profPane-account" class="hidden space-y-4">
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200">
                                <p class="text-[10px] font-extrabold uppercase text-slate-400">Account ID</p>
                                <p id="accUserId" class="text-xs font-mono font-bold text-slate-900 mt-1">-</p>
                            </div>
                            <div class="p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
                                <p class="text-[10px] font-extrabold uppercase text-emerald-700">Current Subscription</p>
                                <p id="accPlanName" class="text-sm font-black text-emerald-900 mt-1 uppercase">FREE</p>
                            </div>
                            <div class="p-4 rounded-2xl bg-amber-50 border border-amber-200">
                                <p class="text-[10px] font-extrabold uppercase text-amber-700">Directory Status</p>
                                <p id="accDirStatus" class="text-xs font-black text-amber-900 mt-1">Listed Publicly</p>
                            </div>
                        </div>
                        <div class="p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h4 class="text-xs font-black text-slate-900">Plan, Cancellation &amp; Support Controls</h4>
                                <p class="text-[11px] text-slate-500 mt-0.5">Test sandbox plan upgrade, self-serve subscription cancellation, printable GST invoices, or raise a support ticket.</p>
                            </div>
                            <div class="flex flex-wrap gap-2">
                                <button type="button" onclick="TradeOSProfile.closeProfileModal(); TradeOSAuth.openPlansModal();" class="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black transition"><i class="fa-solid fa-crown mr-1.5"></i>Test Upgrade Plan</button>
                                <button type="button" id="btnCancelSub" onclick="TradeOSProfile.cancelMySubscription()" class="hidden px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition"><i class="fa-solid fa-ban mr-1.5"></i>Cancel Subscription</button>
                                <button type="button" onclick="TradeOSProfile.closeProfileModal(); TradeOSLegal && TradeOSLegal.openSupportModal();" class="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold transition"><i class="fa-solid fa-headset mr-1.5"></i>Support Desk</button>
                            </div>
                        </div>
                        <div class="space-y-2">
                            <h4 class="text-xs font-black text-slate-900"><i class="fa-solid fa-file-invoice-dollar text-emerald-600 mr-1.5"></i>My GST Tax Invoices (SAC 998314)</h4>
                            <div id="accInvoicesList" class="space-y-2 text-xs text-slate-500">Loading invoices...</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- Modal: Public Verified Partner Directory (All 6 Roles) -->
        <div id="partnerDirectoryModal" class="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-[60] hidden flex items-center justify-center p-2.5 sm:p-4" onclick="if(event.target===this) TradeOSProfile.closeDirectoryModal()">
            <div class="bg-white rounded-3xl max-w-6xl w-full max-h-[92vh] shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
                <div class="bg-slate-950 text-white px-5 py-4 flex items-center justify-between gap-3 border-b border-slate-800 shrink-0">
                    <div>
                        <div class="flex items-center gap-2">
                            <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-black uppercase">6-Role B2B Network</span>
                            <span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30 text-[10px] font-bold">Test Mode Registry</span>
                        </div>
                        <h3 class="text-base sm:text-lg font-black tracking-tight mt-1">Verified Stakeholder &amp; Partner Directory</h3>
                    </div>
                    <div class="flex items-center gap-2">
                        <button type="button" onclick="TradeOSProfile.closeDirectoryModal(); TradeOSProfile.openJoinOrProfile();" class="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition">
                            <i class="fa-solid fa-user-plus mr-1"></i>List Your Profile
                        </button>
                        <button type="button" onclick="TradeOSProfile.closeDirectoryModal()" class="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white flex items-center justify-center transition">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                </div>

                <!-- 6-Role Filter Pills + Search -->
                <div class="bg-slate-50 border-b border-slate-200 px-5 py-3 space-y-2.5 shrink-0">
                    <div id="dirRolePills" class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        <button type="button" data-role="all" onclick="TradeOSProfile.filterDirectoryRole('all')" class="dir-pill px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-black whitespace-nowrap transition">All 6 Roles</button>
                        <button type="button" data-role="buyer_contractor" onclick="TradeOSProfile.filterDirectoryRole('buyer_contractor')" class="dir-pill px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-emerald-50 text-[11px] font-bold whitespace-nowrap transition">Bidder / EPC</button>
                        <button type="button" data-role="subcontractor" onclick="TradeOSProfile.filterDirectoryRole('subcontractor')" class="dir-pill px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-indigo-50 text-[11px] font-bold whitespace-nowrap transition">Subcontractors</button>
                        <button type="button" data-role="equipment_rental" onclick="TradeOSProfile.filterDirectoryRole('equipment_rental')" class="dir-pill px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-amber-50 text-[11px] font-bold whitespace-nowrap transition">Machinery / Fleet</button>
                        <button type="button" data-role="materials_supplier" onclick="TradeOSProfile.filterDirectoryRole('materials_supplier')" class="dir-pill px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-blue-50 text-[11px] font-bold whitespace-nowrap transition">Material Suppliers</button>
                        <button type="button" data-role="labour_contractor" onclick="TradeOSProfile.filterDirectoryRole('labour_contractor')" class="dir-pill px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-teal-50 text-[11px] font-bold whitespace-nowrap transition">Labour / Crew</button>
                        <button type="button" data-role="financier" onclick="TradeOSProfile.filterDirectoryRole('financier')" class="dir-pill px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-purple-50 text-[11px] font-bold whitespace-nowrap transition">Financiers (EMD/BG)</button>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                        <input id="dirSearchInput" type="text" oninput="TradeOSProfile.loadDirectory()" placeholder="Search company, trade, city, crane, TMT, labour, EMD..." class="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none focus:border-emerald-500">
                        <select id="dirStateFilter" onchange="TradeOSProfile.loadDirectory()" class="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold outline-none">
                            <option value="all">All States</option>
                            ${stateOptions}
                        </select>
                        <label class="flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer px-2">
                            <input id="dirVerifiedOnly" type="checkbox" onchange="TradeOSProfile.loadDirectory()" class="accent-emerald-600">
                            <span>Verified Only</span>
                        </label>
                        <span id="dirCountBadge" class="text-[11px] font-mono font-bold text-slate-500 ml-auto">Loading...</span>
                    </div>
                </div>

                <!-- Directory Cards Grid -->
                <div id="dirCardsGrid" class="p-5 overflow-y-auto flex-1 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 bg-slate-50/40"></div>
            </div>
        </div>
        `;

        document.body.insertAdjacentHTML('beforeend', html);
    }

    async function ensureMetaLoaded() {
        if (activeMeta) return activeMeta;
        try {
            const res = await fetch('/api/profiles/meta');
            activeMeta = await res.json();
        } catch {
            activeMeta = { types: ROLE_META, categoriesByType: {} };
        }
        return activeMeta;
    }

    function renderRoleCategories(roleKey, selectedCats = []) {
        const box = document.getElementById('pfCategoriesBox');
        if (!box) return;
        const cats = (activeMeta && activeMeta.categoriesByType && activeMeta.categoriesByType[roleKey]) || [];
        const sel = new Set(selectedCats || []);
        if (cats.length === 0) {
            box.innerHTML = '<p class="text-slate-400">No preset categories for this role.</p>';
            return;
        }
        box.innerHTML = cats.map(c => `
            <label class="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer">
                <input type="checkbox" value="${esc(c)}" class="pf-cat-cb accent-emerald-600" ${sel.has(c) ? 'checked' : ''}>
                <span class="text-slate-700 font-medium">${esc(c)}</span>
            </label>
        `).join('');
    }

    function renderRoleSpecificFields(roleKey, p) {
        const container = document.getElementById('pfRoleFieldsContainer');
        const titleEl = document.getElementById('pfRolePaneTitle');
        if (!container) return;
        const meta = ROLE_META[roleKey] || ROLE_META.buyer_contractor;
        if (titleEl) titleEl.innerHTML = `<i class="${meta.icon} mr-1.5 text-emerald-600"></i>${meta.fullName}`;

        const inp = (id, label, val, placeholder = '') => `
            <div>
                <label class="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">${label}</label>
                <input id="${id}" type="text" value="${esc(val || '')}" placeholder="${esc(placeholder)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium outline-none focus:border-emerald-500">
            </div>`;

        if (roleKey === 'equipment_rental') {
            const d = p.equipmentDetails || {};
            container.innerHTML =
                inp('rd_fleetSize', 'Total Fleet Units', p.fleetSize || d.fleetSize || '', 'e.g. 14') +
                inp('rd_machines', 'Primary Machinery List', d.machines || p.capacity || '', 'e.g. 50T Crane, 3x JCB 3DX, 2x Transit Mixers') +
                inp('rd_operators', 'Certified Operators Included', d.operatorsIncluded || 'Yes (with helper & fuel option)', 'Yes / No') +
                inp('rd_states', 'Mobilization Regions', d.mobilizationStates || p.state || '', 'e.g. Bihar, UP, Delhi NCR');
        } else if (roleKey === 'materials_supplier') {
            const d = p.materialsDetails || {};
            container.innerHTML =
                inp('rd_oems', 'Authorized OEM Brands Stocked', d.oemBrands || '', 'e.g. SAIL, Tata Tiscon, UltraTech, Polycab') +
                inp('rd_capacity', 'Monthly Supply Capacity', p.capacity || d.monthlyCapacity || '', 'e.g. 5,000 MT Steel / 40,000 Bags Cement') +
                inp('rd_warehouse', 'Warehouse / Yard Locations', d.warehouseCity || p.city || '', 'e.g. Patna, Varanasi, Gurugram') +
                inp('rd_credit', 'Payment / Credit Terms', d.creditTerms || '30-Day LC / RTGS on Dispatch', 'e.g. 30-Day LC');
        } else if (roleKey === 'subcontractor') {
            const d = p.subcontractorDetails || {};
            container.innerHTML =
                inp('rd_class', 'Contractor Class / Grade', d.contractorClass || 'Class-I / Grade A', 'e.g. Class-I PWD / NHAI') +
                inp('rd_maxPkg', 'Max Single Package Value', d.maxPackageValue || '', 'e.g. ₹ 15 Crore') +
                inp('rd_workforce', 'Skilled Crew & Engineers', p.workforce || d.crewSize || '', 'e.g. 85 Technicians + 4 Site Engineers') +
                inp('rd_projects', 'Key Completed Works', d.pastProjects || '', 'e.g. 4-Lane Highway Earthwork & Culverts');
        } else if (roleKey === 'labour_contractor') {
            const d = p.labourDetails || {};
            container.innerHTML =
                inp('rd_crew', 'Total Active Labour Crew Strength', d.crewStrength || p.workforce || '', 'e.g. 250 Skilled & Semi-Skilled') +
                inp('rd_epf', 'EPF Registration Number', d.epfRegNo || '', 'e.g. BRPAT1289451000') +
                inp('rd_esic', 'ESIC Registration Number', d.esicRegNo || '', 'e.g. 42000491820001099') +
                inp('rd_clra', 'CLRA Labour License & States', d.clraLicense || d.deploymentStates || '', 'e.g. CLRA/BR/2026 — Bihar, UP, NCR');
        } else if (roleKey === 'financier') {
            const d = p.financierDetails || {};
            container.innerHTML =
                inp('rd_reg', 'RBI / NBFC / Bank Reg. No.', d.rbiRegNo || '', 'e.g. N-14.03291 (NBFC)') +
                inp('rd_ticket', 'Facility Ticket Size (Min – Max)', d.ticketSize || '', 'e.g. ₹ 25 Lakh – ₹ 50 Crore') +
                inp('rd_products', 'Financial Products Offered', d.products || p.capacity || '', 'EMD Bid Bond, PBG, Invoice Discounting') +
                inp('rd_tat', 'Sanction Turnaround Time', d.turnaroundTime || '48 – 72 Hours', 'e.g. 48 Hours');
        } else {
            const d = p.buyerDetails || {};
            container.innerHTML =
                inp('rd_bidClass', 'Central / State Govt Bidder Class', d.bidderClass || 'Class-I EPC / Govt Registered', 'e.g. Class-I Civil & Electrical') +
                inp('rd_ministries', 'Target Ministries / Departments', d.targetPortals || 'Central Ministries, NHAI, Railways, State PWD & PSUs', 'Central, NHAI, PWD') +
                inp('rd_bidCap', 'Annual Bidding Capacity', p.capacity || d.biddingCapacity || '', 'e.g. ₹ 50 Crore') +
                inp('rd_msme', 'MSME Udyam / NSIC Number', d.udyamNo || '', 'e.g. UDYAM-BR-26-0012345');
        }
    }

    function populateProfileUI(p, user) {
        activeProfile = p;
        const roleMeta = ROLE_META[p.stakeholderType] || ROLE_META.buyer_contractor;
        document.getElementById('profHeaderAvatar').innerText = (p.companyName || p.contactPerson || 'U').charAt(0).toUpperCase();
        document.getElementById('profHeaderName').innerText = p.companyName || p.contactPerson || 'My TradeOS Profile';
        document.getElementById('profHeaderRoleBadge').innerText = roleMeta.label;

        const kycBadge = document.getElementById('profHeaderKycBadge');
        if (p.verifiedBadge || p.kycStatus === 'verified') {
            kycBadge.className = 'px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30';
            kycBadge.innerText = 'Verified Partner ✓';
        } else if (p.kycStatus === 'pending_admin_approval') {
            kycBadge.className = 'px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-400/30';
            kycBadge.innerText = 'Test Verified • Awaiting Admin';
        } else {
            kycBadge.className = 'px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/30';
            kycBadge.innerText = 'KYC Pending (Test Mode)';
        }

        document.getElementById('profHeaderCompleteness').innerText = `Completeness: ${p.profileCompleteness || 50}%`;
        document.getElementById('profHeaderScore').innerText = `Trust Score: ${p.verificationScore || 50}/100`;

        // Tab 1 fields
        document.getElementById('pfStakeholderType').value = p.stakeholderType || 'buyer_contractor';
        document.getElementById('pfCompanyName').value = p.companyName || '';
        document.getElementById('pfContactPerson').value = p.contactPerson || '';
        document.getElementById('pfDesignation').value = p.designation || '';
        document.getElementById('pfPhone').value = p.phone || '';
        document.getElementById('pfEmail').value = p.email || '';
        document.getElementById('pfCity').value = p.city || '';
        if (p.state) document.getElementById('pfState').value = p.state;
        document.getElementById('pfTurnover').value = p.annualTurnover || '₹ 5 Cr - ₹ 25 Cr';
        document.getElementById('pfEstYear').value = p.establishedYear || 2018;
        document.getElementById('pfAddress').value = p.address || '';
        document.getElementById('pfScope').value = p.operationalScope || '';
        renderRoleCategories(p.stakeholderType, p.categories || []);

        // Tab 2 fields
        renderRoleSpecificFields(p.stakeholderType, p);

        // Tab 3 KYC status
        const k = p.kycVerification || {};
        document.getElementById('kycGstinInput').value = p.gstin || '';
        document.getElementById('kycPanInput').value = p.pan || '';
        document.getElementById('kycBankHolder').value = k.bankAccountHolder || p.companyName || '';
        document.getElementById('kycBankName').value = k.bankName || '';
        document.getElementById('kycBankIfsc').value = k.bankIfsc || '';

        const setBadge = (id, verified, label) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.className = verified
                ? 'px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200'
                : 'px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-600';
            el.innerText = label;
        };
        setBadge('kycBadgeGstin', k.gstinStatus === 'format_verified' || !!p.gstin, (k.gstinStatus === 'format_verified' || p.gstin) ? 'Format Verified ✓' : 'Not Verified');
        setBadge('kycBadgeAadhaar', k.aadhaarStatus === 'test_verified', k.aadhaarStatus === 'test_verified' ? `Test Verified (${k.aadhaarMasked})` : 'Not Verified');
        setBadge('kycBadgeBank', k.bankStatus === 'test_verified', k.bankStatus === 'test_verified' ? `Test Verified (${k.bankAccountMasked})` : 'Not Verified');
        if (k.aadhaarMasked) {
            document.getElementById('kycAadhaarMaskedInfo').innerText = `Masked Aadhaar on file: ${k.aadhaarMasked} (Test Mode)`;
        }

        const docs = Array.isArray(k.uploadedDocs) ? k.uploadedDocs : [];
        document.getElementById('kycDocsCount').innerText = `${docs.length} file${docs.length === 1 ? '' : 's'}`;
        document.getElementById('kycDocsList').innerHTML = docs.map(d =>
            `<div class="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white border border-slate-200">
                <span class="truncate font-semibold text-slate-700"><i class="fa-solid fa-file-check text-emerald-600 mr-1.5"></i>${esc(d.docType)}: ${esc(d.fileName)}</span>
                <span class="text-[9px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded shrink-0">Admin Queue</span>
            </div>`
        ).join('');

        // Tab 4 Account
        const u = user || (window.TradeOSAuth && window.TradeOSAuth.getCurrentUser && window.TradeOSAuth.getCurrentUser()) || {};
        document.getElementById('accUserId').innerText = u.id || p.userId || '-';
        document.getElementById('accPlanName').innerText = `${(u.plan || 'free').toUpperCase()} PLAN`;
        document.getElementById('accDirStatus').innerText = (p.verifiedBadge ? 'Verified Public Listing ✓' : 'Active Public Listing (Pending Admin Badge)');
        const cancelBtn = document.getElementById('btnCancelSub');
        if (cancelBtn) {
            if (u.plan === 'pro' || u.plan === 'enterprise') cancelBtn.classList.remove('hidden');
            else cancelBtn.classList.add('hidden');
        }
        loadMyInvoices();
    }

    async function loadMyInvoices() {
        const box = document.getElementById('accInvoicesList');
        if (!box) return;
        try {
            const res = await fetch('/api/payments/history', { headers: authHeaders() });
            if (!res.ok) { box.innerHTML = '<p class="text-slate-400">No invoices yet.</p>'; return; }
            const data = await res.json();
            const list = data.payments || [];
            if (list.length === 0) {
                box.innerHTML = '<div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-500">No GST invoices yet. Complete a Sandbox Plan Upgrade to generate a printable GST Tax Invoice.</div>';
                return;
            }
            const token = localStorage.getItem('tradeos_auth_token') || '';
            box.innerHTML = list.map(inv => `
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <p class="font-mono font-bold text-slate-900">${esc(inv.invoiceId)} <span class="text-[10px] font-sans font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded ml-1">${esc(inv.planName || inv.planId)}</span></p>
                        <p class="text-[11px] text-slate-500 mt-0.5">Total: <strong>₹ ${Number(inv.totalAmount || 0).toLocaleString('en-IN')}</strong> (Incl. 18% GST) • ${new Date(inv.paidAt).toLocaleDateString('en-IN')}</p>
                    </div>
                    <a href="/api/payments/invoice/${encodeURIComponent(inv.invoiceId)}?format=html&token=${encodeURIComponent(token)}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-600 text-white text-[11px] font-bold transition">
                        <i class="fa-solid fa-print mr-1"></i>GST Invoice
                    </a>
                </div>
            `).join('');
        } catch {
            box.innerHTML = '<p class="text-slate-400">Could not load invoices.</p>';
        }
    }

    async function cancelMySubscription() {
        if (!confirm('Cancel your active subscription and revert to Free plan?')) return;
        try {
            const res = await fetch('/api/subscription/cancel', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...authHeaders() },
                body: JSON.stringify({ reason: 'User self-serve cancellation from Account Dashboard' })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Cancellation failed');
            if (window.TradeOSAuth && window.TradeOSAuth.syncSession) await window.TradeOSAuth.syncSession();
            notify('Subscription cancelled cleanly. Reverted to Free plan.', 'info');
            openProfileModal('account');
        } catch (err) {
            notify(err.message, 'error');
        }
    }

    async function openProfileModal(tab = 'business') {
        injectModalsOnce();
        const u = window.TradeOSAuth && window.TradeOSAuth.getCurrentUser ? window.TradeOSAuth.getCurrentUser() : null;
        if (!u) {
            if (window.TradeOSAuth) window.TradeOSAuth.openAuthModal('signup', 'Create your free profile to unlock Business Verification & Partner Directory.');
            return;
        }
        await ensureMetaLoaded();
        try {
            const res = await fetch('/api/profile/me', { headers: authHeaders() });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Could not load profile');
            populateProfileUI(data.profile, u);
            switchProfileTab(tab);
            document.getElementById('myProfileModal').classList.remove('hidden');
        } catch (err) {
            notify(err.message, 'error');
        }
    }

    function closeProfileModal() {
        const m = document.getElementById('myProfileModal');
        if (m) m.classList.add('hidden');
    }

    function switchProfileTab(tab) {
        currentProfileTab = tab;
        ['business', 'role', 'kyc', 'account'].forEach(t => {
            const btn = document.getElementById(`profTab-${t}`);
            const pane = document.getElementById(`profPane-${t}`);
            if (!btn || !pane) return;
            if (t === tab) {
                btn.className = 'px-3.5 py-2.5 text-xs font-black border-b-2 border-emerald-600 text-emerald-700 whitespace-nowrap transition';
                pane.classList.remove('hidden');
            } else {
                btn.className = 'px-3.5 py-2.5 text-xs font-bold border-b-2 border-transparent text-slate-500 hover:text-slate-900 whitespace-nowrap transition';
                pane.classList.add('hidden');
            }
        });
    }

    function onRoleChange() {
        const newRole = document.getElementById('pfStakeholderType').value;
        renderRoleCategories(newRole, []);
        if (activeProfile) {
            renderRoleSpecificFields(newRole, { ...activeProfile, stakeholderType: newRole });
        }
    }

    async function saveBusinessDetails(e) {
        e.preventDefault();
        const checkedCats = Array.from(document.querySelectorAll('.pf-cat-cb:checked')).map(cb => cb.value);
        const payload = {
            stakeholderType: document.getElementById('pfStakeholderType').value,
            companyName: document.getElementById('pfCompanyName').value.trim(),
            tradeName: document.getElementById('pfCompanyName').value.trim(),
            contactPerson: document.getElementById('pfContactPerson').value.trim(),
            designation: document.getElementById('pfDesignation').value.trim(),
            phone: document.getElementById('pfPhone').value.trim(),
            email: document.getElementById('pfEmail').value.trim(),
            city: document.getElementById('pfCity').value.trim(),
            state: document.getElementById('pfState').value,
            annualTurnover: document.getElementById('pfTurnover').value,
            establishedYear: Number(document.getElementById('pfEstYear').value) || 2018,
            address: document.getElementById('pfAddress').value.trim(),
            operationalScope: document.getElementById('pfScope').value.trim(),
            categories: checkedCats
        };
        try {
            const res = await fetch('/api/profile/me', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', ...authHeaders() },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Save failed');
            populateProfileUI(data.profile);
            notify('Business profile saved & updated in Partner Directory!', 'success');
            switchProfileTab('role');
        } catch (err) {
            notify(err.message, 'error');
        }
    }

    async function saveRoleCapabilities(e) {
        e.preventDefault();
        const roleKey = document.getElementById('pfStakeholderType').value;
        const g = id => (document.getElementById(id) ? document.getElementById(id).value.trim() : '');
        const payload = { stakeholderType: roleKey };

        if (roleKey === 'equipment_rental') {
            payload.fleetSize = parseInt(g('rd_fleetSize'), 10) || 0;
            payload.capacity = g('rd_machines');
            payload.equipmentDetails = { fleetSize: payload.fleetSize, machines: g('rd_machines'), operatorsIncluded: g('rd_operators'), mobilizationStates: g('rd_states') };
        } else if (roleKey === 'materials_supplier') {
            payload.capacity = g('rd_capacity');
            payload.materialsDetails = { oemBrands: g('rd_oems'), monthlyCapacity: g('rd_capacity'), warehouseCity: g('rd_warehouse'), creditTerms: g('rd_credit') };
        } else if (roleKey === 'subcontractor') {
            payload.workforce = g('rd_workforce');
            payload.subcontractorDetails = { contractorClass: g('rd_class'), maxPackageValue: g('rd_maxPkg'), crewSize: g('rd_workforce'), pastProjects: g('rd_projects') };
        } else if (roleKey === 'labour_contractor') {
            payload.workforce = g('rd_crew');
            payload.capacity = g('rd_crew');
            payload.labourDetails = { crewStrength: g('rd_crew'), epfRegNo: g('rd_epf'), esicRegNo: g('rd_esic'), clraLicense: g('rd_clra') };
        } else if (roleKey === 'financier') {
            payload.capacity = g('rd_products');
            payload.financierDetails = { rbiRegNo: g('rd_reg'), ticketSize: g('rd_ticket'), products: g('rd_products'), turnaroundTime: g('rd_tat') };
        } else {
            payload.capacity = g('rd_bidCap');
            payload.buyerDetails = { bidderClass: g('rd_bidClass'), targetPortals: g('rd_ministries'), biddingCapacity: g('rd_bidCap'), udyamNo: g('rd_msme') };
        }

        try {
            const res = await fetch('/api/profile/me', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', ...authHeaders() },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Save failed');
            populateProfileUI(data.profile);
            notify('Role capabilities saved! Next: complete Test-Mode KYC.', 'success');
            switchProfileTab('kyc');
        } catch (err) {
            notify(err.message, 'error');
        }
    }

    function sendTestAadhaarOtp() {
        const digits = (document.getElementById('kycAadhaarInput')?.value || '').replace(/\D/g, '');
        if (digits.length !== 12) {
            notify('Please enter a 12-digit Aadhaar number first.', 'error');
            return;
        }
        document.getElementById('kycAadhaarOtpInput').value = '123456';
        notify('TEST MODE: Simulated OTP 123456 generated. Click "Verify OTP" to complete masked check.', 'info');
    }

    async function submitKycTest(section) {
        const payload = {};
        if (section === 'gstin_pan') {
            const gstin = document.getElementById('kycGstinInput').value.trim();
            const pan = document.getElementById('kycPanInput').value.trim();
            if (!gstin && !pan) return notify('Enter GSTIN or PAN to verify.', 'error');
            if (gstin) payload.gstin = gstin;
            if (pan) payload.pan = pan;
        } else if (section === 'aadhaar') {
            payload.aadhaarNumber = document.getElementById('kycAadhaarInput').value.trim();
            payload.aadhaarOtp = document.getElementById('kycAadhaarOtpInput').value.trim() || '123456';
        } else if (section === 'bank') {
            payload.bankAccountHolder = document.getElementById('kycBankHolder').value.trim();
            payload.bankName = document.getElementById('kycBankName').value.trim();
            payload.bankIfsc = document.getElementById('kycBankIfsc').value.trim();
            payload.bankAccountNumber = document.getElementById('kycBankAcc').value.trim();
        }

        try {
            const res = await fetch('/api/profile/verify-kyc-test', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...authHeaders() },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Verification failed');
            populateProfileUI(data.profile);
            notify(data.message || 'Test-Mode verification saved!', 'success');
        } catch (err) {
            notify(err.message, 'error');
        }
    }

    async function uploadKycDocMeta() {
        const inp = document.getElementById('kycDocFile');
        const docType = document.getElementById('kycDocType').value;
        const file = inp && inp.files ? inp.files[0] : null;
        if (!file) return notify('Please choose a PDF or image document first.', 'error');

        try {
            const res = await fetch('/api/profile/verify-kyc-test', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...authHeaders() },
                body: JSON.stringify({
                    docUpload: {
                        docType,
                        fileName: file.name,
                        sizeKB: Math.max(1, Math.round(file.size / 1024))
                    }
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Upload failed');
            inp.value = '';
            populateProfileUI(data.profile);
            notify(data.message, 'success');
        } catch (err) {
            notify(err.message, 'error');
        }
    }

    // ---------------- PUBLIC VERIFIED PARTNER DIRECTORY ----------------
    async function openDirectoryModal(role = 'all') {
        injectModalsOnce();
        document.getElementById('partnerDirectoryModal').classList.remove('hidden');
        filterDirectoryRole(role);
    }

    function closeDirectoryModal() {
        const m = document.getElementById('partnerDirectoryModal');
        if (m) m.classList.add('hidden');
    }

    function openJoinOrProfile() {
        const u = window.TradeOSAuth && window.TradeOSAuth.getCurrentUser ? window.TradeOSAuth.getCurrentUser() : null;
        if (u) openProfileModal('business');
        else if (window.TradeOSAuth) window.TradeOSAuth.openAuthModal('signup', 'Register your business under any of the 6 procurement roles.');
    }

    function filterDirectoryRole(role) {
        currentDirRole = role || 'all';
        document.querySelectorAll('#dirRolePills .dir-pill').forEach(btn => {
            const active = btn.getAttribute('data-role') === currentDirRole;
            btn.className = active
                ? 'dir-pill px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-black whitespace-nowrap transition shadow-xs'
                : 'dir-pill px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 text-[11px] font-bold whitespace-nowrap transition';
        });
        loadDirectory();
    }

    async function loadDirectory() {
        const grid = document.getElementById('dirCardsGrid');
        const countEl = document.getElementById('dirCountBadge');
        if (!grid) return;

        const search = document.getElementById('dirSearchInput')?.value.trim() || '';
        const state = document.getElementById('dirStateFilter')?.value || 'all';
        const verified = document.getElementById('dirVerifiedOnly')?.checked ? 'true' : '';
        const qs = new URLSearchParams({ type: currentDirRole, search, state, verified, limit: '60' });

        try {
            const res = await fetch(`/api/profiles/directory?${qs.toString()}`);
            const data = await res.json();
            const list = data.profiles || [];
            if (countEl) countEl.innerText = `${data.total || list.length} Partners Found`;

            if (list.length === 0) {
                grid.innerHTML = `<div class="col-span-full text-center py-12 text-slate-500 text-xs">No partners matched this filter yet. Click <strong>List Your Profile</strong> above to register this role!</div>`;
                return;
            }

            grid.innerHTML = list.map(p => {
                const rm = ROLE_META[p.stakeholderType] || ROLE_META.buyer_contractor;
                const k = p.kycVerification || {};
                const tags = (p.categories || []).slice(0, 3).map(c => `<span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">${esc(c.slice(0, 32))}</span>`).join('');
                const kycPill = p.verifiedBadge
                    ? `<span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold"><i class="fa-solid fa-circle-check mr-1"></i>Verified</span>`
                    : (k.aadhaarStatus === 'test_verified' || k.bankStatus === 'test_verified'
                        ? `<span class="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold">Test KYC Done</span>`
                        : `<span class="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">Registered</span>`);
                return `
                    <div class="bg-white rounded-2xl border border-slate-200 hover:border-emerald-400 p-4 flex flex-col justify-between gap-3 shadow-2xs hover:shadow-md transition">
                        <div class="space-y-2">
                            <div class="flex items-center justify-between gap-2">
                                <span class="px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${rm.badge}"><i class="${rm.icon} mr-1"></i>${rm.label}</span>
                                ${kycPill}
                            </div>
                            <div>
                                <h4 class="text-sm font-black text-slate-900 leading-snug">${esc(p.companyName || p.contactPerson)}</h4>
                                <p class="text-[11px] text-slate-500 mt-0.5"><i class="fa-solid fa-location-dot text-slate-400 mr-1"></i>${esc([p.city, p.state].filter(Boolean).join(', ') || 'Pan-India')} • ${esc(p.annualTurnover || 'Verified Firm')}</p>
                            </div>
                            ${p.operationalScope ? `<p class="text-[11px] text-slate-600 line-clamp-2">${esc(p.operationalScope)}</p>` : ''}
                            ${tags ? `<div class="flex flex-wrap gap-1 pt-0.5">${tags}</div>` : ''}
                        </div>
                        <div class="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                            <div class="text-slate-600 font-semibold truncate">
                                <i class="fa-solid fa-phone text-emerald-600 mr-1"></i>${esc(p.phone || 'Contact via RFQ')}
                            </div>
                            <button type="button" onclick="TradeOSProfile.sendRfqToPartner('${esc(p.companyName || p.contactPerson)}', '${esc(rm.label)}')" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-600 text-white font-bold text-[10px] shrink-0 transition">
                                Send RFQ
                            </button>
                        </div>
                    </div>`;
            }).join('');
        } catch (err) {
            grid.innerHTML = `<div class="col-span-full text-center py-8 text-rose-600 text-xs">Failed to load directory: ${esc(err.message)}</div>`;
        }
    }

    function sendRfqToPartner(companyName, roleLabel) {
        closeDirectoryModal();
        if (typeof window.openPostRfqModal === 'function') {
            window.openPostRfqModal();
            setTimeout(() => {
                const titleInp = document.getElementById('rfqTitle') || document.querySelector('#postRfqModal input[type="text"]');
                if (titleInp && !titleInp.value) {
                    titleInp.value = `Direct Requirement for ${companyName} (${roleLabel})`;
                }
            }, 120);
        } else {
            notify(`Direct RFQ initiated for ${companyName} (${roleLabel})`, 'success');
        }
    }

    window.TradeOSProfile = {
        ROLE_META,
        openProfileModal,
        closeProfileModal,
        switchProfileTab,
        onRoleChange,
        saveBusinessDetails,
        saveRoleCapabilities,
        sendTestAadhaarOtp,
        submitKycTest,
        uploadKycDocMeta,
        loadMyInvoices,
        cancelMySubscription,
        openDirectoryModal,
        closeDirectoryModal,
        openJoinOrProfile,
        filterDirectoryRole,
        loadDirectory,
        sendRfqToPartner
    };

    window.addEventListener('DOMContentLoaded', injectModalsOnce);
})();
