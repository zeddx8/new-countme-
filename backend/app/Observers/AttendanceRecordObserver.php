<?php

namespace App\Observers;

use App\Jobs\SendGuardianAttendanceEmail;
use App\Jobs\SendGuardianAttendanceSms;
use App\Models\AttendanceRecord;
use App\Models\AuditLog;
use App\Models\StudentGuardian;
use Illuminate\Support\Facades\Log;

class AttendanceRecordObserver
{
    public function created(AttendanceRecord $record): void
    {
        AuditLog::record('ATTENDANCE_RECORDED', 'AttendanceRecord', (string) $record->id, [
            'student_id' => $record->student_id,
            'session_id' => $record->class_session_id,
            'method' => $record->method,
            'status' => $record->status,
        ], request()->ip());

        $guardians = StudentGuardian::where('student_id', $record->student_id)
            ->whereNotNull('parent_user_id')
            ->whereNotNull('verified_at')
            ->get();

        foreach ($guardians as $guardian) {
            // Channel 1: SMS alert
            if ($guardian->sms_notifications_enabled && !empty($guardian->phone)) {
                try {
                    SendGuardianAttendanceSms::dispatch(
                        $record->id,
                        $guardian->id,
                    )->afterCommit();
                } catch (\Throwable $exception) {
                    Log::error('Failed to dispatch parent attendance SMS job.', [
                        'record_id' => $record->id,
                        'guardian_id' => $guardian->id,
                        'error' => $exception->getMessage(),
                    ]);
                }
            }

            // Channel 2: Email alert
            if ($guardian->email_notifications_enabled && !empty($guardian->email)) {
                try {
                    SendGuardianAttendanceEmail::dispatch(
                        $record->id,
                        $guardian->id,
                    )->afterCommit();
                } catch (\Throwable $exception) {
                    Log::error('Failed to dispatch parent attendance email job.', [
                        'record_id' => $record->id,
                        'guardian_id' => $guardian->id,
                        'error' => $exception->getMessage(),
                    ]);
                }
            }
        }
    }
}
