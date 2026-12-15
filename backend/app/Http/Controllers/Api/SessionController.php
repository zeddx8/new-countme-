<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\ClassSession;
use App\Models\CourseOffering;
use App\Models\QRToken;
use App\Models\AttendanceRecord;
use App\Models\AuditLog;
use App\Models\AttendanceAttempt;
use App\Models\Enrollment;
use App\Models\SystemSetting;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Carbon\Carbon;

class SessionController extends Controller
{
    /**
     * Start a new class session and generate the first QR token.
     */
    public function start(Request $request)
    {
        $request->validate([
            'course_offering_id' => 'required|uuid|exists:course_offerings,id',
            'latitude' => 'nullable|numeric|between:-90,90',
            'longitude' => 'nullable|numeric|between:-180,180',
            'allowed_radius' => 'nullable|numeric|min:10|max:500',
            'qr_ttl' => 'nullable|integer|min:10|max:60',
            'require_location' => 'nullable|boolean',
        ]);

        $user = $request->user() ?: Auth::user();

        // Enforce Role
        if (!$user || ($user->role !== 'LECTURER' && $user->role !== 'SUPER_ADMIN' && $user->role !== 'HOD')) {
            return response()->json(['message' => 'Unauthorized action. Lecturers and HODs only.'], 403);
        }

        // Verify Lecturer teaches this offering
        $offering = CourseOffering::findOrFail($request->course_offering_id);
        if (in_array($user->role, ['LECTURER', 'HOD']) && $offering->lecturer_id !== $user->id) {
            return response()->json(['message' => 'You are not assigned to teach this course.'], 403);
        }

        $defaults = SystemSetting::allWithDefaults();
        $lecturerPrefs = is_array($user->preferences) ? $user->preferences : [];
        $allowedRadius = $request->allowed_radius ?? (float) ($lecturerPrefs['default_radius'] ?? $defaults['default_radius']);
        $requireLocation = $request->has('require_location')
            ? $request->boolean('require_location')
            : (array_key_exists('require_location', $lecturerPrefs) ? (bool) $lecturerPrefs['require_location'] : null);

        // Create the active ClassSession attributed to the offering's assigned lecturer
        $session = ClassSession::create([
            'course_offering_id' => $offering->id,
            'lecturer_id' => $offering->lecturer_id ?? $user->id,
            'latitude' => $request->filled('latitude') ? (float) $request->latitude : 5.5545,
            'longitude' => $request->filled('longitude') ? (float) $request->longitude : -0.1902,
            'allowed_radius' => $allowedRadius,
            'require_location' => $requireLocation,
            'start_time' => Carbon::now(),
            'status' => 'ACTIVE'
        ]);

        $ttl = (int) ($request->input('qr_ttl') ?? ($lecturerPrefs['default_qr_ttl'] ?? $defaults['default_qr_ttl']));
        $qrToken = $this->generateQR($session->id, $ttl);
        AuditLog::record('SESSION_STARTED', 'ClassSession', (string) $session->id, ['offering_id' => $offering->id], $request->ip());

        return response()->json([
            'message' => 'Class session started.',
            'session' => $session,
            'qr_token' => $qrToken
        ], 201);
    }

    /**
     * Rotate the QR token (Requested periodically by the Lecturer's React app).
     */
    public function rotateQR(Request $request, $sessionId)
    {
        $request->validate([
            'qr_ttl' => 'nullable|integer|min:10|max:60',
        ]);

        $session = ClassSession::findOrFail($sessionId);
        $user = $request->user() ?: Auth::user();

        // Security check
        if ($user && in_array($user->role, ['LECTURER', 'HOD']) && $session->lecturer_id !== $user->id) {
            return response()->json(['message' => 'Unauthorized.'], 403);
        }

        if ($session->status !== 'ACTIVE') {
            return response()->json(['message' => 'Cannot rotate QR for an inactive session.'], 400);
        }

        $now = Carbon::now();

        // Mark already-expired tokens as EXPIRED
        QRToken::where('class_session_id', $session->id)
            ->where('status', 'ACTIVE')
            ->where('expires_at', '<=', $now)
            ->update(['status' => 'EXPIRED']);

        // Allow a brief 10-second overlap grace window for the immediately preceding QR token
        // so students scanning right as the code rotates aren't falsely rejected.
        $graceCutoff = $now->copy()->addSeconds(10);
        QRToken::where('class_session_id', $session->id)
            ->where('status', 'ACTIVE')
            ->where('expires_at', '>', $graceCutoff)
            ->update(['expires_at' => $graceCutoff]);

        $ttl = (int) ($request->input('qr_ttl', 15));
        $qrToken = $this->generateQR($session->id, $ttl);
        AuditLog::record('SESSION_QR_ROTATED', 'ClassSession', (string) $session->id, [], $request->ip());

        return response()->json([
            'message' => 'QR rotated successfully.',
            'qr_token' => $qrToken
        ]);
    }

