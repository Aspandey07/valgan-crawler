const profileService = require('./profile_service');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const PAYMENTS_FILE = path.join(DATA_DIR, 'payments.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const PLANS_FILE = path.join(DATA_DIR, 'plans_config.json');

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DEFAULT_PLANS = {
    free: {
        id: 'free',
        name: 'Free Contractor',
        price: 0,
        gstRate: 0.18,
        durationDays: 0,
        description: 'Public tender overview and marketplace browsing'
    },
    single: {
        id: 'single',
        name: 'Single Tender Unlock',
        price: 199,
        gstRate: 0.18,
        durationDays: 0,
        description: 'Full technical specifications, BOQ & winner intelligence for one tender'
    },
    pro: {
        id: 'pro',
        name: 'Contractor Pro',
        price: 2499,
        gstRate: 0.18,
        durationDays: 30,
        description: 'Unlimited Live & Awarded tender details, BOQs, L2/L3 bid spreads & CSV export'
    },
    enterprise: {
        id: 'enterprise',
        name: 'Enterprise EPC Suite',
        price: 4999,
        gstRate: 0.18,
        durationDays: 30,
        description: 'Multi-user EPC bidding desk, unlimited extraction & priority advisor'
    }
};

function getPlans() {
    const saved = loadJson(PLANS_FILE, null);
    if (!saved) return DEFAULT_PLANS;
    return {
        free: { ...DEFAULT_PLANS.free, ...(saved.free || {}) },
        single: { ...DEFAULT_PLANS.single, ...(saved.single || {}) },
        pro: { ...DEFAULT_PLANS.pro, ...(saved.pro || {}) },
        enterprise: { ...DEFAULT_PLANS.enterprise, ...(saved.enterprise || {}) }
    };
}

function updatePlans(updates) {
    const current = getPlans();
    for (const key of ['single', 'pro', 'enterprise']) {
        if (updates[key]) {
            const p = Number(updates[key].price);
            if (!isNaN(p) && p >= 0) current[key].price = p;
            if (updates[key].name) current[key].name = String(updates[key].name).trim();
            if (updates[key].description) current[key].description = String(updates[key].description).trim();
        }
    }
    saveJson(PLANS_FILE, current);
    return current;
}

function loadJson(filePath, fallback) {
    try {
        if (!fs.existsSync(filePath)) return fallback;
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
        return fallback;
    }
}

function saveJson(filePath, data) {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
    const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
    return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
    const [salt, key] = String(storedHash || '').split(':');
    if (!salt || !key) return false;
    const derived = crypto.scryptSync(String(password), salt, 64);
    const keyBuf = Buffer.from(key, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
}

function normalizeUser(user) {
    const now = Date.now();
    let plan = user.plan || 'free';
    if ((plan === 'pro' || plan === 'enterprise') && user.planExpiresAt && user.planExpiresAt < now) {
        plan = 'free';
    }
    const profile = (typeof profileService !== 'undefined') ? profileService.getProfileByUserId(user.id) : null;
    return {
        id: user.id,
        name: user.name,
        company: user.company || '',
        email: user.email,
        phone: user.phone || '',
        gstin: user.gstin || '',
        stakeholderType: user.stakeholderType || (profile ? profile.stakeholderType : 'buyer_contractor'),
        role: user.role || 'user',
        status: user.status || 'active',
        plan,
        planExpiresAt: user.planExpiresAt || null,
        unlockedTenders: Array.isArray(user.unlockedTenders) ? user.unlockedTenders : [],
        profile: profile || null,
        createdAt: user.createdAt
    };
}

function ensureDefaultAdmin() {
    const users = getUsers();
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@tradeos.in').toLowerCase();
    const adminPass = process.env.ADMIN_PASSWORD || 'Admin@2026';
    const existing = users.find(u => u.email === adminEmail);
    if (!existing) {
        users.push({
            id: 'USR-ADMIN-01',
            name: 'Platform Administrator',
            company: 'TradeOS Operations',
            email: adminEmail,
            phone: '18001208723',
            gstin: '',
            role: 'admin',
            status: 'active',
            passwordHash: hashPassword(adminPass),
            plan: 'enterprise',
            planExpiresAt: null,
            unlockedTenders: [],
            createdAt: new Date().toISOString()
        });
        saveUsers(users);
    } else if (existing.role !== 'admin') {
        existing.role = 'admin';
        existing.plan = 'enterprise';
        saveUsers(users);
    }
}

ensureDefaultAdmin();

function getUsers() {
    return loadJson(USERS_FILE, []);
}

function saveUsers(users) {
    saveJson(USERS_FILE, users);
}

function getSessions() {
    return loadJson(SESSIONS_FILE, {});
}

function saveSessions(sessions) {
    saveJson(SESSIONS_FILE, sessions);
}

function getPayments() {
    return loadJson(PAYMENTS_FILE, []);
}

function savePayments(payments) {
    saveJson(PAYMENTS_FILE, payments);
}

function createSession(userId) {
    const sessions = getSessions();
    const token = crypto.randomBytes(32).toString('hex');
    sessions[token] = {
        userId,
        createdAt: Date.now(),
        expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000
    };
    saveSessions(sessions);
    return token;
}

function getUserFromToken(token) {
    if (!token) return null;
    const sessions = getSessions();
    const session = sessions[token];
    if (!session || session.expiresAt < Date.now()) {
        if (session) {
            delete sessions[token];
            saveSessions(sessions);
        }
        return null;
    }
    const users = getUsers();
    const user = users.find(u => u.id === session.userId);
    return user ? normalizeUser(user) : null;
}

function register({ name, company, tradeName, email, phone, gstin, password, stakeholderType, city, state, categories }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPhone = String(phone || '').trim();
    if (!name || !cleanEmail || !password) {
        throw new Error('Name, email, and password are required.');
    }
    if (String(password).length < 6) {
        throw new Error('Password must be at least 6 characters.');
    }

    const users = getUsers();
    const exists = users.find(u =>
        u.email === cleanEmail || (cleanPhone && u.phone && u.phone === cleanPhone)
    );
    if (exists) {
        throw new Error('An account with this email or mobile number already exists.');
    }

    const user = {
        id: 'USR-' + crypto.randomBytes(6).toString('hex').toUpperCase(),
        name: String(name).trim(),
        company: String(company || '').trim(),
        email: cleanEmail,
        phone: cleanPhone,
        gstin: String(gstin || '').trim().toUpperCase(),
        stakeholderType: (stakeholderType && profileService.STAKEHOLDER_TYPES && profileService.STAKEHOLDER_TYPES[stakeholderType]) ? stakeholderType : 'buyer_contractor',
        passwordHash: hashPassword(password),
        plan: 'free',
        planExpiresAt: null,
        unlockedTenders: [],
        createdAt: new Date().toISOString()
    };

    users.push(user);
    saveUsers(users);

    // Create initial stakeholder profile
    if (typeof profileService !== 'undefined' && profileService.upsertProfile) {
        try {
            profileService.upsertProfile(user.id, {
                stakeholderType: user.stakeholderType,
                companyName: user.company,
                tradeName: tradeName || user.company,
                contactPerson: user.name,
                email: user.email,
                phone: user.phone,
                gstin: user.gstin,
                city: city || '',
                state: state || '',
                categories: Array.isArray(categories) ? categories : []
            });
        } catch(e) { console.error('Error auto-creating profile:', e.message); }
    }

    const token = createSession(user.id);
    const normalized = normalizeUser(user);
    return { token, user: normalized, profile: normalized.profile };
}

function login({ identifier, password }) {
    const idVal = String(identifier || '').trim().toLowerCase();
    if (!idVal || !password) {
        throw new Error('Email/mobile and password are required.');
    }
    const users = getUsers();
    const user = users.find(u => u.email === idVal || (u.phone && u.phone.toLowerCase() === idVal));
    if (!user || !verifyPassword(password, user.passwordHash)) {
        throw new Error('Invalid credentials. Please check your email/mobile and password.');
    }
    if (user.status === 'suspended') {
        throw new Error('This account has been suspended by the administrator.');
    }
    const token = createSession(user.id);
    const normalized = normalizeUser(user);
    return { token, user: normalized, profile: normalized.profile };
}

function demoLoginPro() {
    const users = getUsers();
    const demoEmail = 'rajesh@sharmainfra.in';
    let user = users.find(u => u.email === demoEmail);
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
    if (!user) {
        user = {
            id: 'USR-DEMO-PRO',
            name: 'Rajesh Sharma',
            company: 'Sharma Infra Projects Pvt Ltd',
            email: demoEmail,
            phone: '9876543210',
            gstin: '27AABCS1429B1Z5',
            passwordHash: hashPassword('Demo@2026'),
            plan: 'pro',
            planExpiresAt: expiresAt,
            unlockedTenders: [],
            createdAt: new Date().toISOString()
        };
        users.push(user);
    } else {
        user.plan = 'pro';
        user.planExpiresAt = expiresAt;
    }
    saveUsers(users);
    const token = createSession(user.id);
    const normalized = normalizeUser(user);
    return { token, user: normalized, profile: normalized.profile };
}

function logout(token) {
    if (!token) return;
    const sessions = getSessions();
    if (sessions[token]) {
        delete sessions[token];
        saveSessions(sessions);
    }
}

function checkout({ userId, planId, tenderId, paymentMethod }) {
    const plans = getPlans();
    const plan = plans[planId];
    if (!plan || planId === 'free') {
        throw new Error('Invalid paid plan selected.');
    }
    if (planId === 'single' && !tenderId) {
        throw new Error('Tender ID is required for single tender unlock.');
    }

    const users = getUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx === -1) {
        throw new Error('User account not found.');
    }

    const baseAmount = plan.price;
    const gstAmount = Number((baseAmount * plan.gstRate).toFixed(2));
    const totalAmount = Number((baseAmount + gstAmount).toFixed(2));
    const customerGstin = String(users[idx].gstin || '').trim().toUpperCase();
    const companyStateCode = String(process.env.COMPANY_STATE_CODE || '06');
    const isIntraState = customerGstin.startsWith(companyStateCode);
    const cgstAmount = isIntraState ? Number((gstAmount / 2).toFixed(2)) : 0;
    const sgstAmount = isIntraState ? Number((gstAmount / 2).toFixed(2)) : 0;
    const igstAmount = isIntraState ? 0 : gstAmount;

    if (planId === 'single') {
        if (!Array.isArray(users[idx].unlockedTenders)) {
            users[idx].unlockedTenders = [];
        }
        if (!users[idx].unlockedTenders.includes(tenderId)) {
            users[idx].unlockedTenders.push(tenderId);
        }
    } else {
        users[idx].plan = planId;
        users[idx].planExpiresAt = Date.now() + plan.durationDays * 24 * 60 * 60 * 1000;
        users[idx].planCancelledAt = null;
    }

    saveUsers(users);

    const invoice = {
        invoiceId: 'INV-' + Date.now().toString(36).toUpperCase() + '-' + crypto.randomBytes(2).toString('hex').toUpperCase(),
        transactionId: 'TXN-' + crypto.randomBytes(5).toString('hex').toUpperCase(),
        userId,
        customerName: users[idx].name,
        customerCompany: users[idx].company || '',
        customerEmail: users[idx].email,
        customerGstin,
        planId,
        planName: plan.name,
        tenderId: tenderId || null,
        paymentMethod: paymentMethod || 'upi',
        paymentMode: (process.env.PAYMENT_MODE || 'sandbox').toLowerCase() === 'live' ? 'LIVE' : 'SANDBOX_TEST',
        sacCode: '998314',
        taxType: isIntraState ? 'CGST+SGST (9%+9%)' : 'IGST (18%)',
        baseAmount,
        cgstAmount,
        sgstAmount,
        igstAmount,
        gstAmount,
        totalAmount,
        currency: 'INR',
        status: 'paid',
        paidAt: new Date().toISOString()
    };

    const payments = getPayments();
    payments.unshift(invoice);
    savePayments(payments);

    return {
        invoice,
        user: normalizeUser(users[idx])
    };
}

function cancelSubscription(userId, reason = '') {
    const users = getUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx === -1) throw new Error('User account not found.');
    const previousPlan = users[idx].plan || 'free';
    users[idx].plan = 'free';
    users[idx].planExpiresAt = null;
    users[idx].planCancelledAt = new Date().toISOString();
    users[idx].cancellationReason = String(reason || 'User requested cancellation').trim().slice(0, 200);
    saveUsers(users);
    return {
        success: true,
        previousPlan,
        cancelledAt: users[idx].planCancelledAt,
        user: normalizeUser(users[idx])
    };
}

