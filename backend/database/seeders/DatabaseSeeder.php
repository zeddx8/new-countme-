<?php

namespace Database\Seeders;

use App\Models\Course;
use App\Models\CourseOffering;
use App\Models\Department;
use App\Models\Enrollment;
use App\Models\Student;
use App\Models\StudentGuardian;
use App\Models\User;
use App\Support\PhoneNumber;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the application's database with default system logins and academic structure.
     */
    public function run(): void
    {
        // 1. Department: Computer Science
        $department = Department::updateOrCreate(
            ['name' => 'Computer Science'],
            ['id' => (string) Str::uuid()]
        );

        // 2. Super Administrator
        $superAdmin = User::updateOrCreate(
            ['email' => 'admin@countme.edu'],
            [
                'name' => 'System Administrator',
                'password' => Hash::make('password123'),
                'role' => 'SUPER_ADMIN',
                'status' => 'ACTIVE',
            ]
        );

        // 3. Head of Department (HOD)
        $hod = User::updateOrCreate(
            ['email' => 'hod@countme.edu'],
            [
                'name' => 'Dr. Head of Department',
                'password' => Hash::make('password123'),
                'role' => 'HOD',
                'department_id' => $department->id,
                'status' => 'ACTIVE',
            ]
        );
        $department->update(['hod_id' => $hod->id]);

        // 4. Course Lecturer
        $lecturer = User::updateOrCreate(
            ['email' => 'lecturer@countme.edu'],
            [
                'name' => 'Dr. Alan Smith',
                'password' => Hash::make('password123'),
                'role' => 'LECTURER',
                'department_id' => $department->id,
                'status' => 'ACTIVE',
            ]
        );

        // 5. Parent / Guardian
        $parent = User::updateOrCreate(
            ['email' => 'parent@countme.edu'],
            [
                'name' => 'Parent Guardian',
                'password' => Hash::make('password123'),
                'role' => 'PARENT',
                'status' => 'ACTIVE',
            ]
        );

        // 6. Course: CS101 Introduction to Programming
        $course = Course::updateOrCreate(
            ['course_code' => 'CS101'],
            [
                'department_id' => $department->id,
                'course_name' => 'Introduction to Programming',
                'credit_hours' => 3,
                'level' => 100,
                'semester' => 1,
            ]
        );

        // 7. Course Offering assigned to Lecturer
        $offering = CourseOffering::updateOrCreate(
            [
                'course_id' => $course->id,
                'academic_year' => '2026/2027',
                'semester' => '1',
            ],
            [
                'lecturer_id' => $lecturer->id,
            ]
        );

        // 8. Demo Student
        $student = Student::updateOrCreate(
            ['index_number' => 'CS2026001'],
            [
                'name' => 'Demo Student',
                'email' => 'student@countme.edu',
                'department_id' => $department->id,
                'level' => 100,
            ]
        );

        // Student portal login is linked to this account by the matching email.
        User::updateOrCreate(
            ['email' => $student->email],
            [
                'name' => $student->name,
                'password' => Hash::make('password123'),
                'role' => 'STUDENT',
                'status' => 'ACTIVE',
                'department_id' => $department->id,
            ]
        );

        // 9. Active Student Enrollment in Course Offering
        Enrollment::updateOrCreate(
            [
                'student_id' => $student->id,
                'course_offering_id' => $offering->id,
            ],
            [
                'status' => 'ACTIVE',
            ]
        );

        // 10. Student Guardian Record linked to Parent
        StudentGuardian::updateOrCreate(
            [
                'student_id' => $student->id,
                'email' => 'parent@countme.edu',
            ],
            [
                'parent_user_id' => $parent->id,
                'name' => 'Parent Guardian',
                'phone' => PhoneNumber::normalize('0240000001'),
                'relationship' => 'Parent',
                'verified_at' => now(),
                'sms_notifications_enabled' => true,
                'email_notifications_enabled' => true,
            ]
        );
    }
}
