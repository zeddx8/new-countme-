<?php

namespace App\Console\Commands;

use App\Models\Student;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class PurgeInactiveStudentFaces extends Command
{
    protected $signature = 'countme:purge-inactive-student-faces';

    protected $description = 'Delete enrolled face references for students without active course enrollments.';

    public function handle(): int
    {
        $purged = DB::transaction(function () {
            $students = Student::whereNotNull('face_image_ciphertext')
                ->whereDoesntHave('enrollments', fn ($query) => $query->where('status', 'ACTIVE'))
                ->lockForUpdate()
                ->get();

            foreach ($students as $student) {
                $student->forceFill([
                    'face_image_ciphertext' => null,
                    'face_enrolled_at' => null,
                    'face_consent_at' => null,
                    'face_consent_version' => null,
                ])->save();
                $student->faceEnrollmentTokens()->whereNull('used_at')->update(['used_at' => now()]);
                $student->faceVerifications()->whereNull('used_at')->update(['used_at' => now()]);
            }

            return $students->count();
        });

        $this->info("Purged {$purged} inactive student face reference(s).");
        return self::SUCCESS;
    }
}
