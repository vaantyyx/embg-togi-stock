<?php

use App\Http\Controllers\ApiController;
use App\Http\Middleware\TokenAuth;
use Illuminate\Support\Facades\Route;

// Préfixe /api ajouté par bootstrap/app.php
Route::get('/health', [ApiController::class, 'health']);
Route::post('/login', [ApiController::class, 'login']);
Route::post('/register', [ApiController::class, 'register'])->middleware('throttle:10,60');

Route::middleware(TokenAuth::class)->group(function () {
    Route::get('/me', [ApiController::class, 'me']);
    Route::get('/state', [ApiController::class, 'state']);
    Route::get('/changes', [ApiController::class, 'changes']);
    Route::post('/logout', [ApiController::class, 'logout']);
    Route::post('/sync', [ApiController::class, 'sync']);
    Route::post('/users/{id}/password', [ApiController::class, 'password']);
    Route::post('/import', [ApiController::class, 'import']);
});
