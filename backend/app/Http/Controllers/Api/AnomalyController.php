<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AttendanceAttempt;
use App\Models\AttendanceRecord;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AnomalyController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        if ($user->role === 'HOD' && !$user->department_id) {
            return response()->json(['message' => 'Your administrator account is not assigned to a department.'], 403);
        }
        $departmentId = $user->role === 'HOD' ? $user->department_id : null;
        $sharedDevices = AttendanceRecord::query()
            ->select('device_identifier', DB::raw('COUNT(DISTINCT student_id) AS student_count'))
            ->whereNotNull('device_identifier')->where('device_identifier', '<>', '')
            ->when($departmentId, fn ($q) => $q->whereHas('student', fn ($sq) => $sq->where('department_id', $departmentId)))
            ->groupBy('device_identifier')->havingRaw('COUNT(DISTINCT student_id) > 1')
            ->orderByDesc('student_count')->limit(50)->get()
            ->map(fn ($row) => ['type' => 'SHARED_DEVICE', 'key' => substr((string) $row->device_identifier, 0, 12) . '…', 'student_count' => (int) $row->student_count]);

        $failureGroups = AttendanceAttempt::query()
            ->join('students', 'students.id', '=', 'attendance_attempts.student_id')
            ->where('attendance_attempts.result', '<>', 'VERIFIED')
            ->where('attendance_attempts.created_at', '>=', now()->subDays(7))
            ->when($departmentId, fn ($q) => $q->where('students.department_id', $departmentId))
            ->selectRaw('attendance_attempts.student_id, attendance_attempts.result, COUNT(*) AS attempt_count, MAX(attendance_attempts.created_at) AS latest_at')
            ->groupBy('attendance_attempts.student_id', 'attendance_attempts.result')
            ->havingRaw('COUNT(*) >= 3')->orderByDesc('attempt_count')->limit(100)->get();
        $failureStudents = \App\Models\Student::whereIn('id', $failureGroups->pluck('student_id'))
            ->get(['id', 'name', 'index_number'])->keyBy('id');
        $failedAttempts = $failureGroups->map(function ($group) use ($failureStudents) {
            $student = $failureStudents->get($group->student_id);
            return [
                'type' => 'REPEATED_FAILED_ATTEMPTS',
                'student_name' => $student?->name,
                'index_number' => $student?->index_number,
                'result' => $group->result,
                'attempt_count' => (int) $group->attempt_count,
                'latest_at' => $group->latest_at,
            ];
        })->values();

        $manual = AttendanceRecord::query()
            ->select('approved_by', DB::raw('COUNT(*) AS manual_count'))
            ->where('method', 'MANUAL')->whereNotNull('approved_by')
            ->when($departmentId, fn ($q) => $q->whereHas('session.offering.course', fn ($cq) => $cq->where('department_id', $departmentId)))
            ->with('approver:id,name,email')->groupBy('approved_by')->havingRaw('COUNT(*) >= 5')
            ->orderByDesc('manual_count')->limit(50)->get()
            ->map(fn ($row) => ['type' => 'MANUAL_OVERRIDE_REVIEW', 'reviewer' => $row->approver?->name, 'manual_count' => (int) $row->manual_count]);

        return response()->json([
            'generated_at' => now()->toIso8601String(),
            'window_days' => 7,
            'thresholds' => ['shared_device_distinct_students' => 2, 'repeated_failure_count' => 3, 'manual_records' => 5],
            'items' => $sharedDevices->concat($failedAttempts)->concat($manual)->values(),
        ]);
    }
}
