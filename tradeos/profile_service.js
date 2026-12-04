/**
 * TradeOS Stakeholder Profiles & B2B Directory Backend Service
 * 
 * Supports all 5 Core Procurement Stakeholders:
 * 1. EPC Contractors & Buyers (`buyer_contractor`) - Central/State tender bidders, project owners, procurement desks
 * 2. Specialized Subcontractors (`subcontractor`) - Civil, MEP, Road Paving, Earthmoving, Structural Steel, Piling
 * 3. Building & Construction Materials Suppliers (`materials_supplier`) - TMT Steel, Cement, RMC, Aggregates, Bitumen, Pipes
 * 4. Heavy Plant & Equipment Rental Fleets (`equipment_rental`) - Cranes, Excavators, Piling Rigs, Transit Mixers, Compactors
 * 5. Project Financiers, NBFCs & Sureties (`financier`) - EMD / Bid Bonds, Performance Bank Guarantees (PBG), Invoice Discounting
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data');
const PROFILES_FILE = path.join(DATA_DIR, 'profiles.json');

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Indian State Codes from GSTIN Prefix (01 to 37)
const GST_STATE_MAP = {
    '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
    '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan',
    '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh',
    '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura',
    '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
    '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
    '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '29': 'Karnataka',
    '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
    '34': 'Puducherry', '35': 'Andaman & Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh'
};

// Stakeholder metadata and configuration
const STAKEHOLDER_TYPES = {
    buyer_contractor: {
        id: 'buyer_contractor',
        name: 'EPC Contractor & General Buyer',
        category: 'Project Execution & Procurement',
        badge: 'EPC Prime Contractor',
        color: 'emerald',
        icon: 'fa-solid fa-helmet-safety',
        description: 'Prime infrastructure contractors, developers, and project execution procurement heads bidding on tenders.'
    },
    subcontractor: {
        id: 'subcontractor',
        name: 'Specialized Subcontractor',
        category: 'Civil & MEP Works',
        badge: 'Verified Subcontractor',
        color: 'indigo',
        icon: 'fa-solid fa-trowel-bricks',
        description: 'Certified trade contractors executing Civil, Earthmoving, Road Paving, MEP, and Structural Fabrication packages.'
    },
    materials_supplier: {
        id: 'materials_supplier',
        name: 'Building & Raw Materials Supplier',
        category: 'Construction Materials',
        badge: 'Certified Material Supplier',
        color: 'blue',
        icon: 'fa-solid fa-cubes-stacked',
        description: 'Direct manufacturers and authorized stockists of TMT Rebars, Cement, RMC, Bitumen, Aggregates, and Pipes.'
    },
    equipment_rental: {
        id: 'equipment_rental',
        name: 'Heavy Equipment & Fleet Owner',
        category: 'Machinery & Logistics',
        badge: 'Verified Fleet Owner',
        color: 'amber',
        icon: 'fa-solid fa-truck-monster',
        description: 'Heavy construction machinery owners providing Cranes, Excavators, Piling Rigs, and Concrete Fleet with operators.'
    },
    labour_contractor: {
        id: 'labour_contractor',
        name: 'Labour & Manpower Contractor',
        category: 'Site Workforce & Skilled Crews',
        badge: 'Licensed Labour Contractor',
        color: 'teal',
        icon: 'fa-solid fa-users-gear',
        description: 'EPF/ESIC & CLRA licensed workforce contractors supplying skilled civil masons, bar benders, welders, electricians, and site crews.'
    },
    financier: {
        id: 'financier',
        name: 'Infrastructure Financier & Surety Provider',
        category: 'Project Finance & Guarantees',
        badge: 'RBI / Regulated Financier',
        color: 'purple',
        icon: 'fa-solid fa-hand-holding-dollar',
        description: 'NBFCs, private banks, and FinTech partners offering EMD / Bid Bonds, Bank Guarantees (PBG), and Invoice Discounting.'
    }
};

// Available sub-categories for each stakeholder type
const CATEGORIES_BY_TYPE = {
    buyer_contractor: [
        'National Highways & Bridges', 'Railway & Metro EPC', 'Water Supply & Sewage (JJM)',
        'Commercial & Institutional Buildings', 'Power Transmission & Solar Parks', 'Industrial Warehouses'
    ],
    subcontractor: [
        'Highway Earthwork & Embankment', 'Asphalt Paving & Bituminous Works', 'Structural Steel Fabrication & Erection',
        'Bored Cast-in-Situ Piling', 'Reinforced Concrete (RCC) Box Culverts', 'Commercial Electrical & Substation Works',
        'HVAC & Firefighting Installations', 'Plumbing, Drainage & Water Supply'
    ],
    materials_supplier: [
        'TMT Steel Rebars (Fe 550D / 500D)', 'OPC 53 & 43 Grade Cement', 'PPC & Slag Cement',
        'Ready Mix Concrete (M20 to M60)', 'Crushed Stone Aggregates (10mm/20mm/40mm)',
        'Bitumen VG-30 & VG-40', 'Ductile Iron (DI) K9 / K7 Pipes', 'HDPE & DWC Corrugated Pipes',
        'Precast Boundary Walls & Drainage Drains'
    ],
    equipment_rental: [
        'Hydraulic Crawler Cranes (50T to 250T)', 'Telescopic All-Terrain Cranes (25T to 150T)',
        'Hydraulic Excavators (20T, 30T, 35T)', 'Backhoe Loaders (4x4)',
        'Rotary Hydraulic Piling Rigs', 'Concrete Transit Mixers (6 to 7 CuM)',
        'Stationary & Boom Concrete Pumps', 'Vibratory Soil Compactors (10T - 12T)',
        'Motor Graders with GPS Sensors', 'Heavy Multi-Axle Tipper Trucks'
    ],
    labour_contractor: [
        'Civil Masons & Shuttering Carpenters', 'Bar Benders & Steel Fixers',
        'Certified Structural Welders & Fitters', 'Industrial Electricians & MEP Technicians',
        'Road Paving & Asphalt Site Crews', 'Rigging, Crane Signalmen & Safety Marshals',
        'Housekeeping, Security & Facility Manpower', 'EPF / ESIC / CLRA Compliant Contract Staffing'
    ],
    financier: [
        'Bid Bond / EMD Tender Financing', 'Performance Bank Guarantee (PBG) Facility',
        'Mobilization Advance Bank Guarantee', 'Government Bill / Invoice Factoring',
        'Letter of Credit (LC) for Raw Materials', 'Heavy Equipment Hire Purchase Loans',
        'Revolving Project Working Capital Line'
    ]
};

// Safe JSON file operations
function readProfiles() {
    try {
        if (!fs.existsSync(PROFILES_FILE)) {
            fs.writeFileSync(PROFILES_FILE, JSON.stringify([], null, 2), 'utf8');
            return [];
        }
        return JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf8'));
    } catch (e) {
        return [];
    }
}

function writeProfiles(profiles) {
    try {
        const tmp = PROFILES_FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(profiles, null, 2), 'utf8');
        fs.renameSync(tmp, PROFILES_FILE);
    } catch (e) {
        console.error('Error saving profiles:', e.message);
    }
}

// Calculate completeness percentage (0 to 100%)
function calculateCompleteness(profile) {
    let score = 0;
    const checks = [
        Boolean(profile.companyName),
        Boolean(profile.tradeName),
        Boolean(profile.contactPerson),
        Boolean(profile.phone),
        Boolean(profile.email),
        Boolean(profile.city && profile.state),
        Boolean(profile.gstin),
        Boolean(profile.pan),
        Boolean(profile.categories && profile.categories.length > 0),
        Boolean(profile.experienceYears || profile.establishedYear),
        Boolean(profile.operationalScope || profile.capacity)
    ];
    const passed = checks.filter(Boolean).length;
    score = Math.round((passed / checks.length) * 100);
    return Math.min(100, Math.max(20, score));
}

// Validate PAN format
function validatePAN(pan) {
    if (!pan) return { valid: false, message: 'PAN is required' };
    const clean = String(pan).trim().toUpperCase();
    const ok = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(clean);
    return {
        valid: ok,
        pan: clean,
        message: ok ? 'Valid 10-character Indian PAN format (Test Mode verified)' : 'Invalid PAN format (expected e.g. ABCDE1234F).'
    };
}

// Validate IFSC format
function validateIFSC(ifsc) {
    if (!ifsc) return { valid: false, message: 'IFSC code is required' };
    const clean = String(ifsc).trim().toUpperCase();
    const ok = /^[A-Z]{4}0[A-Z0-9]{6}$/.test(clean);
    return {
        valid: ok,
        ifsc: clean,
        message: ok ? 'Valid 11-character RBI IFSC format (Test Mode verified)' : 'Invalid IFSC format (expected e.g. SBIN0001234).'
    };
}

// Validate GSTIN format
function validateGSTIN(gstin) {
    if (!gstin) return { valid: false, message: 'GSTIN is required' };
    const clean = String(gstin).trim().toUpperCase();
    const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
    if (!gstinRegex.test(clean)) {
        return { valid: false, message: 'Invalid 15-digit Indian GSTIN format.' };
    }
    const stateCode = clean.substring(0, 2);
    const stateName = GST_STATE_MAP[stateCode] || 'Unknown State';
    const pan = clean.substring(2, 12);
    return {
        valid: true,
        gstin: clean,
        stateCode,
        stateName,
        pan,
        message: `Valid GSTIN registered in ${stateName}`
    };
}

// Normalize profile record for public & API consumption
function formatProfile(p) {
    const meta = STAKEHOLDER_TYPES[p.stakeholderType] || STAKEHOLDER_TYPES.buyer_contractor;
    return {
        id: p.id,
        userId: p.userId,
        stakeholderType: p.stakeholderType,
        stakeholderTypeName: meta.name,
        stakeholderCategory: meta.category,
        stakeholderBadge: meta.badge,
        badgeColor: meta.color,
        icon: meta.icon,

        companyName: p.companyName || '',
        tradeName: p.tradeName || p.companyName || 'Verified Enterprise',
        contactPerson: p.contactPerson || '',
        designation: p.designation || 'Proprietor / Managing Director',
        email: p.email || '',
        phone: p.phone || '',
        gstin: p.gstin || '',
        pan: p.pan || '',
        city: p.city || '',
        state: p.state || '',
        pincode: p.pincode || '',
        address: p.address || '',
        website: p.website || '',
        establishedYear: p.establishedYear || 2015,
        annualTurnover: p.annualTurnover || '₹ 5 Cr - ₹ 25 Cr',

        categories: Array.isArray(p.categories) ? p.categories : [],
        operationalScope: p.operationalScope || '',
        capacity: p.capacity || '',
        workforce: p.workforce || '',
        fleetSize: p.fleetSize || 0,

        // Stakeholder-specific extensions
        subcontractorDetails: p.subcontractorDetails || null,
        materialsDetails: p.materialsDetails || null,
        equipmentDetails: p.equipmentDetails || null,
        labourDetails: p.labourDetails || null,
        financierDetails: p.financierDetails || null,
        buyerDetails: p.buyerDetails || null,
        kycVerification: p.kycVerification || {
            mode: 'TEST_SANDBOX',
            aadhaarMasked: '',
            aadhaarStatus: 'not_submitted',
            panStatus: p.pan ? 'format_verified' : 'not_submitted',
            gstinStatus: p.gstin ? 'format_verified' : 'not_submitted',
            bankAccountHolder: '',
            bankName: '',
            bankAccountMasked: '',
            bankIfsc: '',
            bankStatus: 'not_submitted',
            uploadedDocs: []
        },

        kycStatus: p.kycStatus || 'pending',
        verifiedBadge: Boolean(p.verifiedBadge),
        verificationScore: p.verificationScore || 75,
        rating: Number(p.rating || 4.8),
        reviewsCount: Number(p.reviewsCount || 12),
        profileCompleteness: p.profileCompleteness || calculateCompleteness(p),
        createdAt: p.createdAt,
        updatedAt: p.updatedAt
    };
}

// --------------------------------------------------------------------------
// SEED INITIAL VERIFIED STAKEHOLDER PROFILES (IF EMPTY)
// --------------------------------------------------------------------------
function seedInitialProfiles() {
    let profiles = readProfiles();
    if (profiles.length > 0) return;

    console.log('Seeding initial verified stakeholder profiles across all 5 procurement verticals...');

    const SEED_DATA = [
        // 1. EPC Contractor
        {
            id: 'PROF-EPC-101',
            userId: 'USR-EPC-101',
            stakeholderType: 'buyer_contractor',
            companyName: 'Larsen & InfraCon Engineering Projects Ltd',
            tradeName: 'InfraCon EPC Solutions',
            contactPerson: 'Sanjay Deshmukh',
            designation: 'VP - Procurement & Contracts',
            email: 'procurement@infraconprojects.in',
            phone: '+91 98201 XXXXX',
            gstin: '27AAACL1420C1Z8',
            pan: 'AAACL1420C',
            city: 'Mumbai',
            state: 'Maharashtra',
            pincode: '400051',
            address: 'Bandra-Kurla Complex (BKC), Bandra East',
            website: 'https://infraconprojects.in',
            establishedYear: 2008,
            annualTurnover: '₹ 250 Cr - ₹ 500 Cr',
            categories: ['National Highways & Bridges', 'Railway & Metro EPC', 'Water Supply & Sewage (JJM)'],
            operationalScope: 'Pan-India Class A EPC Contractor executing NHAI, RVNL & State High-Speed Corridors.',
            workforce: '1,200+ Engineers & Supervisors',
            kycStatus: 'verified',
            verifiedBadge: true,
            verificationScore: 98,
            rating: 4.9,
            reviewsCount: 64,
            buyerDetails: {
                activeTenderBids: 18,
                openPackagesForSubcontract: ['Road Culverts Package 3', 'Structural Steel Pier Caps', 'Batching Plant Operations'],
                preferredPaymentTerms: '15-Day Milestone RTGS on CPWD/NHAI Bill Certification'
            },
            createdAt: '2026-01-10T10:00:00Z',
            updatedAt: '2026-11-20T14:30:00Z'
        },

        // 2. Specialized Subcontractor
        {
            id: 'PROF-SUB-201',
            userId: 'USR-SUB-201',
            stakeholderType: 'subcontractor',
            companyName: 'Apex Infrastructure & Civil Engineering Works',
            tradeName: 'Apex Civil Infra',
            contactPerson: 'Manoj Kumar Verma',
            designation: 'Managing Partner',
            email: 'tenders@apexinfra.in',
            phone: '+91 94310 XXXXX',
            gstin: '10AAHCA9921E1Z8',
            pan: 'AAHCA9921E',
            city: 'Patna',
            state: 'Bihar',
            pincode: '801503',
            address: 'Bailey Road, Near Saguna More, Danapur',
            website: 'https://apexinfra.in',
            establishedYear: 2011,
            annualTurnover: '₹ 25 Cr - ₹ 50 Cr',
            categories: ['Highway Earthwork & Embankment', 'Asphalt Paving & Bituminous Works', 'Bored Cast-in-Situ Piling'],
            operationalScope: 'Class I Bihar PWD & RCD Registered Subcontractor with 140+ active machines & 350 skilled crew.',
            workforce: '350+ Skilled & Site Operators',
            kycStatus: 'verified',
            verifiedBadge: true,
            verificationScore: 95,
            rating: 4.8,
            reviewsCount: 47,
            subcontractorDetails: {
                pwdClass: 'Class I Super Contractor (Bihar & Jharkhand PWD)',
                completedProjects: 82,
                dailyPavingCapacity: '1,500 MT Bituminous Concrete / Day',
                operatingStates: ['Bihar', 'Jharkhand', 'Uttar Pradesh', 'West Bengal'],
                specializedMachinery: ['Vögele Super 1800-3 Paver', 'Dynapac CC4200 Tandem Roller', 'Bauer BG 24 Piling Rig']
            },
            createdAt: '2026-02-15T09:00:00Z',
            updatedAt: '2026-11-25T11:20:00Z'
        },

        // 3. Materials Supplier
        {
            id: 'PROF-MAT-301',
            userId: 'USR-MAT-301',
            stakeholderType: 'materials_supplier',
            companyName: 'Shree Kashi Steels & Cement Infrastructure LLP',
            tradeName: 'Kashi Infra Supplies',
            contactPerson: 'Rameshwar Gupta',
            designation: 'Director - Institutional Sales',
            email: 'sales@kashisteels.com',
            phone: '+91 94152 XXXXX',
            gstin: '09AAGFK8120L1Z3',
            pan: 'AAGFK8120L',
            city: 'Varanasi',
            state: 'Uttar Pradesh',
            pincode: '221002',
            address: 'Industrial Estate, Phase II, Ramnagar, Chandauli',
            website: 'https://kashisteels.com',
            establishedYear: 2014,
            annualTurnover: '₹ 50 Cr - ₹ 100 Cr',
            categories: ['TMT Steel Rebars (Fe 550D / 500D)', 'OPC 53 & 43 Grade Cement', 'Crushed Stone Aggregates (10mm/20mm/40mm)'],
            operationalScope: 'Primary distributor for SAIL, Tata Tiscon & UltraTech Cement with 8 bulk warehouse yards.',
            capacity: '12,000 MT Monthly TMT Rebars / 25,000 Bags Cement Daily',
            kycStatus: 'verified',
            verifiedBadge: true,
            verificationScore: 96,
            rating: 4.9,
            reviewsCount: 78,
            materialsDetails: {
                primaryBrands: ['SAIL', 'Jindal Panther Fe 550D', 'UltraTech OPC 53', 'Ambuja Cement'],
                warehouseLocations: ['Varanasi', 'Prayagraj', 'Gorakhpur', 'Sasaram'],
                deliveryFleet: '24 Multi-axle 40T Trailers & 12 Tipper Hyvas',
                testCertificates: 'Factory Test Certificate (MTC) + NABL Third-Party Lab on Every Consignment',
                moq: '15 MT (Direct Mill Delivery on Project Sites)'
            },
            createdAt: '2026-03-01T11:00:00Z',
            updatedAt: '2026-11-28T09:45:00Z'
        },

        // 4. Equipment Rental Fleet
        {
            id: 'PROF-EQP-401',
            userId: 'USR-EQP-401',
            stakeholderType: 'equipment_rental',
            companyName: 'Balaji Heavy Lifting & Piling Solutions Pvt Ltd',
            tradeName: 'Balaji Heavy Fleets',
            contactPerson: 'Rajesh Sharma',
            designation: 'Managing Director',
            email: 'rentals@balajiequip.com',
            phone: '+91 98112 XXXXX',
            gstin: '07AAACS1429B1Z4',
            pan: 'AAACS1429B',
            city: 'Gurugram',
            state: 'Haryana',
            pincode: '122016',
            address: 'Plot 45, Udyog Vihar Phase 4, NH-8 Highway Hub',
            website: 'https://balajiequip.com',
            establishedYear: 2012,
            annualTurnover: '₹ 35 Cr - ₹ 75 Cr',
            categories: ['Hydraulic Crawler Cranes (50T to 250T)', 'Rotary Hydraulic Piling Rigs', 'Hydraulic Excavators (20T, 30T, 35T)', 'Concrete Transit Mixers (6 to 7 CuM)'],
            operationalScope: 'Pan-North India heavy equipment fleet provider with certified operators & 24/7 onsite breakdown technicians.',
            fleetSize: 42,
            kycStatus: 'verified',
            verifiedBadge: true,
            verificationScore: 97,
            rating: 4.8,
            reviewsCount: 52,
            equipmentDetails: {
                totalMachines: 42,
                telematicsGpsEnabled: true,
                withOperatorAvailable: true,
                mobilizationLeadDays: 2,
                featuredEquipment: [
                    'Sany SCC 1500A (150 Ton Crawler Crane)',
                    'Zoomlion ZAT 1000V (100 Ton All-Terrain Crane)',
                    'Sany SR 285R Rotary Hydraulic Piling Rig (Up to 84m Depth)',
                    'Komatsu PC210-10M0 Heavy Hydraulic Excavator (1.2 CuM Bucket)'
                ]
            },
            createdAt: '2026-01-20T12:00:00Z',
            updatedAt: '2026-11-26T16:15:00Z'
        },

        // 5. Project Financier & Surety Provider
        {
            id: 'PROF-FIN-501',
            userId: 'USR-FIN-501',
            stakeholderType: 'financier',
            companyName: 'Bharat Infrastructure Credit & Surety NBFC Ltd',
            tradeName: 'BharatInfra Capital',
            contactPerson: 'Vikas Singhal',
            designation: 'Head - Project Guarantee & Structured Finance',
            email: 'deals@bharatinfracapital.com',
            phone: '+91 98104 XXXXX',
            gstin: '07AABCB8819M1Z9',
            pan: 'AABCB8819M',
            city: 'New Delhi',
            state: 'Delhi',
            pincode: '110001',
            address: 'Barakhamba Road, Connaught Place, New Delhi',
            website: 'https://bharatinfracapital.com',
            establishedYear: 2016,
            annualTurnover: '₹ 500 Cr+ Assets Under Management (AUM)',
            categories: ['Bid Bond / EMD Tender Financing', 'Performance Bank Guarantee (PBG) Facility', 'Government Bill / Invoice Factoring'],
            operationalScope: 'RBI Registered NBFC-ICC delivering instant collateral-light EMD & Bank Guarantees for Contractors.',
            kycStatus: 'verified',
            verifiedBadge: true,
            verificationScore: 99,
            rating: 4.9,
            reviewsCount: 89,
            financierDetails: {
                institutionLicense: 'RBI Registered NBFC-ICC (Investment & Credit Company)',
                maxTicketSize: '₹ 25 Crore per Contractor Group',
                averageApprovalHours: '24 Hours for EMD / 48 Hours for PBG',
                commissionRange: '0.65% to 1.25% per quarter on BG value',
                supportedAuthorities: ['CPWD', 'NHAI', 'Railways', 'MES', 'NTPC', 'All 28 State PWDs']
            },
            createdAt: '2026-02-01T14:00:00Z',
            updatedAt: '2026-11-29T10:00:00Z'
        }
    ];

    writeProfiles(SEED_DATA);
}

// --------------------------------------------------------------------------
// CORE STAKEHOLDER PROFILE FUNCTIONS
// --------------------------------------------------------------------------

/**
 * Returns metadata of all 5 stakeholder types and their sub-categories
 */
