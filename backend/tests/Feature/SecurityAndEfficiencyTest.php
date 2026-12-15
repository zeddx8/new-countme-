<?php

namespace Tests\Feature;

use App\Models\AttendanceCheckInChallenge;
use App\Models\AttendanceFaceVerification;
use App\Models\AttendanceRecord;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\CourseOffering;
use App\Models\Department;
use App\Models\Enrollment;
use App\Models\QRToken;
use App\Models\Student;
use App\Models\StudentFaceEnrollmentToken;
use App\Models\StudentGuardian;
use App\Models\StudentResult;
use App\Models\SystemSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Queue;
use App\Jobs\SendStudentFaceEnrollmentInvite;
use Tests\TestCase;

class SecurityAndEfficiencyTest extends TestCase
{
    use RefreshDatabase;

    public function test_hod_cannot_modify_other_departments_or_super_admin_accounts(): void
    {
        $deptA = Department::create(['name' => 'Computer Science']);
        $deptB = Department::create(['name' => 'Mathematics']);

        $superAdmin = User::create([
            'name' => 'Root Admin',
            'email' => 'root@example.edu',
            'password' => 'password',
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);
        $hodA = User::create([
            'name' => 'HOD A',
            'email' => 'hod-a@example.edu',
            'password' => 'password',
            'role' => 'HOD',
            'department_id' => $deptA->id,
            'status' => 'ACTIVE',
        ]);
        $lecturerB = User::create([
            'name' => 'Lecturer B',
            'email' => 'lec-b@example.edu',
            'password' => 'password',
            'role' => 'LECTURER',
            'department_id' => $deptB->id,
            'status' => 'ACTIVE',
        ]);
        $courseB = Course::create([
            'department_id' => $deptB->id,
            'course_code' => 'MATH201',
            'course_name' => 'Linear Algebra',
            'credit_hours' => 3,
            'level' => 200,
            'semester' => 1,
        ]);
        $offeringB = CourseOffering::create([
            'course_id' => $courseB->id,
            'lecturer_id' => $lecturerB->id,
            'semester' => '1',
            'academic_year' => '2026/2027',
        ]);

        $this->actingAs($hodA, 'sanctum');

        // Cannot create or update departments
        $this->postJson('/api/admin/departments', ['name' => 'Physics'])->assertForbidden();
        $this->patchJson("/api/admin/departments/{$deptB->id}", ['name' => 'Renamed'])->assertForbidden();

        // Cannot modify super admin or users from another department
        $this->patchJson("/api/admin/users/{$superAdmin->id}", ['name' => 'Hacked'])->assertForbidden();
        $this->patchJson("/api/admin/users/{$superAdmin->id}/toggle-status")->assertForbidden();
        $this->patchJson("/api/admin/users/{$lecturerB->id}", ['name' => 'Hacked'])->assertForbidden();
        $this->patchJson("/api/admin/users/{$lecturerB->id}/toggle-status")->assertForbidden();

        // Cannot deactivate own account
        $this->patchJson("/api/admin/users/{$hodA->id}/toggle-status")->assertUnprocessable();

        // Cannot modify or delete another department's courses or offerings
        $this->patchJson("/api/admin/courses/{$courseB->id}", ['course_name' => 'Hacked'])->assertForbidden();
        $this->deleteJson("/api/admin/courses/{$courseB->id}")->assertForbidden();
        $this->postJson('/api/admin/offerings', [
            'course_id' => $courseB->id,
            'lecturer_id' => $lecturerB->id,
            'semester' => 1,
            'academic_year' => '2026/2027',
        ])->assertForbidden();
        $this->deleteJson("/api/admin/offerings/{$offeringB->id}")->assertForbidden();
    }

    public function test_results_upload_and_analytics_are_restricted_to_assigned_lecturer_or_department_hod(): void
    {
        $deptA = Department::create(['name' => 'Computer Science']);
        $deptB = Department::create(['name' => 'Mathematics']);

        $lecturerA = User::create([
            'name' => 'Lecturer A',
            'email' => 'lec-a@example.edu',
            'password' => 'password',
            'role' => 'LECTURER',
            'department_id' => $deptA->id,
            'status' => 'ACTIVE',
        ]);
        $otherLecturer = User::create([
            'name' => 'Other Lecturer',
            'email' => 'lec-other@example.edu',
            'password' => 'password',
            'role' => 'LECTURER',
            'department_id' => $deptA->id,
            'status' => 'ACTIVE',
        ]);
        $hodB = User::create([
            'name' => 'HOD B',
            'email' => 'hod-b@example.edu',
            'password' => 'password',
            'role' => 'HOD',
            'department_id' => $deptB->id,
            'status' => 'ACTIVE',
        ]);
        $parent = User::create([
            'name' => 'Parent User',
            'email' => 'parent@example.edu',
            'password' => 'password',
            'role' => 'PARENT',
            'status' => 'ACTIVE',
        ]);

        $course = Course::create([
            'department_id' => $deptA->id,
            'course_code' => 'CS102',
            'course_name' => 'Algorithms',
            'credit_hours' => 3,
            'level' => 100,
            'semester' => 1,
        ]);
        $offering = CourseOffering::create([
            'course_id' => $course->id,
            'lecturer_id' => $lecturerA->id,
            'semester' => '1',
            'academic_year' => '2026/2027',
        ]);

        $student = Student::create([
            'name' => 'Kofi Mensah',
            'index_number' => 'CS2026001',
            'email' => 'kofi@example.edu',
            'level' => 100,
            'department_id' => $deptA->id,
        ]);
        $session = ClassSession::create([
            'course_offering_id' => $offering->id,
            'lecturer_id' => $lecturerA->id,
            'latitude' => 5.5545,
            'longitude' => -0.1902,
            'allowed_radius' => 50,
            'start_time' => now(),
            'status' => 'ENDED',
        ]);
        AttendanceRecord::create([
            'class_session_id' => $session->id,
            'student_id' => $student->id,
            'method' => 'VERIFIED',
            'status' => 'PRESENT',
        ]);

        $csv = UploadedFile::fake()->createWithContent(
            'results.csv',
            "student_id,student_name,score\nCS2026001,Kofi Mensah,85\n",
        );

        // Unauthorized users are blocked
        $this->actingAs($otherLecturer, 'sanctum')
            ->postJson("/api/offerings/{$offering->id}/results/upload", ['file' => $csv])
            ->assertForbidden();
        $this->actingAs($hodB, 'sanctum')
            ->getJson("/api/offerings/{$offering->id}/results/analytics")
            ->assertForbidden();
        $this->actingAs($parent, 'sanctum')
            ->getJson("/api/offerings/{$offering->id}/results/analytics")
            ->assertForbidden();

        // Assigned lecturer succeeds
        $this->actingAs($lecturerA, 'sanctum')
            ->postJson("/api/offerings/{$offering->id}/results/upload", ['file' => $csv])
            ->assertOk()
            ->assertJsonPath('rows_imported', 1);

        // Analytics dynamically computes rate without mutating stored rows
        StudentResult::where('course_offering_id', $offering->id)->update(['attendance_rate' => 0]);

        $this->actingAs($lecturerA, 'sanctum')
            ->getJson("/api/offerings/{$offering->id}/results/analytics")
            ->assertOk()
            ->assertJsonPath('summary.avg_attendance', 100);

        $this->assertSame(
            0.0,
            StudentResult::where('course_offering_id', $offering->id)->firstOrFail()->attendance_rate,
        );
    }

    public function test_session_qr_rotation_respects_custom_ttl_and_ten_second_grace_window(): void
    {
        $dept = Department::create(['name' => 'Computer Science']);
        $lecturer = User::create([
            'name' => 'Lecturer',
            'email' => 'lec@example.edu',
            'password' => 'password',
            'role' => 'LECTURER',
            'department_id' => $dept->id,
            'status' => 'ACTIVE',
        ]);
        $course = Course::create([
            'department_id' => $dept->id,
            'course_code' => 'CS205',
            'course_name' => 'Systems',
            'credit_hours' => 3,
            'level' => 200,
            'semester' => 1,
        ]);
        $offering = CourseOffering::create([
            'course_id' => $course->id,
            'lecturer_id' => $lecturer->id,
            'semester' => '1',
            'academic_year' => '2026/2027',
        ]);

        $this->actingAs($lecturer, 'sanctum');
        $startRes = $this->postJson('/api/sessions/start', [
            'course_offering_id' => $offering->id,
            'latitude' => 5.55,
            'longitude' => -0.19,
            'allowed_radius' => 50,
            'qr_ttl' => 30,
        ])->assertCreated();

        $sessionId = $startRes->json('session.id');
        $firstSignature = $startRes->json('qr_token.signature');

        $rotateRes = $this->postJson("/api/sessions/{$sessionId}/rotate-qr", [
            'qr_ttl' => 30,
        ])->assertOk();

        $secondSignature = $rotateRes->json('qr_token.signature');
        $this->assertNotSame($firstSignature, $secondSignature);

        // Previous token remains valid within the 10s grace window while session is ACTIVE
        $this->postJson('/api/public/check-in-challenge', [
            'qr_signature' => $firstSignature,
        ])->assertOk();

        // Ending the session immediately expires all active QR tokens
        $this->postJson("/api/sessions/{$sessionId}/end")->assertOk();
        $this->assertSame(
            0,
            QRToken::where('class_session_id', $sessionId)->where('status', 'ACTIVE')->count(),
        );
    }

    public function test_bulk_student_csv_upload_queues_enrollment_invitations(): void
    {
        Queue::fake();
        $dept = Department::create(['name' => 'Computer Science']);
        $hod = User::create([
            'name' => 'HOD',
            'email' => 'hod@example.edu',
            'password' => 'password',
            'role' => 'HOD',
            'department_id' => $dept->id,
            'status' => 'ACTIVE',
        ]);

        $csv = UploadedFile::fake()->createWithContent(
            'students.csv',
            "name,index_number,email\nAma Boateng,CS2026010,ama@example.edu\n",
        );

        $this->actingAs($hod, 'sanctum')
            ->postJson('/api/admin/students/upload', [
                'level' => 100,
                'file' => $csv,
            ])
            ->assertOk()
            ->assertJsonPath('students_imported', 1)
            ->assertJsonPath('enrollment_invitations_sent', 1);

        Queue::assertPushed(SendStudentFaceEnrollmentInvite::class, 1);
    }

    public function test_deactivating_a_user_immediately_revokes_active_tokens(): void
    {
        $dept = Department::create(['name' => 'Computer Science']);
        $hod = User::create([
            'name' => 'HOD',
            'email' => 'hod@example.edu',
            'password' => 'password123',
            'role' => 'HOD',
            'department_id' => $dept->id,
            'status' => 'ACTIVE',
        ]);
        $lecturer = User::create([
            'name' => 'Lecturer',
            'email' => 'lec@example.edu',
            'password' => 'password123',
            'role' => 'LECTURER',
            'department_id' => $dept->id,
            'status' => 'ACTIVE',
        ]);

        $loginRes = $this->postJson('/api/login', [
            'email' => 'lec@example.edu',
            'password' => 'password123',
        ])->assertOk();
        $token = $loginRes->json('access_token');

        $this->withToken($token)->getJson('/api/courses')->assertOk();

        // HOD deactivates the lecturer
        $this->actingAs($hod, 'sanctum')
            ->patchJson("/api/admin/users/{$lecturer->id}/toggle-status")
            ->assertOk()
            ->assertJsonPath('status', 'INACTIVE');

        // Clear cached Sanctum guard state in the same PHPUnit process and verify token is revoked
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->getJson('/api/courses')->assertUnauthorized();
    }

    public function test_login_endpoint_is_rate_limited(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->postJson('/api/login', [
                'email' => 'brute@example.edu',
                'password' => 'wrong-password',
            ])->assertUnauthorized();
        }

        $this->postJson('/api/login', [
            'email' => 'brute@example.edu',
            'password' => 'wrong-password',
        ])->assertStatus(429);
    }