function getInvoiceById(invoiceId, userId, isAdmin = false) {
    const inv = getPayments().find(p => p.invoiceId === invoiceId);
    if (!inv) return null;
    if (!isAdmin && inv.userId !== userId) return null;
    return inv;
}

function renderGstInvoiceHtml(inv) {
    const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const companyName = esc(process.env.COMPANY_LEGAL_NAME || 'TradeOS Technologies Pvt. Ltd.');
    const companyGstin = esc(process.env.COMPANY_GSTIN || '06AABCT8921P1Z4');
    const companyAddress = esc(process.env.COMPANY_ADDRESS || 'DLF Cyber City, Gurugram, Haryana 122002');
    const isSandbox = (inv.paymentMode || 'SANDBOX_TEST') !== 'LIVE';
    const fmt = n => '₹ ' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const cgst = inv.cgstAmount !== undefined ? inv.cgstAmount : 0;
    const sgst = inv.sgstAmount !== undefined ? inv.sgstAmount : 0;
    const igst = inv.igstAmount !== undefined ? inv.igstAmount : (inv.gstAmount || 0);
    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>GST Tax Invoice ${esc(inv.invoiceId)}</title>
<style>body{font-family:Segoe UI,Arial,sans-serif;background:#f8fafc;color:#0f172a;padding:24px;margin:0}
.box{max-width:740px;margin:0 auto;background:#fff;border:1px solid #cbd5e1;border-radius:12px;padding:28px;box-shadow:0 6px 24px rgba(15,23,42,.06)}
.banner{background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:8px 12px;border-radius:8px;font-size:12px;font-weight:700;margin-bottom:16px}
.row{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}
h1{margin:0;font-size:20px}table{width:100%;border-collapse:collapse;margin:18px 0;font-size:13px}
th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left}th{background:#0f172a;color:#fff}
.r{text-align:right}.btn{background:#0f172a;color:#fff;border:0;padding:10px 16px;border-radius:8px;font-weight:700;cursor:pointer}
@media print{.no-print{display:none}body{background:#fff;padding:0}.box{box-shadow:none;border:0}}</style></head><body>
<div class="box">
${isSandbox ? '<div class="banner">SANDBOX / TEST INVOICE — Generated in Staging Test Mode (No real money charged). Live GST invoices activate in Stage 3.</div>' : ''}
<div class="row"><div><h1>TAX INVOICE</h1><p style="margin:4px 0 0;font-size:12px;color:#475569"><strong>${companyName}</strong><br>${companyAddress}<br>GSTIN: <strong>${companyGstin}</strong> • SAC: ${esc(inv.sacCode || '998314')}</p></div>
<div style="text-align:right;font-size:12px"><strong>Invoice No:</strong> ${esc(inv.invoiceId)}<br><strong>Txn ID:</strong> ${esc(inv.transactionId)}<br><strong>Date:</strong> ${esc(new Date(inv.paidAt).toLocaleDateString('en-IN'))}<br><strong>Mode:</strong> ${esc(String(inv.paymentMethod || 'UPI').toUpperCase())}</div></div>
<hr style="border:0;border-top:1px solid #e2e8f0;margin:16px 0">
<div style="font-size:12px"><strong>Billed To:</strong> ${esc(inv.customerName || 'TradeOS Member')}${inv.customerCompany ? ' (' + esc(inv.customerCompany) + ')' : ''}<br>Email: ${esc(inv.customerEmail || '-')} • Customer GSTIN: <strong>${esc(inv.customerGstin || 'Unregistered / B2C')}</strong></div>
<table><thead><tr><th>Description of Service</th><th>SAC</th><th class="r">Taxable Value</th><th class="r">GST (18%)</th><th class="r">Total (INR)</th></tr></thead>
<tbody><tr><td>${esc(inv.planName || inv.planId)}${inv.tenderId ? ' — Tender ' + esc(inv.tenderId) : ' — TradeOS Digital Procurement Intelligence'}</td><td>${esc(inv.sacCode || '998314')}</td><td class="r">${fmt(inv.baseAmount)}</td><td class="r">${fmt(inv.gstAmount)}</td><td class="r"><strong>${fmt(inv.totalAmount)}</strong></td></tr></tbody></table>
<div style="font-size:12px;text-align:right;line-height:1.8">
${cgst > 0 ? `CGST (9%): ${fmt(cgst)}<br>SGST (9%): ${fmt(sgst)}<br>` : `IGST (18%): ${fmt(igst)}<br>`}
<strong style="font-size:15px">Grand Total: ${fmt(inv.totalAmount)}</strong></div>
<div class="no-print" style="margin-top:20px;text-align:right"><button class="btn" onclick="window.print()">Print / Save PDF Invoice</button></div>
</div></body></html>`;
}

function verifyWebhookSignature({ provider = 'razorpay', rawBody = '', signature = '' }) {
    const secret = provider === 'cashfree'
        ? (process.env.CASHFREE_WEBHOOK_SECRET || '')
        : (process.env.RAZORPAY_WEBHOOK_SECRET || '');
    if (!secret) {
        return { configured: false, valid: false, reason: `${provider} webhook secret not configured yet (Stage 3)` };
    }
    if (!signature) return { configured: true, valid: false, reason: 'Missing webhook signature header' };
    const expected = crypto.createHmac('sha256', secret).update(String(rawBody)).digest(provider === 'cashfree' ? 'base64' : 'hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(String(signature).trim());
    const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    return { configured: true, valid, reason: valid ? 'HMAC-SHA256 verified' : 'Invalid signature' };
}

function getUserPayments(userId) {
    return getPayments().filter(p => p.userId === userId);
}

function hasTenderAccess(user, tenderId) {
    if (!user) return false;
    if (user.plan === 'pro' || user.plan === 'enterprise') return true;
    if (tenderId && Array.isArray(user.unlockedTenders) && user.unlockedTenders.includes(tenderId)) {
        return true;
    }
    return false;
}

function hasBulkAccess(user) {
    return Boolean(user && (user.plan === 'pro' || user.plan === 'enterprise'));
}

function redactTenderForPublic(item, type, user) {
    const id = item.tender_id || item.tender_no || item.gov_tender_id || item.tender_ref || item.id;
    if (hasTenderAccess(user, id)) {
        return { ...item, _locked: false };
    }

    if (type === 'organisations') {
        return {
            ...item,
            contact_email: 'Protected (Pro Plan)',
            contact_phone: 'Protected (Pro Plan)',
            nodal_office_address: item.state_ut || 'India',
            top_contractors: [],
            _locked: true
        };
    }

    if (type === 'awarded' || type === 'igmk') {
        const redacted = { ...item };
        redacted.contractor_name = 'Locked - Login & Pay to View';
        redacted.awarded_person_name = 'Locked - Login & Pay to View';
        redacted.bidders = [];
        redacted.qualified_parties = 'Locked';
        redacted.disqualified_parties = 'Locked';
        redacted.detail_url = null;
        redacted.tender_url = null;
        redacted.remarks = 'Unlock full award intelligence to view remarks and L2/L3 bid spread.';
        redacted._locked = true;
        return redacted;
    }

    const redacted = { ...item };
    redacted.tender_url = null;
    redacted.detail_url = null;
    redacted.boq_items = [];
    redacted.documents = [];
    redacted.officer_contact = 'Locked';
    redacted._locked = true;
    return redacted;
}

function getAllUsersAdmin() {
    return getUsers().map(normalizeUser);
}

function updateUserAdmin(userId, updates) {
    const users = getUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx === -1) throw new Error('User not found.');
    const u = users[idx];

    if (updates.plan && ['free', 'pro', 'enterprise'].includes(updates.plan)) {
        u.plan = updates.plan;
        u.planExpiresAt = updates.plan === 'free'
            ? null
            : Date.now() + 30 * 24 * 60 * 60 * 1000;
    }
    if (updates.status && ['active', 'suspended'].includes(updates.status)) {
        u.status = updates.status;
    }
    if (updates.role && ['user', 'admin'].includes(updates.role)) {
        u.role = updates.role;
    }
    saveUsers(users);
    return normalizeUser(u);
}

function deleteUserAdmin(userId) {
    const users = getUsers();
    const target = users.find(u => u.id === userId);
    if (!target) throw new Error('User not found.');
    if (target.role === 'admin') throw new Error('Cannot delete an administrator account.');
    saveUsers(users.filter(u => u.id !== userId));
    return true;
}

function getAllPaymentsAdmin() {
    return getPayments();
}

module.exports = {
    get PLANS() { return getPlans(); },
    getPlans,
    updatePlans,
    register,
    login,
    demoLoginPro,
    logout,
    getUserFromToken,
    checkout,
    cancelSubscription,
    getUserPayments,
    getInvoiceById,
    renderGstInvoiceHtml,
    verifyWebhookSignature,
    getAllUsersAdmin,
    updateUserAdmin,
    deleteUserAdmin,
    getAllPaymentsAdmin,
    hasTenderAccess,
    hasBulkAccess,
    redactTenderForPublic
};
