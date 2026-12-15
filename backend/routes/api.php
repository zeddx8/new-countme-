<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\AttendanceController;
use App\Http\Controllers\Api\SessionController;
use App\Http\Controllers\Api\ResultsController;
use App\Http\Controllers\Api\AdminController;
use App\Http\Controllers\Api\AttendanceAppealController;
use App\Http\Controllers\Api\ParentController;
use App\Http\Controllers\Api\ParentPhoneLoginController;
use App\Http\Controllers\Api\ParentVerificationController;
use App\Http\Controllers\Api\StudentPortalController;
use App\Http\Controllers\Api\AuditLogController;
use App\Http\Controllers\Api\AnomalyController;
use App\Http\Controllers\Api\ExamClearanceController;

Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:login');
Route::post('/forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:password-reset');
Route::post('/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:password-reset-submit');
Route::post('/public/parent/phone-login', [ParentPhoneLoginController::class, 'login'])->middleware('throttle:parent-phone-login');
Route::post('/public/parent/verification/send', [ParentVerificationController::class, 'sendCode'])->middleware('throttle:guardian-sms');
Route::post('/public/parent/verification/complete', [ParentVerificationController::class, 'complete'])->middleware('throttle:5,15');

// Public QR Code Scan Endpoints
Route::get('/public/session/{signature}', [AttendanceController::class, 'publicSessionDetails'])->middleware('throttle:30,1');
Route::post('/public/check-in-challenge', [AttendanceController::class, 'createPublicCheckInChallenge'])->middleware('throttle:10,1');
Route::get('/public/face-enrollment/{token}', [AttendanceController::class, 'faceEnrollmentDetails'])->middleware('throttle:10,1');
Route::post('/public/face-enrollment/{token}/scan', [AttendanceController::class, 'scanFaceEnrollmentFrame'])->middleware('throttle:60,1');
Route::post('/public/face-enrollment/{token}', [AttendanceController::class, 'enrollFace'])->middleware('throttle:3,1');
Route::post('/public/verify-face', [AttendanceController::class, 'verifyFace'])->middleware('throttle:verify-face');
Route::post('/public/check-in', [AttendanceController::class, 'publicCheckIn'])->middleware('throttle:public-check-in');
Route::post('/public/attendance-appeals', [AttendanceAppealController::class, 'submit'])->middleware('throttle:3,1');
Route::post('/public/attendance-appeals/confirm', [AttendanceAppealController::class, 'confirm'])->middleware('throttle:5,1');
Route::get('/public/exam-clearance/verify', [StudentPortalController::class, 'verifyDocket'])->middleware('throttle:60,1');

