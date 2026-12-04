/**
 * TradeOS Integrated B2B Marketplace Service
 * 
 * Supports all 4 modules from the Developer Brief:
 * - Module A: Construction Services Marketplace
 * - Module B: Construction Equipment Rental Marketplace
 * - Module C: Agricultural Services & Logistics Marketplace
 * - Module D: Industrial Surplus Marketplace
 * 
 * Common Platform Core:
 * Discover -> Compare -> Request Quotation (RFQ) -> Verify -> Book/Order -> Execute & Track -> Settle -> Review
 */

const fs = require('fs');
const path = require('path');

const MARKETPLACE_DIR = path.join(__dirname, 'data', 'marketplace');
if (!fs.existsSync(MARKETPLACE_DIR)) {
    fs.mkdirSync(MARKETPLACE_DIR, { recursive: true });
}

const FILES = {
    listings: path.join(MARKETPLACE_DIR, 'listings.json'),
    rfqs: path.join(MARKETPLACE_DIR, 'rfqs.json'),
    quotes: path.join(MARKETPLACE_DIR, 'quotes.json'),
    orders: path.join(MARKETPLACE_DIR, 'orders.json'),
    companies: path.join(MARKETPLACE_DIR, 'companies.json'),
    transactions: path.join(MARKETPLACE_DIR, 'transactions.json'),
    reviews: path.join(MARKETPLACE_DIR, 'reviews.json'),
    disputes: path.join(MARKETPLACE_DIR, 'disputes.json')
};

// Thread-safe helpers
function readData(key, defaultVal = []) {
    try {
        const file = FILES[key];
        if (!fs.existsSync(file)) {
            fs.writeFileSync(file, JSON.stringify(defaultVal, null, 2), 'utf8');
            return defaultVal;
        }
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
        return defaultVal;
    }
}

function writeData(key, data) {
    try {
        const file = FILES[key];
        const tmp = file + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
        fs.renameSync(tmp, file);
    } catch (e) {
        console.error(`Error writing marketplace ${key}:`, e.message);
    }
}

// Format INR currency
function formatINR(val) {
    if (!val || isNaN(val)) return '₹ 0';
    return '₹ ' + Number(val).toLocaleString('en-IN');
}

