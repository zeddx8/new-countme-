<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AttendanceRecord;
use App\Models\ClassSession;
use App\Models\CourseOffering;
use App\Models\Enrollment;
use App\Models\SystemSetting;
use Illuminate\Http\Request;

class ExamClearanceController extends Controller
{
    public function cohort(Request $request, string $offeringId)
    {
        $user = $request->user();
        $offering = CourseOffering::with('course')->findOrFail($offeringId);
        if (($user->role === 'LECTURER' && $offering->lecturer_id !== $user->id)
            || ($user->role === 'HOD' && $offering->course?->department_id !== $user->department_id)) {
            return response()->json(['message' => 'You are not authorized to view this course roster.'], 403);
        }

        $sessionIds = ClassSession::where('course_offering_id', $offering->id)->where('status', 'ENDED')->pluck('id');
        $total = $sessionIds->count();
        $counts = AttendanceRecord::whereIn('class_session_id', $sessionIds)
            ->where('status', 'PRESENT')->selectRaw('student_id, COUNT(*) AS attended')
            ->groupBy('student_id')->pluck('attended', 'student_id');
        $threshold = (int) SystemSetting::allWithDefaults()['attendance_threshold'];
        $students = Enrollment::with('student:id,name,index_number,email,level')
            ->where('course_offering_id', $offering->id)->where('status', 'ACTIVE')->get()
            ->filter(fn ($enrollment) => $enrollment->student)
            ->map(function ($enrollment) use ($offering, $counts, $total, $threshold) {
                $student = $enrollment->student;
                $attended = (int) ($counts[$student->id] ?? 0);
                $rate = $total > 0 ? round($attended / $total * 100, 1) : null;
                $eligible = $rate !== null && $rate >= $threshold;
                $signature = $eligible ? hash_hmac('sha256', implode('|', [$student->id, $offering->id, $attended, $total, $rate, $threshold]), (string) config('app.key')) : null;
                $verifyUrl = $signature ? rtrim((string) config('services.countme.frontend_url'), '/') . '/verify-docket?' . http_build_query([
                    'student' => $student->id, 'offering' => $offering->id, 'signature' => $signature,
                ]) : null;

                return [
                    'student_id' => $student->id, 'name' => $student->name,
                    'index_number' => $student->index_number, 'level' => $student->level,
                    'sessions_attended' => $attended, 'sessions_total' => $total,
                    'attendance_rate' => $rate, 'threshold' => $threshold,
                    'eligible' => $eligible, 'verify_url' => $verifyUrl,
                ];
            })->values();

        return response()->json([
            'course' => ['id' => $offering->id, 'course_code' => $offering->course?->course_code, 'course_name' => $offering->course?->course_name, 'semester' => $offering->semester, 'academic_year' => $offering->academic_year],
            'threshold' => $threshold, 'sessions_total' => $total, 'students' => $students,
        ]);
    }
}