    /**
     * Helper to generate a rotating QR token.
     */
    private function generateQR($sessionId, $seconds = 15)
    {
        $issuedAt = Carbon::now();
        $expiresAt = $issuedAt->copy()->addSeconds($seconds);
        $appKey = (string) config('app.key');
        if ($appKey === '') {
            throw new \RuntimeException('APP_KEY must be configured before issuing attendance QR codes.');
        }
        $signature = hash_hmac('sha256', $sessionId . '-' . $issuedAt->timestamp . '-' . Str::random(16), $appKey);

        return QRToken::create([
            'class_session_id' => $sessionId,
            'signature'        => $signature,
            'issued_at'        => $issuedAt,
            'expires_at'       => $expiresAt,
            'status'           => 'ACTIVE'
        ]);
    }

    /**
     * End the class session.
     */
    public function end(Request $request, $sessionId)
    {
        $session = ClassSession::findOrFail($sessionId);
        $user = $request->user() ?: Auth::user();

        if ($user && in_array($user->role, ['LECTURER', 'HOD']) && $session->lecturer_id !== $user->id) {
            return response()->json(['message' => 'Unauthorized.'], 403);
        }

        $session->update([
            'end_time' => Carbon::now(),
            'status' => 'ENDED'
        ]);

        // Expire tokens
        QRToken::where('class_session_id', $session->id)
               ->where('status', 'ACTIVE')
               ->update(['status' => 'EXPIRED']);
        AuditLog::record('SESSION_ENDED', 'ClassSession', (string) $session->id, [], $request->ip());

        return response()->json(['message' => 'Class session ended successfully.', 'session' => $session]);
    }

    /**
     * Get session history for the authenticated lecturer.
     */
    public function history(Request $request)
    {
        $user = $request->user();
        $query = ClassSession::with('offering.course')
            ->where('lecturer_id', $user->id)
            ->orderBy('start_time', 'desc');

        if ($request->filled('date')) {
            $query->whereDate('start_time', $request->date);
        }

        if ($request->filled('offering_id')) {
            $query->where('course_offering_id', $request->offering_id);
        }

        if ($request->filled('level')) {
            $level = (int) $request->level;
            $query->whereHas('offering.course', fn($q) => $q->where('level', $level));
        }

        if ($request->filled('semester')) {
            $sem = (int) $request->semester;
            $query->whereHas('offering', function ($oq) use ($sem) {
                $oq->where('semester', (string) $sem)
                   ->orWhere('semester', $sem)
                   ->orWhereHas('course', fn($cq) => $cq->where('semester', $sem));
            });
        }

        $sessions = $query
            ->withCount(['attendanceRecords as present_count' => fn ($q) => $q->where('status', 'PRESENT')])
            ->get();

        $offeringIds = $sessions->pluck('course_offering_id')->unique()->all();
        $enrolledByOffering = empty($offeringIds)
            ? []
            : Enrollment::whereIn('course_offering_id', $offeringIds)
                ->where('status', 'ACTIVE')
                ->selectRaw('course_offering_id, COUNT(*) as aggregate')
                ->groupBy('course_offering_id')
                ->pluck('aggregate', 'course_offering_id')
                ->map(fn ($c) => (int) $c)
                ->all();

        $payload = $sessions->map(function ($s) use ($enrolledByOffering) {
            $duration = $s->end_time && $s->start_time ? (int) $s->start_time->diffInMinutes($s->end_time) : null;
            return [
                'id'                 => $s->id,
                'course_offering_id' => $s->course_offering_id,
                'course_code'        => $s->offering->course->course_code ?? '—',
                'course_name'        => $s->offering->course->course_name ?? '—',
                'level'              => $s->offering->course->level ?? 100,
                'semester'           => (int) ($s->offering->semester ?? $s->offering->course->semester ?? 1),
                'start_time'         => $s->start_time,
                'end_time'           => $s->end_time,
                'duration_min'       => $duration,
                'status'             => $s->status,
                'present'            => (int) $s->present_count,
                'enrolled'           => (int) ($enrolledByOffering[$s->course_offering_id] ?? 0),
            ];
        });

        return response()->json($payload);
    }