// --------------------------------------------------------------------------
// SEED INITIAL VERIFIED MARKETPLACE DATA (IF EMPTY)
// --------------------------------------------------------------------------
function initializeSeedData() {
    let listings = readData('listings', []);
    if (listings.length > 0) return; // Already seeded

    console.log('Seeding initial verified listings across all 4 TradeOS Marketplace modules...');

    const SEED_COMPANIES = [
        {
            id: 'COMP-101',
            legal_name: 'Shree Balaji Earthmovers & Heavy Cranes Pvt Ltd',
            trade_name: 'Balaji Heavy Equipments',
            gst_pan: '07AAACS1429B1Z4',
            address: 'Plot 45, Udyog Vihar Phase 4, Gurugram',
            city: 'Gurugram',
            state: 'Haryana',
            rating: 4.8,
            reviews_count: 42,
            verification_status: 'verified',
            verified_badge: true,
            years_in_business: 12,
            fleet_size: 28,
            contact_person: 'Rajesh Sharma',
            phone: '+91 98112 XXXXX',
            email: 'rentals@balajiequip.com'
        },
        {
            id: 'COMP-102',
            legal_name: 'Apex Infrastructure & Civil Engineering Works',
            trade_name: 'Apex Infra Projects',
            gst_pan: '10AAHCA9921E1Z8',
            address: 'Bailey Road, Near Saguna More, Patna',
            city: 'Patna',
            state: 'Bihar',
            rating: 4.7,
            reviews_count: 36,
            verification_status: 'verified',
            verified_badge: true,
            years_in_business: 15,
            workforce: 180,
            contact_person: 'Manoj Kumar Verma',
            phone: '+91 94310 XXXXX',
            email: 'tenders@apexinfra.in'
        },
        {
            id: 'COMP-103',
            legal_name: 'Kisan Shakti Agri Logistics & Cold Storage LLP',
            trade_name: 'KisanShakti Hub',
            gst_pan: '19AAGCK4410A1Z2',
            address: 'NH-2 G.T. Road, Shaktigarh, Purba Bardhaman',
            city: 'Purba Bardhaman',
            state: 'West Bengal',
            rating: 4.9,
            reviews_count: 58,
            verification_status: 'verified',
            verified_badge: true,
            years_in_business: 8,
            tractor_fleet: 18,
            cold_storage_capacity: '12,000 MT',
            contact_person: 'Debashis Roy',
            phone: '+91 97321 XXXXX',
            email: 'connect@kisanshakti.co.in'
        },
        {
            id: 'COMP-104',
            legal_name: 'Gujarat Industrial Surplus & Metal Assets Corp',
            trade_name: 'GIS Metal Yard',
            gst_pan: '24AAFCG7720D1ZW',
            address: 'GIDC Industrial Estate, Makarpura, Vadodara',
            city: 'Vadodara',
            state: 'Gujarat',
            rating: 4.6,
            reviews_count: 29,
            verification_status: 'verified',
            verified_badge: true,
            years_in_business: 10,
            yard_area: '4.5 Acres',
            contact_person: 'Ketan Patel',
            phone: '+91 98250 XXXXX',
            email: 'sales@gismetal.com'
        },
        {
            id: 'COMP-105',
            legal_name: 'Maharashtra Heavy Lifting & Piling Solutions',
            trade_name: 'MHL Cranes & Rigging',
            gst_pan: '27AABCM6612F1Z1',
            address: 'MIDC Rabale, Navi Mumbai',
            city: 'Navi Mumbai',
            state: 'Maharashtra',
            rating: 4.9,
            reviews_count: 64,
            verification_status: 'verified',
            verified_badge: true,
            years_in_business: 16,
            fleet_size: 34,
            contact_person: 'Sunil Jadhav',
            phone: '+91 98200 XXXXX',
            email: 'dispatch@mhlcranes.in'
        }
    ];

    const SEED_LISTINGS = [
        // =========================================================================
        // MODULE B: CONSTRUCTION EQUIPMENT RENTAL (RECOMMENDED PILOT VERTICAL)
        // =========================================================================
        {
            id: 'LST-EQ-001',
            module: 'equipment_rental',
            category: 'Backhoe Loaders',
            title: 'JCB 3DX Super Backhoe Loader (Heavy Duty)',
            description: 'Top-condition JCB 3DX Super 4x4 with 0.30 cu.m backhoe bucket and 1.0 cu.m loader. Fully serviced with certified experienced operator. Available for immediate mobilization across Delhi NCR, Haryana and Western UP.',
            provider_id: 'COMP-101',
            company_name: 'Balaji Heavy Equipments',
            verified_provider: true,
            provider_rating: 4.8,
            location: {
                city: 'Gurugram',
                state: 'Haryana',
                pincode: '122016',
                service_radius_km: 150
            },
            pricing: {
                rate_hourly: 1350,
                rate_daily: 10500,
                rate_monthly: 240000,
                currency: 'INR',
                formatted_rate: '₹ 1,350 / hr (or ₹ 10,500 / day)',
                security_deposit: 25000,
                mobilization_base: 4500,
                fuel_terms: 'Customer provides diesel or charged at actuals',
                operator_included: true
            },
            attributes: {
                machine_type: 'Backhoe Loader',
                brand_model: 'JCB 3DX Super EcoXcellence',
                manufacturing_year: 2022,
                bucket_capacity: '1.0 cu.m Loader / 0.3 cu.m Excavator',
                operating_weight: '7,460 kg',
                engine_power: '76 HP Kirloskar Tier 4',
                max_dig_depth: '4.77 meters',
                working_hours: '3,120 hrs',
                insurance_valid_upto: '2027-08-31',
                pollution_puc_valid: true,
                fitness_certificate_valid: true,
                telematics_gps: true,
                live_meter_tracking: true
            },
            availability: {
                status: 'available',
                available_from: 'Immediate',
                calendar_blocked_dates: []
            },
            photos: [
                'https://images.unsplash.com/photo-1578575437130-527eed3abbec?auto=format&fit=crop&w=800&q=80',
                'https://images.unsplash.com/photo-1581094288338-2314dddb7ece?auto=format&fit=crop&w=800&q=80'
            ],
            inspection_checklist_template: [
                'Hydraulic Oil Level & Pressure Check',
                'Loader & Excavator Pin/Bush Wear',
                'Hour Meter Starting Reading Verification',
                'Tire Pressure & Tread Depth Inspection',
                'Operator Valid Heavy License Verification',
                'Pre-handover Body Scratch/Dent Digital Sign-off'
            ],
            created_at: new Date(Date.now() - 4 * 86400000).toISOString()
        },
        {
            id: 'LST-EQ-002',
            module: 'equipment_rental',
            category: 'Crawler Excavators',
            title: 'Tata Hitachi EX 200 LC Hydraulic Excavator (20 Ton)',
            description: 'Heavy duty 20-Ton Tata Hitachi excavator equipped with standard earthwork bucket and rock breaker piping. Ideal for canal digging, highway excavation, quarrying, and foundation works.',
            provider_id: 'COMP-105',
            company_name: 'MHL Cranes & Rigging',
            verified_provider: true,
            provider_rating: 4.9,
            location: {
                city: 'Navi Mumbai',
                state: 'Maharashtra',
                pincode: '400701',
                service_radius_km: 250
            },
            pricing: {
                rate_hourly: 2800,
                rate_daily: 22000,
                rate_monthly: 490000,
                currency: 'INR',
                formatted_rate: '₹ 2,800 / hr (or ₹ 22,000 / day)',
                security_deposit: 60000,
                mobilization_base: 12000,
                fuel_terms: 'Dry Lease (Customer Fuel) or Wet Lease Available',
                operator_included: true
            },
            attributes: {
                machine_type: 'Crawler Excavator',
                brand_model: 'Tata Hitachi EX 200LC Super+',
                manufacturing_year: 2023,
                bucket_capacity: '1.02 cu.m GP Bucket',
                operating_weight: '20,100 kg',
                engine_power: '133 HP Cummins 6BTAA',
                max_dig_depth: '6.6 meters',
                rock_breaker_ready: true,
                insurance_valid_upto: '2027-11-15',
                telematics_gps: true
            },
            availability: {
                status: 'available',
                available_from: 'Immediate',
                calendar_blocked_dates: []
            },
            photos: [
                'https://images.unsplash.com/photo-1581094288338-2314dddb7ece?auto=format&fit=crop&w=800&q=80'
            ],
            created_at: new Date(Date.now() - 2 * 86400000).toISOString()
        },
        {
            id: 'LST-EQ-003',
            module: 'equipment_rental',
            category: 'Mobile Cranes',
            title: 'ACE 25-Ton Hydraulic Mobile Crane (Hydra / Pick & Carry)',
            description: 'Action Construction Equipment (ACE) 25-Ton hydraulic crane with 4-section telescopic boom. Complete with third-party load test certificate, crane safety interlocks, and licensed operator.',
            provider_id: 'COMP-101',
            company_name: 'Balaji Heavy Equipments',
            verified_provider: true,
            provider_rating: 4.8,
            location: {
                city: 'Delhi',
                state: 'Delhi',
                pincode: '110020',
                service_radius_km: 120
            },
            pricing: {
                rate_hourly: 2200,
                rate_daily: 16500,
                rate_monthly: 360000,
                currency: 'INR',
                formatted_rate: '₹ 2,200 / hr (or ₹ 16,500 / shift)',
                security_deposit: 35000,
                mobilization_base: 6000,
                fuel_terms: 'Inclusive of initial 50 km transport',
                operator_included: true
            },
            attributes: {
                machine_type: 'Mobile Telescopic Crane',
                brand_model: 'ACE FX 250 (25 Ton)',
                manufacturing_year: 2021,
                lifting_capacity: '25 Metric Tons',
                boom_length: '21.5 meters (4 Section)',
                safety_cutoffs: 'Over-hoist, Radius Indicator, Overload Alarm',
                third_party_load_test: 'Certified till Dec 2027'
            },
            availability: {
                status: 'available',
                available_from: 'Immediate',
                calendar_blocked_dates: []
            },
            photos: [
                'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=800&q=80'
            ],
            created_at: new Date(Date.now() - 6 * 86400000).toISOString()
        },
        {
            id: 'LST-EQ-004',
            module: 'equipment_rental',
            category: 'Diesel Generators',
            title: 'Ashok Leyland 125 kVA Silent Acoustic Diesel Generator',
            description: 'CPCB IV+ compliant soundproof canopy DG set with digital AMF automatic mains failure panel. Provides uninterrupted 3-phase 415V power for construction sites, ready-mix plants, and high-rise projects.',
            provider_id: 'COMP-102',
            company_name: 'Apex Infra Projects',
            verified_provider: true,
            provider_rating: 4.7,
            location: {
                city: 'Patna',
                state: 'Bihar',
                pincode: '800001',
                service_radius_km: 180
            },
            pricing: {
                rate_hourly: 450,
                rate_daily: 3200,
                rate_monthly: 65000,
                currency: 'INR',
                formatted_rate: '₹ 3,200 / day (or ₹ 65,000 / month)',
                security_deposit: 15000,
                mobilization_base: 3000,
                fuel_terms: 'Diesel by customer',
                operator_included: false
            },
            attributes: {
                machine_type: 'Diesel Generator (Silent)',
                brand_model: 'Ashok Leyland AL125 kVA',
                capacity_kva: '125 kVA / 100 kW',
                voltage: '415V, 3-Phase, 50 Hz',
                noise_level: '< 75 dBA at 1 meter',
                fuel_tank_capacity: '280 Liters',
                fuel_consumption: '~18 Ltr/hr at 75% load'
            },
            availability: {
                status: 'available',
                available_from: 'Immediate',
                calendar_blocked_dates: []
            },
            photos: [
                'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80'
            ],
            created_at: new Date(Date.now() - 3 * 86400000).toISOString()
        },

        // =========================================================================
        // MODULE A: CONSTRUCTION SERVICES & SUBCONTRACTING MARKETPLACE
        // =========================================================================
        {
            id: 'LST-CS-001',
            module: 'construction_services',
            category: 'Civil Works & Subcontracting',
            title: 'Highway Earthwork, Culverts & Minor Bridges Civil Subcontractor',
            description: 'Class-1 Registered Civil Contractor with 15+ years experience in NHAI, MoRTH and State PWD road subcontracting. Equipped with 4 excavators, 6 tippers, vibro compactors, and a full team of civil engineers and site supervisors.',
            provider_id: 'COMP-102',
            company_name: 'Apex Infra Projects',
            verified_provider: true,
            provider_rating: 4.7,
            location: {
                city: 'Patna',
                state: 'Bihar',
                pincode: '800014',
                service_radius_km: 300
            },
            pricing: {
                pricing_model: 'BOQ Item-Rate / Turnkey Subcontract',
                formatted_rate: 'Item-rate as per CPWD / NHAI DSR specs',
                min_project_value: 1000000,
                billing_terms: 'Monthly Running Account (RA) Bills against measurement sheets'
            },
            attributes: {
                trades_handled: ['Earthwork Cut & Fill', 'Sub-base Granular (GSB)', 'Wet Mix Macadam (WMM)', 'Box Culverts', 'Retaining Walls', 'Drainage'],
                manpower_deployed: '12 Engineers, 8 Supervisors, 120 Skilled/Unskilled Laborers',
                machinery_owned: 'EX 200 Excavators (3), JCB Backhoes (2), 10-Ton Rollers (2), Tipper Trucks (8)',
                key_completed_projects: ['NH-31 4-Laning Package 2 Subcontract (₹ 8.4 Cr)', 'AIIMS Patna Internal Perimeter Road & Storm Water Drainage (₹ 3.2 Cr)'],
                gst_number: '10AAHCA9921E1Z8',
                epfo_esic_compliance: true
            },
            availability: {
                status: 'available',
                capacity_available: 'Ready for up to ₹ 10 Cr project work'
            },
            photos: [
                'https://images.unsplash.com/photo-1503387762-592deb58ef4e?auto=format&fit=crop&w=800&q=80'
            ],
            created_at: new Date(Date.now() - 7 * 86400000).toISOString()
        },
        {
            id: 'LST-CS-002',
            module: 'construction_services',
            category: 'Waterproofing & Protective Coatings',
            title: 'Industrial & Commercial Polyurethane Roof Waterproofing',
            description: 'Specialist applicator for elastomeric PU coatings, APP membrane torch-on, crystalline basement waterproofing, and epoxy floor screeding with 10-year written warranty backing.',
            provider_id: 'COMP-101',
            company_name: 'Balaji Heavy Equipments (Infra Div)',
            verified_provider: true,
            provider_rating: 4.8,
            location: {
                city: 'Gurugram',
                state: 'Haryana',
                pincode: '122001',
                service_radius_km: 200
            },
            pricing: {
                pricing_model: 'Per Square Foot / Meter',
                formatted_rate: '₹ 45 - ₹ 110 / sq.ft depending on membrane thickness',
                min_project_value: 150000
            },
            attributes: {
                trades_handled: ['Podium Waterproofing', 'Terrace PU Coating', 'Basement Retaining Wall Injection Grouting', 'Food-grade Epoxy Flooring'],
                warranty_offered: '10-Year Comprehensive Joint Warranty with Fosroc/Sika',
                certified_applicator: ['Fosroc Authorized', 'Sika Certified Partner']
            },
            availability: {
                status: 'available',
                capacity_available: 'Up to 50,000 sq.ft execution per month'
            },
            photos: [
                'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=800&q=80'
            ],
            created_at: new Date(Date.now() - 5 * 86400000).toISOString()
        },

        // =========================================================================
        // MODULE C: AGRICULTURAL SERVICES & LOGISTICS MARKETPLACE
        // =========================================================================
        {
            id: 'LST-AG-001',
            module: 'agri_services',
            category: 'Tractor & Harvesting Services',
            title: 'Mahindra 575 DI Tractor with Rotavator & MB Plough',
            description: 'High torque 45 HP Mahindra tractor available for deep tillage, rotavator bed preparation, laser leveling, and seeding. Group bookings available for village farmer clusters at discounted per-acre rates.',
            provider_id: 'COMP-103',
            company_name: 'KisanShakti Hub',
            verified_provider: true,
            provider_rating: 4.9,
            location: {
                city: 'Purba Bardhaman',
                state: 'West Bengal',
                pincode: '713101',
                service_radius_km: 60
            },
            pricing: {
                rate_hourly: 850,
                rate_per_acre: 1400,
                group_booking_discount: '15% off for groups above 20 acres',
                formatted_rate: '₹ 850 / hr (or ₹ 1,400 / acre)',
                fuel_terms: 'Diesel included in hourly rate'
            },
            attributes: {
                tractor_model: 'Mahindra 575 DI XP Plus (47 HP)',
                implements_available: ['Rotavator 48-Blade', '3-Bottom MB Plough', 'Laser Land Leveler', 'Multi-crop Seed Drill'],
                languages_supported: ['Bengali', 'Hindi', 'English'],
                crop_specialization: ['Paddy (Aman/Boro)', 'Potato', 'Mustard', 'Jute']
            },
            availability: {
                status: 'available',
                available_from: 'Immediate'
            },
            photos: [
                'https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&w=800&q=80'
            ],
            created_at: new Date(Date.now() - 3 * 86400000).toISOString()
        },
        {
            id: 'LST-AG-002',
            module: 'agri_services',
            category: 'Cold Storage & Warehousing',
            title: 'Modern 10,000 MT Multi-Chamber Controlled Atmosphere Cold Storage',
            description: 'FSSAI certified temperature and humidity controlled cold storage with digital bag tracking, electronic warehouse receipt (e-NWR) facility for bank pledging, and loading/unloading bays.',
            provider_id: 'COMP-103',
            company_name: 'KisanShakti Hub',
            verified_provider: true,
            provider_rating: 4.9,
            location: {
                city: 'Purba Bardhaman',
                state: 'West Bengal',
                pincode: '713104',
                service_radius_km: 100
            },
            pricing: {
                rate_seasonal: 195,
                unit: 'Per 50 kg Bag per Season (March to November)',
                formatted_rate: '₹ 195 / bag (Full Season Storage)',
                insurance_included: true
            },
            attributes: {
                total_capacity: '10,000 Metric Tons (2,00,000 Bags)',
                temperature_range: '2°C to 4°C (Adjustable for Fruits/Veg)',
                humidity_control: '85% - 95% RH with automated ventilation',
                insurance_coverage: 'The New India Assurance Fire & Spoilage Policy'
            },
            availability: {
                status: 'available',
                available_capacity: '32,000 Bags Open for Booking'
            },
            photos: [
                'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=800&q=80'
            ],
            created_at: new Date(Date.now() - 5 * 86400000).toISOString()
        },

        // =========================================================================
        // MODULE D: INDUSTRIAL SURPLUS & REUSABLE ASSETS MARKETPLACE
        // =========================================================================
        {
            id: 'LST-IS-001',
            module: 'industrial_surplus',
            category: 'Surplus Steel & Plates',
            title: 'Prime Surplus IS 2062 E250 Mild Steel Plates (16mm to 40mm) - 45 MT',
            description: 'Excess project inventory of SAIL / JSW prime structural steel plates with Mill Test Certificates (MTC / 3.1). Stored under covered shed in Vadodara. Sold as full lot or split minimum 5 MT.',
            provider_id: 'COMP-104',
            company_name: 'GIS Metal Yard',
            verified_provider: true,
            provider_rating: 4.6,
            location: {
                city: 'Vadodara',
                state: 'Gujarat',
                pincode: '390010',
                service_radius_km: 800
            },
            pricing: {
                price_per_unit: 48500,
                unit: 'Metric Ton (MT)',
                formatted_rate: '₹ 48,500 / MT (ex-yard, GST 18% extra)',
                total_lot_value: 2182500,
                min_order_quantity: '5 MT'
            },
            attributes: {
                material_grade: 'IS 2062 E250 Gr.A / Gr.B Structural Steel',
                thickness_range: '16mm, 20mm, 25mm, 32mm, 40mm',
                plate_dimensions: '2500mm width x 12000mm length',
                total_quantity_available: '45 Metric Tons',
                condition: 'New & Unused Surplus (Stored under tarpaulin/shed)',
                test_certificate_mtc: 'Available with SAIL heat numbers',
                sample_testing_allowed: true,
                loading_facility: '20-Ton EOT Crane available at yard for free loading'
            },
            availability: {
                status: 'available',
                inspection_available: 'Physical inspection Mon-Sat 9AM-6PM'
            },
            photos: [
                'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80'
            ],
            created_at: new Date(Date.now() - 2 * 86400000).toISOString()
        },
        {
            id: 'LST-IS-002',
            module: 'industrial_surplus',
            category: 'Industrial Pipes & Tubes',
            title: 'Unused Seamless Carbon Steel ASTM A106 Grade B Pipes (6" Sch 40)',
            description: 'Surplus refinery expansion project piping. 6-inch Nominal Bore, Schedule 40 seamless steel pipes with bevel ends and factory varnished coating. 850 running meters available.',
            provider_id: 'COMP-104',
            company_name: 'GIS Metal Yard',
            verified_provider: true,
            provider_rating: 4.6,
            location: {
                city: 'Vadodara',
                state: 'Gujarat',
                pincode: '390010',
                service_radius_km: 600
            },
            pricing: {
                price_per_unit: 2650,
                unit: 'Meter',
                formatted_rate: '₹ 2,650 / meter (or ₹ 56,000 / MT)',
                min_order_quantity: '50 Meters'
            },
            attributes: {
                standard_spec: 'ASTM A106 Gr.B / ASME SA106 Seamless',
                nominal_size: '6 Inch (168.3 mm OD)',
                wall_thickness: '7.11 mm (Schedule 40)',
                length_per_pipe: 'Single Random (5.8m to 6.2m)',
                quantity_available: '850 Meters (~24.5 MT)',
                condition: 'Brand New Surplus with End Caps',
                pressure_rating: 'Hydrotested to 2,500 psi'
            },
            availability: {
                status: 'available',
                inspection_available: 'Yes, with ultrasonic thickness gauge'
            },
            photos: [
                'https://images.unsplash.com/photo-1578575437130-527eed3abbec?auto=format&fit=crop&w=800&q=80'
            ],
            created_at: new Date(Date.now() - 1 * 86400000).toISOString()
        }
    ];

    // Seed realistic sample RFQ and Quotation to demonstrate complete flow
    const SEED_RFQS = [
        {
            id: 'RFQ-2026-001',
            rfq_no: 'TR-RFQ-2601',
            module: 'equipment_rental',
            category: 'Backhoe Loaders',
            buyer_id: 'BUYER-8801',
            buyer_name: 'Larsen Infrastructure JV',
            buyer_contact: 'Vikram Singh (+91 98711 XXXXX)',
            title: 'Urgent Requirement: 2x JCB 3DX Backhoes for Dwarka Expressway Culvert Work',
            description: 'Need two 4x4 JCB 3DX backhoes with skilled operators for storm-water culvert trenching and earth shifting for 25 days. Minimum 10 hours daily operation.',
            location: {
                city: 'Gurugram',
                state: 'Haryana',
                site_address: 'Sector 109, Near Dwarka Expressway Toll Plaza'
            },
            required_start_date: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
            completion_deadline: new Date(Date.now() + 27 * 86400000).toISOString().slice(0, 10),
            budget_range: '₹ 2,00,000 - ₹ 2,60,000 per machine',
            status: 'quoted',
            quotes_count: 2,
            created_at: new Date(Date.now() - 1 * 86400000).toISOString()
        }
    ];

    const SEED_QUOTES = [
        {
            id: 'QTE-2026-001',
            quote_no: 'TR-QT-991',
            rfq_id: 'RFQ-2026-001',
            provider_id: 'COMP-101',
            company_name: 'Balaji Heavy Equipments',
            line_items: [
                { item: 'JCB 3DX Super Rental (Machine 1 - 25 Days @ 10 hrs/day)', qty: 25, unit_rate: 9800, total: 245000 },
                { item: 'JCB 3DX Super Rental (Machine 2 - 25 Days @ 10 hrs/day)', qty: 25, unit_rate: 9800, total: 245000 },
                { item: 'Low-bed Trailer Mobilization & Demobilization (Both Units)', qty: 1, unit_rate: 8000, total: 8000 }
            ],
            base_amount: 498000,
            taxes: 89640,
            total_amount: 587640,
            formatted_total: '₹ 5,87,640',
            duration: '25 Working Days',
            validity_days: 7,
            terms: 'Operator charges included. Diesel provided by buyer. Handover digital inspection before site deployment.',
            status: 'submitted',
            created_at: new Date(Date.now() - 12 * 3600000).toISOString()
        }
    ];

    const SEED_ORDERS = [
        {
            id: 'ORD-2026-001',
            order_no: 'TR-WO-7701',
            rfq_id: 'RFQ-2026-001',
            quote_id: 'QTE-2026-001',
            module: 'equipment_rental',
            buyer_name: 'Larsen Infrastructure JV',
            provider_id: 'COMP-101',
            provider_name: 'Balaji Heavy Equipments',
            machine_title: 'JCB 3DX Super (2 Units Deployment)',
            total_amount: 587640,
            deposit_paid: 50000,
            platform_commission: 17629.2, // 3% Platform fee
            status: 'in_progress',
            start_date: new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10),
            end_date: new Date(Date.now() + 22 * 86400000).toISOString().slice(0, 10),
            inspection_checklist: {
                meter_reading_start: '3,120 hrs',
                condition_notes: 'All hydraulics inspected. Zero leakage. Clean body.',
                handover_signed: true,
                handover_date: new Date(Date.now() - 3 * 86400000).toISOString()
            },
            milestones: [
                { id: 'M1', title: 'Mobilization & Week 1 Shift Execution', amount: 150000, status: 'approved', ra_bill: 'RA-01' },
                { id: 'M2', title: 'Week 2 & 3 Trenching Milestones', amount: 200000, status: 'submitted', ra_bill: 'RA-02' },
                { id: 'M3', title: 'Week 4 Completion & Off-hire Handover', amount: 237640, status: 'pending', ra_bill: null }
            ],
            created_at: new Date(Date.now() - 3 * 86400000).toISOString()
        }
    ];

    const SEED_TRANSACTIONS = [
        {
            id: 'TXN-901',
            order_no: 'TR-WO-7701',
            type: 'commission_earned',
            title: 'Platform Facilitation Fee (3%) - TR-WO-7701',
            amount: 17629.2,
            formatted_amount: '₹ 17,629',
            payer: 'Balaji Heavy Equipments',
            status: 'settled',
            invoice_no: 'INV-TR-2026-081',
            timestamp: new Date(Date.now() - 3 * 86400000).toISOString()
        }
    ];

    writeData('companies', SEED_COMPANIES);
    writeData('listings', SEED_LISTINGS);
    writeData('rfqs', SEED_RFQS);
    writeData('quotes', SEED_QUOTES);
    writeData('orders', SEED_ORDERS);
    writeData('transactions', SEED_TRANSACTIONS);
    console.log('✅ TradeOS Marketplace seed data initialized successfully!');
}

