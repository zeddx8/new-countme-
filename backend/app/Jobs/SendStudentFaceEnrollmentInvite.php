<?php

namespace App\Jobs;

use App\Models\Student;
use App\Models\User;
use App\Services\FaceEnrollmentInvitationService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;

class SendStudentFaceEnrollmentInvite implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public function __construct(
        public readonly string $studentId,
        public readonly string $senderId,
    ) {
        $this->afterCommit();
    }

    public function backoff(): array
    {
        return [15, 60];
    }

    public function handle(FaceEnrollmentInvitationService $invitations): void
    {
        $student = Student::find($this->studentId);
        $sender = User::find($this->senderId);
        if (!$student || !$sender || !$student->email || $student->face_enrolled_at) {
            return;
        }

        $invitations->send($student, $sender);
    }

    public function failed(?\Throwable $exception): void
    {
        Log::error('Queued face enrollment invitation delivery failed.', [
            'student_id' => $this->studentId,
            'sender_id'  => $this->senderId,
            'message'    => $exception?->getMessage(),
        ]);
    }
}
