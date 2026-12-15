<?php

namespace App\Jobs;

use App\Mail\GuardianAttendanceAlertMail;
use App\Models\AttendanceRecord;
use App\Models\StudentGuardian;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class SendGuardianAttendanceEmail implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public function __construct(
        public readonly string $attendanceRecordId,
        public readonly string $guardianId,
        public readonly bool $forceFallback = false,
    ) {
        $this->afterCommit();
    }

    public function backoff(): array
    {
        return [30, 120];
    }

    public function handle(): void
    {
        $guardianQuery = StudentGuardian::with('student')
            ->whereKey($this->guardianId)
            ->whereNotNull('parent_user_id')
            ->whereNotNull('verified_at');

        if (!$this->forceFallback) {
            $guardianQuery->where('email_notifications_enabled', true);
        }

        $guardian = $guardianQuery->first();
        $record = AttendanceRecord::with('session.offering.course')
            ->find($this->attendanceRecordId);

        if (!$guardian || !$record || empty($guardian->email)) {
            return;
        }

        $student = $guardian->student;
        $course = $record->session->offering->course;

        try {
            Mail::to($guardian->email)->send(
                new GuardianAttendanceAlertMail($student, $course, $record, $guardian, $this->forceFallback)
            );
        } catch (\Throwable $exception) {
            Log::error('Parent attendance Email delivery failed.', [
                'attendance_record_id' => $this->attendanceRecordId,
                'guardian_id' => $this->guardianId,
                'email' => $guardian->email,
                'message' => $exception->getMessage(),
            ]);

            throw $exception;
        }
    }

    public function failed(?\Throwable $exception): void
    {
        Log::error('Parent attendance Email delivery failed after retries.', [
            'attendance_record_id' => $this->attendanceRecordId,
            'guardian_id' => $this->guardianId,
            'message' => $exception?->getMessage() ?? 'Unexpected Email job failure.',
        ]);
    }
}