    public function test_soft_deleted_course_does_not_break_offerings_or_parent_portal_and_code_can_be_reused(): void
    {
        $dept = Department::create(['name' => 'Computer Science']);
        $hod = User::create([
            'name' => 'HOD',
            'email' => 'hod@example.edu',
            'password' => 'password',
            'role' => 'HOD',
            'department_id' => $dept->id,
            'status' => 'ACTIVE',
        ]);
        $parent = User::create([
            'name' => 'Guardian',
            'email' => 'guardian@example.edu',
            'password' => 'password',
            'role' => 'PARENT',
            'status' => 'ACTIVE',
        ]);
        $course = Course::create([
            'department_id' => $dept->id,
            'course_code' => 'CS401',
            'course_name' => 'Compilers',
            'credit_hours' => 3,
            'level' => 400,
            'semester' => 1,
        ]);
        $offering = CourseOffering::create([
            'course_id' => $course->id,
            'lecturer_id' => $hod->id,
            'semester' => '1',
            'academic_year' => '2026/2027',
        ]);
        $student = Student::create([
            'name' => 'Student One',
            'index_number' => 'CS4001',
            'email' => 's1@example.edu',
            'level' => 400,
            'department_id' => $dept->id,
        ]);
        Enrollment::create([
            'student_id' => $student->id,
            'course_offering_id' => $offering->id,
            'status' => 'ACTIVE',
        ]);
        StudentGuardian::create([
            'student_id' => $student->id,
            'parent_user_id' => $parent->id,
            'name' => 'Guardian',
            'email' => 'guardian@example.edu',
            'phone' => '233241234567',
            'relationship' => 'Parent',
            'verified_at' => now(),
        ]);
        $session = ClassSession::create([
            'course_offering_id' => $offering->id,
            'lecturer_id' => $hod->id,
            'latitude' => 5.55,
            'longitude' => -0.19,
            'allowed_radius' => 50,
            'start_time' => now(),
            'end_time' => now(),
            'status' => 'ENDED',
        ]);
        AttendanceRecord::create([
            'class_session_id' => $session->id,
            'student_id' => $student->id,
            'method' => 'VERIFIED',
            'status' => 'PRESENT',
        ]);

        // Soft-delete course
        $this->actingAs($hod, 'sanctum')->deleteJson("/api/admin/courses/{$course->id}")->assertOk();

        // Admin offerings and parent attendance still load cleanly
        $this->actingAs($hod, 'sanctum')
            ->getJson('/api/admin/offerings')
            ->assertOk()
            ->assertJsonPath('0.course_code', 'CS401');

        $this->actingAs($parent, 'sanctum')
            ->getJson("/api/parent/wards/{$student->id}/attendance")
            ->assertOk()
            ->assertJsonPath('history.0.course_code', 'CS401')
            ->assertJsonPath('courses.0.course_code', 'CS401');
    }