    /**
     * Search and filter individual student attendance records.
     */
    public function records(Request $request)
    {
        $user = $request->user();

        $query = AttendanceRecord::with([
            'student:id,name,index_number,level',
            'session.offering.course'
        ])
        ->whereHas('session', function ($q) use ($user) {
            $q->where('lecturer_id', $user->id);
        });

        // Filter by date (YYYY-MM-DD)
        if ($request->filled('date')) {
            $query->whereHas('session', function ($q) use ($request) {
                $q->whereDate('start_time', $request->date);
            });
        }

        // Filter by course offering
        if ($request->filled('offering_id')) {
            $query->whereHas('session', function ($q) use ($request) {
                $q->where('course_offering_id', $request->offering_id);
            });
        }

        // Filter by course level (or student level)
        if ($request->filled('level')) {
            $level = (int) $request->level;
            $query->where(function ($q) use ($level) {
                $q->whereHas('student', fn($sq) => $sq->where('level', $level))
                  ->orWhereHas('session.offering.course', fn($cq) => $cq->where('level', $level));
            });
        }

        // Filter by semester (1 or 2)
        if ($request->filled('semester')) {
            $sem = (int) $request->semester;
            $query->whereHas('session.offering', function ($oq) use ($sem) {
                $oq->where('semester', (string) $sem)
                   ->orWhere('semester', $sem)
                   ->orWhereHas('course', fn($cq) => $cq->where('semester', $sem));
            });
        }

        // Search by student name or index number
        if ($request->filled('search')) {
            $escaped = str_replace(['!', '%', '_'], ['!!', '!%', '!_'], trim((string) $request->search));
            $query->whereHas('student', function ($q) use ($escaped) {
                $q->whereRaw("name LIKE ? ESCAPE '!'", ["%{$escaped}%"])
                  ->orWhereRaw("index_number LIKE ? ESCAPE '!'", ["%{$escaped}%"]);
            });
        }

        $totalCount = (clone $query)->count();
        $limit = min(max((int) $request->input('limit', 500), 1), 1000);

        $records = $query->orderBy('created_at', 'desc')
            ->limit($limit)
            ->get()
            ->map(fn($r) => [
                'id'                 => $r->id,
                'student_name'       => $r->student->name ?? '—',
                'index_number'       => $r->student->index_number ?? '—',
                'level'              => $r->student->level ?? ($r->session?->offering?->course?->level ?? 100),
                'semester'           => (int) ($r->session?->offering?->semester ?? $r->session?->offering?->course?->semester ?? 1),
                'course_code'        => $r->session?->offering?->course?->course_code ?? '—',
                'course_name'        => $r->session?->offering?->course?->course_name ?? '—',
                'course_offering_id' => $r->session?->course_offering_id ?? null,
                'session_id'         => $r->class_session_id,
                'session_date'       => $r->session?->start_time ? $r->session->start_time->toIso8601String() : null,
                'status'             => $r->status,
                'method'             => $r->method,
                'checked_in_at'      => $r->created_at ? $r->created_at->toIso8601String() : null,
            ]);

        return response()->json($records)
            ->header('X-Total-Count', (string) $totalCount)
            ->header('X-Truncated', $totalCount > $limit ? 'true' : 'false');
    }

    /**
     * Get attendance roster for a specific session.
     */
    public function sessionAttendance($id, Request $request)
    {
        $user = $request->user();
        $session = ClassSession::with('offering.course')
            ->where('id', $id)
            ->where('lecturer_id', $user->id)
            ->firstOrFail();

        $records = AttendanceRecord::with('student:id,name,index_number')
            ->where('class_session_id', $session->id)
            ->orderBy('created_at', 'asc')
            ->get()
            ->map(fn($r) => [
                'id' => $r->id,
                'name' => $r->student->name ?? '—',
                'index_number' => $r->student->index_number ?? '—',
                'method' => $r->method,
                'status' => $r->status,
                'checked_in_at' => $r->created_at,
            ]);

        $enrolledCount = Enrollment::where('course_offering_id', $session->course_offering_id)
            ->where('status', 'ACTIVE')
            ->count();

        return response()->json([
            'session' => [
                'id' => $session->id,
                'course_code' => $session->offering->course->course_code ?? '—',
                'course_name' => $session->offering->course->course_name ?? '—',
                'start_time' => $session->start_time,
                'end_time' => $session->end_time,
                'enrolled_count' => $enrolledCount,
            ],
            'records' => $records
        ]);
    }

