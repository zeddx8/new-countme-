<?php

namespace App\Providers;

use App\Models\AttendanceRecord;
use App\Observers\AttendanceRecordObserver;
use App\Support\PhoneNumber;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        AttendanceRecord::observe(AttendanceRecordObserver::class);
        RateLimiter::for('guardian-sms', function (Request $request) {
            $identity = strtolower(trim((string) $request->input('email')))
                . '|'
                . preg_replace('/\D+/', '', (string) $request->input('phone'));

            return Limit::perHour(3)->by(hash('sha256', $identity));
        });
        RateLimiter::for('login', function (Request $request) {
            $email = strtolower(trim((string) $request->input('email')));

            return Limit::perMinute(10)->by(hash('sha256', $email . '|' . $request->ip()));
        });
        RateLimiter::for('verify-face', function (Request $request) {
            $indexNumber = strtolower(trim((string) $request->input('index_number')));

            return [
                Limit::perMinute(10)->by($request->ip()),
                Limit::perMinute(5)->by(hash('sha256', $indexNumber . '|' . $request->ip())),
            ];
        });
        RateLimiter::for('parent-phone-login', function (Request $request) {
            $phone = PhoneNumber::normalize((string) $request->input('phone'));

            return Limit::perMinute(5)->by(hash('sha256', $phone));
        });
        RateLimiter::for('password-reset', function (Request $request) {
            $email = strtolower(trim((string) $request->input('email')));

            return Limit::perMinute(5)->by(hash('sha256', $email . '|' . $request->ip()));
        });
        RateLimiter::for('password-reset-submit', function (Request $request) {
            $email = strtolower(trim((string) $request->input('email')));

            return Limit::perMinute(10)->by(hash('sha256', $email . '|' . $request->ip()));
        });
        RateLimiter::for('public-check-in', function (Request $request) {
            $studentId = strtolower(trim((string) $request->input('index_number')));

            return [
                Limit::perMinute(15)->by($request->ip()),
                Limit::perMinute(5)->by(hash('sha256', $studentId . '|' . $request->ip())),
            ];
        });
    }
}
