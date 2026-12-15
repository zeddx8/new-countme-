<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('students') && Schema::hasColumn('students', 'attendance_device_hash')) {
            Schema::table('students', function (Blueprint $table) {
                $table->dropUnique(['attendance_device_hash']);
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('students') && Schema::hasColumn('students', 'attendance_device_hash')) {
            Schema::table('students', function (Blueprint $table) {
                $table->unique('attendance_device_hash');
            });
        }
    }
};