    public function manualCheckIn(Request $request, $sessionId)
    {
        $validated = $request->validate([
            'index_number' => 'required|string|max:255',
            'reason' => 'required|string|max:1000',
        ]);

        $user = $request->user();
        $session = ClassSession::findOrFail($sessionId);
        if (!in_array($user->role, ['LECTURER', 'HOD']) || $session->lecturer_id !== $user->id) {
            return response()->json(['message' => 'Only the assigned lecturer can manually record attendance.'], 403);
        }
        if ($session->status !== 'ACTIVE') {
            return response()->json(['message' => 'Manual attendance can only be recorded during an active session.'], 422);
        }

        $student = \App\Models\Student::where('index_number', trim($validated['index_number']))->first();
        $isEnrolled = $student && Enrollment::where('student_id', $student->id)
            ->where('course_offering_id', $session->course_offering_id)
            ->where('status', 'ACTIVE')
            ->exists();
        if (!$isEnrolled) {
            return response()->json(['message' => 'The student ID is not enrolled in this class.'], 422);
        }

        $alreadyRecorded = AttendanceRecord::where('class_session_id', $session->id)
            ->where('student_id', $student->id)
            ->exists();
        if ($alreadyRecorded) {
            return response()->json(['message' => 'Attendance is already recorded for this student.'], 409);
        }

        $record = DB::transaction(function () use ($session, $student, $user, $validated) {
            $record = AttendanceRecord::create([
                'class_session_id' => $session->id,
                'student_id' => $student->id,
                'method' => 'MANUAL',
                'status' => 'PRESENT',
                'approved_by' => $user->id,
            ]);

            AttendanceAttempt::create([
                'class_session_id' => $session->id,
                'student_id' => $student->id,
                'result' => 'LECTURER_APPROVAL',
                'reason' => trim($validated['reason']),
            ]);

            return $record;
        });

        return response()->json([
            'message' => "Attendance manually recorded for {$student->name}.",
            'record' => $record,
        ], 201);
    }

    /**
     * Get aggregate semester-wide attendance report across all sessions for an offering.
     */
    public function exportSemesterAttendance(Request $request, CourseOffering $offering)
    {
        $user = $request->user();
        if ($user->role === 'LECTURER' && $offering->lecturer_id !== $user->id) {
            return response()->json(['message' => 'Unauthorized.'], 403);
        }
        if ($user->role === 'HOD' && $offering->course && $offering->course->department_id !== $user->department_id) {
            return response()->json(['message' => 'Unauthorized.'], 403);
        }

        $sessions = ClassSession::where('course_offering_id', $offering->id)
            ->orderBy('start_time', 'asc')
            ->get();

        $totalSessions = $sessions->count();
        $sessionIds = $sessions->pluck('id');

        // Retrieve active enrollments or level-matched students in the department
        $enrollments = Enrollment::where('course_offering_id', $offering->id)
            ->where('status', 'ACTIVE')
            ->with('student')
            ->get();

        $students = collect();
        if ($enrollments->count() > 0) {
            $students = $enrollments->map(fn($e) => $e->student)->filter();
        } else if ($offering->course && $offering->course->department_id) {
            $students = \App\Models\Student::where('department_id', $offering->course->department_id)
                ->when($offering->course->level, fn ($q, $lvl) => $q->where('level', $lvl))
                ->get();
        }

        // Attendance records for all sessions in this offering
        $records = AttendanceRecord::whereIn('class_session_id', $sessionIds)
            ->where('status', 'PRESENT')
            ->get();

        $attendanceGrid = [];
        foreach ($records as $rec) {
            $attendanceGrid[$rec->student_id][$rec->class_session_id] = true;
        }

        $report = $students->map(function ($stu) use ($totalSessions, $sessions, $attendanceGrid) {
            $presentCount = 0;
            $sessionBreakdown = [];

            foreach ($sessions as $s) {
                $wasPresent = isset($attendanceGrid[$stu->id][$s->id]);
                if ($wasPresent) $presentCount++;
                $sessionBreakdown[] = [
                    'session_id' => $s->id,
                    'date'       => $s->start_time ? $s->start_time->format('Y-m-d') : '—',
                    'present'    => $wasPresent,
                ];
            }

            $rate = $totalSessions > 0 ? round(($presentCount / $totalSessions) * 100, 1) : 0;
            $eligibility = $rate >= 75 ? 'ELIGIBLE' : 'AT_RISK';

            return [
                'student_id'        => $stu->id,
                'name'              => $stu->name,
                'index_number'      => $stu->index_number,
                'level'             => $stu->level ?? 100,
                'total_sessions'    => $totalSessions,
                'sessions_present'  => $presentCount,
                'attendance_rate'   => $rate,
                'eligibility'       => $eligibility,
                'sessions'          => $sessionBreakdown,
            ];
        })->sortByDesc('attendance_rate')->values();

        return response()->json([
            'course' => [
                'id'            => $offering->id,
                'code'          => $offering->course->course_code ?? '—',
                'name'          => $offering->course->course_name ?? '—',
                'semester'      => $offering->semester,
                'academic_year' => $offering->academic_year,
            ],
            'total_sessions' => $totalSessions,
            'session_dates'  => $sessions->map(fn($s) => $s->start_time ? $s->start_time->format('Y-m-d') : '—'),
            'students'       => $report,
        ]);
    }
}