function getStakeholderMeta() {
    return {
        types: Object.values(STAKEHOLDER_TYPES),
        categoriesByType: CATEGORIES_BY_TYPE,
        states: Object.entries(GST_STATE_MAP).map(([code, name]) => ({ code, name }))
    };
}

/**
 * Get profile associated with a userId
 */
function getProfileByUserId(userId) {
    if (!userId) return null;
    const profiles = readProfiles();
    const p = profiles.find(item => item.userId === userId);
    return p ? formatProfile(p) : null;
}

/**
 * Get profile by public profileId
 */
function getProfileById(profileId) {
    if (!profileId) return null;
    const profiles = readProfiles();
    const p = profiles.find(item => item.id === profileId);
    return p ? formatProfile(p) : null;
}

/**
 * Create or update a stakeholder profile
 */
function upsertProfile(userId, data = {}) {
    if (!userId) throw new Error('User ID is required to create or update profile');

    const profiles = readProfiles();
    let existingIndex = profiles.findIndex(p => p.userId === userId);

    const now = new Date().toISOString();
    let profile = existingIndex !== -1 ? { ...profiles[existingIndex] } : {
        id: 'PROF-' + crypto.randomBytes(5).toString('hex').toUpperCase(),
        userId: userId,
        createdAt: now,
        kycStatus: 'pending',
        verifiedBadge: false,
        verificationScore: 50,
        rating: 4.5,
        reviewsCount: 1
    };

    // Update standard fields
    if (data.stakeholderType && STAKEHOLDER_TYPES[data.stakeholderType]) {
        profile.stakeholderType = data.stakeholderType;
    } else if (!profile.stakeholderType) {
        profile.stakeholderType = 'buyer_contractor';
    }

    if (data.companyName !== undefined) profile.companyName = String(data.companyName).trim();
    if (data.tradeName !== undefined) profile.tradeName = String(data.tradeName).trim();
    if (data.contactPerson !== undefined) profile.contactPerson = String(data.contactPerson).trim();
    if (data.designation !== undefined) profile.designation = String(data.designation).trim();
    if (data.email !== undefined) profile.email = String(data.email).trim().toLowerCase();
    if (data.phone !== undefined) profile.phone = String(data.phone).trim();
    if (data.city !== undefined) profile.city = String(data.city).trim();
    if (data.state !== undefined) profile.state = String(data.state).trim();
    if (data.pincode !== undefined) profile.pincode = String(data.pincode).trim();
    if (data.address !== undefined) profile.address = String(data.address).trim();
    if (data.website !== undefined) profile.website = String(data.website).trim();
    if (data.establishedYear !== undefined) profile.establishedYear = Number(data.establishedYear) || profile.establishedYear;
    if (data.annualTurnover !== undefined) profile.annualTurnover = String(data.annualTurnover).trim();
    if (data.operationalScope !== undefined) profile.operationalScope = String(data.operationalScope).trim();
    if (data.capacity !== undefined) profile.capacity = String(data.capacity).trim();
    if (data.workforce !== undefined) profile.workforce = String(data.workforce).trim();
    if (data.fleetSize !== undefined) profile.fleetSize = Number(data.fleetSize) || 0;

    if (Array.isArray(data.categories)) {
        profile.categories = data.categories.map(c => String(c).trim()).filter(Boolean);
    }

    // Process and validate GSTIN & PAN
    if (data.gstin) {
        const cleanGstin = String(data.gstin).trim().toUpperCase();
        const gstinCheck = validateGSTIN(cleanGstin);
        profile.gstin = cleanGstin;
        if (gstinCheck.valid) {
            profile.pan = gstinCheck.pan;
            if (!profile.state) profile.state = gstinCheck.stateName;
            profile.verificationScore = Math.max(profile.verificationScore, 75);
        }
    } else if (data.pan) {
        profile.pan = String(data.pan).trim().toUpperCase();
    }

    // Update specialized objects
    if (data.subcontractorDetails && typeof data.subcontractorDetails === 'object') {
        profile.subcontractorDetails = { ...(profile.subcontractorDetails || {}), ...data.subcontractorDetails };
    }
    if (data.materialsDetails && typeof data.materialsDetails === 'object') {
        profile.materialsDetails = { ...(profile.materialsDetails || {}), ...data.materialsDetails };
    }
    if (data.equipmentDetails && typeof data.equipmentDetails === 'object') {
        profile.equipmentDetails = { ...(profile.equipmentDetails || {}), ...data.equipmentDetails };
    }
    if (data.labourDetails && typeof data.labourDetails === 'object') {
        profile.labourDetails = { ...(profile.labourDetails || {}), ...data.labourDetails };
    }
    if (data.financierDetails && typeof data.financierDetails === 'object') {
        profile.financierDetails = { ...(profile.financierDetails || {}), ...data.financierDetails };
    }
    if (data.buyerDetails && typeof data.buyerDetails === 'object') {
        profile.buyerDetails = { ...(profile.buyerDetails || {}), ...data.buyerDetails };
    }

    profile.profileCompleteness = calculateCompleteness(profile);
    profile.updatedAt = now;

    if (existingIndex !== -1) {
        profiles[existingIndex] = profile;
    } else {
        profiles.push(profile);
    }

    writeProfiles(profiles);
    return formatProfile(profile);
}

