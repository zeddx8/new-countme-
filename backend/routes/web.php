<?php

use Illuminate\Support\Facades\Route;

Route::get('/{any?}', function () {
    if (file_exists(public_path('index.html'))) {
        return response()->file(public_path('index.html'));
    }
    return view('welcome');
})->where('any', '^(?!api).*$');
