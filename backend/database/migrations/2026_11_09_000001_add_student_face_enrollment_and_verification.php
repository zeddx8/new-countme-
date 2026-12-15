<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('students', function (Blueprint $table) {
            $table->string('email')->nullable()->unique();
            $table->longText('face_image_ciphertext')->nullable();
            $table->timestamp('face_enrolled_at')->nullable();
        });

        Schema::create('student_face_enrollment_tokens', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('student_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('token_hash', 64)->unique();
            $table->timestamp('expires_at');
            $table->timestamp('used_at')->nullable();
            $table->timestamps();
            $table->index(['student_id', 'used_at']);
        });

        Schema::create('attendance_check_in_challenges', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('class_session_id')->constrained()->cascadeOnDelete();
            $table->string('token_hash', 64)->unique();
            $table->timestamp('expires_at');
            $table->timestamp('used_at')->nullable();
            $table->timestamps();
            $table->index(['class_session_id', 'expires_at']);
        });

        Schema::create('attendance_face_verifications', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('class_session_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('student_id')->constrained('students')->cascadeOnDelete();
            $table->foreignUuid('check_in_challenge_id')->constrained('attendance_check_in_challenges')->cascadeOnDelete();
            $table->string('token_hash', 64)->unique();
            $table->timestamp('expires_at');
            $table->timestamp('used_at')->nullable();
            $table->timestamps();
            $table->index(
                ['class_session_id', 'student_id', 'used_at'],
                'face_verifications_session_student_used_idx'
            );
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('attendance_face_verifications');
        Schema::dropIfExists('attendance_check_in_challenges');
        Schema::dropIfExists('student_face_enrollment_tokens');

        Schema::table('students', function (Blueprint $table) {
            $table->dropUnique(['email']);
            $table->dropColumn(['email', 'face_image_ciphertext', 'face_enrolled_at']);
        });
    }
};
