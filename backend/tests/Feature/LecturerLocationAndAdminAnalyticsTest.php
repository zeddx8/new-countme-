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
use App\Models\Student;
use App\Models\StudentResult;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Tests\TestCase;

class LecturerLocationAndAdminAnalyticsTest extends TestCase
{
    use RefreshDatabase;

    public function test_lecturer_security_and_geofencing_preferences_govern_new_sessions(): void
    {
        $dept = Department::create(['name' => 'Computer Science']);
        $lecturer = User::create([
            'name' => 'Dr. Geo',
            'email' => 'geo-lec@example.edu',
            'password' => 'Password123!',
            'role' => 'LECTURER',
            'department_id' => $dept->id,
            'status' => 'ACTIVE',
        ]);
        $course = Course::create([
            'department_id' => $dept->id,
            'course_code' => 'CS401',
            'course_name' => 'Distributed Systems',
            'credit_hours' => 3,
            'level' => 400,
            'semester' => 1,
        ]);
        $offering = CourseOffering::create([
            'course_id' => $course->id,
            'lecturer_id' => $lecturer->id,
            'semester' => 1,
            'academic_year' => '2026/2027',
        ]);
        $student = Student::create([
            'name' => 'Ama Test',
            'index_number' => 'CS401001',
            'email' => 'ama@example.edu',
            'level' => 400,
            'department_id' => $dept->id,
            'face_image_ciphertext' => Crypt::encryptString('ref'),
            'face_enrolled_at' => now(),
        ]);
        Enrollment::create([
            'student_id' => $student->id,
            'course_offering_id' => $offering->id,
            'status' => 'ACTIVE',
        ]);

        // Lecturer disables require_location and sets custom radius/QR TTL
        $this->actingAs($lecturer, 'sanctum')
            ->patchJson('/api/me/preferences', [
                'name' => 'Dr. Geo',
                'default_radius' => 120,
                'default_qr_ttl' => 25,
                'require_location' => false,
            ])
            ->assertOk()
            ->assertJsonPath('preferences.require_location', false)
            ->assertJsonPath('preferences.default_radius', 120)
            ->assertJsonPath('preferences.default_qr_ttl', 25);

        $startRes = $this->actingAs($lecturer, 'sanctum')
            ->postJson('/api/sessions/start', [
                'course_offering_id' => $offering->id,
            ])
            ->assertCreated()
            ->assertJsonPath('session.allowed_radius', 120)
            ->assertJsonPath('session.require_location', false);

        $sessionId = $startRes->json('session.id');

        $challengePlain = bin2hex(random_bytes(32));
        $challenge = AttendanceCheckInChallenge::create([
            'class_session_id' => $sessionId,
            'token_hash' => hash('sha256', $challengePlain),
            'expires_at' => now()->addMinutes(2),
            'liveness_sequence' => ['left', 'right'],
        ]);
        $facePlain = bin2hex(random_bytes(32));
        AttendanceFaceVerification::create([
            'class_session_id' => $sessionId,
            'student_id' => $student->id,
            'check_in_challenge_id' => $challenge->id,
            'token_hash' => hash('sha256', $facePlain),
            'expires_at' => now()->addMinutes(2),
        ]);

        // Public check-in succeeds without GPS coordinates for this session
        $this->postJson('/api/public/check-in', [
            'challenge_token' => $challengePlain,
            'index_number' => $student->index_number,
            'face_verification_token' => $facePlain,
            'device_identifier' => 'f2efc0da-dce8-4a2d-b630-0707b574174e',
        ])->assertCreated()->assertJsonPath('status', 'success');

        // A session started with require_location = true still rejects missing GPS
        $strictSessionRes = $this->actingAs($lecturer, 'sanctum')
            ->postJson('/api/sessions/start', [
                'course_offering_id' => $offering->id,
                'require_location' => true,
            ])
            ->assertCreated()
            ->assertJsonPath('session.require_location', true);

        $strictChallengePlain = bin2hex(random_bytes(32));
        $strictChallenge = AttendanceCheckInChallenge::create([
            'class_session_id' => $strictSessionRes->json('session.id'),
            'token_hash' => hash('sha256', $strictChallengePlain),
            'expires_at' => now()->addMinutes(2),
            'liveness_sequence' => ['left', 'right'],
        ]);
        $strictFacePlain = bin2hex(random_bytes(32));
        AttendanceFaceVerification::create([
            'class_session_id' => $strictSessionRes->json('session.id'),
            'student_id' => $student->id,
            'check_in_challenge_id' => $strictChallenge->id,
            'token_hash' => hash('sha256', $strictFacePlain),
            'expires_at' => now()->addMinutes(2),
        ]);

        $this->postJson('/api/public/check-in', [
            'challenge_token' => $strictChallengePlain,
            'index_number' => $student->index_number,
            'face_verification_token' => $strictFacePlain,
            'device_identifier' => 'f2efc0da-dce8-4a2d-b630-0707b574174e',
        ])->assertUnprocessable()->assertJsonValidationErrors(['latitude', 'longitude', 'accuracy']);
    }

