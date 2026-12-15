<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AttendanceRecord;
use App\Models\ClassSession;
use App\Models\CourseOffering;
use App\Models\Enrollment;
use App\Models\Student;
use App\Models\SystemSetting;
use Illuminate\Http\Request;

class StudentPortalController extends Controller
{
    public function me(Request $request)
    {
        $student = $this->studentFor($request);
        if (!$student) {
            return response()->json(['message' => 'No student record is linked to this account email. Contact your department administrator.'], 404);
        }

        $threshold = (int) SystemSetting::allWithDefaults()['attendance_threshold'];
        $enrollments = Enrollment::with(['courseOffering.course.department'])
            ->where('student_id', $student->id)
            ->where('status', 'ACTIVE')->get();
        $offerings = $enrollments->pluck('courseOffering')->filter();
        $sessionIds = ClassSession::whereIn('course_offering_id', $offerings->pluck('id'))
            ->where('status', 'ENDED')->pluck('id');
        $records = AttendanceRecord::where('student_id', $student->id)
            ->whereIn('class_session_id', $sessionIds)->get()->keyBy('class_session_id');

        $courses = $offerings->map(function (CourseOffering $offering) use ($student, $threshold, $records) {
            $sessions = ClassSession::where('course_offering_id', $offering->id)->where('status', 'ENDED')->get(['id', 'start_time']);
            $attended = $sessions->filter(fn ($session) => $records->get($session->id)?->status === 'PRESENT')->count();
            $total = $sessions->count();
            $rate = $total ? round($attended / $total * 100, 1) : null;
            $clearance = $this->signedDocket($student, $offering, $attended, $total, $rate, $threshold);

            return [
                'offering_id' => $offering->id,
                'course_code' => $offering->course?->course_code,
                'course_name' => $offering->course?->course_name,
                'department' => $offering->course?->department?->name,
                'semester' => $offering->semester,
                'academic_year' => $offering->academic_year,
                'sessions_total' => $total,
                'sessions_attended' => $attended,
                'attendance_rate' => $rate,
                'threshold' => $threshold,
                'eligible' => $rate !== null && $rate >= $threshold,
                'docket' => $clearance,
            ];
        })->values();

        $history = AttendanceRecord::with(['session.offering.course'])
            ->where('student_id', $student->id)->latest()->limit(100)->get()
            ->map(fn (AttendanceRecord $record) => [
                'id' => $record->id,
                'course_code' => $record->session?->offering?->course?->course_code,
                'course_name' => $record->session?->offering?->course?->course_name,
                'status' => $record->status,
                'method' => $record->method,
                'recorded_at' => $record->created_at,
            ]);

        return response()->json(['student' => $student->only(['id', 'name', 'index_number', 'email', 'level']), 'courses' => $courses, 'history' => $history]);
    }

    public function verifyDocket(Request $request)
    {
        $data = $request->validate([
            'student' => ['required', 'uuid'],
            'offering' => ['required', 'uuid'],
            'signature' => ['required', 'string', 'size:64'],
        ]);
        $student = Student::find($data['student']);
        $offering = CourseOffering::with('course')->find($data['offering']);
        if (!$student || !$offering || !Enrollment::where('student_id', $student->id)->where('course_offering_id', $offering->id)->where('status', 'ACTIVE')->exists()) {
            return response()->json(['verified' => false, 'message' => 'Docket or active enrollment could not be verified.'], 404);
        }

        $total = ClassSession::where('course_offering_id', $offering->id)->where('status', 'ENDED')->count();
        $attended = AttendanceRecord::where('student_id', $student->id)
            ->where('status', 'PRESENT')
            ->whereHas('session', fn ($q) => $q->where('course_offering_id', $offering->id)->where('status', 'ENDED'))
            ->count();
        $rate = $total ? round($attended / $total * 100, 1) : null;
        $threshold = (int) SystemSetting::allWithDefaults()['attendance_threshold'];
        $expected = $this->signature($student, $offering, $attended, $total, $rate, $threshold);
        $valid = $rate !== null && $rate >= $threshold && hash_equals($expected, $data['signature']);

        return response()->json([
            'verified' => $valid,
            'message' => $valid ? 'Authentic and currently eligible.' : 'This docket is invalid or eligibility has changed.',
            'student_name' => $student->name,
            'index_number' => $student->index_number,
            'course_code' => $offering->course?->course_code,
            'course_name' => $offering->course?->course_name,
            'attendance_rate' => $rate,
            'threshold' => $threshold,
        ], $valid ? 200 : 422);
    }

    private function studentFor(Request $request): ?Student
    {
        return Student::whereRaw('LOWER(email) = ?', [strtolower((string) $request->user()->email)])->first();
    }

    private function signedDocket(Student $student, CourseOffering $offering, int $attended, int $total, ?float $rate, int $threshold): ?array
    {
        if ($rate === null || $rate < $threshold) return null;
        $signature = $this->signature($student, $offering, $attended, $total, $rate, $threshold);
        return [
            'signature' => $signature,
            'verify_url' => rtrim((string) config('services.countme.frontend_url'), '/') . '/verify-docket?' . http_build_query([
                'student' => $student->id, 'offering' => $offering->id, 'signature' => $signature,
            ]),
        ];
    }

    private function signature(Student $student, CourseOffering $offering, int $attended, int $total, ?float $rate, int $threshold): string
    {
        $payload = implode('|', [$student->id, $offering->id, $attended, $total, $rate ?? 'none', $threshold]);
        return hash_hmac('sha256', $payload, (string) config('app.key'));
    }
}
