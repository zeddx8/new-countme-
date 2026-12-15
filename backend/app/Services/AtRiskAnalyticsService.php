<?php

namespace App\Services;

use App\Models\CourseOffering;
use App\Models\Enrollment;
use App\Models\ClassSession;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class AtRiskAnalyticsService
{
    /**
     * Build a sorted collection of students below the 75% attendance threshold.
     */
    public function getAtRiskStudents(?string $departmentId = null): Collection
    {
        $offeringQuery = CourseOffering::with('course:id,course_code,course_name,department_id');
        if ($departmentId) {
            $offeringQuery->whereHas('course', fn ($q) => $q->where('department_id', $departmentId));
        }

        $offerings = $offeringQuery->get()->keyBy('id');
        if ($offerings->isEmpty()) {
            return collect();
        }

        $offeringIds = $offerings->keys()->all();

        $endedSessionsByOffering = ClassSession::whereIn('course_offering_id', $offeringIds)
            ->where('status', 'ENDED')
            ->orderByDesc('start_time')
            ->get(['id', 'course_offering_id', 'start_time'])
            ->groupBy('course_offering_id');

        if ($endedSessionsByOffering->isEmpty()) {
            return collect();
        }

        $allSessionIds = [];
        $recentSessionIds = [];
        foreach ($endedSessionsByOffering as $sessions) {
            foreach ($sessions as $index => $session) {
                $allSessionIds[] = $session->id;
                if ($index < 5) {
                    $recentSessionIds[] = $session->id;
                }
            }
        }

        $totalCounts = $this->countPresentByOfferingAndStudent($allSessionIds);
        $recentCounts = $this->countPresentByOfferingAndStudent($recentSessionIds);

        $enrollmentsByOffering = Enrollment::whereIn('course_offering_id', $offeringIds)
            ->where('status', 'ACTIVE')
            ->with('student:id,name,index_number')
            ->get()
            ->groupBy('course_offering_id');

        $atRisk = collect();

        foreach ($offerings as $offeringId => $offering) {
            $sessions = $endedSessionsByOffering->get($offeringId);
            if (!$sessions || $sessions->isEmpty() || !$offering->course) {
                continue;
            }

            $totalSessions = $sessions->count();
            $recentSessionCount = min(5, $totalSessions);
            $enrollments = $enrollmentsByOffering->get($offeringId, collect());

            foreach ($enrollments as $enrollment) {
                $student = $enrollment->student;
                if (!$student) {
                    continue;
                }

                $key = $offeringId . '|' . $student->id;
                $presentCount = (int) ($totalCounts[$key] ?? 0);
                $rate = round($presentCount / $totalSessions * 100, 1);

                if ($rate < 75) {
                    $recentPresent = (int) ($recentCounts[$key] ?? 0);
                    $recentRate = round($recentPresent / $recentSessionCount * 100, 1);
                    $atRisk->push([
                        'student_id'             => $student->id,
                        'student_name'           => $student->name,
                        'index_number'           => $student->index_number,
                        'course_code'            => $offering->course->course_code,
                        'course_name'            => $offering->course->course_name,
                        'attendance_rate'        => $rate,
                        'sessions_present'       => $presentCount,
                        'sessions_total'         => $totalSessions,
                        'recent_attendance_rate' => $recentRate,
                        'recent_sessions_total'  => $recentSessionCount,
                        'trend'                  => $recentRate < $rate - 10 ? 'DECLINING' : ($recentRate > $rate + 10 ? 'IMPROVING' : 'STABLE'),
                        'recommended_action'     => $recentRate < 75
                            ? 'Check in with the student about recent absences.'
                            : 'Discuss earlier absences and available support.',
                    ]);
                }
            }
        }

        return $atRisk->sortBy('attendance_rate')->values();
    }

    /**
     * Count PRESENT attendance records grouped by course_offering_id and student_id.
     */
    private function countPresentByOfferingAndStudent(array $sessionIds): array
    {
        if (empty($sessionIds)) {
            return [];
        }

        $rows = DB::table('attendance_records as ar')
            ->join('class_sessions as cs', 'cs.id', '=', 'ar.class_session_id')
            ->whereIn('ar.class_session_id', $sessionIds)
            ->where('ar.status', 'PRESENT')
            ->selectRaw('cs.course_offering_id, ar.student_id, COUNT(*) as present_count')
            ->groupBy('cs.course_offering_id', 'ar.student_id')
            ->get();

        $map = [];
        foreach ($rows as $row) {
            $map[$row->course_offering_id . '|' . $row->student_id] = (int) $row->present_count;
        }

        return $map;
    }
}