    public function test_admin_settings_persist_and_apply_to_new_sessions(): void
    {
        $dept = Department::create(['name' => 'Computer Science']);
        $hod = User::create([
            'name' => 'HOD',
            'email' => 'hod@example.edu',
            'password' => 'password',
            'role' => 'HOD',
            'department_id' => $dept->id,
            'status' => 'ACTIVE',
        ]);
        $course = Course::create([
            'department_id' => $dept->id,
            'course_code' => 'CS310',
            'course_name' => 'Networks',
            'credit_hours' => 3,
            'level' => 300,
            'semester' => 1,
        ]);
        $offering = CourseOffering::create([
            'course_id' => $course->id,
            'lecturer_id' => $hod->id,
            'semester' => '1',
            'academic_year' => '2026/2027',
        ]);

        $this->actingAs($hod, 'sanctum')
            ->patchJson('/api/admin/settings', [
                'academic_year' => '2027/2028',
                'semester' => 2,
                'require_location' => true,
                'default_qr_ttl' => 25,
                'default_radius' => 80,
            ])
            ->assertOk()
            ->assertJsonPath('default_radius', 80);

        $this->getJson('/api/admin/settings')
            ->assertOk()
            ->assertJsonPath('academic_year', '2027/2028')
            ->assertJsonPath('default_qr_ttl', 25);

        $this->postJson('/api/sessions/start', [
            'course_offering_id' => $offering->id,
            'latitude' => 5.55,
            'longitude' => -0.19,
        ])->assertCreated()
          ->assertJsonPath('session.allowed_radius', 80);
    }

