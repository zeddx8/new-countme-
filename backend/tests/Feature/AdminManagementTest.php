<?php

namespace Tests\Feature;

use App\Models\Department;
use App\Models\Course;
use App\Models\CourseOffering;
use App\Models\Enrollment;
use App\Models\Student;
use App\Models\StudentFaceEnrollmentToken;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Symfony\Component\Mailer\Exception\TransportException;
use Tests\TestCase;

class AdminManagementTest extends TestCase
{
    use RefreshDatabase;

    public function test_department_list_includes_hod_assigned_to_the_department(): void
    {
        $admin = User::create([
            'name' => 'Super Admin',
            'email' => 'admin@example.com',
            'password' => 'password',
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);
        $department = Department::create(['name' => 'Computer Science']);
        $hod = User::create([
            'name' => 'Department Head',
            'email' => 'hod@example.com',
            'password' => 'password',
            'role' => 'HOD',
            'status' => 'ACTIVE',
            'department_id' => $department->id,
        ]);

        $this->actingAs($admin, 'sanctum')
            ->getJson('/api/admin/departments')
            ->assertOk()
            ->assertJsonPath('0.hod.id', $hod->id)
            ->assertJsonPath('0.hod.name', 'Department Head');
    }

    public function test_super_admin_role_cannot_be_assigned_to_another_user(): void
    {
        $admin = User::create([
            'name' => 'Super Admin',
            'email' => 'admin@example.com',
            'password' => 'password',
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);
        $user = User::create([
            'name' => 'Lecturer',
            'email' => 'lecturer@example.com',
            'password' => 'password',
            'role' => 'LECTURER',
            'status' => 'ACTIVE',
        ]);

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/admin/users', [
                'name' => 'Another Admin',
                'email' => 'another-admin@example.com',
                'password' => 'password',
                'role' => 'SUPER_ADMIN',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('role');

        $this->patchJson("/api/admin/users/{$user->id}", ['role' => 'SUPER_ADMIN'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('role');
    }

    public function test_super_admin_can_list_and_assign_lecturer_role(): void
    {
        $admin = User::create([
            'name' => 'Super Admin',
            'email' => 'admin@example.com',
            'password' => 'password',
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);
        $department = Department::create(['name' => 'Computer Science']);
        $user = User::create([
            'name' => 'Department Head',
            'email' => 'hod@example.com',
            'password' => 'password',
            'role' => 'HOD',
            'status' => 'ACTIVE',
            'department_id' => $department->id,
        ]);

        $this->actingAs($admin, 'sanctum')
            ->getJson('/api/admin/users?role=LECTURER')
            ->assertOk()
            ->assertJsonCount(0);

        $this->patchJson("/api/admin/users/{$user->id}", ['role' => 'LECTURER'])
            ->assertOk()
            ->assertJsonPath('role', 'LECTURER');

        $this->getJson('/api/admin/users?role=LECTURER')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.id', $user->id);
    }

    public function test_hod_can_assign_multiple_courses_at_different_levels_when_creating_a_lecturer(): void
    {
        $department = Department::create(['name' => 'Computer Science']);
        $hod = User::create([
            'name' => 'Department Head',
            'email' => 'hod@example.com',
            'password' => 'password',
            'role' => 'HOD',
            'status' => 'ACTIVE',
            'department_id' => $department->id,
        ]);
        $firstCourse = Course::create([
            'department_id' => $department->id,
            'course_code' => 'CS101',
            'course_name' => 'Programming',
            'credit_hours' => 3,
            'level' => 100,
            'semester' => 1,
        ]);
        $secondCourse = Course::create([
            'department_id' => $department->id,
            'course_code' => 'CS301',
            'course_name' => 'Algorithms',
            'credit_hours' => 3,
            'level' => 300,
            'semester' => 2,
        ]);

        $response = $this->actingAs($hod, 'sanctum')
            ->postJson('/api/admin/users', [
                'name' => 'New Lecturer',
                'email' => 'lecturer@example.com',
                'password' => 'password',
                'role' => 'LECTURER',
                'course_ids' => [$firstCourse->id, $secondCourse->id],
                'academic_year' => '2026/2027',
            ])
            ->assertCreated();

        $lecturerId = $response->json('id');
        $this->assertSame($department->id, $response->json('department_id'));
        $this->assertDatabaseHas('course_offerings', [
            'course_id' => $firstCourse->id,
            'lecturer_id' => $lecturerId,
            'semester' => '1',
            'academic_year' => '2026/2027',
        ]);
        $this->assertDatabaseHas('course_offerings', [
            'course_id' => $secondCourse->id,
            'lecturer_id' => $lecturerId,
            'semester' => '2',
            'academic_year' => '2026/2027',
        ]);
        $this->assertSame(2, CourseOffering::where('lecturer_id', $lecturerId)->count());
    }

    public function test_hod_cannot_assign_a_course_from_another_department(): void
    {
        $department = Department::create(['name' => 'Computer Science']);
        $otherDepartment = Department::create(['name' => 'Mathematics']);
        $hod = User::create([
            'name' => 'Department Head',
            'email' => 'hod@example.com',
            'password' => 'password',
            'role' => 'HOD',
            'status' => 'ACTIVE',
            'department_id' => $department->id,
        ]);
        $course = Course::create([
            'department_id' => $otherDepartment->id,
            'course_code' => 'MATH101',
            'course_name' => 'Calculus',
            'credit_hours' => 3,
            'level' => 100,
            'semester' => 1,
        ]);

        $this->actingAs($hod, 'sanctum')
            ->postJson('/api/admin/users', [
                'name' => 'New Lecturer',
                'email' => 'lecturer@example.com',
                'password' => 'password',
                'role' => 'LECTURER',
                'course_ids' => [$course->id],
                'academic_year' => '2026/2027',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('course_ids');

        $this->assertDatabaseMissing('users', ['email' => 'lecturer@example.com']);
    }

    public function test_hod_can_add_a_student_directly_and_enroll_them_in_department_offerings_at_their_level(): void
    {
        Mail::fake();
        $department = Department::create(['name' => 'Computer Science']);
        $otherDepartment = Department::create(['name' => 'Mathematics']);
        $hod = User::create([
            'name' => 'Department Head',
            'email' => 'hod@example.com',
            'password' => 'password',
            'role' => 'HOD',
            'status' => 'ACTIVE',
            'department_id' => $department->id,
        ]);
        $course = Course::create([
            'department_id' => $department->id,
            'course_code' => 'CS101',
            'course_name' => 'Programming',
            'credit_hours' => 3,
            'level' => 100,
            'semester' => 1,
        ]);
        $otherLevelCourse = Course::create([
            'department_id' => $department->id,
            'course_code' => 'CS201',
            'course_name' => 'Data Structures',
            'credit_hours' => 3,
            'level' => 200,
            'semester' => 1,
        ]);
        $otherDepartmentCourse = Course::create([
            'department_id' => $otherDepartment->id,
            'course_code' => 'MATH101',
            'course_name' => 'Calculus',
            'credit_hours' => 3,
            'level' => 100,
            'semester' => 1,
        ]);
        $offering = CourseOffering::create([
            'course_id' => $course->id,
            'lecturer_id' => $hod->id,
            'semester' => '1',
            'academic_year' => '2026/2027',
        ]);
        CourseOffering::create([
            'course_id' => $otherLevelCourse->id,
            'lecturer_id' => $hod->id,
            'semester' => '1',
            'academic_year' => '2026/2027',
        ]);
        CourseOffering::create([
            'course_id' => $otherDepartmentCourse->id,
            'lecturer_id' => $hod->id,
            'semester' => '1',
            'academic_year' => '2026/2027',
        ]);

        $response = $this->actingAs($hod, 'sanctum')
            ->postJson('/api/admin/students', [
                'name' => '  Example Student  ',
                'index_number' => ' CS-1001 ',
                'email' => 'STUDENT@EXAMPLE.COM',
                'level' => 100,
            ])
            ->assertCreated()
            ->assertJsonPath('student.name', 'Example Student')
            ->assertJsonPath('student.email', 'student@example.com')
            ->assertJsonPath('enrollments_created', 1)
            ->assertJsonPath('enrollment_invitation_sent', true);

        $student = Student::where('index_number', 'CS-1001')->firstOrFail();
        $this->assertSame($department->id, $student->department_id);
        $this->assertDatabaseHas('enrollments', [
            'student_id' => $student->id,
            'course_offering_id' => $offering->id,
            'status' => 'ACTIVE',
        ]);
        $this->assertSame(1, Enrollment::where('student_id', $student->id)->count());
        $this->assertDatabaseHas('student_face_enrollment_tokens', ['student_id' => $student->id]);
    }

    public function test_direct_student_creation_rejects_duplicate_index_number_and_invalid_level(): void
    {
        $department = Department::create(['name' => 'Computer Science']);
        $hod = User::create([
            'name' => 'Department Head',
            'email' => 'hod@example.com',
            'password' => 'password',
            'role' => 'HOD',
            'status' => 'ACTIVE',
            'department_id' => $department->id,
        ]);
        Student::create([
            'name' => 'Existing Student',
            'index_number' => 'CS-1001',
            'email' => 'existing@example.com',
            'department_id' => $department->id,
            'level' => 100,
        ]);

        $this->actingAs($hod, 'sanctum')
            ->postJson('/api/admin/students', [
                'name' => 'New Student',
                'index_number' => 'CS-1001',
                'email' => 'new@example.com',
                'level' => 150,
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['index_number', 'level']);
    }

    public function test_failed_resend_keeps_the_previous_face_enrollment_link_valid(): void
    {
        $department = Department::create(['name' => 'Computer Science']);
        $hod = User::create([
            'name' => 'Department Head',
            'email' => 'hod@example.com',
            'password' => 'password',
            'role' => 'HOD',
            'status' => 'ACTIVE',
            'department_id' => $department->id,
        ]);
        $student = Student::create([
            'name' => 'Example Student',
            'index_number' => 'CS-1001',
            'email' => 'student@example.com',
            'department_id' => $department->id,
            'level' => 100,
        ]);
        $previousInvitation = StudentFaceEnrollmentToken::create([
            'student_id' => $student->id,
            'created_by' => $hod->id,
            'token_hash' => hash('sha256', 'previous-link-token'),
            'expires_at' => now()->addHours(12),
            'liveness_sequence' => ['left', 'right'],
        ]);
        Mail::shouldReceive('raw')
            ->once()
            ->andThrow(new TransportException('Mail transport unavailable.'));

        $this->actingAs($hod, 'sanctum')
            ->postJson("/api/admin/students/{$student->id}/face-enrollment-invite")
            ->assertStatus(503);

        $this->assertNull($previousInvitation->fresh()->used_at);
        $this->assertDatabaseCount('student_face_enrollment_tokens', 2);
        $this->assertSame(
            1,
            StudentFaceEnrollmentToken::where('student_id', $student->id)->whereNull('used_at')->count(),
        );
    }
}
