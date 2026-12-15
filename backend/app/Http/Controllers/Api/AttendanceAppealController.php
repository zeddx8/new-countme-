<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AttendanceAppeal;
use App\Models\AttendanceAttempt;
use App\Models\AttendanceAppealVerification;
use App\Models\AttendanceCheckInChallenge;
use App\Models\AttendanceRecord;
use App\Models\AuditLog;
use App\Models\ClassSession;
use App\Models\Enrollment;
use App\Models\Student;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;

class AttendanceAppealController extends Controller
{
    private const GENERIC_SUBMISSION_MESSAGE = 'If your student ID and check-in are eligible, a confirmation link will be sent to the email address on file. No attendance is recorded unless approved.';

    public function submit(Request $request)
    {
        $validated = $request->validate([
            'challenge_token' => 'required|string|size:64',
            'index_number' => 'required|string|max:255',
            'reason' => 'required|string|max:1000',
        ]);

        $rateLimitKey = 'attendance-appeal-id:' . hash_hmac(
            'sha256',
            strtolower(trim($validated['index_number'])),
            (string) config('app.key'),
        );
        if (RateLimiter::tooManyAttempts($rateLimitKey, 3)) {
            return response()->json(['message' => 'Too many confirmation requests. Try again later or contact your lecturer.'], 429);
        }
        RateLimiter::hit($rateLimitKey, 900);

        $challenge = AttendanceCheckInChallenge::where('token_hash', hash('sha256', $validated['challenge_token']))
            ->whereNull('used_at')
            ->where('expires_at', '>', now())
            ->first();
        $student = Student::where('index_number', trim($validated['index_number']))->first();
        if (!$challenge || !$student) {
            return $this->genericSubmissionResponse();
        }

        $session = ClassSession::find($challenge->class_session_id);
        if (
            !$session
            || $session->status !== 'ACTIVE'
            || !Enrollment::where('student_id', $student->id)
                ->where('course_offering_id', $session->course_offering_id)
                ->where('status', 'ACTIVE')
                ->exists()
        ) {
            return $this->genericSubmissionResponse();
        }

        if (AttendanceRecord::where('class_session_id', $session->id)->where('student_id', $student->id)->exists()) {
            return $this->genericSubmissionResponse();
        }

        if (AttendanceAppeal::where('class_session_id', $session->id)->where('student_id', $student->id)->exists()) {
            return $this->genericSubmissionResponse();
        }
        $frontendUrl = rtrim((string) config('services.countme.frontend_url'), '/');
        if ($frontendUrl === '' || !$student->email) {
            Log::warning('Attendance appeal confirmation cannot be delivered.', ['student_id' => $student->id]);
            return $this->genericSubmissionResponse();
        }

        $plainToken = bin2hex(random_bytes(32));
        $verification = DB::transaction(function () use ($challenge, $student, $session, $validated, $plainToken) {
            $lockedStudent = Student::whereKey($student->id)->lockForUpdate()->first();
            $lockedChallenge = AttendanceCheckInChallenge::whereKey($challenge->id)->lockForUpdate()->first();
            if (!$lockedStudent || !$lockedChallenge || $lockedChallenge->used_at || $lockedChallenge->expires_at->isPast()) {
                return null;
            }

            AttendanceAppealVerification::where('student_id', $student->id)
                ->whereNull('used_at')
                ->update(['used_at' => now()]);

            return AttendanceAppealVerification::create([
                'class_session_id' => $session->id,
                'student_id' => $student->id,
                'check_in_challenge_id' => $challenge->id,
                'token_hash' => hash('sha256', $plainToken),
                'reason' => trim($validated['reason']),
                'expires_at' => now()->addMinutes(30),
            ]);
        });
        if (!$verification) {
            return $this->genericSubmissionResponse();
        }

        $confirmationUrl = $frontendUrl . '/attendance-appeal/' . $plainToken;
        try {
            Mail::raw(
                "A request was made to appeal an attendance verification for {$session->offering->course->course_code}.\n\n"
                    . "Confirm that you made this request within 30 minutes:\n{$confirmationUrl}\n\n"
                    . "If you did not make this request, ignore this email. No attendance has been recorded.",
                fn ($message) => $message->to($student->email)->subject('Confirm your CountMe attendance review request'),
            );
        } catch (TransportExceptionInterface $exception) {
            $verification->update(['used_at' => now()]);
            Log::error('Attendance appeal confirmation email failed.', [
                'student_id' => $student->id,
                'message' => $exception->getMessage(),
            ]);
            return $this->genericSubmissionResponse();
        }

        return $this->genericSubmissionResponse();
    }