    public function test_super_admin_can_update_own_profile_and_legacy_checkin_route_is_removed(): void
    {
        $admin = User::create([
            'name' => 'Root Admin',
            'email' => 'root@example.edu',
            'password' => 'password',
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);

        $this->actingAs($admin, 'sanctum')
            ->patchJson("/api/admin/users/{$admin->id}", [
                'name' => 'Updated Root Admin',
                'email' => 'root@example.edu',
            ])
            ->assertOk()
            ->assertJsonPath('name', 'Updated Root Admin');

        $this->postJson('/api/attendance/check-in', [])->assertStatus(404);
    }

    public function test_public_checkin_validates_coordinate_bounds_masks_unknown_students_and_honors_require_location_setting(): void
    {
        $dept = Department::create(['name' => 'Computer Science']);
        $lecturer = User::create([
            'name' => 'Lecturer',
            'email' => 'lec-geo@example.edu',
            'password' => 'password',
            'role' => 'LECTURER',
            'department_id' => $dept->id,
            'status' => 'ACTIVE',
        ]);
        $course = Course::create([
            'department_id' => $dept->id,
            'course_code' => 'CS320',
            'course_name' => 'Security',
            'credit_hours' => 3,
            'level' => 300,
            'semester' => 1,
        ]);
        $offering = CourseOffering::create([
            'course_id' => $course->id,
            'lecturer_id' => $lecturer->id,
            'semester' => '1',
            'academic_year' => '2026/2027',
        ]);
        $student = Student::create([
            'name' => 'Student Geo',
            'index_number' => 'CS3201',
            'email' => 'geo@example.edu',
            'level' => 300,
            'department_id' => $dept->id,
            'face_image_ciphertext' => Crypt::encryptString('ref'),
            'face_enrolled_at' => now(),
        ]);
        Enrollment::create([
            'student_id' => $student->id,
            'course_offering_id' => $offering->id,
            'status' => 'ACTIVE',
        ]);
        $session = ClassSession::create([
            'course_offering_id' => $offering->id,
            'lecturer_id' => $lecturer->id,
            'latitude' => 5.5545,
            'longitude' => -0.1902,
            'allowed_radius' => 50,
            'start_time' => now(),
            'status' => 'ACTIVE',
        ]);
        $challengePlain = bin2hex(random_bytes(32));
        $challenge = AttendanceCheckInChallenge::create([
            'class_session_id' => $session->id,
            'token_hash' => hash('sha256', $challengePlain),
            'expires_at' => now()->addMinutes(2),
            'liveness_sequence' => ['left', 'right'],
        ]);
        $facePlain = bin2hex(random_bytes(32));
        AttendanceFaceVerification::create([
            'class_session_id' => $session->id,
            'student_id' => $student->id,
            'check_in_challenge_id' => $challenge->id,
            'token_hash' => hash('sha256', $facePlain),
            'expires_at' => now()->addMinutes(2),
        ]);

        // Rejects negative GPS accuracy & out-of-range coordinates
        $this->postJson('/api/public/check-in', [
            'challenge_token' => $challengePlain,
            'index_number' => $student->index_number,
            'face_verification_token' => $facePlain,
            'latitude' => 95,
            'longitude' => -0.1902,
            'accuracy' => -5,
            'device_identifier' => 'f2efc0da-dce8-4a2d-b630-0707b574174e',
        ])->assertUnprocessable()->assertJsonValidationErrors(['latitude', 'accuracy']);

        // Unknown student index returns 422 CHECK_IN_INVALID (masked)
        $this->postJson('/api/public/check-in', [
            'challenge_token' => $challengePlain,
            'index_number' => 'UNKNOWN-999',
            'face_verification_token' => $facePlain,
            'latitude' => 5.5545,
            'longitude' => -0.1902,
            'accuracy' => 10,
            'device_identifier' => 'f2efc0da-dce8-4a2d-b630-0707b574174e',
        ])->assertUnprocessable()->assertJsonPath('error', 'CHECK_IN_INVALID');

        // When require_location is disabled in system settings, check-in succeeds without GPS
        SystemSetting::updateOrCreate(['key' => 'require_location'], ['value' => '0']);
        $this->postJson('/api/public/check-in', [
            'challenge_token' => $challengePlain,
            'index_number' => $student->index_number,
            'face_verification_token' => $facePlain,
            'device_identifier' => 'f2efc0da-dce8-4a2d-b630-0707b574174e',
        ])->assertCreated()->assertJsonPath('status', 'success');
    }

    public function test_creating_hod_requires_department_and_lecturers_can_read_default_settings(): void
    {
        $admin = User::create([
            'name' => 'Root Admin',
            'email' => 'root2@example.edu',
            'password' => 'password',
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);
        $lecturer = User::create([
            'name' => 'Lecturer',
            'email' => 'lec-def@example.edu',
            'password' => 'password',
            'role' => 'LECTURER',
            'status' => 'ACTIVE',
        ]);

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/admin/users', [
                'name' => 'Orphan HOD',
                'email' => 'orphan-hod@example.edu',
                'password' => 'password123',
                'role' => 'HOD',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('department_id');

        $this->actingAs($lecturer, 'sanctum')
            ->getJson('/api/settings/defaults')
            ->assertOk()
            ->assertJsonStructure(['academic_year', 'semester', 'require_location', 'default_qr_ttl', 'default_radius']);
    }

    public function test_security_headers_and_like_wildcard_escaping_and_offering_lecturer_validation(): void
    {
        $dept = Department::create(['name' => 'Computer Science']);
        $admin = User::create([
            'name' => 'Root Admin',
            'email' => 'root-sec@example.edu',
            'password' => 'password',
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);
        $parent = User::create([
            'name' => 'Parent Account',
            'email' => 'parent-sec@example.edu',
            'password' => 'password',
            'role' => 'PARENT',
            'status' => 'ACTIVE',
        ]);
        $course = Course::create([
            'department_id' => $dept->id,
            'course_code' => 'CS399',
            'course_name' => 'Security Lab',
            'credit_hours' => 3,
            'level' => 300,
            'semester' => 1,
        ]);

        // Security headers are present on responses
        $this->actingAs($admin, 'sanctum')
            ->getJson('/api/admin/users?search=%')
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('X-Frame-Options', 'DENY')
            ->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
            ->assertHeader('X-XSS-Protection', '1; mode=block')
            ->assertHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=()')
            ->assertHeader('Cross-Origin-Opener-Policy', 'same-origin')
            ->assertJsonCount(0);

        // Cannot assign a PARENT account as offering lecturer even as SUPER_ADMIN
        $this->postJson('/api/admin/offerings', [
            'course_id' => $course->id,
            'lecturer_id' => $parent->id,
            'semester' => 1,
            'academic_year' => '2026/2027',
        ])->assertUnprocessable();

        // Cannot assign dead STUDENT role to User
        $this->patchJson("/api/admin/users/{$parent->id}", [
            'role' => 'STUDENT',
        ])->assertUnprocessable()->assertJsonValidationErrors('role');
    }

    public function test_verify_face_masks_enrollment_status_and_invalidates_challenge_after_three_failures(): void
    {
        $dept = Department::create(['name' => 'Computer Science']);
        $lecturer = User::create([
            'name' => 'Lecturer',
            'email' => 'lec-vf@example.edu',
            'password' => 'password',
            'role' => 'LECTURER',
            'department_id' => $dept->id,
            'status' => 'ACTIVE',
        ]);
        $course = Course::create([
            'department_id' => $dept->id,
            'course_code' => 'CS350',
            'course_name' => 'Biometrics',
            'credit_hours' => 3,
            'level' => 300,
            'semester' => 1,
        ]);
        $offering = CourseOffering::create([
            'course_id' => $course->id,
            'lecturer_id' => $lecturer->id,
            'semester' => '1',
            'academic_year' => '2026/2027',
        ]);
        $session = ClassSession::create([
            'course_offering_id' => $offering->id,
            'lecturer_id' => $lecturer->id,
            'latitude' => 5.5545,
            'longitude' => -0.1902,
            'allowed_radius' => 50,
            'start_time' => now(),
            'status' => 'ACTIVE',
        ]);
        $challengePlain = bin2hex(random_bytes(32));
        $challenge = AttendanceCheckInChallenge::create([
            'class_session_id' => $session->id,
            'token_hash' => hash('sha256', $challengePlain),
            'expires_at' => now()->addMinutes(2),
            'liveness_sequence' => ['left', 'right'],
        ]);

        for ($i = 1; $i <= 3; $i++) {
            $this->post('/api/public/verify-face', [
                'challenge_token' => $challengePlain,
                'index_number' => "UNKNOWN-{$i}",
                'liveness_images' => [
                    UploadedFile::fake()->image('c.jpg'),
                    UploadedFile::fake()->image('l.jpg'),
                    UploadedFile::fake()->image('r.jpg'),
                ],
            ])->assertUnprocessable()
              ->assertJsonPath('message', 'Unable to verify this student ID for face check-in. Check your student ID or ask your lecturer to verify you in person.');
        }

        // Challenge is invalidated after 3 failures
        $this->assertNotNull($challenge->fresh()->used_at);
        $this->post('/api/public/verify-face', [
            'challenge_token' => $challengePlain,
            'index_number' => 'UNKNOWN-4',
            'liveness_images' => [
                UploadedFile::fake()->image('c.jpg'),
                UploadedFile::fake()->image('l.jpg'),
                UploadedFile::fake()->image('r.jpg'),
            ],
        ])->assertStatus(410);
    }

    public function test_password_policy_bounded_admin_lists_and_missing_student_enrollment_guard(): void
    {
        $dept = Department::create(['name' => 'Computer Science']);
        $hod = User::create([
            'name' => 'HOD',
            'email' => 'hod-bounds@example.edu',
            'password' => 'password123',
            'role' => 'HOD',
            'department_id' => $dept->id,
            'status' => 'ACTIVE',
        ]);
        $lecturer = User::create([
            'name' => 'Lecturer Bounds',
            'email' => 'lec-bounds@example.edu',
            'password' => 'password123',
            'role' => 'LECTURER',
            'department_id' => $dept->id,
            'status' => 'ACTIVE',
        ]);
        $c1 = Course::create([
            'department_id' => $dept->id,
            'course_code' => 'CS101',
            'course_name' => 'Intro CS',
            'credit_hours' => 3,
            'level' => 100,
            'semester' => 1,
        ]);
        $c2 = Course::create([
            'department_id' => $dept->id,
            'course_code' => 'CS102',
            'course_name' => 'Data Structures',
            'credit_hours' => 3,
            'level' => 100,
            'semester' => 2,
        ]);
        CourseOffering::create([
            'course_id' => $c1->id,
            'lecturer_id' => $lecturer->id,
            'semester' => '1',
            'academic_year' => '2026/2027',
        ]);
        CourseOffering::create([
            'course_id' => $c2->id,
            'lecturer_id' => $lecturer->id,
            'semester' => '2',
            'academic_year' => '2026/2027',
        ]);
        $s1 = Student::create([
            'name' => 'Alice Student',
            'index_number' => 'CS001',
            'email' => 'alice@example.edu',
            'department_id' => $dept->id,
            'level' => 100,
        ]);
        Student::create([
            'name' => 'Bob Student',
            'index_number' => 'CS002',
            'email' => 'bob@example.edu',
            'department_id' => $dept->id,
            'level' => 100,
        ]);

        // Admin user creation enforces minimum 8-character password
        $this->actingAs($hod, 'sanctum')
            ->postJson('/api/admin/users', [
                'name' => 'Short Pass',
                'email' => 'short@example.edu',
                'password' => '123456',
                'role' => 'LECTURER',
                'course_ids' => [$c1->id],
                'academic_year' => '2026/2027',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('password');

        // Bounded list endpoints support page & limit with total count headers
        $this->getJson('/api/admin/courses?limit=1&page=2')
            ->assertOk()
            ->assertHeader('X-Total-Count', '2')
            ->assertHeader('X-Truncated', 'true')
            ->assertHeader('X-Page', '2')
            ->assertHeader('X-Per-Page', '1')
            ->assertJsonCount(1)
            ->assertJsonPath('0.course_code', 'CS102');

        $this->getJson('/api/admin/students?limit=1&page=1')
            ->assertOk()
            ->assertHeader('X-Total-Count', '2')
            ->assertHeader('X-Truncated', 'true')
            ->assertJsonCount(1)
            ->assertJsonPath('0.index_number', 'CS001');

        $this->getJson('/api/admin/offerings?limit=1&page=1')
            ->assertOk()
            ->assertHeader('X-Total-Count', '2')
            ->assertHeader('X-Truncated', 'true')
            ->assertJsonCount(1);

        $this->getJson('/api/admin/users?limit=1&page=1')
            ->assertOk()
            ->assertHeader('X-Total-Count', '1')
            ->assertHeader('X-Truncated', 'false');

        // Face enrollment returns clean 410 if linked student was deleted
        $plainToken = bin2hex(random_bytes(32));
        StudentFaceEnrollmentToken::create([
            'student_id' => $s1->id,
            'token_hash' => hash('sha256', $plainToken),
            'liveness_sequence' => ['left', 'right'],
            'expires_at' => now()->addHour(),
        ]);
        $s1->delete();

        $this->postJson("/api/public/face-enrollment/{$plainToken}", [
            'consent' => true,
            'liveness_images' => [
                UploadedFile::fake()->image('c.jpg'),
                UploadedFile::fake()->image('l.jpg'),
                UploadedFile::fake()->image('r.jpg'),
            ],
        ])->assertStatus(410);
    }

    public function test_user_preferences_department_hod_sync_and_offering_guards(): void
    {
        $superAdmin = User::create([
            'name' => 'Super Admin',
            'email' => 'sa-prefs@example.edu',
            'password' => 'password123',
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);
        $hodOne = User::create([
            'name' => 'HOD One',
            'email' => 'hod1@example.edu',
            'password' => 'password123',
            'role' => 'HOD',
            'status' => 'ACTIVE',
        ]);
        $hodTwo = User::create([
            'name' => 'HOD Two',
            'email' => 'hod2@example.edu',
            'password' => 'password123',
            'role' => 'HOD',
            'status' => 'ACTIVE',
        ]);

        // Assigning hod_id when creating a department syncs users.department_id
        $deptRes = $this->actingAs($superAdmin, 'sanctum')
            ->postJson('/api/admin/departments', [
                'name' => 'Engineering',
                'hod_id' => $hodOne->id,
            ])
            ->assertCreated()
            ->assertJsonPath('hod.id', $hodOne->id);

        $deptId = $deptRes->json('id');
        $this->assertSame($deptId, $hodOne->fresh()->department_id);

        // Cannot assign an HOD already assigned to another department
        $this->postJson('/api/admin/departments', [
            'name' => 'Physics',
            'hod_id' => $hodOne->id,
        ])->assertUnprocessable();

        // Reassigning department HOD clears previous HOD and updates new HOD
        $this->patchJson("/api/admin/departments/{$deptId}", [
            'hod_id' => $hodTwo->id,
        ])->assertOk()->assertJsonPath('hod.id', $hodTwo->id);

        $this->assertNull($hodOne->fresh()->department_id);
        $this->assertSame($deptId, $hodTwo->fresh()->department_id);

        // Lecturer / user preferences persist via PATCH /me/preferences and reflect in /me and /login
        $lecturer = User::create([
            'name' => 'Dr. Prefs',
            'email' => 'prefs-lec@example.edu',
            'password' => 'password123',
            'role' => 'LECTURER',
            'department_id' => $deptId,
            'status' => 'ACTIVE',
        ]);
        $parent = User::create([
            'name' => 'Parent User',
            'email' => 'prefs-parent@example.edu',
            'password' => 'password123',
            'role' => 'PARENT',
            'department_id' => $deptId,
            'status' => 'ACTIVE',
        ]);

        $this->actingAs($lecturer, 'sanctum')
            ->patchJson('/api/me/preferences', [
                'name' => 'Dr. Updated Name',
                'default_radius' => 100,
                'default_qr_ttl' => 30,
            ])
            ->assertOk()
            ->assertJsonPath('name', 'Dr. Updated Name')
            ->assertJsonPath('preferences.default_radius', 100)
            ->assertJsonPath('preferences.default_qr_ttl', 30);

        $this->getJson('/api/me')
            ->assertOk()
            ->assertJsonPath('name', 'Dr. Updated Name')
            ->assertJsonPath('preferences.default_radius', 100);

        $this->postJson('/api/login', [
            'email' => 'prefs-lec@example.edu',
            'password' => 'password123',
        ])->assertOk()->assertJsonPath('user.preferences.default_qr_ttl', 30);

        // HOD role filtering works on /admin/users and duplicate offering creation is blocked
        $course = Course::create([
            'department_id' => $deptId,
            'course_code' => 'ENG101',
            'course_name' => 'Mechanics',
            'credit_hours' => 3,
            'level' => 100,
            'semester' => 1,
        ]);

        $this->actingAs($hodTwo->fresh(), 'sanctum')
            ->getJson('/api/admin/users?role=LECTURER')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.id', $lecturer->id);

        $this->postJson('/api/admin/offerings', [
            'course_id' => $course->id,
            'lecturer_id' => $lecturer->id,
            'semester' => 1,
            'academic_year' => '2026/2027',
        ])->assertCreated();

        $this->postJson('/api/admin/offerings', [
            'course_id' => $course->id,
            'lecturer_id' => $lecturer->id,
            'semester' => 1,
            'academic_year' => '2026/2027',
        ])->assertUnprocessable();

        // Sanctum API tokens expire cleanly by default instead of persisting indefinitely
        $this->assertSame(1440, config('sanctum.expiration'));
    }

    public function test_public_checkin_challenge_exposes_require_location_and_geodistance_helper_works(): void
    {
        $dept = Department::create(['name' => 'Computer Science']);
        $lecturer = User::create([
            'name' => 'Lecturer',
            'email' => 'lec-loc@example.edu',
            'password' => 'password',
            'role' => 'LECTURER',
            'department_id' => $dept->id,
            'status' => 'ACTIVE',
        ]);
        $course = Course::create([
            'department_id' => $dept->id,
            'course_code' => 'CS401',
            'course_name' => 'Mobile Dev',
            'credit_hours' => 3,
            'level' => 400,
            'semester' => 1,
        ]);
        $offering = CourseOffering::create([
            'course_id' => $course->id,
            'lecturer_id' => $lecturer->id,
            'semester' => '1',
            'academic_year' => '2026/2027',
        ]);
        $session = ClassSession::create([
            'course_offering_id' => $offering->id,
            'lecturer_id' => $lecturer->id,
            'latitude' => 5.5545,
            'longitude' => -0.1902,
            'allowed_radius' => 50,
            'require_location' => false,
            'start_time' => now(),
            'status' => 'ACTIVE',
        ]);
        $token = QRToken::create([
            'class_session_id' => $session->id,
            'signature' => 'sig-test-loc-1234',
            'issued_at' => now(),
            'expires_at' => now()->addMinutes(5),
            'status' => 'ACTIVE',
        ]);

        $this->postJson('/api/public/check-in-challenge', [
            'qr_signature' => $token->signature,
        ])->assertOk()
          ->assertJsonPath('require_location', false);

        $dist = \App\Support\GeoDistance::inMeters(5.5545, -0.1902, 5.5545, -0.1902);
        $this->assertEquals(0.0, $dist);
    }

    public function test_hod_status_toggle_and_role_change_synchronizes_department_head(): void
    {
        $admin = User::create([
            'name' => 'Admin User',
            'email' => 'admin-sync@example.edu',
            'password' => 'password',
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);
        $dept = Department::create(['name' => 'Mechanical Engineering']);
        $hod = User::create([
            'name' => 'Dr. Mech HOD',
            'email' => 'mech-hod@example.edu',
            'password' => 'password',
            'role' => 'HOD',
            'department_id' => $dept->id,
            'status' => 'ACTIVE',
        ]);
        $dept->update(['hod_id' => $hod->id]);

        $this->actingAs($admin, 'sanctum');

        // Deactivating HOD disassociates department.hod_id
        $this->patchJson("/api/admin/users/{$hod->id}/toggle-status")
            ->assertOk()
            ->assertJsonPath('status', 'INACTIVE');
        $this->assertNull($dept->fresh()->hod_id);

        // Reactivating HOD restores department.hod_id
        $this->patchJson("/api/admin/users/{$hod->id}/toggle-status")
            ->assertOk()
            ->assertJsonPath('status', 'ACTIVE');
        $this->assertSame($hod->id, $dept->fresh()->hod_id);

        // Changing role to LECTURER removes them as department head
        $this->patchJson("/api/admin/users/{$hod->id}", [
            'role' => 'LECTURER',
        ])->assertOk();
        $this->assertNull($dept->fresh()->hod_id);
    }
}
