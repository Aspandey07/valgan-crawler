/**
 * TradeOS Commercial Authentication & Subscription Service
 * Manages user accounts, tiered monetization plans (Free, Starter, Pro, Enterprise),
 * payments ledger, and tender unlock permissions.
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const PAYMENTS_FILE = path.join(DATA_DIR, 'payments.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Seed initial demo users if not present
function initUsers() {
    if (!fs.existsSync(USERS_FILE)) {
        const demoUsers = [
            {
                id: 'USR-1001',
                name: 'Rajesh Sharma',
                company_name: 'Sharma Infrastructure & Projects Ltd',
                email: 'rajesh@sharmainfra.in',
                phone: '+91 98765 43210',
                gstin: '07AAACS1429B1Z8',
                password_hash: 'demo123',
                plan: 'pro',
                plan_name: 'Contractor Pro Annual',
                plan_activated_at: new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString(),
                plan_expires_at: new Date(Date.now() + 335 * 24 * 3600 * 1000).toISOString(),
                unlocked_tenders: [],
                downloads_count: 48,
                created_at: new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString()
            },
            {
                id: 'USR-1002',
                name: 'Amit Patel',
                company_name: 'Patel Earthmovers & Construction',
                email: 'amit@patelearth.com',
                phone: '+91 98220 11223',
                gstin: '24AABCP5541L1Z2',
                password_hash: 'demo123',
                plan: 'free',
                plan_name: 'Free Visitor Tier',
                plan_activated_at: new Date().toISOString(),
                plan_expires_at: null,
                unlocked_tenders: [],
                downloads_count: 2,
                created_at: new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString()
            }
        ];
        fs.writeFileSync(USERS_FILE, JSON.stringify(demoUsers, null, 2), 'utf8');
    }

    if (!fs.existsSync(PAYMENTS_FILE)) {
        const initialPayments = [
            {
                id: 'PAY-ORD-901',
                user_id: 'USR-1001',
                user_name: 'Rajesh Sharma',
                company_name: 'Sharma Infrastructure & Projects Ltd',
                plan: 'pro',
                plan_name: 'Contractor Pro Annual',
                amount: 19999,
                gst_amount: 3599.82,
                total_amount: 23598.82,
                payment_method: 'UPI',
                payment_status: 'SUCCESS',
                payment_id: 'pay_upi_9823412710',
                created_at: new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString()
            }
        ];
        fs.writeFileSync(PAYMENTS_FILE, JSON.stringify(initialPayments, null, 2), 'utf8');
    }
}

initUsers();

function loadUsers() {
    try {
        if (!fs.existsSync(USERS_FILE)) return [];
        return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
    } catch (e) {
        return [];
    }
}

function saveUsers(users) {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

function loadPayments() {
    try {
        if (!fs.existsSync(PAYMENTS_FILE)) return [];
        return JSON.parse(fs.readFileSync(PAYMENTS_FILE, 'utf8'));
    } catch (e) {
        return [];
    }
}

function savePayments(payments) {
    fs.writeFileSync(PAYMENTS_FILE, JSON.stringify(payments, null, 2), 'utf8');
}

const authService = {
    // Pricing tiers definition
    getPlans() {
        return {
            plans: [
                {
                    id: 'free',
                    name: 'Free Visitor',
                    badge: 'Standard Access',
                    price_monthly: 0,
                    price_annual: 0,
                    formatted_price: '₹ 0',
                    features: [
                        'Search & filter 1,40,000+ live tenders overview',
                        'Search 54,500+ awarded contracts summary',
                        'Browse 4 vertical B2B marketplace listings',
                        '3 free tender specification previews per month',
                        'Basic email digest'
                    ],
                    limitations: [
                        'No direct BOQ Excel downloads',
                        'No winning contractor phone & address access',
                        'No competitor bid rate intelligence',
                        'No bulk Excel / CSV data export'
                    ],
                    cta: 'Current Plan',
                    popular: false
                },
                {
                    id: 'pro',
                    name: 'Contractor Pro',
                    badge: 'Most Popular for Bidders',
                    price_monthly: 2499,
                    price_annual: 19999,
                    formatted_price: '₹ 2,499 / mo',
                    annual_saving: 'Save 33% (₹ 19,999 / year)',
                    features: [
                        'Unlimited Live Tender & GePNIC BOQ downloads',
                        'Full 54,500+ Awarded Contracts intelligence & L1/L2/L3 bids',
                        'Direct Buyer & Winning Contractor verified contact details',
                        'Instant WhatsApp & Email alerts for matched tenders',
                        'Subcontracting and equipment lease project leads',
                        'Unlimited CSV / Excel bulk tender data extraction',
                        'Dedicated bidder phone support'
                    ],
                    limitations: [],
                    cta: 'Subscribe to Contractor Pro',
                    popular: true
                },
                {
                    id: 'enterprise',
                    name: 'Corporate & EPC Enterprise',
                    badge: 'For Large Companies',
                    price_monthly: 4999,
                    price_annual: 39999,
                    formatted_price: '₹ 4,999 / mo',
                    annual_saving: 'Save 33% (₹ 39,999 / year)',
                    features: [
                        'Everything in Contractor Pro',
                        'Up to 5 team user accounts & multi-login',
                        'Automated REST API access for ERP integration',
                        'Dedicated Senior Procurement Consultant',
                        'Custom state and PSU competitor market share reports',
                        'Pre-bid document legal & compliance sanity review'
                    ],
                    limitations: [],
                    cta: 'Get Enterprise Suite',
                    popular: false
                }
            ],
            single_unlock_price: 199,
            single_unlock_formatted: '₹ 199 / tender'
        };
    },

    // Register user
    register({ name, company_name, email, phone, password, gstin, state }) {
        if (!name || !email || !password) {
            throw new Error('Name, Email and Password are required.');
        }

        const users = loadUsers();
        const existing = users.find(u => u.email.toLowerCase() === email.toLowerCase() || (phone && u.phone === phone));
        if (existing) {
            throw new Error('An account with this Email or Phone number already exists. Please Sign In.');
        }

        const newUser = {
            id: 'USR-' + (1000 + users.length + 1),
            name: name.trim(),
            company_name: (company_name || name + ' Enterprises').trim(),
            email: email.trim().toLowerCase(),
            phone: (phone || '').trim(),
            gstin: (gstin || '').trim(),
            state: state || 'All India',
            password_hash: password,
            plan: 'free',
            plan_name: 'Free Visitor Tier',
            plan_activated_at: new Date().toISOString(),
            plan_expires_at: null,
            unlocked_tenders: [],
            downloads_count: 0,
            created_at: new Date().toISOString()
        };

        users.push(newUser);
        saveUsers(users);

        const { password_hash, ...safeUser } = newUser;
        return safeUser;
    },

    // Login user
    login({ identifier, password }) {
        if (!identifier || !password) {
            throw new Error('Email/Phone and Password are required.');
        }

        const users = loadUsers();
        const idLower = identifier.trim().toLowerCase();
        const user = users.find(u => 
            (u.email && u.email.toLowerCase() === idLower) || 
            (u.phone && u.phone.replace(/[\s-]/g, '') === idLower.replace(/[\s-]/g, ''))
        );

        if (!user || user.password_hash !== password) {
            throw new Error('Invalid Email/Phone or Password.');
        }

        const { password_hash, ...safeUser } = user;
        return safeUser;
    },

    // Get user details
    getUser(id) {
        const users = loadUsers();
        const user = users.find(u => u.id === id);
        if (!user) return null;
        const { password_hash, ...safeUser } = user;
        return safeUser;
    },

    // Upgrade plan / simulate checkout payment
    processSubscriptionPayment({ userId, planId, billingCycle = 'monthly', paymentMethod = 'UPI', transactionRef }) {
        const users = loadUsers();
        const user = users.find(u => u.id === userId);
        if (!user) throw new Error('User not found.');

        const plans = this.getPlans().plans;
        const targetPlan = plans.find(p => p.id === planId);
        if (!targetPlan || targetPlan.id === 'free') {
            throw new Error('Invalid subscription plan.');
        }

        const isAnnual = billingCycle === 'annual';
        const basePrice = isAnnual ? targetPlan.price_annual : targetPlan.price_monthly;
        const gst = parseFloat((basePrice * 0.18).toFixed(2));
        const total = parseFloat((basePrice + gst).toFixed(2));

        const durationDays = isAnnual ? 365 : 30;
        const now = new Date();
        const expiresAt = new Date(now.getTime() + durationDays * 24 * 3600 * 1000);

        // Update user
        user.plan = targetPlan.id;
        user.plan_name = targetPlan.name + (isAnnual ? ' Annual' : ' Monthly');
        user.plan_activated_at = now.toISOString();
        user.plan_expires_at = expiresAt.toISOString();

        saveUsers(users);

        // Record payment
        const payments = loadPayments();
        const newPayment = {
            id: 'PAY-ORD-' + (900 + payments.length + 1),
            user_id: user.id,
            user_name: user.name,
            company_name: user.company_name,
            plan: targetPlan.id,
            plan_name: user.plan_name,
            amount: basePrice,
            gst_amount: gst,
            total_amount: total,
            payment_method: paymentMethod,
            payment_status: 'SUCCESS',
            payment_id: transactionRef || 'pay_' + Math.random().toString(36).substring(2, 12),
            created_at: now.toISOString()
        };

        payments.push(newPayment);
        savePayments(payments);

        const { password_hash, ...safeUser } = user;
        return {
            user: safeUser,
            payment: newPayment
        };
    },

    // Unlock a single tender (₹ 199 pay-per-view)
    unlockTender({ userId, tenderId, tenderTitle, paymentMethod = 'UPI' }) {
        const users = loadUsers();
        const user = users.find(u => u.id === userId);
        if (!user) throw new Error('User not found.');

        if (!user.unlocked_tenders) user.unlocked_tenders = [];
        if (!user.unlocked_tenders.includes(tenderId)) {
            user.unlocked_tenders.push(tenderId);
        }

        saveUsers(users);

        // Record payment for single unlock
        const payments = loadPayments();
        const paymentRecord = {
            id: 'PAY-TND-' + (8000 + payments.length + 1),
            user_id: user.id,
            user_name: user.name,
            company_name: user.company_name,
            plan: 'single_unlock',
            plan_name: 'Single Tender Document Unlock',
            tender_id: tenderId,
            tender_title: tenderTitle || 'Government Tender Document',
            amount: 199,
            gst_amount: 35.82,
            total_amount: 234.82,
            payment_method: paymentMethod,
            payment_status: 'SUCCESS',
            payment_id: 'pay_tnd_' + Math.random().toString(36).substring(2, 12),
            created_at: new Date().toISOString()
        };

        payments.push(paymentRecord);
        savePayments(payments);

        const { password_hash, ...safeUser } = user;
        return {
            user: safeUser,
            payment: paymentRecord
        };
    },

    // Check if user has access to a specific tender's full specifications & documents
    checkTenderAccess(userId, tenderId) {
        if (!userId) return { allowed: false, reason: 'login_required' };

        const users = loadUsers();
        const user = users.find(u => u.id === userId);
        if (!user) return { allowed: false, reason: 'login_required' };

        // Pro or Enterprise plans have full access
        if (user.plan === 'pro' || user.plan === 'enterprise') {
            return { allowed: true, plan: user.plan, reason: 'active_subscription' };
        }

        // Check if single tender was unlocked
        if (user.unlocked_tenders && user.unlocked_tenders.includes(tenderId)) {
            return { allowed: true, plan: 'single_unlock', reason: 'tender_unlocked' };
        }

        return { allowed: false, plan: user.plan, reason: 'payment_required' };
    },

    // Total subscription revenue & subscriber stats
    getMonetizationStats() {
        const users = loadUsers();
        const payments = loadPayments();

        const totalRevenue = payments.reduce((acc, p) => acc + (p.total_amount || 0), 0);
        const proCount = users.filter(u => u.plan === 'pro').length;
        const entCount = users.filter(u => u.plan === 'enterprise').length;
        const freeCount = users.filter(u => u.plan === 'free').length;

        return {
            total_users: users.length,
            paid_subscribers: proCount + entCount,
            free_users: freeCount,
            total_revenue: totalRevenue,
            formatted_revenue: '₹ ' + Math.round(totalRevenue).toLocaleString('en-IN'),
            recent_transactions: payments.slice(-10).reverse()
        };
    }
};

module.exports = authService;
