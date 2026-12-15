<?php

namespace Tests\Feature;

use App\Models\AttendanceRecord;
use App\Models\AttendanceAppeal;
use App\Models\AttendanceFaceVerification;
use App\Models\AttendanceCheckInChallenge;
use App\Models\AttendanceAppealVerification;
use App\Models\StudentFaceEnrollmentToken;
use Illuminate\Support\Facades\Artisan;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\CourseOffering;
use App\Models\Department;
use App\Models\Enrollment;
use App\Models\QRToken;
use App\Models\Student;
use App\Models\User;
use App\Services\FaceMatcherClient;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class PublicFaceAttendanceTest extends TestCase
{
    use RefreshDatabase;

    private Student $student;
    private ClassSession $session;
    private QRToken $qrToken;

    protected function setUp(): void
    {
        parent::setUp();

        $department = Department::create(['name' => 'Computing']);
        $lecturer = User::create([
            'name' => 'Test Lecturer',
            'email' => 'lecturer@example.edu',
            'password' => 'password',
            'role' => 'LECTURER',
            'status' => 'ACTIVE',
            'department_id' => $department->id,
        ]);
        $course = Course::create([
            'department_id' => $department->id,
            'course_code' => 'TEST101',
            'course_name' => 'Test Course',
            'credit_hours' => 3,
            'level' => 100,
            'semester' => 1,
        ]);
        $offering = CourseOffering::create([
            'course_id' => $course->id,
            'lecturer_id' => $lecturer->id,
            'semester' => '1',
            'academic_year' => '2026/2027',
        ]);
        $this->student = Student::create([
            'name' => 'Test Student',
            'index_number' => 'TEST2026001',
            'email' => 'student@example.edu',
            'level' => 100,
            'department_id' => $department->id,
        ]);
        Enrollment::create([
            'student_id' => $this->student->id,
            'course_offering_id' => $offering->id,
            'status' => 'ACTIVE',
        ]);
        $this->session = ClassSession::create([
            'course_offering_id' => $offering->id,
            'lecturer_id' => $lecturer->id,
            'latitude' => 5.5545,
            'longitude' => -0.1902,
            'allowed_radius' => 50,
            'start_time' => now(),
            'status' => 'ACTIVE',
        ]);
        $this->qrToken = QRToken::create([
            'class_session_id' => $this->session->id,
            'signature' => 'test-qr-signature',
            'issued_at' => now(),
            'expires_at' => now()->addSeconds(15),
            'status' => 'ACTIVE',
        ]);
    }

    public function test_public_session_endpoint_does_not_disclose_the_student_roster(): void
    {
        $this->getJson('/api/public/session/' . $this->qrToken->signature)
            ->assertOk()
            ->assertExactJson(['valid' => true]);
    }

    public function test_attendance_requires_a_server_issued_face_verification(): void
    {
        $challenge = $this->postJson('/api/public/check-in-challenge', [
            'qr_signature' => $this->qrToken->signature,
        ])->assertOk()->json('challenge_token');

        $this->postJson('/api/public/check-in', [
            'challenge_token' => $challenge,
            'index_number' => $this->student->index_number,
            'face_verification_token' => str_repeat('a', 64),
            'latitude' => 5.5545,
            'longitude' => -0.1902,
            'accuracy' => 5,
            'device_identifier' => 'f2efc0da-dce8-4a2d-b630-0707b574174e',
        ])->assertUnprocessable()
            ->assertJsonPath('error', 'FACE_VERIFICATION_REQUIRED');

        $this->assertDatabaseCount('attendance_records', 0);
    }

    public function test_face_enrollment_scan_checks_the_next_pose_without_consuming_the_invitation(): void
    {
        $token = bin2hex(random_bytes(32));
        $invitation = StudentFaceEnrollmentToken::create([
            'student_id' => $this->student->id,
            'created_by' => $this->session->lecturer_id,
            'token_hash' => hash('sha256', $token),
            'expires_at' => now()->addHour(),
            'liveness_sequence' => ['right', 'left'],
        ]);
        $this->mock(FaceMatcherClient::class, function ($mock) {
            $mock->shouldReceive('inspectEnrollmentFrame')
                ->once()
                ->withArgs(fn (string $image, string $mimeType, string $pose, ?float $centerYaw) =>
                    strlen($image) > 0 && $mimeType === 'image/jpeg' && $pose === 'right' && $centerYaw === 0.0
                )
                ->andReturn(['face_detected' => true, 'pose_detected' => true]);
        });

        $this->post("/api/public/face-enrollment/{$token}/scan", [
            'frame' => UploadedFile::fake()->image('scan.jpg'),
            'step' => 1,
            'center_yaw' => 0,
        ])->assertOk()
            ->assertJsonPath('face_detected', true)
            ->assertJsonPath('pose_detected', true);

        $this->assertNull($invitation->fresh()->used_at);
    }

    public function test_face_enrollment_encrypts_the_reference_image_and_consumes_its_invitation(): void
    {
        Mail::shouldReceive('raw')
            ->once()
            ->withArgs(function ($text, $callback) {
                $message = \Mockery::mock();
                $message->shouldReceive('to')->once()->with('parent@example.edu')->andReturnSelf();
                $message->shouldReceive('subject')->once()->with('CountMe parent verification code')->andReturnSelf();
                $callback($message);
                return str_contains($text, 'verification code is:');
            });
        $token = bin2hex(random_bytes(32));
        $invitation = StudentFaceEnrollmentToken::create([
            'student_id' => $this->student->id,
            'created_by' => $this->session->lecturer_id,
            'token_hash' => hash('sha256', $token),
            'expires_at' => now()->addHour(),
            'liveness_sequence' => ['left', 'right'],
        ]);
        $this->mock(FaceMatcherClient::class, function ($mock) {
            $mock->shouldReceive('validateLiveness')
                ->once()
                ->andReturn(['face_detected' => true, 'liveness_passed' => true]);
        });

        $this->getJson('/api/public/face-enrollment/' . $token)
            ->assertOk()
            ->assertJsonPath('liveness_steps', ['left', 'right'])
            ->assertJsonPath('guardian_details_required', true);

        $centerImage = UploadedFile::fake()->image('center.jpg');
        $imageBytes = $centerImage->getContent();
        $this->post('/api/public/face-enrollment/' . $token, [
            'liveness_images' => [
                $centerImage,
                UploadedFile::fake()->image('turn-one.jpg'),
                UploadedFile::fake()->image('turn-two.jpg'),
            ],
            'consent' => '1',
            'guardian' => [
                'name' => 'Parent One',
                'email' => 'parent@example.edu',
                'phone' => '233241234567',
                'relationship' => 'Mother',
            ],
        ])->assertOk()
            ->assertJsonPath('guardian_verification_email_sent', true);

        $student = $this->student->fresh();
        $this->assertNotSame($imageBytes, $student->face_image_ciphertext);
        $this->assertSame(base64_encode($imageBytes), Crypt::decryptString($student->face_image_ciphertext));
        $this->assertNotNull($student->face_enrolled_at);
        $this->assertNotNull($student->face_consent_at);
        $this->assertSame('2026-11-v2', $student->face_consent_version);
        $this->assertNotNull($invitation->fresh()->used_at);
        $this->assertDatabaseHas('student_guardians', [
            'student_id' => $student->id,
            'email' => 'parent@example.edu',
            'phone' => '233241234567',
            'relationship' => 'Mother',
            'verified_at' => null,
        ]);
        $this->assertDatabaseHas('guardian_verification_codes', [
            'email' => 'parent@example.edu',
            'phone' => '233241234567',
            'used_at' => null,
        ]);
        $this->getJson('/api/public/face-enrollment/' . $token)->assertStatus(410);
    }

    public function test_a_successful_face_match_unlocks_course_details_and_single_use_attendance(): void
    {
        $this->student->forceFill([
            'face_image_ciphertext' => Crypt::encryptString(base64_encode('registered-image')),
            'face_enrolled_at' => now(),
        ])->save();

        $challengeResponse = $this->postJson('/api/public/check-in-challenge', [
            'qr_signature' => $this->qrToken->signature,
        ])->assertOk()
            ->assertJsonStructure(['challenge_token', 'liveness_steps'])
            ->json();
        $this->assertContains($challengeResponse['liveness_steps'], [['left', 'right'], ['right', 'left']]);
        $this->mock(FaceMatcherClient::class, function ($mock) use ($challengeResponse) {
            $mock->shouldReceive('matchWithLiveness')
                ->withArgs(fn ($reference, $images, $sequence) => count($images) === 3 && $sequence === $challengeResponse['liveness_steps'])
                ->once()
                ->andReturn(['verified' => true, 'similarity' => 1.0]);
        });
        $challenge = $challengeResponse['challenge_token'];

        $verification = $this->post('/api/public/verify-face', [
            'challenge_token' => $challenge,
            'index_number' => $this->student->index_number,
            'liveness_images' => [
                UploadedFile::fake()->image('center.jpg'),
                UploadedFile::fake()->image('turn-one.jpg'),
                UploadedFile::fake()->image('turn-two.jpg'),
            ],
        ])->assertOk()
            ->assertJsonPath('session.course_code', 'TEST101')
            ->assertJsonPath('session.course_name', 'Test Course')
            ->assertJsonPath('session.lecturer_name', 'Test Lecturer')
            ->assertJsonMissingPath('student.id')
            ->json();

        $checkIn = [
            'challenge_token' => $challenge,
            'index_number' => $this->student->index_number,
            'face_verification_token' => $verification['verification_token'],
            'latitude' => 5.5545,
            'longitude' => -0.1902,
            'accuracy' => 5,
            'device_identifier' => 'f2efc0da-dce8-4a2d-b630-0707b574174e',
        ];

        $this->postJson('/api/public/check-in', $checkIn)
            ->assertCreated()
            ->assertJsonPath('status', 'success');
        $this->postJson('/api/public/check-in', $checkIn)->assertUnprocessable();
        $this->assertDatabaseCount('attendance_records', 1);
        $this->assertSame(
            hash_hmac('sha256', $checkIn['device_identifier'], (string) config('app.key')),
            $this->student->fresh()->attendance_device_hash,
        );
        $deviceHash = hash_hmac('sha256', $checkIn['device_identifier'], (string) config('app.key'));
        $this->assertDatabaseHas('attendance_records', ['device_identifier' => $deviceHash]);
        $this->assertDatabaseHas('attendance_attempts', ['device_identifier' => $deviceHash]);
    }

    public function test_failed_liveness_does_not_issue_attendance_proof(): void
    {
        $this->student->forceFill([
            'face_image_ciphertext' => Crypt::encryptString(base64_encode('registered-image')),
            'face_enrolled_at' => now(),
        ])->save();
        $this->mock(FaceMatcherClient::class, function ($mock) {
            $mock->shouldReceive('matchWithLiveness')
                ->once()
                ->andReturn([
                    'verified' => false,
                    'liveness_passed' => false,
                    'reason' => 'The requested head-turn sequence was not detected.',
                ]);
        });
        $challenge = $this->postJson('/api/public/check-in-challenge', [
            'qr_signature' => $this->qrToken->signature,
        ])->assertOk()->json('challenge_token');

        $this->post('/api/public/verify-face', [
            'challenge_token' => $challenge,
            'index_number' => $this->student->index_number,
            'liveness_images' => [
                UploadedFile::fake()->image('center.jpg'),
                UploadedFile::fake()->image('turn-one.jpg'),
                UploadedFile::fake()->image('turn-two.jpg'),
            ],
        ])->assertUnprocessable();

        $this->assertDatabaseHas('attendance_attempts', [
            'student_id' => $this->student->id,
            'result' => 'FACE_LIVENESS_FAILED',
        ]);
        $this->assertDatabaseCount('attendance_face_verifications', 0);
    }

    public function test_second_student_can_check_in_on_shared_or_borrowed_device_with_valid_biometrics(): void
    {
        $deviceIdentifier = 'f2efc0da-dce8-4a2d-b630-0707b574174e';
        $deviceHash = hash_hmac('sha256', $deviceIdentifier, (string) config('app.key'));
        $this->student->forceFill(['attendance_device_hash' => $deviceHash])->save();
        $secondStudent = Student::create([
            'name' => 'Second Student',
            'index_number' => 'TEST2026003',
            'email' => 'second@example.edu',
            'level' => 100,
            'department_id' => $this->student->department_id,
        ]);
        Enrollment::create([
            'student_id' => $secondStudent->id,
            'course_offering_id' => $this->session->course_offering_id,
            'status' => 'ACTIVE',
        ]);
        $challengeToken = $this->postJson('/api/public/check-in-challenge', [
            'qr_signature' => $this->qrToken->signature,
        ])->assertOk()->json('challenge_token');
        $challenge = AttendanceCheckInChallenge::where('token_hash', hash('sha256', $challengeToken))->firstOrFail();
        $faceToken = bin2hex(random_bytes(32));
        AttendanceFaceVerification::create([
            'class_session_id' => $this->session->id,
            'student_id' => $secondStudent->id,
            'check_in_challenge_id' => $challenge->id,
            'token_hash' => hash('sha256', $faceToken),
            'expires_at' => now()->addMinutes(2),
        ]);

        $this->postJson('/api/public/check-in', [
            'challenge_token' => $challengeToken,
            'index_number' => $secondStudent->index_number,
            'face_verification_token' => $faceToken,
            'latitude' => 5.5545,
            'longitude' => -0.1902,
            'accuracy' => 5,
            'device_identifier' => $deviceIdentifier,
        ])->assertCreated()->assertJsonPath('status', 'success');

        $this->assertDatabaseCount('attendance_records', 1);
        $this->assertDatabaseHas('attendance_records', [
            'student_id' => $secondStudent->id,
            'device_identifier' => $deviceHash,
        ]);
    }

    public function test_administrator_can_delete_a_students_face_reference(): void
    {
        $this->student->forceFill([
            'face_image_ciphertext' => Crypt::encryptString('registered-image'),
            'face_enrolled_at' => now(),
            'face_consent_at' => now(),
            'face_consent_version' => '2026-11-v1',
        ])->save();
        $admin = User::create([
            'name' => 'Test Admin',
            'email' => 'admin@example.edu',
            'password' => 'password',
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);

        $this->actingAs($admin)
            ->deleteJson('/api/admin/students/' . $this->student->id . '/face-data')
            ->assertOk();

        $this->assertNull($this->student->fresh()->face_image_ciphertext);
        $this->assertNull($this->student->fresh()->face_enrolled_at);
        $this->assertNull($this->student->fresh()->face_consent_at);
    }

    public function test_lecturer_can_review_an_appeal_and_approve_manual_attendance(): void
    {
        $challenge = $this->postJson('/api/public/check-in-challenge', [
            'qr_signature' => $this->qrToken->signature,
        ])->assertOk()->json('challenge_token');

        $this->postJson('/api/public/attendance-appeals', [
            'challenge_token' => $challenge,
            'index_number' => $this->student->index_number,
            'reason' => 'The camera could not complete face verification.',
        ])->assertAccepted();

        $plainToken = bin2hex(random_bytes(32));
        AttendanceAppealVerification::create([
            'class_session_id' => $this->session->id,
            'student_id' => $this->student->id,
            'check_in_challenge_id' => \App\Models\AttendanceCheckInChallenge::where('token_hash', hash('sha256', $challenge))->value('id'),
            'token_hash' => hash('sha256', $plainToken),
            'reason' => 'The camera could not complete face verification.',
            'expires_at' => now()->addMinutes(30),
        ]);
        $this->postJson('/api/public/attendance-appeals/confirm', ['token' => $plainToken])->assertOk();

        $appeal = AttendanceAppeal::firstOrFail();
        $lecturer = User::findOrFail($this->session->lecturer_id);
        $this->actingAs($lecturer)
            ->getJson('/api/attendance-appeals')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.student_name', 'Test Student');

        $this->postJson('/api/attendance-appeals/' . $appeal->id . '/review', [
            'decision' => 'APPROVED',
            'review_note' => 'Verified in person during the class.',
        ])->assertOk();

        $this->assertDatabaseHas('attendance_appeals', [
            'id' => $appeal->id,
            'status' => 'APPROVED',
            'reviewed_by' => $lecturer->id,
        ]);
        $this->assertDatabaseHas('attendance_records', [
            'class_session_id' => $this->session->id,
            'student_id' => $this->student->id,
            'method' => 'MANUAL',
            'approved_by' => $lecturer->id,
        ]);
        $this->assertDatabaseHas('attendance_attempts', [
            'class_session_id' => $this->session->id,
            'student_id' => $this->student->id,
            'result' => 'APPEAL_APPROVED',
        ]);
    }

    public function test_public_appeals_require_email_confirmation_and_mask_student_lookup(): void
    {
        Mail::fake();
        $challenge = $this->postJson('/api/public/check-in-challenge', [
            'qr_signature' => $this->qrToken->signature,
        ])->assertOk()->json('challenge_token');

        $payload = [
            'challenge_token' => $challenge,
            'index_number' => $this->student->index_number,
            'reason' => 'Face verification failed on my device.',
        ];
        $this->postJson('/api/public/attendance-appeals', $payload)
            ->assertAccepted()
            ->assertJsonPath('message', 'If your student ID and check-in are eligible, a confirmation link will be sent to the email address on file. No attendance is recorded unless approved.');

        $this->assertDatabaseCount('attendance_appeals', 0);
        $this->assertDatabaseHas('attendance_appeal_verifications', [
            'student_id' => $this->student->id,
            'reason' => $payload['reason'],
        ]);
        Mail::assertSentCount(0);

        $unknownResponse = $this->postJson('/api/public/attendance-appeals', [
            ...$payload,
            'index_number' => 'UNKNOWN-STUDENT-ID',
        ]);
        $this->assertSame(202, $unknownResponse->status());
        $this->assertSame(
            'If your student ID and check-in are eligible, a confirmation link will be sent to the email address on file. No attendance is recorded unless approved.',
            $unknownResponse->json('message'),
        );
    }

    public function test_appeal_confirmation_token_is_single_use(): void
    {
        $challengeToken = $this->postJson('/api/public/check-in-challenge', [
            'qr_signature' => $this->qrToken->signature,
        ])->assertOk()->json('challenge_token');
        $challenge = AttendanceCheckInChallenge::where('token_hash', hash('sha256', $challengeToken))->firstOrFail();
        $plainToken = str_repeat('a', 64);
        AttendanceAppealVerification::create([
            'class_session_id' => $this->session->id,
            'student_id' => $this->student->id,
            'check_in_challenge_id' => $challenge->id,
            'token_hash' => hash('sha256', $plainToken),
            'reason' => 'Face verification failed.',
            'expires_at' => now()->addMinutes(30),
        ]);

        $this->postJson('/api/public/attendance-appeals/confirm', ['token' => $plainToken])->assertOk();
        $this->assertDatabaseCount('attendance_appeals', 1);
        $this->postJson('/api/public/attendance-appeals/confirm', ['token' => $plainToken])->assertStatus(410);
        $this->assertDatabaseCount('attendance_appeals', 1);
    }

    public function test_expired_appeal_confirmation_token_cannot_create_an_appeal(): void
    {
        $challengeToken = $this->postJson('/api/public/check-in-challenge', [
            'qr_signature' => $this->qrToken->signature,
        ])->assertOk()->json('challenge_token');
        $challenge = AttendanceCheckInChallenge::where('token_hash', hash('sha256', $challengeToken))->firstOrFail();
        $plainToken = str_repeat('b', 64);
        AttendanceAppealVerification::create([
            'class_session_id' => $this->session->id,
            'student_id' => $this->student->id,
            'check_in_challenge_id' => $challenge->id,
            'token_hash' => hash('sha256', $plainToken),
            'reason' => 'Face verification failed.',
            'expires_at' => now()->subSecond(),
        ]);

        $this->postJson('/api/public/attendance-appeals/confirm', ['token' => $plainToken])->assertStatus(410);
        $this->assertDatabaseCount('attendance_appeals', 0);
    }

    public function test_manual_attendance_requires_and_audits_a_reason(): void
    {
        $lecturer = User::findOrFail($this->session->lecturer_id);
        $this->actingAs($lecturer)
            ->postJson('/api/sessions/' . $this->session->id . '/attendance/manual', [
                'index_number' => $this->student->index_number,
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('reason');

        $this->postJson('/api/sessions/' . $this->session->id . '/attendance/manual', [
            'index_number' => $this->student->index_number,
            'reason' => 'The student verified their identity in person.',
        ])->assertCreated();

        $this->assertDatabaseHas('attendance_attempts', [
            'class_session_id' => $this->session->id,
            'student_id' => $this->student->id,
            'result' => 'LECTURER_APPROVAL',
            'reason' => 'The student verified their identity in person.',
        ]);
    }

    public function test_at_risk_analytics_includes_recent_trend_and_follow_up_action(): void
    {
        $this->session->update(['status' => 'ENDED', 'end_time' => now()]);
        for ($daysAgo = 1; $daysAgo <= 4; $daysAgo++) {
            ClassSession::create([
                'course_offering_id' => $this->session->course_offering_id,
                'lecturer_id' => $this->session->lecturer_id,
                'latitude' => 5.5545,
                'longitude' => -0.1902,
                'allowed_radius' => 50,
                'start_time' => now()->subDays($daysAgo),
                'end_time' => now()->subDays($daysAgo)->addHour(),
                'status' => 'ENDED',
            ]);
        }
        AttendanceRecord::create([
            'class_session_id' => $this->session->id,
            'student_id' => $this->student->id,
            'method' => 'VERIFIED',
            'status' => 'PRESENT',
        ]);
        $admin = User::create([
            'name' => 'Analytics Admin',
            'email' => 'analytics-admin@example.edu',
            'password' => 'password',
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);

        $this->actingAs($admin)
            ->getJson('/api/admin/students/at-risk')
            ->assertOk()
            ->assertJsonPath('0.attendance_rate', 20)
            ->assertJsonPath('0.recent_attendance_rate', 20)
            ->assertJsonPath('0.recent_sessions_total', 5)
            ->assertJsonPath('0.trend', 'STABLE')
            ->assertJsonPath('0.recommended_action', 'Check in with the student about recent absences.');
    }

    public function test_inactive_student_face_references_are_purged_but_active_students_are_retained(): void
    {
        $this->student->forceFill([
            'face_image_ciphertext' => Crypt::encryptString('active-reference'),
            'face_enrolled_at' => now(),
        ])->save();
        $inactiveStudent = Student::create([
            'name' => 'Inactive Student',
            'index_number' => 'TEST2026002',
            'email' => 'inactive@example.edu',
            'level' => 100,
            'department_id' => $this->student->department_id,
        ]);
        $inactiveStudent->forceFill([
            'face_image_ciphertext' => Crypt::encryptString('inactive-reference'),
            'face_enrolled_at' => now(),
        ])->save();

        Artisan::call('countme:purge-inactive-student-faces');

        $this->assertNotNull($this->student->fresh()->face_image_ciphertext);
        $this->assertNull($inactiveStudent->fresh()->face_image_ciphertext);
        $this->assertNull($inactiveStudent->fresh()->face_enrolled_at);
    }
}
