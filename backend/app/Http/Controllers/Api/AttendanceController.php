<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\QRToken;
use App\Models\ClassSession;
use App\Models\AttendanceAttempt;
use App\Models\AttendanceCheckInChallenge;
use App\Models\AttendanceRecord;
use App\Models\AttendanceFaceVerification;
use App\Models\Enrollment;
use App\Models\StudentGuardian;
use App\Models\StudentFaceEnrollmentToken;
use App\Models\SystemSetting;
use App\Exceptions\FaceMatcherUnavailableException;
use App\Services\FaceMatcherClient;
use App\Services\GuardianVerificationService;
use App\Support\GeoDistance;
use App\Support\PhoneNumber;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Carbon\Carbon;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\UniqueConstraintViolationException;

class AttendanceController extends Controller
{
    /**
     * Calculate distance between two coordinates in meters using the Haversine formula.
     */
    private function calculateDistance($lat1, $lon1, $lat2, $lon2)
    {
        return GeoDistance::inMeters((float) $lat1, (float) $lon1, (float) $lat2, (float) $lon2);
    }

    /**
     * Public endpoint to get session details by QR signature.
     */
    public function publicSessionDetails($signature)
    {
        $qrToken = QRToken::where('signature', $signature)->where('status', 'ACTIVE')->first();
        if (!$qrToken || Carbon::now()->isAfter($qrToken->expires_at)) {
            return response()->json(['message' => 'QR code is invalid or has expired.'], 404);
        }

        $session = ClassSession::with('offering.course')->find($qrToken->class_session_id);
        if (!$session || $session->status !== 'ACTIVE') {
            return response()->json(['message' => 'Class session is not active.'], 400);
        }

        return response()->json(['valid' => true]);
    }

    public function createPublicCheckInChallenge(Request $request)
    {
        $validated = $request->validate(['qr_signature' => 'required|string']);
        $qrToken = QRToken::where('signature', $validated['qr_signature'])
            ->where('status', 'ACTIVE')
            ->first();
        if (!$qrToken || Carbon::now()->isAfter($qrToken->expires_at)) {
            return response()->json(['message' => 'The attendance QR code has expired. Scan the current classroom QR code.'], 404);
        }

        $session = ClassSession::find($qrToken->class_session_id);
        if (
            !$session
            || $session->status !== 'ACTIVE'
            || !$session->offering?->course
            || !$session->lecturer
        ) {
            return response()->json(['message' => 'This class session is no longer active.'], 400);
        }

        $challenge = bin2hex(random_bytes(32));
        $sequence = random_int(0, 1) === 0 ? ['left', 'right'] : ['right', 'left'];
        AttendanceCheckInChallenge::create([
            'class_session_id' => $session->id,
            'token_hash' => hash('sha256', $challenge),
            'expires_at' => now()->addMinutes(2),
            'liveness_sequence' => $sequence,
        ]);

        $requireLocation = $session->require_location !== null
            ? (bool) $session->require_location
            : (bool) SystemSetting::allWithDefaults()['require_location'];

        return response()->json([
            'challenge_token' => $challenge,
            'liveness_steps' => $sequence,
            'require_location' => $requireLocation,
        ]);
    }

    public function faceEnrollmentDetails(string $token)
    {
        $enrollment = StudentFaceEnrollmentToken::with('student')
            ->where('token_hash', hash('sha256', $token))
            ->whereNull('used_at')
            ->where('expires_at', '>', now())
            ->first();
        if (
            !$enrollment
            || !in_array($enrollment->liveness_sequence, [['left', 'right'], ['right', 'left']], true)
        ) {
            return response()->json(['message' => 'This face-enrollment link is invalid, expired, or already used.'], 410);
        }

        return response()->json([
            'student' => [
                'name' => $enrollment->student->name,
                'index_number' => $enrollment->student->index_number,
            ],
            'liveness_steps' => $enrollment->liveness_sequence,
            'guardian_details_required' => !$enrollment->student->guardians()->exists(),
        ]);
    }