    public function confirm(Request $request)
    {
        $validated = $request->validate(['token' => 'required|string|size:64']);
        $result = DB::transaction(function () use ($validated, $request) {
            $verification = AttendanceAppealVerification::where('token_hash', hash('sha256', $validated['token']))
                ->lockForUpdate()
                ->first();
            if (!$verification || $verification->used_at || $verification->expires_at->isPast()) {
                return 'INVALID';
            }

            $session = ClassSession::find($verification->class_session_id);
            $isEnrolled = $session && Enrollment::where('student_id', $verification->student_id)
                ->where('course_offering_id', $session->course_offering_id)
                ->where('status', 'ACTIVE')
                ->exists();
            if (
                !$isEnrolled
                || AttendanceRecord::where('class_session_id', $verification->class_session_id)
                    ->where('student_id', $verification->student_id)
                    ->exists()
                || AttendanceAppeal::where('class_session_id', $verification->class_session_id)
                    ->where('student_id', $verification->student_id)
                    ->exists()
            ) {
                $verification->update(['used_at' => now()]);
                return 'CONFLICT';
            }

            AttendanceAppeal::create([
                'class_session_id' => $verification->class_session_id,
                'student_id' => $verification->student_id,
                'check_in_challenge_id' => $verification->check_in_challenge_id,
                'reason' => $verification->reason,
                'status' => 'PENDING',
            ]);
            $verification->update(['used_at' => now()]);

            return 'CONFIRMED';
        });

        if ($result === 'INVALID') {
            return response()->json(['message' => 'This confirmation link is invalid, expired, or already used.'], 410);
        }
        if ($result === 'CONFLICT') {
            return response()->json(['message' => 'This request can no longer be submitted because attendance was recorded or enrollment is no longer active.'], 409);
        }

        return response()->json([
            'message' => 'Your request is confirmed and has been sent to the assigned lecturer. It does not record attendance unless approved.',
        ]);
    }

    private function genericSubmissionResponse()
    {
        return response()->json(['message' => self::GENERIC_SUBMISSION_MESSAGE], 202);
    }

    public function index(Request $request)
    {
        $user = $request->user();
        if (!in_array($user->role, ['LECTURER', 'HOD', 'SUPER_ADMIN'], true)) {
            return response()->json(['message' => 'You are not authorized to review attendance appeals.'], 403);
        }

        $appeals = AttendanceAppeal::with(['student:id,name,index_number', 'session.offering.course:id,course_code,course_name'])
            ->whereHas('session', function ($query) use ($user) {
                if ($user->role !== 'SUPER_ADMIN') {
                    $query->where('lecturer_id', $user->id);
                }
            })
            ->where('status', 'PENDING')
            ->orderBy('created_at')
            ->get()
            ->map(fn (AttendanceAppeal $appeal) => [
                'id' => $appeal->id,
                'student_name' => $appeal->student->name,
                'index_number' => $appeal->student->index_number,
                'course_code' => $appeal->session->offering->course->course_code,
                'course_name' => $appeal->session->offering->course->course_name,
                'session_id' => $appeal->class_session_id,
                'reason' => $appeal->reason,
                'submitted_at' => $appeal->created_at,
            ]);

        return response()->json($appeals);
    }

    public function review(Request $request, AttendanceAppeal $appeal)
    {
        $validated = $request->validate([
            'decision' => 'required|in:APPROVED,DENIED',
            'review_note' => 'required|string|max:1000',
        ]);
        $user = $request->user();
        $session = ClassSession::findOrFail($appeal->class_session_id);
        if (!in_array($user->role, ['LECTURER', 'HOD', 'SUPER_ADMIN'], true)
            || ($user->role !== 'SUPER_ADMIN' && $session->lecturer_id !== $user->id)) {
            return response()->json(['message' => 'Only the assigned lecturer can review this appeal.'], 403);
        }

        $result = DB::transaction(function () use ($appeal, $session, $user, $validated) {
            $lockedAppeal = AttendanceAppeal::whereKey($appeal->id)->lockForUpdate()->first();
            if (!$lockedAppeal || $lockedAppeal->status !== 'PENDING') {
                return 'ALREADY_REVIEWED';
            }

            if ($validated['decision'] === 'APPROVED') {
                $isEnrolled = Enrollment::where('student_id', $lockedAppeal->student_id)
                    ->where('course_offering_id', $session->course_offering_id)
                    ->where('status', 'ACTIVE')
                    ->exists();
                if (!$isEnrolled || AttendanceRecord::where('class_session_id', $session->id)
                    ->where('student_id', $lockedAppeal->student_id)
                    ->exists()) {
                    return 'ATTENDANCE_CONFLICT';
                }

                AttendanceRecord::create([
                    'class_session_id' => $session->id,
                    'student_id' => $lockedAppeal->student_id,
                    'method' => 'MANUAL',
                    'status' => 'PRESENT',
                    'approved_by' => $user->id,
                ]);
                AttendanceAttempt::create([
                    'class_session_id' => $session->id,
                    'student_id' => $lockedAppeal->student_id,
                    'result' => 'APPEAL_APPROVED',
                    'reason' => 'Attendance appeal approved: ' . trim($validated['review_note']),
                ]);
            }

            $lockedAppeal->update([
                'status' => $validated['decision'],
                'reviewed_by' => $user->id,
                'review_note' => trim($validated['review_note']),
                'reviewed_at' => now(),
            ]);

            return 'REVIEWED';
        });

        if ($result === 'ALREADY_REVIEWED') {
            return response()->json(['message' => 'This appeal has already been reviewed.'], 409);
        }
        if ($result === 'ATTENDANCE_CONFLICT') {
            return response()->json(['message' => 'Attendance cannot be approved because enrollment is inactive or attendance already exists.'], 409);
        }

        AuditLog::record('ATTENDANCE_APPEAL_REVIEWED', 'AttendanceAppeal', (string) $appeal->id, [
            'decision' => $validated['decision'],
            'student_id' => $appeal->student_id,
        ], $request->ip());

        return response()->json(['message' => 'Appeal reviewed.']);
    }
}