/**
 * Search and filter stakeholder directory
 */
function searchProfiles(query = {}) {
    let list = readProfiles().map(formatProfile);

    // Filter by stakeholder type
    if (query.type && query.type !== 'all') {
        const typeFilter = String(query.type).trim().toLowerCase();
        list = list.filter(p => p.stakeholderType.toLowerCase() === typeFilter);
    }

    // Filter by State
    if (query.state && query.state !== 'all') {
        const stateFilter = String(query.state).trim().toLowerCase();
        list = list.filter(p => p.state && p.state.toLowerCase().includes(stateFilter));
    }

    // Filter by Category / Trade
    if (query.category && query.category !== 'all') {
        const catFilter = String(query.category).trim().toLowerCase();
        list = list.filter(p => 
            p.categories.some(c => c.toLowerCase().includes(catFilter))
        );
    }

    // Verified only filter
    if (query.verified === 'true' || query.verified === true) {
        list = list.filter(p => p.verifiedBadge || p.kycStatus === 'verified');
    }

    // Free text keyword search
    if (query.search) {
        const q = String(query.search).trim().toLowerCase();
        list = list.filter(p => 
            p.companyName.toLowerCase().includes(q) ||
            p.tradeName.toLowerCase().includes(q) ||
            p.city.toLowerCase().includes(q) ||
            p.state.toLowerCase().includes(q) ||
            p.operationalScope.toLowerCase().includes(q) ||
            p.categories.some(c => c.toLowerCase().includes(q))
        );
    }

    const total = list.length;
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
    const offset = (page - 1) * limit;
    const paginated = list.slice(offset, offset + limit);

    return {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
        profiles: paginated
    };
}

