/**
 * End-to-End Live Test: 6-Role Onboarding, Profile Update, Test-Mode KYC & Public Directory
 */
const fs = require('fs');

async function run() {
    const BASE = 'http://127.0.0.1:5050';

    // 1. Verify all 6 stakeholder roles in /api/profiles/meta
    const meta = await (await fetch(`${BASE}/api/profiles/meta`)).json();
    const roleKeys = Array.isArray(meta.types) ? meta.types.map(t => t.id) : Object.keys(meta.types || {});
    console.log('1. Roles in /api/profiles/meta:', roleKeys.length, roleKeys.join(', '));
    if (roleKeys.length !== 6 || !roleKeys.includes('labour_contractor')) {
        throw new Error('Expected 6 roles including labour_contractor');
    }

    // 2. Register a test Labour Contractor account
    const testEmail = `stage1_test_${Date.now()}@tradeos.in`;
    const regRes = await fetch(`${BASE}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            stakeholderType: 'labour_contractor',
            name: 'Stage1 Demo Tester',
            company: 'Demo Civil Workforce LLP',
            email: testEmail,
            phone: '9899001122',
            password: 'TestUser@2026',
            city: 'Patna',
            state: 'Bihar',
            gstin: '10AABCS8912K1Z4'
        })
    });
    const regData = await regRes.json();
    if (!regRes.ok || !regData.token) throw new Error('Registration failed: ' + JSON.stringify(regData));
    const token = regData.token;
    const userId = regData.user.id;
    console.log('2. Registered Test User:', userId, '| Role:', regData.user.stakeholderType);

    // 3. Update role-specific Labour capabilities via PUT /api/profile/me
    const putRes = await fetch(`${BASE}/api/profile/me`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
            stakeholderType: 'labour_contractor',
            workforce: '180 Skilled Masons & Welders',
            labourDetails: { crewStrength: '180', epfRegNo: 'BRPAT123456', esicRegNo: '4200012345' }
        })
    });
    const putData = await putRes.json();
    if (!putRes.ok || !putData.profile) throw new Error('Profile update failed: ' + JSON.stringify(putData));
    console.log('3. Updated Role Capabilities | Completeness:', putData.profile.profileCompleteness + '%');

    // 4. Test-Mode KYC Verification (GSTIN + PAN + Masked Aadhaar OTP 123456 + Bank IFSC + Doc)
    const kycRes = await fetch(`${BASE}/api/profile/verify-kyc-test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
            gstin: '10AABCS8912K1Z4',
            aadhaarNumber: '451289344321',
            aadhaarOtp: '123456',
            bankAccountHolder: 'Demo Civil Workforce LLP',
            bankName: 'State Bank of India',
            bankAccountNumber: '309912347890',
            bankIfsc: 'SBIN0001234',
            docUpload: { docType: 'GST Registration Certificate', fileName: 'demo_gst.pdf', sizeKB: 120 }
        })
    });
    const kycData = await kycRes.json();
    if (!kycRes.ok || !kycData.success) throw new Error('KYC test failed: ' + JSON.stringify(kycData));
    const kv = kycData.profile.kycVerification;
    console.log('4. Test-Mode KYC Verified:', {
        mode: kv.mode,
        aadhaarMasked: kv.aadhaarMasked,
        aadhaarStatus: kv.aadhaarStatus,
        bankAccountMasked: kv.bankAccountMasked,
        bankIfsc: kv.bankIfsc,
        bankStatus: kv.bankStatus,
        docs: kv.uploadedDocs.length,
        trustScore: kycData.profile.verificationScore
    });

    // 5. Verify Public Directory shows the new profile under labour_contractor
    const dirData = await (await fetch(`${BASE}/api/profiles/directory?type=labour_contractor`)).json();
    const foundInDir = (dirData.profiles || []).some(p => p.userId === userId);
    console.log('5. Public Directory (labour_contractor):', dirData.total, 'total | New Profile Visible:', foundInDir);
    if (!foundInDir) throw new Error('Newly registered profile not visible in public directory!');

    // 6. Clean up synthetic test user & profile so production data stays clean
    const usersFile = '/var/www/tradeos/data/users.json';
    const profilesFile = '/var/www/tradeos/data/profiles.json';
    const users = JSON.parse(fs.readFileSync(usersFile, 'utf8')).filter(u => u.id !== userId);
    fs.writeFileSync(usersFile, JSON.stringify(users, null, 2));
    const profs = JSON.parse(fs.readFileSync(profilesFile, 'utf8')).filter(p => p.userId !== userId);
    fs.writeFileSync(profilesFile, JSON.stringify(profs, null, 2));

    // 7. Puppeteer UI verification (0 JS errors, Navbar buttons + 6 roles rendered)
    const puppeteer = require('/var/www/tradeos/tradeos2/php_crawler_module/node_modules/puppeteer');
    const chromePath = fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : '/usr/bin/chromium';
    const browser = await puppeteer.launch({
        executablePath: chromePath,
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    });
    try {
        const page = await browser.newPage();
        const errs = [];
        page.on('pageerror', e => errs.push(e.message));
        await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 25000 });
        await new Promise(r => setTimeout(r, 1500));
        const ui = await page.evaluate(() => ({
            navAuthHtmlLen: (document.getElementById('navbarAuthContainer')?.innerHTML || '').length,
            hasSignInBtn: (document.getElementById('navbarAuthContainer')?.innerText || '').includes('Sign In'),
            hasCreateProfileBtn: (document.getElementById('navbarAuthContainer')?.innerText || '').includes('Create Profile'),
            regRolesCount: document.querySelectorAll('input[name="regRole"]').length,
            hasProfileModal: !!document.getElementById('myProfileModal'),
            hasDirectoryModal: !!document.getElementById('partnerDirectoryModal'),
            hasProfileApi: typeof window.TradeOSProfile === 'object'
        }));
        console.log('6. Browser UI Check:', JSON.stringify(ui), '| PageErrors:', errs.length);
        if (errs.length > 0) throw new Error('Page errors: ' + errs.join('; '));
        if (!ui.hasSignInBtn || !ui.hasCreateProfileBtn || ui.regRolesCount !== 6 || !ui.hasProfileModal || !ui.hasDirectoryModal) {
            throw new Error('UI verification failed: ' + JSON.stringify(ui));
        }
    } finally {
        await browser.close();
    }

    console.log('\nALL 6-ROLE PROFILE, TEST-MODE KYC & DIRECTORY TESTS PASSED!');
}

run().catch(e => {
    console.error('TEST FAILED:', e);
    process.exit(1);
});
