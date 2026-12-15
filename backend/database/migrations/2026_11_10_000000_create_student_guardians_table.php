<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('student_guardians', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('student_id')->constrained()->cascadeOnDelete();
            $table->foreignUuid('parent_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('name');
            $table->string('email');
            $table->string('phone', 24);
            $table->string('relationship', 50);
            $table->timestamp('verified_at')->nullable();
            $table->boolean('sms_notifications_enabled')->default(false);
            $table->timestamps();

            $table->unique(['student_id', 'email', 'phone']);
            $table->index(['parent_user_id', 'verified_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('student_guardians');
    }
};