/**
 * Admin: Update KYC Verification Status
 */
function adminSetKYCStatus(profileId, { status, verifiedBadge, notes }) {
    const profiles = readProfiles();
    const idx = profiles.findIndex(p => p.id === profileId || p.userId === profileId);
    if (idx === -1) throw new Error('Profile not found.');

    if (status && ['pending', 'verified', 'rejected'].includes(status)) {
        profiles[idx].kycStatus = status;
        profiles[idx].verifiedBadge = status === 'verified';
        if (status === 'verified') {
            profiles[idx].verificationScore = Math.max(profiles[idx].verificationScore, 95);
        }
    }
    if (typeof verifiedBadge === 'boolean') {
        profiles[idx].verifiedBadge = verifiedBadge;
    }
    if (notes) {
        profiles[idx].adminNotes = String(notes).trim();
    }
    profiles[idx].updatedAt = new Date().toISOString();

    writeProfiles(profiles);
    return formatProfile(profiles[idx]);
}

/**
 * Test / Sandbox Mode KYC & Bank Verification
 * Stores ONLY masked Aadhaar (XXXX-XXXX-1234) and masked Bank Account (XXXX1234) for security.
 * Real UIDAI/NPCI/Cashfree APIs plug in during Stage 3.
 */
function verifyTestModeKYC(userId, payload = {}) {
    if (!userId) throw new Error('User ID required.');
    const profiles = readProfiles();
    let idx = profiles.findIndex(p => p.userId === userId);
    if (idx === -1) {
        upsertProfile(userId, {});
        return verifyTestModeKYC(userId, payload);
    }

    const p = { ...profiles[idx] };
    const kyc = {
        mode: 'TEST_SANDBOX',
        aadhaarMasked: '',
        aadhaarStatus: 'not_submitted',
        panStatus: p.pan ? 'format_verified' : 'not_submitted',
        gstinStatus: p.gstin ? 'format_verified' : 'not_submitted',
        bankAccountHolder: '',
        bankName: '',
        bankAccountMasked: '',
        bankIfsc: '',
        bankStatus: 'not_submitted',
        uploadedDocs: [],
        ...(p.kycVerification || {})
    };

    const messages = [];
    let scoreBoost = 0;

    if (payload.gstin) {
        const g = validateGSTIN(payload.gstin);
        if (!g.valid) throw new Error(g.message);
        p.gstin = g.gstin;
        p.pan = g.pan;
        if (!p.state) p.state = g.stateName;
        kyc.gstinStatus = 'format_verified';
        kyc.panStatus = 'format_verified';
        scoreBoost += 15;
        messages.push(`GSTIN format verified (${g.stateName})`);
    }

    if (payload.pan) {
        const panRes = validatePAN(payload.pan);
        if (!panRes.valid) throw new Error(panRes.message);
        p.pan = panRes.pan;
        kyc.panStatus = 'format_verified';
        scoreBoost += 10;
        messages.push('PAN format verified');
    }

    if (payload.aadhaarNumber) {
        const digits = String(payload.aadhaarNumber).replace(/\D/g, '');
        if (digits.length !== 12) {
            throw new Error('Aadhaar number must be exactly 12 digits.');
        }
        const otp = String(payload.aadhaarOtp || '').trim();
        if (otp && otp !== '123456') {
            throw new Error('Test Mode OTP mismatch. Enter test OTP: 123456');
        }
        kyc.aadhaarMasked = `XXXX-XXXX-${digits.slice(-4)}`;
        kyc.aadhaarStatus = 'test_verified';
        kyc.aadhaarVerifiedAt = new Date().toISOString();
        scoreBoost += 20;
        messages.push(`Aadhaar (${kyc.aadhaarMasked}) verified in Test Mode`);
    }

    if (payload.bankAccountNumber || payload.bankIfsc) {
        const accDigits = String(payload.bankAccountNumber || '').replace(/\D/g, '');
        if (accDigits.length < 8 || accDigits.length > 20) {
            throw new Error('Bank account number must be 8 to 20 digits.');
        }
        const ifscRes = validateIFSC(payload.bankIfsc);
        if (!ifscRes.valid) throw new Error(ifscRes.message);
        kyc.bankAccountHolder = String(payload.bankAccountHolder || p.companyName || p.contactPerson || 'Account Holder').trim().slice(0, 80);
        kyc.bankName = String(payload.bankName || 'Verified Indian Bank').trim().slice(0, 60);
        kyc.bankAccountMasked = `XXXX${accDigits.slice(-4)}`;
        kyc.bankIfsc = ifscRes.ifsc;
        kyc.bankStatus = 'test_verified';
        kyc.bankVerifiedAt = new Date().toISOString();
        scoreBoost += 15;
        messages.push(`Bank account (${kyc.bankAccountMasked} • ${kyc.bankIfsc}) penny-drop verified in Test Mode`);
    }

    if (payload.docUpload && payload.docUpload.fileName) {
        const docs = Array.isArray(kyc.uploadedDocs) ? kyc.uploadedDocs : [];
        const docType = String(payload.docUpload.docType || 'Business KYC Document').slice(0, 50);
        const filtered = docs.filter(d => d.docType !== docType);
        filtered.push({
            docType,
            fileName: String(payload.docUpload.fileName).slice(0, 90),
            sizeKB: Number(payload.docUpload.sizeKB || 0),
            uploadedAt: new Date().toISOString(),
            status: 'submitted_for_admin_review'
        });
        kyc.uploadedDocs = filtered.slice(-8);
        scoreBoost += 10;
        messages.push(`Document "${payload.docUpload.fileName}" attached for Admin approval`);
    }

    p.kycVerification = kyc;
    p.verificationScore = Math.min(95, Math.max(p.verificationScore || 50, 50 + scoreBoost));
    if (kyc.aadhaarStatus === 'test_verified' && kyc.bankStatus === 'test_verified') {
        p.kycStatus = p.kycStatus === 'verified' ? 'verified' : 'pending_admin_approval';
        p.verificationScore = Math.max(p.verificationScore, 90);
    }
    p.profileCompleteness = calculateCompleteness(p);
    p.updatedAt = new Date().toISOString();

    profiles[idx] = p;
    writeProfiles(profiles);
    return {
        success: true,
        mode: 'TEST_SANDBOX',
        message: messages.length > 0 ? messages.join(' • ') : 'KYC details saved in Test Mode.',
        profile: formatProfile(p)
    };
}