    public function scanFaceEnrollmentFrame(Request $request, string $token, FaceMatcherClient $faceMatcher)
    {
        $validated = $request->validate([
            'frame' => 'required|image|mimes:jpg,jpeg,png,webp|max:5120',
            'step' => 'required|integer|between:0,2',
            'center_yaw' => 'nullable|numeric|between:-2,2',
        ]);
        $enrollment = StudentFaceEnrollmentToken::where('token_hash', hash('sha256', $token))
            ->whereNull('used_at')
            ->where('expires_at', '>', now())
            ->first();

        if (
            !$enrollment
            || !in_array($enrollment->liveness_sequence, [['left', 'right'], ['right', 'left']], true)
        ) {
            return response()->json(['message' => 'This face-enrollment link is invalid, expired, or already used.'], 410);
        }

        $step = (int) $validated['step'];
        if ($step > 0 && !array_key_exists('center_yaw', $validated)) {
            return response()->json(['message' => 'The center-face scan is missing. Restart the scan and try again.'], 422);
        }
        $expectedPose = $step === 0 ? 'center' : $enrollment->liveness_sequence[$step - 1];

        try {
            $scan = $faceMatcher->inspectEnrollmentFrame(
                $validated['frame']->getContent(),
                $validated['frame']->getMimeType(),
                $expectedPose,
                isset($validated['center_yaw']) ? (float) $validated['center_yaw'] : null,
            );
        } catch (FaceMatcherUnavailableException $exception) {
            return response()->json(['message' => 'Automatic face scanning is temporarily unavailable. Please try again later.'], 503);
        }

        return response()->json($scan);
    }

    public function enrollFace(
        Request $request,
        string $token,
        FaceMatcherClient $faceMatcher,
        GuardianVerificationService $guardianVerification,
    )
    {
        $enrollment = StudentFaceEnrollmentToken::with('student')
            ->where('token_hash', hash('sha256', $token))
            ->whereNull('used_at')
            ->where('expires_at', '>', now())
            ->first();
        if (!$enrollment || !$enrollment->student) {
            return response()->json(['message' => 'This face-enrollment link is invalid, expired, or already used.'], 410);
        }

        $guardianRequired = !$enrollment->student->guardians()->exists();
        $validated = $request->validate([
            'liveness_images' => 'required|array|size:3',
            'liveness_images.*' => 'required|image|mimes:jpg,jpeg,png,webp|max:5120',
            'consent' => 'required|accepted',
            'guardian.name' => [$guardianRequired ? 'required' : 'nullable', 'string', 'max:255'],
            'guardian.email' => [$guardianRequired ? 'required' : 'nullable', 'email', 'max:255'],
            'guardian.phone' => [$guardianRequired ? 'required' : 'nullable', 'string', 'max:15', 'regex:/^[0-9]{9,15}$/'],
            'guardian.relationship' => [$guardianRequired ? 'required' : 'nullable', 'string', 'max:50'],
        ]);

        $livenessSequence = $enrollment->liveness_sequence;
        if (!in_array($livenessSequence, [['left', 'right'], ['right', 'left']], true)) {
            return response()->json(['message' => 'This enrollment link is no longer valid. Request a fresh link from your department administrator.'], 410);
        }

        $images = array_map(fn ($image) => $image->getContent(), $validated['liveness_images']);
        try {
            $faceCheck = $faceMatcher->validateLiveness($images, $livenessSequence);
        } catch (FaceMatcherUnavailableException $exception) {
            return response()->json(['message' => 'Face enrollment is temporarily unavailable. Please try again later.'], 503);
        }

        if (($faceCheck['face_detected'] ?? false) !== true || ($faceCheck['liveness_passed'] ?? false) !== true) {
            return response()->json([
                'message' => $faceCheck['reason'] ?? 'Capture a clear photo showing only your face.',
            ], 422);
        }

        $encryptedImage = Crypt::encryptString(base64_encode($images[0]));
        $enrollmentResult = DB::transaction(function () use ($enrollment, $encryptedImage, $validated, $guardianRequired) {
            $lockedEnrollment = StudentFaceEnrollmentToken::whereKey($enrollment->id)
                ->lockForUpdate()
                ->first();
            if (!$lockedEnrollment || $lockedEnrollment->used_at || $lockedEnrollment->expires_at->isPast()) {
                return false;
            }

            $student = $lockedEnrollment->student()->lockForUpdate()->first();
            if (!$student) {
                return false;
            }
            $student->forceFill([
                'face_image_ciphertext' => $encryptedImage,
                'face_enrolled_at' => now(),
                'face_consent_at' => now(),
                'face_consent_version' => '2026-11-v2',
            ])->save();
            $lockedEnrollment->update(['used_at' => now()]);

            $guardian = null;
            if ($guardianRequired && !$student->guardians()->exists()) {
                $guardian = StudentGuardian::create([
                    'student_id' => $student->id,
                    'name' => trim($validated['guardian']['name']),
                    'email' => strtolower(trim($validated['guardian']['email'])),
                    'phone' => PhoneNumber::normalize($validated['guardian']['phone']),
                    'relationship' => trim($validated['guardian']['relationship']),
                ]);
            }

            StudentFaceEnrollmentToken::where('student_id', $student->id)
                ->whereNull('used_at')
                ->where('id', '!=', $lockedEnrollment->id)
                ->update(['used_at' => now()]);

            return ['guardian' => $guardian];
        });

        if ($enrollmentResult === false) {
            return response()->json(['message' => 'This face-enrollment link has already been used or expired.'], 410);
        }

        $guardianEmailSent = null;
        if ($enrollmentResult['guardian']) {
            $guardianEmailSent = false;
            try {
                $guardianVerification->sendCode($enrollmentResult['guardian']);
                $guardianEmailSent = true;
            } catch (\Throwable $exception) {
                Log::error('Parent verification email could not be sent after face enrollment.', [
                    'student_id' => $enrollment->student_id,
                    'guardian_id' => $enrollmentResult['guardian']->id,
                    'message' => $exception->getMessage(),
                ]);
            }
        }

        return response()->json([
            'message' => 'Your face has been securely enrolled. You can now use face verification for attendance.',
            'guardian_verification_email_sent' => $guardianEmailSent,
        ]);
    }