initializeSeedData();

// --------------------------------------------------------------------------
// MARKETPLACE API & SERVICE EXPORTS
// --------------------------------------------------------------------------
const marketplace = {
    // Overview Statistics
    getStats() {
        const listings = readData('listings', []);
        const rfqs = readData('rfqs', []);
        const orders = readData('orders', []);
        const txns = readData('transactions', []);
        const companies = readData('companies', []);

        let totalGmv = 0;
        orders.forEach(o => totalGmv += (o.total_amount || 0));

        let totalCommission = 0;
        txns.forEach(t => {
            if (t.type === 'commission_earned') totalCommission += (t.amount || 0);
        });

        const byModule = {
            equipment_rental: listings.filter(l => l.module === 'equipment_rental').length,
            construction_services: listings.filter(l => l.module === 'construction_services').length,
            agri_services: listings.filter(l => l.module === 'agri_services').length,
            industrial_surplus: listings.filter(l => l.module === 'industrial_surplus').length
        };

        return {
            total_listings: listings.length,
            total_rfqs: rfqs.length,
            active_orders: orders.filter(o => o.status !== 'completed').length,
            verified_providers: companies.filter(c => c.verification_status === 'verified').length,
            total_gmv: totalGmv,
            total_gmv_formatted: formatINR(totalGmv),
            total_commission: totalCommission,
            total_commission_formatted: formatINR(totalCommission),
            by_module: byModule
        };
    },

    // Search and filter listings
    getListings({ module, category, search, state, city, maxRate, page = 1, limit = 20 }) {
        let items = readData('listings', []);

        if (module && module !== 'all') {
            items = items.filter(l => l.module === module);
        }
        if (category && category !== 'all') {
            items = items.filter(l => (l.category || '').toLowerCase() === category.toLowerCase());
        }
        if (state && state !== 'all') {
            items = items.filter(l => (l.location && l.location.state || '').toLowerCase() === state.toLowerCase());
        }
        if (city) {
            const c = city.toLowerCase();
            items = items.filter(l => (l.location && l.location.city || '').toLowerCase().includes(c));
        }
        if (search) {
            const s = search.toLowerCase();
            items = items.filter(l => 
                (l.title || '').toLowerCase().includes(s) ||
                (l.description || '').toLowerCase().includes(s) ||
                (l.company_name || '').toLowerCase().includes(s) ||
                (l.category || '').toLowerCase().includes(s)
            );
        }

        const total = items.length;
        const start = (page - 1) * limit;
        const paginated = items.slice(start, start + limit);

        return {
            items: paginated,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit)
        };
    },

    getListingById(id) {
        const items = readData('listings', []);
        const listing = items.find(l => l.id === id);
        if (!listing) return null;

        const companies = readData('companies', []);
        const company = companies.find(c => c.id === listing.provider_id) || {};

        return {
            ...listing,
            company
        };
    },

    // Create new listing
    createListing(data) {
        const listings = readData('listings', []);
        const newId = `LST-${data.module.slice(0, 2).toUpperCase()}-${Date.now().toString().slice(-4)}`;
        
        const listing = {
            id: newId,
            module: data.module || 'equipment_rental',
            category: data.category || 'General',
            title: data.title,
            description: data.description || '',
            provider_id: data.provider_id || 'COMP-101',
            company_name: data.company_name || 'Verified TradeOS Provider',
            verified_provider: true,
            provider_rating: 4.8,
            location: data.location || { city: 'National', state: 'All-India' },
            pricing: data.pricing || {},
            attributes: data.attributes || {},
            availability: { status: 'available', available_from: 'Immediate' },
            photos: data.photos && data.photos.length > 0 ? data.photos : ['https://images.unsplash.com/photo-1581094288338-2314dddb7ece?auto=format&fit=crop&w=800&q=80'],
            created_at: new Date().toISOString()
        };

        listings.unshift(listing);
        writeData('listings', listings);
        return listing;
    },

    // Create RFQ / Requirement
    createRFQ(data) {
        const rfqs = readData('rfqs', []);
        const newId = `RFQ-${Date.now().toString().slice(-5)}`;
        const rfqNo = `TR-RFQ-${Math.floor(1000 + Math.random() * 9000)}`;

        const rfq = {
            id: newId,
            rfq_no: rfqNo,
            module: data.module || 'equipment_rental',
            category: data.category || 'General',
            buyer_id: data.buyer_id || `BUYER-${Date.now().toString().slice(-4)}`,
            buyer_name: data.buyer_name || 'Registered Buyer',
            buyer_contact: data.buyer_contact || '+91 98XXX XXXXX',
            title: data.title,
            description: data.description || '',
            location: data.location || { city: 'India', state: 'National' },
            required_start_date: data.required_start_date || new Date().toISOString().slice(0, 10),
            completion_deadline: data.completion_deadline || '',
            budget_range: data.budget_range || 'Negotiable',
            line_items: data.line_items || [],
            attachments: data.attachments || [],
            status: 'submitted',
            quotes_count: 0,
            created_at: new Date().toISOString()
        };

        rfqs.unshift(rfq);
        writeData('rfqs', rfqs);
        return rfq;
    },

    // List RFQs
    getRFQs({ module, status }) {
        let items = readData('rfqs', []);
        if (module && module !== 'all') {
            items = items.filter(r => r.module === module);
        }
        if (status && status !== 'all') {
            items = items.filter(r => r.status === status);
        }

        const quotes = readData('quotes', []);
        return items.map(rfq => {
            const rfqQuotes = quotes.filter(q => q.rfq_id === rfq.id);
            return {
                ...rfq,
                quotes: rfqQuotes,
                quotes_count: rfqQuotes.length
            };
        });
    },

    getRFQById(id) {
        const rfqs = readData('rfqs', []);
        const rfq = rfqs.find(r => r.id === id);
        if (!rfq) return null;

        const quotes = readData('quotes', []);
        const rfqQuotes = quotes.filter(q => q.rfq_id === rfq.id);

        return {
            ...rfq,
            quotes: rfqQuotes
        };
    },

    // Provider submits quotation
    submitQuote(data) {
        const quotes = readData('quotes', []);
        const rfqs = readData('rfqs', []);
        
        const newId = `QTE-${Date.now().toString().slice(-5)}`;
        const quoteNo = `TR-QT-${Math.floor(100 + Math.random() * 900)}`;

        const baseAmount = Number(data.base_amount || 0);
        const taxes = Number(data.taxes || (baseAmount * 0.18));
        const total = baseAmount + taxes;

        const quote = {
            id: newId,
            quote_no: quoteNo,
            rfq_id: data.rfq_id,
            provider_id: data.provider_id || 'COMP-101',
            company_name: data.company_name || 'Balaji Heavy Equipments',
            line_items: data.line_items || [{ item: 'Service / Equipment Supply as per RFQ', total: baseAmount }],
            base_amount: baseAmount,
            taxes: taxes,
            total_amount: total,
            formatted_total: formatINR(total),
            duration: data.duration || 'As per scope',
            validity_days: data.validity_days || 14,
            terms: data.terms || 'Standard TradeOS escrow terms apply.',
            status: 'submitted',
            created_at: new Date().toISOString()
        };

        quotes.unshift(quote);
        writeData('quotes', quotes);

        // Update RFQ status
        const rfq = rfqs.find(r => r.id === data.rfq_id);
        if (rfq) {
            rfq.status = 'quoted';
            rfq.quotes_count = (rfq.quotes_count || 0) + 1;
            writeData('rfqs', rfqs);
        }

        return quote;
    },

    // Accept quotation -> create Work Order / Booking
    acceptQuote({ rfq_id, quote_id }) {
        const quotes = readData('quotes', []);
        const rfqs = readData('rfqs', []);
        const orders = readData('orders', []);
        const txns = readData('transactions', []);

        const quote = quotes.find(q => q.id === quote_id);
        if (!quote) throw new Error('Quotation not found');

        const rfq = rfqs.find(r => r.id === rfq_id);
        const total = quote.total_amount || 0;
        const commission = total * 0.03; // 3% Platform Commission

        const orderId = `ORD-${Date.now().toString().slice(-5)}`;
        const orderNo = `TR-WO-${Math.floor(1000 + Math.random() * 9000)}`;

        const order = {
            id: orderId,
            order_no: orderNo,
            rfq_id: rfq_id,
            quote_id: quote_id,
            module: rfq ? rfq.module : 'equipment_rental',
            buyer_name: rfq ? rfq.buyer_name : 'Registered Buyer',
            provider_id: quote.provider_id,
            provider_name: quote.company_name,
            machine_title: rfq ? rfq.title : 'Marketplace Work Order',
            total_amount: total,
            formatted_total: formatINR(total),
            deposit_paid: Math.round(total * 0.1), // 10% deposit
            platform_commission: commission,
            status: 'in_progress',
            start_date: new Date().toISOString().slice(0, 10),
            end_date: rfq ? rfq.completion_deadline : '',
            inspection_checklist: {
                meter_reading_start: '0 hrs',
                condition_notes: 'Initial handover check confirmed.',
                handover_signed: true,
                handover_date: new Date().toISOString()
            },
            milestones: [
                { id: 'M1', title: 'Work Order Confirmation & Mobilization', amount: Math.round(total * 0.3), status: 'approved', ra_bill: 'RA-01' },
                { id: 'M2', title: 'Mid-Term Progress Execution', amount: Math.round(total * 0.4), status: 'pending', ra_bill: null },
                { id: 'M3', title: 'Final Handover & Demobilization', amount: Math.round(total * 0.3), status: 'pending', ra_bill: null }
            ],
            created_at: new Date().toISOString()
        };

        orders.unshift(order);
        writeData('orders', orders);

        // Update quote status
        quote.status = 'accepted';
        writeData('quotes', quotes);

        // Update RFQ status
        if (rfq) {
            rfq.status = 'accepted';
            writeData('rfqs', rfqs);
        }

        // Record platform commission transaction
        const txn = {
            id: `TXN-${Date.now().toString().slice(-5)}`,
            order_no: orderNo,
            type: 'commission_earned',
            title: `Platform Commission (3%) - ${orderNo}`,
            amount: commission,
            formatted_amount: formatINR(commission),
            payer: quote.company_name,
            status: 'settled',
            invoice_no: `INV-TR-${Math.floor(1000 + Math.random() * 9000)}`,
            timestamp: new Date().toISOString()
        };
        txns.unshift(txn);
        writeData('transactions', txns);

        return order;
    },

    // List Orders
    getOrders({ status }) {
        let items = readData('orders', []);
        if (status && status !== 'all') {
            items = items.filter(o => o.status === status);
        }
        return items;
    },

    getOrderById(id) {
        const orders = readData('orders', []);
        return orders.find(o => o.id === id) || null;
    },

    // Update milestone or RA bill
    updateMilestone({ order_id, milestone_id, status, ra_bill }) {
        const orders = readData('orders', []);
        const order = orders.find(o => o.id === order_id);
        if (!order) throw new Error('Order not found');

        const m = (order.milestones || []).find(item => item.id === milestone_id);
        if (m) {
            if (status) m.status = status;
            if (ra_bill) m.ra_bill = ra_bill;
        }

        writeData('orders', orders);
        return order;
    },

    // Digital Handover Inspection
    submitInspection({ order_id, meter_reading, condition_notes, photo_urls }) {
        const orders = readData('orders', []);
        const order = orders.find(o => o.id === order_id);
        if (!order) throw new Error('Order not found');

        order.inspection_checklist = {
            meter_reading_start: meter_reading || '0 hrs',
            condition_notes: condition_notes || 'All checks verified.',
            handover_signed: true,
            handover_date: new Date().toISOString(),
            photo_urls: photo_urls || []
        };

        writeData('orders', orders);
        return order;
    },

    // Transaction & Commission Ledger
    getLedger() {
        return readData('transactions', []);
    },

    // Companies & Providers
    getCompanies() {
        return readData('companies', []);
    }
};

module.exports = marketplace;
