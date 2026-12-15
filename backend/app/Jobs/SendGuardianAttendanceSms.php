<?php

namespace App\Jobs;

use App\Exceptions\SmsDeliveryException;
use App\Models\AttendanceRecord;
use App\Models\StudentGuardian;
use App\Services\SmsOnlineGhClient;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;

class SendGuardianAttendanceSms implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public function __construct(
        public readonly string $attendanceRecordId,
        public readonly string $guardianId,
    ) {
        $this->afterCommit();
    }

    public function backoff(): array
    {
        return [30, 120];
    }

    public function handle(SmsOnlineGhClient $sms): void
    {
        $guardian = StudentGuardian::with('student')
            ->whereKey($this->guardianId)
            ->whereNotNull('parent_user_id')
            ->whereNotNull('verified_at')
            ->where('sms_notifications_enabled', true)
            ->first();
        $record = AttendanceRecord::with('session.offering.course')
            ->find($this->attendanceRecordId);

        if (!$guardian || !$record || empty($guardian->phone)) {
            return;
        }

        $course = $record->session->offering->course;
        $time = $record->created_at->format('M j, Y g:i A');

        try {
            $sms->send(
                $guardian->phone,
                "CountMe: {$guardian->student->name} was marked {$record->status} for {$course->course_code} ({$course->course_name}) at {$time}. Method: {$record->method}.",
            );
        } catch (\Throwable $exception) {
            Log::warning('Parent attendance SMS delivery failed. Triggering email fallback dispatch.', [
                'attendance_record_id' => $this->attendanceRecordId,
                'guardian_id' => $this->guardianId,
                'phone' => $guardian->phone,
                'error' => $exception->getMessage(),
            ]);

            // If guardian did not already have email notifications enabled, dispatch fallback email
            if (!$guardian->email_notifications_enabled && !empty($guardian->email)) {
                try {
                    SendGuardianAttendanceEmail::dispatch(
                        $this->attendanceRecordId,
                        $this->guardianId,
                        true // force fallback
                    );
                } catch (\Throwable $fallbackError) {
                    Log::error('Failed to dispatch email fallback after SMS failure.', [
                        'error' => $fallbackError->getMessage(),
                    ]);
                }
            }

            throw $exception;
        }
    }

    public function failed(?\Throwable $exception): void
    {
        Log::error('Parent attendance SMS delivery failed after retries.', [
            'attendance_record_id' => $this->attendanceRecordId,
            'guardian_id' => $this->guardianId,
            'message' => $exception instanceof SmsDeliveryException
                ? $exception->getMessage()
                : ($exception?->getMessage() ?? 'Unexpected SMS job failure.'),
        ]);

        $guardian = StudentGuardian::find($this->guardianId);
        if ($guardian && !empty($guardian->email)) {
            try {
                SendGuardianAttendanceEmail::dispatch(
                    $this->attendanceRecordId,
                    $this->guardianId,
                    true // force fallback
                );
            } catch (\Throwable) {
                // Ignore fallback exception during terminal failure logging
            }
        }
    }
}
