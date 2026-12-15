<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (Schema::hasTable('attendance_records')) {
            Schema::table('attendance_records', function (Blueprint $table) {
                $table->index('student_id', 'idx_attendance_records_student_id');
                $table->index(['status', 'created_at'], 'idx_attendance_records_status_created');
            });
        }

        if (Schema::hasTable('class_sessions')) {
            Schema::table('class_sessions', function (Blueprint $table) {
                $table->index(['course_offering_id', 'status', 'start_time'], 'idx_sessions_offering_status_time');
                $table->index(['lecturer_id', 'start_time'], 'idx_sessions_lecturer_time');
            });
        }

        if (Schema::hasTable('attendance_attempts')) {
            Schema::table('attendance_attempts', function (Blueprint $table) {
                $table->index('student_id', 'idx_attendance_attempts_student_id');
                $table->index(['class_session_id', 'created_at'], 'idx_attempts_session_created');
            });
        }

        if (Schema::hasTable('courses')) {
            Schema::table('courses', function (Blueprint $table) {
                $table->index(['department_id', 'level'], 'idx_courses_dept_level');
            });
        }

        if (Schema::hasTable('student_guardians')) {
            Schema::table('student_guardians', function (Blueprint $table) {
                $table->index(['email', 'phone'], 'idx_guardians_email_phone');
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('student_guardians')) {
            Schema::table('student_guardians', function (Blueprint $table) {
                $table->dropIndex('idx_guardians_email_phone');
            });
        }

        if (Schema::hasTable('courses')) {
            Schema::table('courses', function (Blueprint $table) {
                $table->dropIndex('idx_courses_dept_level');
            });
        }

        if (Schema::hasTable('attendance_attempts')) {
            Schema::table('attendance_attempts', function (Blueprint $table) {
                $table->dropIndex('idx_attendance_attempts_student_id');
                $table->dropIndex('idx_attempts_session_created');
            });
        }

        if (Schema::hasTable('class_sessions')) {
            Schema::table('class_sessions', function (Blueprint $table) {
                $table->dropIndex('idx_sessions_offering_status_time');
                $table->dropIndex('idx_sessions_lecturer_time');
            });
        }

        if (Schema::hasTable('attendance_records')) {
            Schema::table('attendance_records', function (Blueprint $table) {
                $table->dropIndex('idx_attendance_records_student_id');
                $table->dropIndex('idx_attendance_records_status_created');
            });
        }
    }
};
