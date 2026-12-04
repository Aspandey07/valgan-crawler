<?php

namespace Database\Seeders;

use App\Models\Subcontractor;
use Illuminate\Database\Seeder;

class SubcontractorSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        // Subcontractor::truncate() is safer with query builder if constraints exist
        \Illuminate\Support\Facades\DB::table('subcontractors')->delete();

        $subcontractors = [
            [
                'company_name' => 'Apex Infra & Civil Works',
                'work_categories' => ['Civil Works', 'Civil Construction', 'Road Construction'],
                'service_areas' => ['Delhi', 'Noida', 'Gurgaon', 'Bhopal'],
                'experience_years' => 12,
                'contact_name' => 'Rakesh Sharma',
                'contact_email' => 'rakesh@apexinfra.com',
                'contact_phone' => '+919876543210',
                'min_project_value' => 5000000.00,
                'max_project_value' => 50000000.00,
                'rating' => 4.70,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Sector 62 Road Widening', 'value' => 15000000],
                    ['name' => 'Indore Flyover Earthworks', 'value' => 22000000]
                ]
            ],
            [
                'company_name' => 'Bhopal Road Builders',
                'work_categories' => ['Road Construction', 'Civil Works', 'Earthworks'],
                'service_areas' => ['Bhopal', 'Indore', 'Jabalpur'],
                'experience_years' => 8,
                'contact_name' => 'Anil Verma',
                'contact_email' => 'anil@bhopalroadbuilders.com',
                'contact_phone' => '+919988776655',
                'min_project_value' => 2000000.00,
                'max_project_value' => 25000000.00,
                'rating' => 4.50,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Link Road Resurfacing', 'value' => 8000000]
                ]
            ],
            [
                'company_name' => 'Breeze Air HVAC Solutions',
                'work_categories' => ['HVAC Works', 'HVAC Installation', 'HVAC AMC / O&M'],
                'service_areas' => ['Delhi', 'Mumbai', 'Bhopal', 'Pune'],
                'experience_years' => 10,
                'contact_name' => 'Sanjay Mehta',
                'contact_email' => 'sanjay@breezeair.com',
                'contact_phone' => '+919911223344',
                'min_project_value' => 1000000.00,
                'max_project_value' => 15000000.00,
                'rating' => 4.60,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'IT Park VRF Ducting', 'value' => 12000000]
                ]
            ],
            [
                'company_name' => 'Delhi Electrical & Substation Corp',
                'work_categories' => ['Electrical Works', 'Electrical', 'Substation Installation'],
                'service_areas' => ['Delhi', 'Noida', 'Gurgaon'],
                'experience_years' => 15,
                'contact_name' => 'Ramesh Kumar',
                'contact_email' => 'contact@delhielectrical.com',
                'contact_phone' => '+919811223344',
                'min_project_value' => 3000000.00,
                'max_project_value' => 60000000.00,
                'rating' => 4.80,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => '132KV Substation Electrification', 'value' => 45000000]
                ]
            ],
            [
                'company_name' => 'Elite Interior & Fit-outs',
                'work_categories' => ['Interior Works', 'Plumbing Works', 'Civil Construction'],
                'service_areas' => ['Mumbai', 'Pune', 'Bhopal'],
                'experience_years' => 7,
                'contact_name' => 'Vikram Malhotra',
                'contact_email' => 'vikram@eliteinteriors.com',
                'contact_phone' => '+919822334455',
                'min_project_value' => 500000.00,
                'max_project_value' => 8000000.00,
                'rating' => 4.40,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Commercial Office Gypsum & Carpentry', 'value' => 4000000]
                ]
            ],
            [
                'company_name' => 'FlowTech Plumbing Contractors',
                'work_categories' => ['Plumbing Works', 'Firefighting Systems', 'Civil Works'],
                'service_areas' => ['Delhi', 'Bhopal', 'Indore'],
                'experience_years' => 6,
                'contact_name' => 'Amit Patel',
                'contact_email' => 'amit@flowtechplumbing.com',
                'contact_phone' => '+919833445566',
                'min_project_value' => 300000.00,
                'max_project_value' => 5000000.00,
                'rating' => 4.20,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Residential Complex Sanitary Line', 'value' => 3200000]
                ]
            ],
            [
                'company_name' => 'National Highway Builders (NHB)',
                'work_categories' => ['Road Construction', 'Civil Works', 'Piling Works'],
                'service_areas' => ['Delhi', 'Mumbai', 'Bhopal', 'Indore', 'Lucknow'],
                'experience_years' => 20,
                'contact_name' => 'Harsh Vardhan',
                'contact_email' => 'harsh@nhbuilders.in',
                'contact_phone' => '+919844556677',
                'min_project_value' => 15000000.00,
                'max_project_value' => 500000000.00,
                'rating' => 4.90,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Four Laning Highway Project', 'value' => 350000000]
                ]
            ],
            [
                'company_name' => 'Central HVAC & Chiller Services',
                'work_categories' => ['HVAC Works', 'HVAC AMC / O&M'],
                'service_areas' => ['Bhopal', 'Indore', 'Gwalior'],
                'experience_years' => 9,
                'contact_name' => 'Manish Gupta',
                'contact_email' => 'manish@centralhvac.com',
                'contact_phone' => '+919855667788',
                'min_project_value' => 500000.00,
                'max_project_value' => 10000000.00,
                'rating' => 4.30,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'District Hospital HVAC Overhaul', 'value' => 6000000]
                ]
            ],
            [
                'company_name' => 'Luminous Electrics',
                'work_categories' => ['Electrical Works', 'Interior Works'],
                'service_areas' => ['Mumbai', 'Bangalore', 'Pune'],
                'experience_years' => 5,
                'contact_name' => 'Kiran Rao',
                'contact_email' => 'kiran@luminouselectrics.com',
                'contact_phone' => '+919866778899',
                'min_project_value' => 200000.00,
                'max_project_value' => 3000000.00,
                'rating' => 4.10,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Retail Outlet Lighting Commissioning', 'value' => 1200000]
                ]
            ],
            [
                'company_name' => 'Vertex Structure & Fabrication',
                'work_categories' => ['Civil Construction', 'Steel Structure', 'Civil Works'],
                'service_areas' => ['Delhi', 'Noida', 'Gurgaon', 'Faridabad'],
                'experience_years' => 11,
                'contact_name' => 'Pradeep Yadav',
                'contact_email' => 'pradeep@vertexstructural.com',
                'contact_phone' => '+919877889900',
                'min_project_value' => 4000000.00,
                'max_project_value' => 40000000.00,
                'rating' => 4.60,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Warehousing Pre-engineered Building', 'value' => 28000000]
                ]
            ],
            [
                'company_name' => 'Rapid Earthmovers & Excavators',
                'work_categories' => ['Earthworks', 'Civil Works', 'Road Construction'],
                'service_areas' => ['Delhi', 'Bhopal', 'Indore', 'Lucknow'],
                'experience_years' => 14,
                'contact_name' => 'Sukhdev Singh',
                'contact_email' => 'sukhdev@rapidearthmovers.com',
                'contact_phone' => '+919888990011',
                'min_project_value' => 1500000.00,
                'max_project_value' => 30000000.00,
                'rating' => 4.70,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Site Grading & Canal Excavation', 'value' => 18000000]
                ]
            ],
            [
                'company_name' => 'Alpha Cooling Systems',
                'work_categories' => ['HVAC Works', 'HVAC Installation'],
                'service_areas' => ['Delhi', 'Noida', 'Gurgaon', 'Chandigarh'],
                'experience_years' => 7,
                'contact_name' => 'Rajiv Anand',
                'contact_email' => 'rajiv@alphacooling.in',
                'contact_phone' => '+919899001122',
                'min_project_value' => 800000.00,
                'max_project_value' => 12000000.00,
                'rating' => 4.40,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Corporate Office Central Chillers', 'value' => 9500000]
                ]
            ],
            [
                'company_name' => 'SecureGrid Electrification',
                'work_categories' => ['Electrical Works', 'Substation Installation', 'Transmission Lines'],
                'service_areas' => ['Delhi', 'Bhopal', 'Indore', 'Jabalpur'],
                'experience_years' => 13,
                'contact_name' => 'Devendra Rajput',
                'contact_email' => 'devendra@securegrid.in',
                'contact_phone' => '+919900112233',
                'min_project_value' => 5000000.00,
                'max_project_value' => 80000000.00,
                'rating' => 4.80,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Rural Electrification Feeder Separation', 'value' => 52000000]
                ]
            ],
            [
                'company_name' => 'Premium Plumbing & Fire Safety',
                'work_categories' => ['Plumbing Works', 'Firefighting Systems'],
                'service_areas' => ['Mumbai', 'Pune', 'Goa'],
                'experience_years' => 9,
                'contact_name' => 'Milind Tambe',
                'contact_email' => 'milind@premiumplumb.com',
                'contact_phone' => '+919911223344',
                'min_project_value' => 1000000.00,
                'max_project_value' => 15000000.00,
                'rating' => 4.50,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Residential High-rise Internal Piping', 'value' => 11000000]
                ]
            ],
            [
                'company_name' => 'Vogue Interior Design Studio',
                'work_categories' => ['Interior Works', 'Civil Works'],
                'service_areas' => ['Delhi', 'Gurgaon', 'Bangalore'],
                'experience_years' => 8,
                'contact_name' => 'Pooja Bhatia',
                'contact_email' => 'pooja@vogueinteriors.com',
                'contact_phone' => '+919922334455',
                'min_project_value' => 600000.00,
                'max_project_value' => 10000000.00,
                'rating' => 4.60,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Luxury Villa Turnkey Interiors', 'value' => 7500000]
                ]
            ],
            [
                'company_name' => 'Apex Piling & Soil Testing',
                'work_categories' => ['Piling Works', 'Civil Construction', 'Earthworks'],
                'service_areas' => ['Bhopal', 'Indore', 'Delhi'],
                'experience_years' => 11,
                'contact_name' => 'Vijay Chouhan',
                'contact_email' => 'vijay@apexpiling.com',
                'contact_phone' => '+919933445566',
                'min_project_value' => 2000000.00,
                'max_project_value' => 30000000.00,
                'rating' => 4.50,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Flyover Foundation Underreamed Piles', 'value' => 21000000]
                ]
            ],
            [
                'company_name' => 'Starlight Wiring Solutions',
                'work_categories' => ['Electrical Works', 'Electrical'],
                'service_areas' => ['Bhopal', 'Indore', 'Ujjain'],
                'experience_years' => 4,
                'contact_name' => 'Vivek Shrivastava',
                'contact_email' => 'vivek@starlightwiring.com',
                'contact_phone' => '+919944556677',
                'min_project_value' => 100000.00,
                'max_project_value' => 2500000.00,
                'rating' => 4.20,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Showroom Internal Conduit & Cabling', 'value' => 950000]
                ]
            ],
            [
                'company_name' => 'Metro Civil Infrastructure',
                'work_categories' => ['Civil Construction', 'Civil Works', 'Piling Works'],
                'service_areas' => ['Delhi', 'Mumbai', 'Bangalore', 'Kolkata'],
                'experience_years' => 18,
                'contact_name' => 'Alok Chatterjee',
                'contact_email' => 'alok@metrocivil.in',
                'contact_phone' => '+919955667788',
                'min_project_value' => 20000000.00,
                'max_project_value' => 800000000.00,
                'rating' => 4.90,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Elevated Viaduct Pillar Construction', 'value' => 620000000]
                ]
            ],
            [
                'company_name' => 'Kooltemp HVAC Contracting',
                'work_categories' => ['HVAC Works', 'HVAC Installation', 'HVAC AMC / O&M'],
                'service_areas' => ['Mumbai', 'Thane', 'Navi Mumbai'],
                'experience_years' => 6,
                'contact_name' => 'Nilesh Sawant',
                'contact_email' => 'nilesh@kooltemp.co.in',
                'contact_phone' => '+919966778899',
                'min_project_value' => 500000.00,
                'max_project_value' => 8000000.00,
                'rating' => 4.30,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'Shopping Center Ventilation Ducting', 'value' => 4800000]
                ]
            ],
            [
                'company_name' => 'Deluxe Interior Finishes',
                'work_categories' => ['Interior Works', 'Civil Works'],
                'service_areas' => ['Delhi', 'Noida', 'Gurgaon', 'Bhopal', 'Indore'],
                'experience_years' => 10,
                'contact_name' => 'Gaurav Sen',
                'contact_email' => 'gaurav@deluxefinishes.com',
                'contact_phone' => '+919977889900',
                'min_project_value' => 1000000.00,
                'max_project_value' => 20000000.00,
                'rating' => 4.60,
                'capacity_status' => 'Available',
                'previous_projects' => [
                    ['name' => 'High-end Corporate Lobby Cladding', 'value' => 14000000]
                ]
            ],
            [
                'company_name' => 'National Excavation & Earthworks',
                'work_categories' => ['Excavation', 'Earthworks', 'Civil Construction'],
                'service_areas' => ['India', 'Delhi', 'Bhopal'],
                'experience_years' => 10,
                'contact_name' => 'Rajesh Yadav',
                'contact_email' => 'rajesh@nationalexcavation.com',
                'contact_phone' => '+919876543221',
                'rating' => 4.70,
                'capacity_status' => 'Available'
            ],
            [
                'company_name' => 'L&T Road & Asphalt Materials',
                'work_categories' => ['Granular Sub-base', 'Bituminous Concrete', 'Road Construction'],
                'service_areas' => ['India', 'Delhi', 'Bhopal'],
                'experience_years' => 15,
                'contact_name' => 'Sanjay Anand',
                'contact_email' => 'sanjay@ltroads.com',
                'contact_phone' => '+919988771122',
                'rating' => 4.90,
                'capacity_status' => 'Available'
            ],
            [
                'company_name' => 'Apex Steel Fabrication',
                'work_categories' => ['Steel', 'Steel Structure', 'Civil Works'],
                'service_areas' => ['India', 'Mumbai', 'Delhi'],
                'experience_years' => 9,
                'contact_name' => 'Karan Singh',
                'contact_email' => 'karan@apexsteel.com',
                'contact_phone' => '+919811224455',
                'rating' => 4.60,
                'capacity_status' => 'Available'
            ],
            [
                'company_name' => 'Metro HVAC Systems',
                'work_categories' => ['HVAC Equipment', 'Air Conditioning Units', 'Cooling Equipment'],
                'service_areas' => ['India', 'Delhi', 'Bhopal'],
                'experience_years' => 11,
                'contact_name' => 'Abhishek Roy',
                'contact_email' => 'abhishek@metrohvac.com',
                'contact_phone' => '+919812345678',
                'rating' => 4.80,
                'capacity_status' => 'Available'
            ],
            [
                'company_name' => 'Global Conduit & Wire Systems',
                'work_categories' => ['PVC Conduit', 'Electrical Equipment', 'Electrical Cable'],
                'service_areas' => ['India', 'Delhi', 'Indore'],
                'experience_years' => 8,
                'contact_name' => 'Pankaj Sharma',
                'contact_email' => 'pankaj@globalconduits.com',
                'contact_phone' => '+919911882233',
                'rating' => 4.50,
                'capacity_status' => 'Available'
            ],
            [
                'company_name' => 'Copperflow Piping Contractors',
                'work_categories' => ['Copper Piping', 'Plumbing Works'],
                'service_areas' => ['India', 'Mumbai', 'Pune'],
                'experience_years' => 6,
                'contact_name' => 'Vijay Kamble',
                'contact_email' => 'vijay@copperflow.com',
                'contact_phone' => '+919822774433',
                'rating' => 4.40,
                'capacity_status' => 'Available'
            ],
            [
                'company_name' => 'Allied Labor & Demolition Corp',
                'work_categories' => ['Labor', 'Dismantling', 'Civil Works'],
                'service_areas' => ['India', 'Bhopal', 'Indore'],
                'experience_years' => 7,
                'contact_name' => 'Suresh Gond',
                'contact_email' => 'suresh@alliedlabor.com',
                'contact_phone' => '+919911992233',
                'rating' => 4.30,
                'capacity_status' => 'Available'
            ],
            [
                'company_name' => 'Delhi Traffic & Highway Signage',
                'work_categories' => ['Signage', 'Road Construction'],
                'service_areas' => ['India', 'Delhi', 'Noida'],
                'experience_years' => 5,
                'contact_name' => 'Arun Gupta',
                'contact_email' => 'arun@delhisignage.com',
                'contact_phone' => '+919833669911',
                'rating' => 4.20,
                'capacity_status' => 'Available'
            ]
        ];

        foreach ($subcontractors as $sub) {
            Subcontractor::create($sub);
        }
    }
}
