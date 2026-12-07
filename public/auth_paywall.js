(function () {
    const TOKEN_KEY = 'tradeos_auth_token';

    const PLANS = {
        single: {
            id: 'single',
            title: 'Single Tender Unlock',
            period: 'One-time Pass • Instant Access',
            meta: 'Full Specifications, BOQ & Intelligence for 1 Tender',
            base: 199
        },
        pro: {
            id: 'pro',
            title: 'Contractor Pro Subscription',
            period: 'Monthly Billed • Instant Activation',
            meta: 'Unlimited Live Tenders, Awarded Rates, BOQs & CSV Export',
            base: 2499
        },
        enterprise: {
            id: 'enterprise',
            title: 'Enterprise EPC Suite',
            period: 'Monthly Billed • 5 Team Seats',
            meta: 'Multi-user EPC Desk, API Feed & Unlimited Extraction',
            base: 4999
        }
    };

    let currentUser = null;
    let currentToken = localStorage.getItem(TOKEN_KEY) || '';
    let pendingAction = null;
    let currentPaywallTender = null;
    let currentPaywallSource = 'live';
    let selectedCheckoutPlan = 'pro';
    let selectedPaymentMethod = 'upi';

    function formatINR(amount) {
        return '₹ ' + Number(amount).toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function showToast(message, type = 'info') {
        const existing = document.getElementById('tradeosAuthToast');
        if (existing) existing.remove();
        const toast = document.createElement('div');
        toast.id = 'tradeosAuthToast';
        const palette = type === 'success'
            ? 'bg-emerald-900 text-emerald-50 border-emerald-500'
            : type === 'error'
                ? 'bg-rose-900 text-rose-50 border-rose-500'
                : 'bg-slate-900 text-white border-cyan-500';
        toast.className = `fixed bottom-5 right-5 z-[100] px-4 py-3 rounded-xl border shadow-2xl text-xs font-bold flex items-center gap-2.5 max-w-sm ${palette}`;
        toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-circle-check text-emerald-400' : type === 'error' ? 'fa-circle-exclamation text-rose-400' : 'fa-circle-info text-cyan-400'}"></i><span>${message}</span>`;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 4000);
    }

    function getAuthHeaders() {
        return currentToken ? { Authorization: `Bearer ${currentToken}` } : {};
    }

    function getTenderId(t) {
        if (!t) return '';
        return t.tender_id || t.tender_no || t.gov_tender_id || t.tender_ref || t.id || '';
    }

    function isPaidUser() {
        return true;
    }

    function hasAccess() {
        return true;
    }

    function getCurrentUser() {
        return currentUser;
    }

    function renderNavbarAuth() {
        const container = document.getElementById('navbarAuthContainer');
        if (!container) return;

        if (!currentUser) {
            container.innerHTML = `
                <button type="button" onclick="TradeOSAuth.openAuthModal('signin')" class="px-3 py-2 rounded-xl text-slate-700 hover:text-slate-950 hover:bg-slate-100 font-bold text-xs transition whitespace-nowrap">
                    Sign In
                </button>
                <button type="button" onclick="TradeOSAuth.openAuthModal('signup')" class="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-xs shadow-sm transition whitespace-nowrap flex items-center gap-1.5">
                    <i class="fa-solid fa-user-plus text-[10px]"></i>
                    <span class="hidden sm:inline">Create Profile</span>
                    <span class="sm:hidden">Join</span>
                </button>
            `;
            return;
        }

        const firstName = String(currentUser.name || 'Member').split(' ')[0].slice(0, 14);
        const initial = firstName.charAt(0).toUpperCase();
        const roleLabels = {
            buyer_contractor: 'Bidder',
            subcontractor: 'Subcontractor',
            equipment_rental: 'Machinery',
            materials_supplier: 'Supplier',
            labour_contractor: 'Labour',
            financier: 'Financier'
        };
        const roleTag = roleLabels[currentUser.stakeholderType] || 'Member';
        const verifiedDot = (currentUser.profile && currentUser.profile.verifiedBadge)
            ? '<i class="fa-solid fa-circle-check text-emerald-500 text-[10px]" title="Verified Partner"></i>'
            : '';

        container.innerHTML = `
            <button type="button" onclick="TradeOSProfile && TradeOSProfile.openProfileModal('business')" class="flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-xl bg-slate-100 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-900 transition" title="Open My Profile & KYC Verification">
                <span class="w-6 h-6 rounded-lg bg-slate-900 text-emerald-400 font-black text-[11px] flex items-center justify-center shrink-0">${initial}</span>
                <span class="text-left leading-none hidden sm:block">
                    <span class="block text-[11px] font-black text-slate-900 flex items-center gap-1">${firstName} ${verifiedDot}</span>
                    <span class="block text-[9px] font-bold text-emerald-700 mt-0.5">${roleTag} • My Profile</span>
                </span>
            </button>
            <button type="button" onclick="TradeOSAuth.logout()" class="w-8 h-8 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 flex items-center justify-center transition" title="Sign Out">
                <i class="fa-solid fa-right-from-bracket text-xs"></i>
            </button>
        `;
    }

    async function syncSession() {
        if (!currentToken) {
            currentUser = null;
            renderNavbarAuth();
            return;
        }
        try {
            const res = await fetch('/api/auth/me', { headers: getAuthHeaders() });
            if (!res.ok) {
                currentToken = '';
                currentUser = null;
                localStorage.removeItem(TOKEN_KEY);
            } else {
                const data = await res.json();
                currentUser = data.user;
            }
        } catch {
            currentUser = null;
        }
        renderNavbarAuth();
    }

    function openAuthModal(tab = 'signin', noticeText = '') {
        const modal = document.getElementById('authModal');
        if (!modal) return;
        const noticeBox = document.getElementById('authModalNotice');
        const noticeSpan = document.getElementById('authNoticeText');
        if (noticeText && noticeBox && noticeSpan) {
            noticeSpan.innerText = noticeText;
            noticeBox.classList.remove('hidden');
        } else if (noticeBox) {
            noticeBox.classList.add('hidden');
        }
        switchAuthTab(tab);
        modal.classList.remove('hidden');
    }

    function closeAuthModal() {
        const modal = document.getElementById('authModal');
        if (modal) modal.classList.add('hidden');
    }

    function switchAuthTab(tab) {
        const signInForm = document.getElementById('formAuthSignin');
        const signUpForm = document.getElementById('formAuthSignup');
        const tabIn = document.getElementById('tabAuthSignin');
        const tabUp = document.getElementById('tabAuthSignup');
        if (!signInForm || !signUpForm) return;

        if (tab === 'signup') {
            signInForm.classList.add('hidden');
            signUpForm.classList.remove('hidden');
            tabUp.className = 'flex-1 py-2.5 text-center text-xs font-black border-b-2 border-cyan-600 text-cyan-600';
            tabIn.className = 'flex-1 py-2.5 text-center text-xs font-bold text-slate-500 hover:text-slate-800';
        } else {
            signUpForm.classList.add('hidden');
            signInForm.classList.remove('hidden');
            tabIn.className = 'flex-1 py-2.5 text-center text-xs font-black border-b-2 border-cyan-600 text-cyan-600';
            tabUp.className = 'flex-1 py-2.5 text-center text-xs font-bold text-slate-500 hover:text-slate-800';
        }
    }

    function openPaywallModal(tender, source = 'live', customMsg = '') {
        currentPaywallTender = tender;
        currentPaywallSource = source;
        const modal = document.getElementById('paywallModal');
        if (!modal) return;

        const id = getTenderId(tender) || 'TENDER';
        const title = tender?.work_title || tender?.title || tender?.item_nature || tender?.name || 'Protected Tender Record';
        const dept = tender?.unit_name || tender?.org_chain || tender?.department || tender?.organization || 'Government Department';
        const val = tender?.contract_value_formatted || tender?.awarded_value_formatted || tender?.estimated_cost ||
            (tender?.estimate_value ? '₹ ' + Number(tender.estimate_value).toLocaleString('en-IN') : 'Refer Notice');

        document.getElementById('pwTenderId').innerText = id;
        document.getElementById('pwTenderVal').innerText = val;
        document.getElementById('pwTenderTitle').innerText = title;
        document.getElementById('pwTenderDept').innerText = dept;
        if (customMsg) {
            document.getElementById('pwContextMessage').innerText = customMsg;
        } else if (source === 'awarded') {
            document.getElementById('pwContextMessage').innerText =
                'Winning contractor identity, L1/L2/L3 bid spread, and work order details require Single Unlock or Contractor Pro.';
        } else {
            document.getElementById('pwContextMessage').innerText =
                'Full authorized government specifications, BOQ documents, and official portal links require Single Unlock or Contractor Pro.';
        }

        modal.classList.remove('hidden');
    }

    function closePaywallModal() {
        const modal = document.getElementById('paywallModal');
        if (modal) modal.classList.add('hidden');
    }

    function openPlansModal() {
        const modal = document.getElementById('plansModal');
        if (modal) modal.classList.remove('hidden');
    }

    function closePlansModal() {
        const modal = document.getElementById('plansModal');
        if (modal) modal.classList.add('hidden');
    }

    function openCheckoutModal(planId = 'pro') {
        if (!currentUser) {
            pendingAction = { type: 'checkout', planId };
            openAuthModal('signin', 'Sign in or create an account before completing payment.');
            return;
        }
        selectedCheckoutPlan = PLANS[planId] ? planId : 'pro';
        const plan = PLANS[selectedCheckoutPlan];
        const gst = Number((plan.base * 0.18).toFixed(2));
        const total = Number((plan.base + gst).toFixed(2));

        document.getElementById('checkoutPlanTitle').innerText = plan.title;
        document.getElementById('checkoutPlanPeriod').innerText = plan.period;
        document.getElementById('checkoutItemMeta').innerText = plan.meta;
        document.getElementById('checkoutBasePrice').innerText = formatINR(plan.base);
        document.getElementById('checkoutGstPrice').innerText = formatINR(gst);
        document.getElementById('checkoutTotalPrice').innerText = formatINR(total);
        document.getElementById('btnPayAmountText').innerText = `Pay ${formatINR(total)}`;

        selectPaymentTab(selectedPaymentMethod);
        closePaywallModal();
        closePlansModal();
        const modal = document.getElementById('checkoutModal');
        if (modal) modal.classList.remove('hidden');
    }

    function closeCheckoutModal() {
        const modal = document.getElementById('checkoutModal');
        if (modal) modal.classList.add('hidden');
    }

    function selectPaymentTab(method) {
        selectedPaymentMethod = method;
        ['upi', 'card', 'netbanking'].forEach(m => {
            const tab = document.getElementById(`payTab-${m}`);
            const body = document.getElementById(`payBody-${m}`);
            if (!tab || !body) return;
            if (m === method) {
                tab.className = 'flex-1 py-2 text-xs font-bold border-b-2 border-emerald-600 text-emerald-700 bg-emerald-50/50';
                body.classList.remove('hidden');
            } else {
                tab.className = 'flex-1 py-2 text-xs font-medium text-slate-500 hover:text-slate-800';
                body.classList.add('hidden');
            }
        });
    }

    function proceedSingleUnlock() {
        if (!currentUser) {
            pendingAction = { type: 'checkout', planId: 'single' };
            closePaywallModal();
            openAuthModal('signin', 'Sign in to unlock this tender notice.');
            return;
        }
        openCheckoutModal('single');
    }

    function proceedProSubscribe() {
        if (!currentUser) {
            pendingAction = { type: 'checkout', planId: 'pro' };
            closePaywallModal();
            openAuthModal('signin', 'Sign in to upgrade to Contractor Pro.');
            return;
        }
        openCheckoutModal('pro');
    }

    async function fetchFullTender(tender, source) {
        if (tender && tender.bidders && tender.bidders.length > 0) return tender;
        const id = getTenderId(tender);
        if (!id || id.startsWith('ORG-') || tender._isTeaser) return tender;
        try {
            const type = source === 'awarded' ? 'awarded' : (window.currentTab || 'all_active');
            const res = await fetch(`/api/tenders/detail?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`, {
                headers: getAuthHeaders()
            });
            if (res.ok) {
                const data = await res.json();
                if (data && data.tender) return data.tender;
            }
        } catch {}
        return tender;
    }

    async function completePendingAction() {
        const action = pendingAction;
        if (!action) return;
        pendingAction = null;

        if (action.type === 'checkout') {
            openCheckoutModal(action.planId);
            return;
        }

        if (action.type === 'tender') {
            const tid = getTenderId(action.tender);
            if (hasAccess(tid)) {
                const full = await fetchFullTender(action.tender, action.source);
                action.onUnlocked(full);
            } else {
                pendingAction = action;
                openPaywallModal(action.tender, action.source);
            }
            return;
        }

        if (action.type === 'csv') {
            if (isPaidUser()) {
                action.onAllowed();
            } else {
                pendingAction = action;
                openPlansModal();
                showToast('Upgrade to Contractor Pro or Enterprise for bulk CSV export.', 'info');
            }
        }
    }

    async function submitLogin(e) {
        e.preventDefault();
        const identifier = document.getElementById('loginIdentifier')?.value.trim();
        const password = document.getElementById('loginPassword')?.value;
        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ identifier, password })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Login failed');
            currentToken = data.token;
            currentUser = data.user;
            localStorage.setItem(TOKEN_KEY, currentToken);
            renderNavbarAuth();
            closeAuthModal();
            showToast(`Signed in as ${currentUser.name}`, 'success');
            if (typeof window.loadTenders === 'function') window.loadTenders(window.currentPage || 1);
            await completePendingAction();
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    async function submitRegister(e) {
        e.preventDefault();
        const roleRadio = document.querySelector('input[name="regRole"]:checked');
        const payload = {
            stakeholderType: (roleRadio && roleRadio.value) || document.getElementById('regStakeholderType')?.value || 'buyer_contractor',
            name: document.getElementById('regName')?.value.trim(),
            company: document.getElementById('regCompany')?.value.trim(),
            email: document.getElementById('regEmail')?.value.trim(),
            phone: document.getElementById('regPhone')?.value.trim(),
            password: document.getElementById('regPassword')?.value,
            city: document.getElementById('regCity')?.value.trim() || '',
            state: document.getElementById('regState')?.value || 'Bihar',
            gstin: document.getElementById('regGstin')?.value.trim()
        };
        try {
            const res = await fetch('/api/auth/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Registration failed');
            currentToken = data.token;
            currentUser = data.user;
            localStorage.setItem(TOKEN_KEY, currentToken);
            renderNavbarAuth();
            closeAuthModal();
            showToast('Profile created! Complete your Role Capabilities & Test-Mode KYC verification.', 'success');
            if (pendingAction) {
                await completePendingAction();
            } else if (window.TradeOSProfile && typeof window.TradeOSProfile.openProfileModal === 'function') {
                setTimeout(() => window.TradeOSProfile.openProfileModal('role'), 180);
            }
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    async function demoLoginPro() {
        try {
            const res = await fetch('/api/auth/demo-pro', { method: 'POST' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Demo login failed');
            currentToken = data.token;
            currentUser = data.user;
            localStorage.setItem(TOKEN_KEY, currentToken);
            renderNavbarAuth();
            closeAuthModal();
            showToast('Signed in with Contractor Pro Demo access.', 'success');
            if (typeof window.loadTenders === 'function') window.loadTenders(window.currentPage || 1);
            await completePendingAction();
        } catch (err) {
            showToast(err.message, 'error');
        }
    }

    async function logout() {
        try {
            if (currentToken) {
                await fetch('/api/auth/logout', { method: 'POST', headers: getAuthHeaders() });
            }
        } catch {}
        currentToken = '';
        currentUser = null;
        pendingAction = null;
        localStorage.removeItem(TOKEN_KEY);
        renderNavbarAuth();
        showToast('Signed out.', 'info');
        if (typeof window.loadTenders === 'function') window.loadTenders(window.currentPage || 1);
    }

    async function executePayment() {
        const btn = document.getElementById('btnExecutePayment');
        const spinner = document.getElementById('paySpinner');
        if (btn) btn.disabled = true;
        if (spinner) spinner.classList.remove('hidden');

        try {
            const tenderId = selectedCheckoutPlan === 'single' ? getTenderId(currentPaywallTender) : null;
            const res = await fetch('/api/payments/checkout', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...getAuthHeaders()
                },
                body: JSON.stringify({
                    planId: selectedCheckoutPlan,
                    tenderId,
                    paymentMethod: selectedPaymentMethod
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Payment failed');

            currentUser = data.user;
            renderNavbarAuth();
            closeCheckoutModal();
            showToast(`Payment confirmed (${data.invoice.invoiceId}). Access unlocked.`, 'success');
            if (typeof window.loadTenders === 'function') window.loadTenders(window.currentPage || 1);
            await completePendingAction();
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            if (btn) btn.disabled = false;
            if (spinner) spinner.classList.add('hidden');
        }
    }

    async function verifyTenderAccess(tender, source, onUnlocked) {
        // Instant modal open: if tender already has details (which table rows do), show immediately!
        if (tender && (tender.tender_id || tender.work_title || tender.title || tender.bidders)) {
            onUnlocked(tender);
            return;
        }
        const full = await fetchFullTender(tender, source);
        onUnlocked(full);
    }

    function verifyCsvExport(onAllowed) {
        onAllowed();
    }

    window.TradeOSAuth = {
        getAuthHeaders,
        getCurrentUser,
        showToast,
        syncSession,
        isPaidUser,
        hasAccess,
        openAuthModal,
        closeAuthModal,
        switchAuthTab,
        openPaywallModal,
        closePaywallModal,
        openPlansModal,
        closePlansModal,
        openCheckoutModal,
        closeCheckoutModal,
        selectPaymentTab,
        proceedSingleUnlock,
        proceedProSubscribe,
        submitLogin,
        submitRegister,
        demoLoginPro,
        logout,
        executePayment,
        verifyTenderAccess,
        verifyCsvExport
    };

    window.addEventListener('DOMContentLoaded', syncSession);
})();
