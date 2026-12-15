<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('students', function (Blueprint $table) {
            $table->string('attendance_device_hash', 64)->nullable()->unique();
        });

        Schema::create('attendance_appeal_verifications', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('class_session_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('student_id')->constrained('students')->cascadeOnDelete();
            $table->foreignUuid('check_in_challenge_id')->constrained('attendance_check_in_challenges')->cascadeOnDelete();
            $table->string('token_hash', 64)->unique();
            $table->string('reason', 1000);
            $table->timestamp('expires_at');
            $table->timestamp('used_at')->nullable();
            $table->timestamps();
            $table->index(
                ['student_id', 'used_at', 'expires_at'],
                'appeal_verifications_student_used_expires_idx'
            );
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('attendance_appeal_verifications');

        Schema::table('students', function (Blueprint $table) {
            $table->dropUnique(['attendance_device_hash']);
            $table->dropColumn('attendance_device_hash');
        });
    }
};