    public function verifyFace(Request $request, FaceMatcherClient $faceMatcher)
    {
        $validated = $request->validate([
            'challenge_token' => 'required|string|size:64',
            'index_number' => 'required|string|max:255',
            'liveness_images' => 'required|array|size:3',
            'liveness_images.*' => 'required|image|mimes:jpg,jpeg,png,webp|max:5120',
        ]);

        $challenge = AttendanceCheckInChallenge::where('token_hash', hash('sha256', $validated['challenge_token']))
            ->whereNull('used_at')
            ->where('expires_at', '>', now())
            ->first();
        if (!$challenge) {
            return response()->json(['message' => 'This check-in has expired. Scan the current classroom QR code again.'], 410);
        }

        $challengeRateKey = 'verify-face-challenge:' . $challenge->id;
        if (RateLimiter::tooManyAttempts($challengeRateKey, 3)) {
            $challenge->update(['used_at' => now()]);
            return response()->json(['message' => 'Too many failed verification attempts for this check-in. Scan the current classroom QR code again.'], 410);
        }

        $session = ClassSession::with(['offering.course', 'lecturer'])->find($challenge->class_session_id);
        if (
            !$session
            || $session->status !== 'ACTIVE'
            || !$session->offering?->course
            || !$session->lecturer
        ) {
            return response()->json(['message' => 'This class session is no longer active.'], 400);
        }

        $student = \App\Models\Student::where('index_number', trim($validated['index_number']))->first();
        $isEnrolled = $student && Enrollment::where('student_id', $student->id)
            ->where('course_offering_id', $session->course_offering_id)
            ->where('status', 'ACTIVE')
            ->exists();
        if (!$isEnrolled || !$student->face_image_ciphertext) {
            RateLimiter::hit($challengeRateKey, 120);
            if (RateLimiter::tooManyAttempts($challengeRateKey, 3)) {
                $challenge->update(['used_at' => now()]);
            }
            return response()->json([
                'message' => 'Unable to verify this student ID for face check-in. Check your student ID or ask your lecturer to verify you in person.',
            ], 422);
        }

        $livenessSequence = $challenge->liveness_sequence;
        if (!in_array($livenessSequence, [['left', 'right'], ['right', 'left']], true)) {
            return response()->json(['message' => 'This check-in challenge is no longer valid. Scan the current classroom QR code again.'], 410);
        }

        try {
            $referenceBase64 = Crypt::decryptString($student->face_image_ciphertext);
        } catch (DecryptException $exception) {
            report($exception);
            return response()->json(['message' => 'The enrolled face record could not be read. Contact the administrator.'], 503);
        }
        $referenceImage = base64_decode($referenceBase64, true);
        if ($referenceImage === false) {
            return response()->json(['message' => 'The enrolled face record is invalid. Contact the administrator.'], 503);
        }

        $images = array_map(
            fn ($image) => $image->getContent(),
            $validated['liveness_images'],
        );
        try {
            $match = $faceMatcher->matchWithLiveness(
                $referenceImage,
                $images,
                $livenessSequence,
            );
        } catch (FaceMatcherUnavailableException $exception) {
            return response()->json(['message' => 'Face verification is temporarily unavailable. Please try again later.'], 503);
        }

        if (($match['verified'] ?? false) !== true) {
            RateLimiter::hit($challengeRateKey, 120);
            if (RateLimiter::tooManyAttempts($challengeRateKey, 3)) {
                $challenge->update(['used_at' => now()]);
            }
            AttendanceAttempt::create([
                'class_session_id' => $session->id,
                'student_id' => $student->id,
                'result' => ($match['liveness_passed'] ?? false) ? 'FACE_MISMATCH' : 'FACE_LIVENESS_FAILED',
                'reason' => $match['reason'] ?? 'The captured face did not match the enrolled face.',
            ]);
            return response()->json([
                'message' => $match['reason'] ?? 'Face verification failed. Try again or ask your lecturer to verify you in person.',
            ], 422);
        }

        if (AttendanceRecord::where('class_session_id', $session->id)->where('student_id', $student->id)->exists()) {
            return response()->json(['message' => 'Attendance has already been recorded for this class.'], 409);
        }

        AttendanceFaceVerification::where('check_in_challenge_id', $challenge->id)
            ->where('student_id', $student->id)
            ->whereNull('used_at')
            ->update(['used_at' => now()]);

        $verificationToken = bin2hex(random_bytes(32));
        AttendanceFaceVerification::create([
            'class_session_id' => $session->id,
            'student_id' => $student->id,
            'check_in_challenge_id' => $challenge->id,
            'token_hash' => hash('sha256', $verificationToken),
            'expires_at' => now()->addMinutes(2),
        ]);

        return response()->json([
            'verification_token' => $verificationToken,
            'student' => [
                'name' => $student->name,
                'index_number' => $student->index_number,
            ],
            'session' => [
                'course_id' => $session->offering->course->id,
                'course_code' => $session->offering->course->course_code,
                'course_name' => $session->offering->course->course_name,
                'lecturer_name' => $session->lecturer->name,
                'require_location' => $session->require_location !== null
                    ? (bool) $session->require_location
                    : (bool) SystemSetting::allWithDefaults()['require_location'],
            ],
        ]);
    }