    public function test_super_admin_and_hod_can_view_scoped_attendance_results_correlation_analytics(): void
    {
        $csDept = Department::create(['name' => 'Computer Science']);
        $mathDept = Department::create(['name' => 'Mathematics']);

        $superAdmin = User::create([
            'name' => 'Super Admin',
            'email' => 'sa-analytics@example.edu',
            'password' => 'Password123!',
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);
        $csHod = User::create([
            'name' => 'CS HOD',
            'email' => 'hod-cs@example.edu',
            'password' => 'Password123!',
            'role' => 'HOD',
            'department_id' => $csDept->id,
            'status' => 'ACTIVE',
        ]);
        $csLecturer = User::create([
            'name' => 'CS Lecturer',
            'email' => 'lec-cs@example.edu',
            'password' => 'Password123!',
            'role' => 'LECTURER',
            'department_id' => $csDept->id,
            'status' => 'ACTIVE',
        ]);
        $mathLecturer = User::create([
            'name' => 'Math Lecturer',
            'email' => 'lec-math@example.edu',
            'password' => 'Password123!',
            'role' => 'LECTURER',
            'department_id' => $mathDept->id,
            'status' => 'ACTIVE',
        ]);

        $csCourse = Course::create([
            'department_id' => $csDept->id,
            'course_code' => 'CS101',
            'course_name' => 'Intro to CS',
            'credit_hours' => 3,
            'level' => 100,
            'semester' => 1,
        ]);
        $mathCourse = Course::create([
            'department_id' => $mathDept->id,
            'course_code' => 'MATH101',
            'course_name' => 'Calculus',
            'credit_hours' => 3,
            'level' => 100,
            'semester' => 1,
        ]);

        $csOffering = CourseOffering::create([
            'course_id' => $csCourse->id,
            'lecturer_id' => $csLecturer->id,
            'semester' => 1,
            'academic_year' => '2026/2027',
        ]);
        $mathOffering = CourseOffering::create([
            'course_id' => $mathCourse->id,
            'lecturer_id' => $mathLecturer->id,
            'semester' => 1,
            'academic_year' => '2026/2027',
        ]);

        $s1 = ClassSession::create([
            'course_offering_id' => $csOffering->id,
            'lecturer_id' => $csLecturer->id,
            'start_time' => now()->subDays(2),
            'status' => 'ENDED',
        ]);
        $s2 = ClassSession::create([
            'course_offering_id' => $csOffering->id,
            'lecturer_id' => $csLecturer->id,
            'start_time' => now()->subDay(),
            'status' => 'ENDED',
        ]);

        $students = [];
        foreach ([['CS01', 90, 2], ['CS02', 70, 1], ['CS03', 45, 0]] as [$idx, $score, $attended]) {
            $stu = Student::create([
                'name' => "Student {$idx}",
                'index_number' => $idx,
                'email' => strtolower($idx) . '@example.edu',
                'level' => 100,
                'department_id' => $csDept->id,
            ]);
            $students[] = $stu;

            foreach ([$s1, $s2] as $i => $sess) {
                if ($i < $attended) {
                    AttendanceRecord::create([
                        'class_session_id' => $sess->id,
                        'student_id' => $stu->id,
                        'method' => 'VERIFIED',
                        'status' => 'PRESENT',
                    ]);
                }
            }

            StudentResult::create([
                'course_offering_id' => $csOffering->id,
                'uploaded_by' => $csLecturer->id,
                'student_id' => $idx,
                'student_name' => $stu->name,
                'score' => $score,
                'grade' => StudentResult::computeGrade($score),
                'attendance_rate' => $attended * 50,
                'upload_batch' => 'batch-cs',
            ]);
        }

        // Math offering also has results
        StudentResult::create([
            'course_offering_id' => $mathOffering->id,
            'uploaded_by' => $mathLecturer->id,
            'student_id' => 'M01',
            'student_name' => 'Math Student',
            'score' => 82,
            'grade' => 'A',
            'attendance_rate' => 100,
            'upload_batch' => 'batch-math',
        ]);

        // Lecturer cannot access admin correlation summary
        $this->actingAs($csLecturer, 'sanctum')
            ->getJson('/api/admin/analytics/correlation')
            ->assertForbidden();

        // Super Admin sees both CS101 and MATH101 + positive overall correlation
        $saRes = $this->actingAs($superAdmin, 'sanctum')
            ->getJson('/api/admin/analytics/correlation')
            ->assertOk()
            ->assertJsonPath('overall.offerings_with_results', 2)
            ->assertJsonPath('overall.total_student_records', 4)
            ->assertJsonCount(2, 'offerings');

        $this->assertGreaterThan(0.9, $saRes->json('offerings.0.r'));

        // HOD sees only their department's offering (CS101)
        $this->actingAs($csHod, 'sanctum')
            ->getJson('/api/admin/analytics/correlation')
            ->assertOk()
            ->assertJsonPath('overall.offerings_with_results', 1)
            ->assertJsonPath('overall.total_student_records', 3)
            ->assertJsonPath('offerings.0.course_code', 'CS101');
    }
}
