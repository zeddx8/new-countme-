<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('attendance_attempts', function (Blueprint $table) {
            $table->index(['result', 'created_at'], 'idx_attempts_result_created');
        });
        Schema::table('attendance_records', function (Blueprint $table) {
            $table->index(['device_identifier', 'student_id'], 'idx_records_device_student');
        });
    }

    public function down(): void
    {
        Schema::table('attendance_records', function (Blueprint $table) {
            $table->dropIndex('idx_records_device_student');
        });
        Schema::table('attendance_attempts', function (Blueprint $table) {
            $table->dropIndex('idx_attempts_result_created');
        });
    }
};
