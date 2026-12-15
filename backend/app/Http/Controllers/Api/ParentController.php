<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AttendanceRecord;
use App\Models\CourseOffering;
use App\Models\Student;
use App\Models\StudentGuardian;
use Illuminate\Http\Request;

class ParentController extends Controller
{
    public function preferences(Request $request)
    {
        $links = StudentGuardian::where('parent_user_id', $request->user()->id)
            ->whereNotNull('verified_at')
            ->get(['sms_notifications_enabled', 'email_notifications_enabled']);

        return response()->json([
            'sms_notifications_enabled' => $links->isNotEmpty()
                && $links->every(fn (StudentGuardian $link) => (bool) $link->sms_notifications_enabled),
            'email_notifications_enabled' => $links->isNotEmpty()
                && $links->every(fn (StudentGuardian $link) => (bool) $link->email_notifications_enabled),
        ]);
    }

    public function updatePreferences(Request $request)
    {
        $validated = $request->validate([
            'sms_notifications_enabled' => 'sometimes|boolean',
            'email_notifications_enabled' => 'sometimes|boolean',
        ]);
        $links = StudentGuardian::where('parent_user_id', $request->user()->id)
            ->whereNotNull('verified_at');

        if (!$links->exists()) {
            return response()->json(['message' => 'No verified student links are available for this account.'], 404);
        }

        $updateData = [];
        if (array_key_exists('sms_notifications_enabled', $validated)) {
            $updateData['sms_notifications_enabled'] = $validated['sms_notifications_enabled'];
        }
        if (array_key_exists('email_notifications_enabled', $validated)) {
            $updateData['email_notifications_enabled'] = $validated['email_notifications_enabled'];
        }

        if (!empty($updateData)) {
            $links->update($updateData);
        }

        $fresh = StudentGuardian::where('parent_user_id', $request->user()->id)
            ->whereNotNull('verified_at')
            ->get(['sms_notifications_enabled', 'email_notifications_enabled']);

        return response()->json([
            'sms_notifications_enabled' => $fresh->isNotEmpty()
                && $fresh->every(fn (StudentGuardian $link) => (bool) $link->sms_notifications_enabled),
            'email_notifications_enabled' => $fresh->isNotEmpty()
                && $fresh->every(fn (StudentGuardian $link) => (bool) $link->email_notifications_enabled),
        ]);
    }

    public function wards(Request $request)
    {
        $wards = Student::with('department:id,name')
            ->whereHas('guardians', function ($query) use ($request) {
                $query->where('parent_user_id', $request->user()->id)
                    ->whereNotNull('verified_at');
            })
            ->orderBy('name')
            ->get(['id', 'name', 'index_number', 'level', 'department_id'])
            ->map(function (Student $student) {
                $courses = $this->courseSummaries($student);
                $totalSessions = $courses->sum('total_sessions');
                $attendedSessions = $courses->sum('attended_sessions');

                return [
                    'id' => $student->id,
                    'name' => $student->name,
                    'index_number' => $student->index_number,
                    'level' => $student->level,
                    'department' => $student->department?->name,
                    'total_sessions' => $totalSessions,
                    'attended_sessions' => $attendedSessions,
                    'attendance_percentage' => $totalSessions > 0
                        ? round(($attendedSessions / $totalSessions) * 100, 1)
                        : null,
                ];
            })
            ->values();

        return response()->json($wards);
    }

    public function attendance(Request $request, string $studentId)
    {
        $student = Student::with('department:id,name')
            ->whereKey($studentId)
            ->whereHas('guardians', function ($query) use ($request) {
                $query->where('parent_user_id', $request->user()->id)
                    ->whereNotNull('verified_at');
            })
            ->firstOrFail();

        $courses = $this->courseSummaries($student);
        $history = AttendanceRecord::with([
                'session.offering' => fn ($query) => $query->withTrashed()->with(['course' => fn ($courseQuery) => $courseQuery->withTrashed()]),
                'session.lecturer:id,name',
            ])
            ->where('student_id', $student->id)
            ->latest()
            ->limit(100)
            ->get()
            ->map(fn (AttendanceRecord $record) => [
                'id' => $record->id,
                'course_code' => $record->session?->offering?->course?->course_code ?? '—',
                'course_name' => $record->session?->offering?->course?->course_name ?? '—',
                'level' => $record->session?->offering?->course?->level ?? 100,
                'semester' => $record->session?->offering?->semester ?? '—',
                'academic_year' => $record->session?->offering?->academic_year ?? '—',
                'lecturer' => $record->session?->lecturer?->name,
                'status' => $record->status,
                'method' => $record->method,
                'recorded_at' => $record->created_at,
            ]);

        $totalSessions = $courses->sum('total_sessions');
        $attendedSessions = $courses->sum('attended_sessions');

        return response()->json([
            'student' => [
                'id' => $student->id,
                'name' => $student->name,
                'index_number' => $student->index_number,
                'level' => $student->level,
                'department' => $student->department?->name,
            ],
            'summary' => [
                'total_sessions' => $totalSessions,
                'attended_sessions' => $attendedSessions,
                'attendance_percentage' => $totalSessions > 0
                    ? round(($attendedSessions / $totalSessions) * 100, 1)
                    : null,
            ],
            'courses' => $courses->map(fn (array $course) => [
                'course_code' => $course['course_code'],
                'course_name' => $course['course_name'],
                'level' => $course['level'],
                'semester' => $course['semester'],
                'academic_year' => $course['academic_year'],
                'total_sessions' => $course['total_sessions'],
                'attended_sessions' => $course['attended_sessions'],
                'attendance_percentage' => $course['total_sessions'] > 0
                    ? round(($course['attended_sessions'] / $course['total_sessions']) * 100, 1)
                    : null,
            ])->values(),
            'history' => $history,
        ]);
    }

    private function courseSummaries(Student $student)
    {
        return CourseOffering::withTrashed()
            ->whereHas('enrollments', fn ($query) => $query
                ->where('student_id', $student->id)
                ->whereIn('status', ['ACTIVE', 'COMPLETED']))
            ->with(['course' => fn ($query) => $query->withTrashed()->select('id', 'course_code', 'course_name', 'level', 'semester')])
            ->withCount([
                'classSessions as total_sessions' => fn ($query) => $query->where('status', 'ENDED'),
                'classSessions as attended_sessions' => fn ($query) => $query
                    ->where('status', 'ENDED')
                    ->whereHas('attendanceRecords', fn ($records) => $records
                        ->where('student_id', $student->id)
                        ->whereIn('status', ['PRESENT', 'LATE'])),
            ])
            ->get()
            ->map(fn (CourseOffering $offering) => [
                'offering_id' => $offering->id,
                'course_code' => $offering->course?->course_code ?? '—',
                'course_name' => $offering->course?->course_name ?? '—',
                'level' => $offering->course?->level ?? 100,
                'semester' => $offering->semester,
                'academic_year' => $offering->academic_year,
                'total_sessions' => $offering->total_sessions,
                'attended_sessions' => $offering->attended_sessions,
            ]);
    }
}
