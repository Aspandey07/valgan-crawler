<?php

namespace App\Services;

use App\Workflows\Tenders\AbstractTenderWorkflow;
use App\Workflows\Tenders\DefaultWorkflow;
use App\Workflows\Tenders\CivilConstructionWorkflow;
use App\Workflows\Tenders\ElectricalWorksWorkflow;
use App\Workflows\Tenders\SupplyTenderWorkflow;
use App\Workflows\Tenders\ProcurementMaterialWorkflow;
use App\Workflows\Tenders\ManpowerWorkflow;
use App\Workflows\Tenders\HVACAMCWorkflow;
use App\Workflows\Tenders\EPCInfrastructureWorkflow;
use App\Workflows\Tenders\FacilityManagementWorkflow;
use App\Workflows\Tenders\ServiceContractsWorkflow;
use App\Workflows\Tenders\ConsultancyWorkflow;

class TenderWorkflowResolver
{
    /**
     * Map of category names to their respective workflow class names.
     *
     * @var array<string, string>
     */
    protected static array $workflows = [
        'Civil Construction' => CivilConstructionWorkflow::class,
        'Electrical Works' => ElectricalWorksWorkflow::class,
        'Supply Tender / Goods Procurement' => SupplyTenderWorkflow::class,
        'Procurement / Material Supply' => ProcurementMaterialWorkflow::class,
        'Skilled / Unskilled Manpower' => ManpowerWorkflow::class,
        'HVAC AMC / O&M' => HVACAMCWorkflow::class,
        'EPC / Infrastructure' => EPCInfrastructureWorkflow::class,
        'Facility Management' => FacilityManagementWorkflow::class,
        'Service Contracts' => ServiceContractsWorkflow::class,
        'Consultancy' => ConsultancyWorkflow::class,
        'Miscellaneous' => DefaultWorkflow::class
    ];

    /**
     * Resolves a workflow for a given category.
     * Defaults to DefaultWorkflow if no category matches.
     *
     * @param string|null $category
     * @return AbstractTenderWorkflow
     */
    public static function resolve(?string $category): AbstractTenderWorkflow
    {
        $class = self::$workflows[$category] ?? DefaultWorkflow::class;
        return new $class();
    }
}