// Ensure at least 1 seeded Labour Contractor exists so all 6 roles show in Directory
function ensureLabourSeed() {
    const profiles = readProfiles();
    if (profiles.some(p => p.stakeholderType === 'labour_contractor')) return;
    const now = new Date().toISOString();
    profiles.push({
        id: 'PROF-LAB-106',
        userId: 'USR-LAB-106',
        stakeholderType: 'labour_contractor',
        companyName: 'ShramShakti Civil & Industrial Workforce Services',
        tradeName: 'ShramShakti Manpower',
        contactPerson: 'Suresh Yadav',
        designation: 'Managing Partner',
        email: 'ops@shramshakti.in',
        phone: '+91 98350 44210',
        gstin: '10AABCS8912K1Z4',
        pan: 'AABCS8912K',
        city: 'Patna',
        state: 'Bihar',
        pincode: '800001',
        address: 'Boring Road Industrial Complex, Patna',
        establishedYear: 2016,
        annualTurnover: '₹ 8 Cr - ₹ 20 Cr',
        categories: ['Civil Masons & Shuttering Carpenters', 'Bar Benders & Steel Fixers', 'Certified Structural Welders & Fitters', 'EPF / ESIC / CLRA Compliant Contract Staffing'],
        operationalScope: 'Mobilization of 50 to 400+ EPF/ESIC compliant civil, bridge, and highway site crews across Bihar, UP, Jharkhand, and NCR.',
        capacity: '450+ Active Skilled & Semi-Skilled Crew',
        workforce: '450+ Certified Technicians',
        labourDetails: {
            crewStrength: 450,
            epfRegNo: 'BRPAT1289451000',
            esicRegNo: '42000491820001099',
            clraLicense: 'CLRA/BR/2026/0841',
            deploymentStates: 'Bihar, Uttar Pradesh, Jharkhand, Delhi NCR'
        },
        kycStatus: 'verified',
        verifiedBadge: true,
        verificationScore: 95,
        rating: 4.8,
        reviewsCount: 24,
        createdAt: now,
        updatedAt: now
    });
    writeProfiles(profiles);
}

// Initialize seed data on load
seedInitialProfiles();
ensureLabourSeed();

module.exports = {
    STAKEHOLDER_TYPES,
    CATEGORIES_BY_TYPE,
    GST_STATE_MAP,
    getStakeholderMeta,
    getProfileByUserId,
    getProfileById,
    upsertProfile,
    searchProfiles,
    validateGSTIN,
    validatePAN,
    validateIFSC,
    verifyTestModeKYC,
    adminSetKYCStatus
};
