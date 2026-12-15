<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('student_guardians') && !Schema::hasColumn('student_guardians', 'email_notifications_enabled')) {
            Schema::table('student_guardians', function (Blueprint $table) {
                $table->boolean('email_notifications_enabled')->default(true)->after('sms_notifications_enabled');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('student_guardians') && Schema::hasColumn('student_guardians', 'email_notifications_enabled')) {
            Schema::table('student_guardians', function (Blueprint $table) {
                $table->dropColumn('email_notifications_enabled');
            });
        }
    }
};