    /**
     * Public endpoint for students to mark attendance.
     */
    public function publicCheckIn(Request $request)
    {
        $request->validate([
            'challenge_token' => 'required|string|size:64',
            'index_number' => 'required|string|max:255',
            'face_verification_token' => 'required|string|size:64',
            'latitude' => ['nullable', 'numeric', 'between:-90,90'],
            'longitude' => ['nullable', 'numeric', 'between:-180,180'],
            'accuracy' => ['nullable', 'numeric', 'min:0'],
            'device_identifier' => 'required|uuid',
        ]);

        $student = \App\Models\Student::where('index_number', trim($request->index_number))->first();
        if (!$student) {
            return response()->json([
                'status' => 'error',
                'error' => 'CHECK_IN_INVALID',
                'message' => 'Face verification or student details could not be validated for this session.',
            ], 422);
        }

        $challenge = AttendanceCheckInChallenge::where('token_hash', hash('sha256', $request->challenge_token))
            ->whereNull('used_at')
            ->where('expires_at', '>', now())
            ->first();
        if (!$challenge) {
            return $this->logFailedAttemptPublic(null, $student, $request, 'CHECK_IN_EXPIRED', 'This check-in has expired. Scan the classroom QR code again.');
        }

        $session = ClassSession::find($challenge->class_session_id);
        if (!$session || $session->status !== 'ACTIVE') {
            return $this->logFailedAttemptPublic($session?->id ?? $challenge->class_session_id, $student, $request, 'SESSION_INACTIVE', 'The class session is not currently active.');
        }

        $requireLocation = $session->require_location !== null
            ? (bool) $session->require_location
            : (bool) SystemSetting::allWithDefaults()['require_location'];

        if ($requireLocation) {
            $request->validate([
                'latitude' => ['required', 'numeric', 'between:-90,90'],
                'longitude' => ['required', 'numeric', 'between:-180,180'],
                'accuracy' => ['required', 'numeric', 'min:0'],
            ]);
        }

        $isEnrolled = Enrollment::where('student_id', $student->id)
            ->where('course_offering_id', $session->course_offering_id)
            ->where('status', 'ACTIVE')->exists();
        if (!$isEnrolled) return $this->logFailedAttemptPublic($session->id, $student, $request, 'NOT_ENROLLED', 'Student is not enrolled in this course.');

        $faceVerified = AttendanceFaceVerification::where('token_hash', hash('sha256', $request->face_verification_token))
            ->where('class_session_id', $session->id)
            ->where('student_id', $student->id)
            ->where('check_in_challenge_id', $challenge->id)
            ->whereNull('used_at')
            ->where('expires_at', '>', now())
            ->exists();
        if (!$faceVerified) {
            return $this->logFailedAttemptPublic($session->id, $student, $request, 'FACE_VERIFICATION_REQUIRED', 'Face verification is missing, expired, or was already used.');
        }

        $existingRecord = AttendanceRecord::where('class_session_id', $session->id)->where('student_id', $student->id)->first();
        if ($existingRecord) return $this->logFailedAttemptPublic($session->id, $student, $request, 'DUPLICATE', 'Attendance already recorded for this session.');

        $deviceHash = hash_hmac('sha256', strtolower($request->device_identifier), (string) config('app.key'));

        // Geolocation Check
        $distance = null;
        if ($requireLocation || ($request->filled('latitude') && $request->filled('longitude'))) {
            $distance = $this->calculateDistance($session->latitude, $session->longitude, (float) $request->latitude, (float) $request->longitude);
            if ($requireLocation && $distance > $session->allowed_radius) {
                return $this->logFailedAttemptPublic($session->id, $student, $request, 'OUT_OF_RANGE', "You are {$distance}m away. Max allowed is {$session->allowed_radius}m.");
            }

            if ($requireLocation && (float) $request->accuracy > 100) {
                return $this->logFailedAttemptPublic($session->id, $student, $request, 'LOW_LOCATION_ACCURACY', "Location accuracy too low ({$request->accuracy}m).");
            }
        }

        try {
            $record = DB::transaction(function () use ($request, $session, $student, $distance, $challenge, $deviceHash) {
            $lockedStudent = \App\Models\Student::whereKey($student->id)->lockForUpdate()->first();
            $lockedChallenge = AttendanceCheckInChallenge::whereKey($challenge->id)
                ->lockForUpdate()
                ->first();
            $verification = AttendanceFaceVerification::where(
                'token_hash',
                hash('sha256', $request->face_verification_token),
            )->lockForUpdate()->first();
            if (
                !$lockedChallenge
                || $lockedChallenge->used_at
                || $lockedChallenge->expires_at->isPast()
                || !$verification
                || $verification->class_session_id !== $session->id
                || $verification->student_id !== $student->id
                || $verification->check_in_challenge_id !== $challenge->id
                || $verification->used_at
                || $verification->expires_at->isPast()
                || !$lockedStudent
                || AttendanceRecord::where('class_session_id', $session->id)->where('student_id', $student->id)->exists()
            ) {
                return null;
            }
            $lockedStudent->forceFill(['attendance_device_hash' => $deviceHash])->save();
            $lockedChallenge->update(['used_at' => now()]);
            $verification->update(['used_at' => now()]);
            AttendanceAttempt::create([
                'class_session_id' => $session->id,
                'student_id' => $student->id,
                'latitude' => $request->latitude,
                'longitude' => $request->longitude,
                'accuracy' => $request->accuracy,
                'distance' => $distance,
                'device_identifier' => $deviceHash,
                'result' => 'VERIFIED',
                'reason' => 'Face verification, QR, and location checks passed.',
            ]);

            return AttendanceRecord::create([
                'class_session_id' => $session->id,
                'student_id' => $student->id,
                'status' => 'PRESENT',
                'method' => 'VERIFIED',
                'device_identifier' => $deviceHash,
            ]);
            });
        } catch (UniqueConstraintViolationException $exception) {
            report($exception);
            return $this->logFailedAttemptPublic($session->id, $student, $request, 'DUPLICATE', 'Attendance already recorded for this session.');
        }

        if (!$record) {
            return $this->logFailedAttemptPublic($session->id, $student, $request, 'FACE_VERIFICATION_REQUIRED', 'Face verification expired or attendance was already recorded.');
        }

        return response()->json([
            'status' => 'success',
            'message' => 'Attendance recorded successfully!',
            'record' => $record
        ], 201);
    }

    private function logFailedAttemptPublic($sessionId, $student, Request $request, $result, $reason)
    {
        if ($sessionId) {
            $deviceIdentifier = $request->input('device_identifier');
            $deviceHash = is_string($deviceIdentifier) && $deviceIdentifier !== ''
                ? hash_hmac('sha256', strtolower($deviceIdentifier), (string) config('app.key'))
                : null;
            AttendanceAttempt::create([
                'class_session_id' => $sessionId,
                'student_id' => $student->id,
                'latitude' => $request->latitude ?? null,
                'longitude' => $request->longitude ?? null,
                'accuracy' => $request->accuracy ?? null,
                'device_identifier' => $deviceHash,
                'result' => $result,
                'reason' => $reason,
            ]);
        }

        return response()->json([
            'status' => 'error',
            'error' => $result,
            'message' => $reason
        ], 422);
    }
}
