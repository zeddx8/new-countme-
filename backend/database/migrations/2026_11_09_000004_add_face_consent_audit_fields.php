<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('students', function (Blueprint $table) {
            $table->timestamp('face_consent_at')->nullable();
            $table->string('face_consent_version', 32)->nullable();
        });

        DB::table('students')
            ->whereNotNull('face_enrolled_at')
            ->update([
                'face_consent_at' => DB::raw('face_enrolled_at'),
                'face_consent_version' => 'legacy-explicit-v1',
            ]);
    }

    public function down(): void
    {
        Schema::table('students', function (Blueprint $table) {
            $table->dropColumn(['face_consent_at', 'face_consent_version']);
        });
    }
};
