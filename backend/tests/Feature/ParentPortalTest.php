<?php

namespace Tests\Feature;

use App\Exceptions\SmsDeliveryException;
use App\Jobs\SendGuardianAttendanceEmail;
use App\Jobs\SendGuardianAttendanceSms;
use App\Mail\GuardianAttendanceAlertMail;
use App\Models\AttendanceRecord;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\CourseOffering;
use App\Models\Department;
use App\Models\Enrollment;
use App\Models\Student;
use App\Models\StudentGuardian;
use App\Models\User;
use App\Services\SmsOnlineGhClient;
use App\Support\PhoneNumber;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class ParentPortalTest extends TestCase
{
    use RefreshDatabase;

    public function test_parent_can_only_view_verified_linked_students_attendance(): void
    {
        Queue::fake();
        $department = Department::create(['name' => 'Computing']);
        $parent = $this->createParent('parent@example.edu');
        $otherParent = $this->createParent('other-parent@example.edu');
        $student = $this->createStudent($department, 'STUDENT001');
        $otherStudent = $this->createStudent($department, 'STUDENT002');
        StudentGuardian::create([
            'student_id' => $student->id,
            'parent_user_id' => $parent->id,
            'name' => $parent->name,
            'email' => $parent->email,
            'phone' => '233241234567',
            'relationship' => 'Mother',
            'verified_at' => now(),
        ]);
        StudentGuardian::create([
            'student_id' => $otherStudent->id,
            'parent_user_id' => $otherParent->id,
            'name' => $otherParent->name,
            'email' => $otherParent->email,
            'phone' => '233241234568',
            'relationship' => 'Father',
            'verified_at' => now(),
        ]);

        [$offering, $sessions] = $this->createCourseSessions($department, $student);
        Enrollment::where('student_id', $student->id)->update(['status' => 'COMPLETED']);
        AttendanceRecord::create([
            'class_session_id' => $sessions[0]->id,
            'student_id' => $student->id,
            'method' => 'VERIFIED',
            'status' => 'PRESENT',
        ]);

        $this->actingAs($parent, 'sanctum')
            ->getJson('/api/parent/wards')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.id', $student->id)
            ->assertJsonPath('0.total_sessions', 2)
            ->assertJsonPath('0.attended_sessions', 1)
            ->assertJsonPath('0.attendance_percentage', 50);

        $this->getJson('/api/parent/preferences')
            ->assertOk()
            ->assertJsonPath('sms_notifications_enabled', false);
        $this->patchJson('/api/parent/preferences', ['sms_notifications_enabled' => true])
            ->assertOk()
            ->assertJsonPath('sms_notifications_enabled', true);
        $this->assertDatabaseHas('student_guardians', [
            'student_id' => $student->id,
            'parent_user_id' => $parent->id,
            'sms_notifications_enabled' => true,
        ]);

        $this->getJson("/api/parent/wards/{$student->id}/attendance")
            ->assertOk()
            ->assertJsonPath('student.id', $student->id)
            ->assertJsonPath('summary.attendance_percentage', 50)
            ->assertJsonPath('courses.0.course_code', 'COMP101')
            ->assertJsonPath('history.0.method', 'VERIFIED');

        $this->getJson("/api/parent/wards/{$otherStudent->id}/attendance")
            ->assertNotFound();
    }

    public function test_parent_activates_account_after_email_code_verification(): void
    {
        $this->freezeTime();
        $capturedBody = '';
        $capturedSubject = '';
        Mail::shouldReceive('raw')
            ->once()
            ->withArgs(function ($text, $callback) use (&$capturedBody, &$capturedSubject) {
                $capturedBody = $text;
                $message = \Mockery::mock();
                $message->shouldReceive('to')->once()->with('parent-three@example.edu')->andReturnSelf();
                $message->shouldReceive('subject')->once()->withArgs(function ($subject) use (&$capturedSubject) {
                    $capturedSubject = $subject;
                    return true;
                })->andReturnSelf();
                $callback($message);
                return true;
            });

        $department = Department::create(['name' => 'Computing']);
        $student = $this->createStudent($department, 'STUDENT003');
        StudentGuardian::create([
            'student_id' => $student->id,
            'name' => 'Parent Three',
            'email' => 'parent-three@example.edu',
            'phone' => '233241234569',
            'relationship' => 'Guardian',
        ]);

        $this->postJson('/api/public/parent/verification/send', [
            'email' => 'parent-three@example.edu',
            'phone' => '233241234569',
        ])->assertAccepted();

        $this->assertSame('CountMe parent verification code', $capturedSubject);
        $this->assertMatchesRegularExpression('/verification code is: \d{6}/', $capturedBody);
        preg_match('/verification code is: (\d{6})/', $capturedBody, $matches);

        $response = $this->postJson('/api/public/parent/verification/complete', [
            'email' => 'parent-three@example.edu',
            'phone' => '233241234569',
            'code' => $matches[1],
            'password' => 'secure-passphrase',
            'sms_opt_in' => false,
        ])->assertOk()
            ->assertJsonPath('user.role', 'PARENT');

        $parentId = $response->json('user.id');
        $this->assertDatabaseHas('users', [
            'id' => $parentId,
            'email' => 'parent-three@example.edu',
            'role' => 'PARENT',
        ]);
        $this->assertDatabaseHas('student_guardians', [
            'student_id' => $student->id,
            'parent_user_id' => $parentId,
            'verified_at' => now()->toDateTimeString(),
            'sms_notifications_enabled' => false,
        ]);
        $this->withToken($response->json('access_token'))
            ->getJson('/api/parent/wards')
            ->assertOk()
            ->assertJsonPath('0.id', $student->id);
    }

    public function test_parent_attendance_sms_contains_course_and_verification_method(): void
    {
        config([
            'services.sms_online_gh.api_key' => 'test-api-key',
            'services.sms_online_gh.sender' => 'COUNTME',
        ]);
        $sentPayload = null;
        Http::fake(function ($request) use (&$sentPayload) {
            $sentPayload = $request->data();
            return Http::response([
                'handshake' => ['id' => 0, 'label' => 'HSHK_OK'],
                'data' => [],
            ], 200);
        });

        Queue::fake();
        $department = Department::create(['name' => 'Computing']);
        $parent = $this->createParent('parent-sms@example.edu');
        $student = $this->createStudent($department, 'STUDENT004');
        $guardian = StudentGuardian::create([
            'student_id' => $student->id,
            'parent_user_id' => $parent->id,
            'name' => $parent->name,
            'email' => $parent->email,
            'phone' => '233241234570',
            'relationship' => 'Parent',
            'verified_at' => now(),
            'sms_notifications_enabled' => true,
        ]);
        [$offering, $sessions] = $this->createCourseSessions($department, $student);
        $record = AttendanceRecord::create([
            'class_session_id' => $sessions[0]->id,
            'student_id' => $student->id,
            'method' => 'MANUAL',
            'status' => 'PRESENT',
        ]);

        (new SendGuardianAttendanceSms($record->id, $guardian->id))
            ->handle(app(SmsOnlineGhClient::class));

        $this->assertSame(['233241234570'], $sentPayload['destinations']);
        $this->assertStringContainsString('STUDENT004', $sentPayload['text']);
        $this->assertStringContainsString('COMP101', $sentPayload['text']);
        $this->assertStringContainsString('MANUAL', $sentPayload['text']);
    }

    public function test_attendance_observer_dispatches_both_sms_and_email_jobs(): void
    {
        Queue::fake();
        $department = Department::create(['name' => 'Computing']);
        $parent = $this->createParent('parent-dual@example.edu');
        $student = $this->createStudent($department, 'STUDENT008');
        $guardian = StudentGuardian::create([
            'student_id' => $student->id,
            'parent_user_id' => $parent->id,
            'name' => $parent->name,
            'email' => $parent->email,
            'phone' => '233241234580',
            'relationship' => 'Parent',
            'verified_at' => now(),
            'sms_notifications_enabled' => true,
            'email_notifications_enabled' => true,
        ]);
        [$offering, $sessions] = $this->createCourseSessions($department, $student);

        $record = AttendanceRecord::create([
            'class_session_id' => $sessions[0]->id,
            'student_id' => $student->id,
            'method' => 'VERIFIED',
            'status' => 'PRESENT',
        ]);

        Queue::assertPushed(SendGuardianAttendanceSms::class, function ($job) use ($record, $guardian) {
            return $job->attendanceRecordId === $record->id && $job->guardianId === $guardian->id;
        });
        Queue::assertPushed(SendGuardianAttendanceEmail::class, function ($job) use ($record, $guardian) {
            return $job->attendanceRecordId === $record->id && $job->guardianId === $guardian->id;
        });
    }

    public function test_parent_attendance_email_job_delivers_formatted_alert(): void
    {
        Mail::fake();
        $department = Department::create(['name' => 'Computing']);
        $parent = $this->createParent('parent-email-alert@example.edu');
        $student = $this->createStudent($department, 'STUDENT009');
        $guardian = StudentGuardian::create([
            'student_id' => $student->id,
            'parent_user_id' => $parent->id,
            'name' => 'Parent Alert User',
            'email' => 'parent-email-alert@example.edu',
            'phone' => '233241234581',
            'relationship' => 'Parent',
            'verified_at' => now(),
            'sms_notifications_enabled' => true,
            'email_notifications_enabled' => true,
        ]);
        [$offering, $sessions] = $this->createCourseSessions($department, $student);
        $record = AttendanceRecord::create([
            'class_session_id' => $sessions[0]->id,
            'student_id' => $student->id,
            'method' => 'VERIFIED',
            'status' => 'PRESENT',
        ]);

        (new SendGuardianAttendanceEmail($record->id, $guardian->id))->handle();

        Mail::assertSent(GuardianAttendanceAlertMail::class, function (GuardianAttendanceAlertMail $mail) use ($guardian, $student, $record) {
            return $mail->hasTo($guardian->email)
                && $mail->student->id === $student->id
                && $mail->record->id === $record->id
                && str_contains($mail->envelope()->subject, 'STUDENT009')
                && str_contains($mail->envelope()->subject, 'COMP101');
        });
    }

    public function test_sms_failure_triggers_automatic_email_fallback(): void
    {
        Queue::fake();
        $department = Department::create(['name' => 'Computing']);
        $parent = $this->createParent('parent-sms-fail@example.edu');
        $student = $this->createStudent($department, 'STUDENT010');
        $guardian = StudentGuardian::create([
            'student_id' => $student->id,
            'parent_user_id' => $parent->id,
            'name' => 'Parent SMS Fallback',
            'email' => 'parent-sms-fail@example.edu',
            'phone' => '233241234582',
            'relationship' => 'Parent',
            'verified_at' => now(),
            'sms_notifications_enabled' => true,
            'email_notifications_enabled' => false,
        ]);
        [$offering, $sessions] = $this->createCourseSessions($department, $student);
        $record = AttendanceRecord::create([
            'class_session_id' => $sessions[0]->id,
            'student_id' => $student->id,
            'method' => 'VERIFIED',
            'status' => 'PRESENT',
        ]);

        $mockSms = $this->createMock(SmsOnlineGhClient::class);
        $mockSms->expects($this->once())
            ->method('send')
            ->willThrowException(new SmsDeliveryException('SMS gateway timed out'));

        try {
            (new SendGuardianAttendanceSms($record->id, $guardian->id))->handle($mockSms);
            $this->fail('Expected SmsDeliveryException was not thrown.');
        } catch (SmsDeliveryException) {
            // Expected
        }

        Queue::assertPushed(SendGuardianAttendanceEmail::class, function ($job) use ($record, $guardian) {
            return $job->attendanceRecordId === $record->id
                && $job->guardianId === $guardian->id
                && $job->forceFallback === true;
        });
    }

    public function test_parent_preferences_can_toggle_both_sms_and_email_channels(): void
    {
        Queue::fake();
        $department = Department::create(['name' => 'Computing']);
        $parent = $this->createParent('parent-prefs@example.edu');
        $student = $this->createStudent($department, 'STUDENT011');
        StudentGuardian::create([
            'student_id' => $student->id,
            'parent_user_id' => $parent->id,
            'name' => $parent->name,
            'email' => $parent->email,
            'phone' => '233241234583',
            'relationship' => 'Parent',
            'verified_at' => now(),
            'sms_notifications_enabled' => false,
            'email_notifications_enabled' => true,
        ]);

        $token = $parent->createToken('test')->plainTextToken;

        $this->withToken($token)
            ->getJson('/api/parent/preferences')
            ->assertOk()
            ->assertJson([
                'sms_notifications_enabled' => false,
                'email_notifications_enabled' => true,
            ]);

        $this->withToken($token)
            ->patchJson('/api/parent/preferences', [
                'sms_notifications_enabled' => true,
                'email_notifications_enabled' => false,
            ])
            ->assertOk()
            ->assertJson([
                'sms_notifications_enabled' => true,
                'email_notifications_enabled' => false,
            ]);

        $this->assertDatabaseHas('student_guardians', [
            'parent_user_id' => $parent->id,
            'sms_notifications_enabled' => true,
            'email_notifications_enabled' => false,
        ]);
    }

    public function test_local_ghanaian_phone_numbers_are_normalized_for_sms_delivery(): void
    {
        $this->assertSame('233554024046', PhoneNumber::normalize('055 402 4046'));
        $this->assertSame('233554024046', PhoneNumber::normalize('+233 55 402 4046'));
        $this->assertSame('233554024046', PhoneNumber::normalize('00233 55 402 4046'));
    }

    public function test_parent_phone_endpoints_reject_non_digit_input(): void
    {
        $this->postJson('/api/public/parent/phone-login', [
            'phone' => '+233 55 402 4046',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('phone');

        $this->postJson('/api/public/parent/verification/send', [
            'email' => 'parent@example.edu',
            'phone' => '055-402-4046',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('phone');
    }

    public function test_parent_can_sign_in_with_phone_only_in_local_development(): void
    {
        Queue::fake();
        $department = Department::create(['name' => 'Computing']);
        $student = $this->createStudent($department, 'STUDENT005');
        StudentGuardian::create([
            'student_id' => $student->id,
            'name' => 'Phone Parent',
            'email' => 'phone-parent@example.edu',
            'phone' => '0554024046',
            'relationship' => 'Parent',
        ]);

        $response = $this->postJson('/api/public/parent/phone-login', [
            'phone' => '0554024046',
        ])->assertOk()
            ->assertJsonPath('user.role', 'PARENT');

        $parentId = $response->json('user.id');
        $this->assertDatabaseHas('student_guardians', [
            'student_id' => $student->id,
            'parent_user_id' => $parentId,
            'phone' => '0554024046',
        ]);
        $this->withToken($response->json('access_token'))
            ->getJson('/api/parent/wards')
            ->assertOk()
            ->assertJsonPath('0.id', $student->id);

        $this->app->detectEnvironment(fn () => 'production');
        $this->postJson('/api/public/parent/phone-login', [
            'phone' => '0554024046',
        ])->assertNotFound();
        $this->withToken($response->json('access_token'))
            ->getJson('/api/parent/wards')
            ->assertForbidden();
    }

    private function createParent(string $email): User
    {
        return User::create([
            'name' => 'Parent User',
            'email' => $email,
            'password' => 'password',
            'role' => 'PARENT',
            'status' => 'ACTIVE',
        ]);
    }

    private function createStudent(Department $department, string $indexNumber): Student
    {
        return Student::create([
            'name' => 'Student ' . $indexNumber,
            'index_number' => $indexNumber,
            'email' => strtolower($indexNumber) . '@example.edu',
            'department_id' => $department->id,
            'level' => 100,
        ]);
    }

    /**
     * @return array{CourseOffering, list<ClassSession>}
     */
    private function createCourseSessions(Department $department, Student $student): array
    {
        $lecturer = User::create([
            'name' => 'Lecturer',
            'email' => 'lecturer-' . $student->index_number . '@example.edu',
            'password' => 'password',
            'role' => 'LECTURER',
            'status' => 'ACTIVE',
            'department_id' => $department->id,
        ]);
        $course = Course::create([
            'department_id' => $department->id,
            'course_code' => 'COMP101',
            'course_name' => 'Introduction to Computing',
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
        Enrollment::create([
            'student_id' => $student->id,
            'course_offering_id' => $offering->id,
            'status' => 'ACTIVE',
        ]);
        $sessions = collect([1, 2])->map(fn () => ClassSession::create([
            'course_offering_id' => $offering->id,
            'lecturer_id' => $lecturer->id,
            'latitude' => 5.5545,
            'longitude' => -0.1902,
            'allowed_radius' => 50,
            'start_time' => now()->subDay(),
            'end_time' => now()->subDay()->addHour(),
            'status' => 'ENDED',
        ]))->all();

        return [$offering, $sessions];
    }
}
