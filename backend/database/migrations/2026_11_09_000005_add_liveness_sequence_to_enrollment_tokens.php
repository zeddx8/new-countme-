<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('student_face_enrollment_tokens', function (Blueprint $table) {
            $table->json('liveness_sequence')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('student_face_enrollment_tokens', function (Blueprint $table) {
            $table->dropColumn('liveness_sequence');
        });
    }
};
