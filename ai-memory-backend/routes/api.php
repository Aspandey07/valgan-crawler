<?php

use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\ChatController;
use App\Http\Controllers\Api\V1\Admin\MaterialPriceController;
use App\Http\Controllers\Api\V1\Admin\SupplierController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Broadcast;

Broadcast::routes(['middleware' => ['jwt.auth']]);

Route::prefix('v1')->group(function () {
    Route::prefix('auth')->group(function () {
            Route::post('register', [AuthController::class , 'register']);
            Route::post('login', [AuthController::class , 'login']);
            Route::post('forgot-password', [AuthController::class , 'forgotPassword']);
            Route::post('reset-password', [AuthController::class , 'resetPassword']);

            Route::middleware('jwt.auth')->group(function () {
                    Route::post('logout', [AuthController::class , 'logout']);
                    Route::post('refresh', [AuthController::class , 'refresh']);
                    Route::get('me', [AuthController::class , 'profile']);
                }
                );
            }
            );

            Route::middleware('jwt.auth')->group(function () {
                Route::post('chat', [ChatController::class , 'chat']);
                Route::get('tender/{tenderId}', [ChatController::class, 'getTender']);

                // RFQ Marketplace APIs
                Route::get('rfqs', [\App\Http\Controllers\Api\V1\RfqController::class, 'index']);
                Route::post('rfqs', [\App\Http\Controllers\Api\V1\RfqController::class, 'store']);
                Route::get('rfqs/{id}', [\App\Http\Controllers\Api\V1\RfqController::class, 'show']);
                Route::get('rfqs/{id}/comparison', [\App\Http\Controllers\Api\V1\RfqController::class, 'getComparison']);
                Route::post('rfqs/{id}/award', [\App\Http\Controllers\Api\V1\RfqController::class, 'award']);

                // Subcontractor Marketplace APIs
                Route::post('subcontractors', [\App\Http\Controllers\Api\V1\SubcontractorController::class, 'store']);
                Route::get('subcontractors', [\App\Http\Controllers\Api\V1\SubcontractorController::class, 'index']);
                Route::post('subcontract-opportunities', [\App\Http\Controllers\Api\V1\SubcontractOpportunityController::class, 'store']);
                Route::get('subcontract-opportunities', [\App\Http\Controllers\Api\V1\SubcontractOpportunityController::class, 'index']);
                Route::get('subcontract-opportunities/{id}/matches', [\App\Http\Controllers\Api\V1\SubcontractOpportunityController::class, 'getMatches']);
            });

            // Supplier Portal external APIs (UUID Access Token Auth)
            Route::prefix('supplier/rfqs/{token}')->group(function () {
                Route::get('/', [\App\Http\Controllers\Api\V1\SupplierPortalController::class, 'show']);
                Route::post('accept', [\App\Http\Controllers\Api\V1\SupplierPortalController::class, 'accept']);
                Route::post('quote', [\App\Http\Controllers\Api\V1\SupplierPortalController::class, 'submitQuote']);
            });

        Route::middleware('jwt.auth')->prefix('admin')->group(function () {
            // Material Prices
            Route::post('material-prices/upload', [MaterialPriceController::class , 'upload']);
            Route::get('material-prices/sample', [MaterialPriceController::class , 'downloadSample']);
            Route::apiResource('material-prices', MaterialPriceController::class);

            // Suppliers
            Route::post('suppliers/upload', [SupplierController::class, 'upload']);
            Route::get('suppliers/sample', [SupplierController::class, 'downloadSample']);
            Route::apiResource('suppliers', SupplierController::class);
        });
    });