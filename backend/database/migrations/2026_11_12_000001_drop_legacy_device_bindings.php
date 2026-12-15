<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('attendance_attempts') && Schema::hasColumn('attendance_attempts', 'device_id')) {
            Schema::table('attendance_attempts', function (Blueprint $table) {
                $table->dropConstrainedForeignId('device_id');
            });
        }

        Schema::dropIfExists('device_bindings');
    }

    public function down(): void
    {
        if (!Schema::hasTable('device_bindings')) {
            Schema::create('device_bindings', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
                $table->string('device_identifier')->unique();
                $table->timestamp('registered_at')->useCurrent();
                $table->enum('status', ['ACTIVE', 'FLAGGED', 'INACTIVE'])->default('ACTIVE');
                $table->timestamps();
            });
        }

        if (Schema::hasTable('attendance_attempts') && !Schema::hasColumn('attendance_attempts', 'device_id')) {
            Schema::table('attendance_attempts', function (Blueprint $table) {
                $table->foreignUuid('device_id')->nullable()->constrained('device_bindings')->nullOnDelete();
            });
        }
    }
};