Route::middleware(['auth:sanctum', 'active_user'])->group(function () {
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::patch('/me/preferences', [AuthController::class, 'updatePreferences']);
    Route::patch('/me/email', [AuthController::class, 'updateEmail'])->middleware('throttle:10,1');
    Route::patch('/me/password', [AuthController::class, 'updatePassword'])->middleware('throttle:10,1');
    Route::get('/settings/defaults', fn () => response()->json(\App\Models\SystemSetting::allWithDefaults()));
    Route::get('/offerings/{offering}/exam-clearance', [ExamClearanceController::class, 'cohort'])
        ->middleware('role:LECTURER,HOD,SUPER_ADMIN');

    Route::middleware('role:STUDENT')->prefix('student')->group(function () {
        Route::get('/me', [StudentPortalController::class, 'me']);
    });

    Route::middleware('parent')->prefix('parent')->group(function () {
        Route::get('/preferences', [ParentController::class, 'preferences']);
        Route::patch('/preferences', [ParentController::class, 'updatePreferences']);
        Route::get('/wards', [ParentController::class, 'wards']);
        Route::get('/wards/{studentId}/attendance', [ParentController::class, 'attendance']);
    });

    // Fetch Lecturer Courses
    Route::get('/courses', function (Request $request) {
        return \App\Models\CourseOffering::whereHas('course')
            ->with('course')
            ->withCount(['enrollments as enrolled_count' => fn ($query) => $query->where('status', 'ACTIVE')])
            ->where('lecturer_id', $request->user()->id)
            ->orderBy('academic_year')
            ->orderBy('semester')
            ->get();
    })->middleware('role:LECTURER,HOD');

    // Lecturer Session Management
    Route::middleware('role:LECTURER,HOD,SUPER_ADMIN')->group(function () {
        Route::get('/sessions/history', [SessionController::class, 'history']);
        Route::get('/sessions/records', [SessionController::class, 'records']);
        Route::get('/sessions/{id}/attendance', [SessionController::class, 'sessionAttendance']);
        Route::post('/sessions/{sessionId}/attendance/manual', [SessionController::class, 'manualCheckIn']);
        Route::get('/attendance-appeals', [AttendanceAppealController::class, 'index']);
        Route::post('/attendance-appeals/{appeal}/review', [AttendanceAppealController::class, 'review']);
        Route::post('/sessions/start', [SessionController::class, 'start']);
        Route::post('/sessions/{session}/rotate-qr', [SessionController::class, 'rotateQR']);
        Route::post('/sessions/{session}/end', [SessionController::class, 'end']);
    });

    // Results & Analytics
    Route::post('/offerings/{offering}/results/upload', [ResultsController::class, 'upload'])->middleware('role:LECTURER,HOD,SUPER_ADMIN');
    Route::get('/offerings/{offering}/results/analytics', [ResultsController::class, 'analytics'])->middleware('role:LECTURER,HOD,SUPER_ADMIN');
    Route::get('/offerings/{offering}/attendance/semester', [SessionController::class, 'exportSemesterAttendance'])
        ->middleware('role:LECTURER,HOD,SUPER_ADMIN');

    // ── Admin / HOD Routes (SUPER_ADMIN only) ────────────────────────────────
    Route::middleware('super_admin')->prefix('admin')->group(function () {

        // Overview
        Route::get('/stats',                          [AdminController::class, 'stats']);
        Route::get('/students/at-risk',               [AdminController::class, 'atRiskStudents']);
        Route::get('/analytics/correlation',          [AdminController::class, 'resultsCorrelationSummary']);

        // Sessions (live MUST come before /sessions/history to avoid wildcard clash)
        Route::get('/sessions/live',                  [AdminController::class, 'liveSessions']);
        Route::get('/sessions/history',               [AdminController::class, 'listSessions']);

        // Students
        Route::get('/students',                       [AdminController::class, 'listStudents']);
        Route::post('/students',                      [AdminController::class, 'createStudent']);
        Route::post('/students/upload',               [AdminController::class, 'uploadStudents']);
        Route::post('/students/{student}/face-enrollment-invite', [AdminController::class, 'sendFaceEnrollmentInvite']);
        Route::post('/students/{student}/portal-invite', [AdminController::class, 'inviteStudentPortal']);
        Route::delete('/students/{student}/face-data', [AdminController::class, 'deleteStudentFaceData']);
        Route::post('/students/{student}/attendance-device/reset', [AdminController::class, 'resetStudentAttendanceDevice']);

        // Users
        Route::get('/users',                          [AdminController::class, 'listUsers']);
        Route::post('/users',                         [AdminController::class, 'createUser']);
        Route::patch('/users/{id}',                   [AdminController::class, 'updateUser']);
        Route::patch('/users/{id}/toggle-status',     [AdminController::class, 'toggleUserStatus']);

        // Departments
        Route::get('/departments',                    [AdminController::class, 'listDepartments']);
        Route::post('/departments',                   [AdminController::class, 'createDepartment']);
        Route::patch('/departments/{id}',             [AdminController::class, 'updateDepartment']);

        // Courses
        Route::get('/courses',                        [AdminController::class, 'listCourses']);
        Route::post('/courses',                       [AdminController::class, 'createCourse']);
        Route::patch('/courses/{id}',                 [AdminController::class, 'updateCourse']);
        Route::delete('/courses/{id}',                [AdminController::class, 'deleteCourse']);

        // Offerings
        Route::get('/offerings',                      [AdminController::class, 'listOfferings']);
        Route::post('/offerings',                     [AdminController::class, 'createOffering']);
        Route::delete('/offerings/{id}',              [AdminController::class, 'deleteOffering']);

        // Attendance Records
        Route::get('/attendance',                     [AdminController::class, 'listAttendance']);
        Route::get('/audit-logs', [AuditLogController::class, 'index'])->middleware('role:SUPER_ADMIN');
        Route::get('/anomalies', [AnomalyController::class, 'index'])->middleware('role:SUPER_ADMIN,HOD');

        // System Settings
        Route::get('/settings',                       [AdminController::class, 'getSettings']);
        Route::patch('/settings',                     [AdminController::class, 'updateSettings']);
    });

});
