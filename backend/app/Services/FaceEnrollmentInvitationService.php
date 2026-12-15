<?php

namespace App\Services;

use App\Models\Student;
use App\Models\StudentFaceEnrollmentToken;
use App\Models\User;
use Illuminate\Support\Facades\Mail;

class FaceEnrollmentInvitationService
{
    /**
     * Issue a single-use face enrollment token and email the link to the student.
     */
    public function send(Student $student, User $sender): void
    {
        $token = bin2hex(random_bytes(32));

        $invitation = StudentFaceEnrollmentToken::create([
            'student_id'        => $student->id,
            'created_by'        => $sender->id,
            'token_hash'        => hash('sha256', $token),
            'expires_at'        => now()->addHours(24),
            'liveness_sequence' => random_int(0, 1) === 0 ? ['left', 'right'] : ['right', 'left'],
        ]);

        $url = rtrim((string) config('services.countme.frontend_url'), '/') . '/enroll/' . $token;
        try {
            Mail::raw(
                "Hello {$student->name},\n\n"
                    . "Use this one-time link to securely enroll your face for CountMe attendance. "
                    . "The link expires in 24 hours and can only be used once:\n\n{$url}\n\n"
                    . "If you did not expect this message, contact your department administrator.",
                function ($message) use ($student) {
                    $message->to($student->email)->subject('CountMe face enrollment');
                },
            );
        } catch (\Throwable $exception) {
            $invitation->update(['used_at' => now()]);
            throw $exception;
        }

        StudentFaceEnrollmentToken::where('student_id', $student->id)
            ->whereNull('used_at')
            ->where('id', '!=', $invitation->id)
            ->update(['used_at' => now()]);
    }
}
