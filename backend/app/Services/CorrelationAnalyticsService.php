<?php

namespace App\Services;

use App\Models\AttendanceRecord;
use App\Models\ClassSession;
use App\Models\CourseOffering;
use App\Models\Student;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

class CorrelationAnalyticsService
{
    public function hydrateAttendanceRates(CourseOffering $offering, Collection $results): Collection
    {
        $sessionIds = ClassSession::where('course_offering_id', $offering->id)->pluck('id');
        $totalSessions = $sessionIds->count();

        if ($totalSessions > 0) {
            $records = AttendanceRecord::whereIn('class_session_id', $sessionIds)
                ->where('status', 'PRESENT')
                ->selectRaw('student_id, COUNT(*) as present_count')
                ->groupBy('student_id')
                ->get()
                ->keyBy('student_id');

            $studentsByIdentifier = $this->resolveStudentsByIdentifiers(
                $results->pluck('student_id')->all(),
            );

            foreach ($results as $res) {
                $student = $studentsByIdentifier[$res->student_id] ?? null;
                $presentCount = $student ? ($records->get($student->id)?->present_count ?? 0) : 0;
                $res->attendance_rate = round(($presentCount / $totalSessions) * 100, 1);
            }
        }

        return $results;
    }

    public function buildOfferingAnalytics(CourseOffering $offering, Collection $results): array
    {
        $this->hydrateAttendanceRates($offering, $results);

        $gradeDistribution = $results->groupBy('grade')->map->count();
        $avgScore = round($results->avg('score'), 2);
        $passRate = round($results->where('score', '>=', 50)->count() / $results->count() * 100, 2);
        $withAttendance = $results->whereNotNull('attendance_rate');
        $avgAttendance = $withAttendance->count() > 0 ? round($withAttendance->avg('attendance_rate'), 2) : null;
        $atRisk = $withAttendance->filter(fn ($r) => $r->attendance_rate < 75)->count();

        $gradeAttendanceComparison = [];
        foreach (['A', 'B', 'C', 'D', 'F'] as $grade) {
            $matching = $results->where('grade', $grade);
            $withAtt = $matching->whereNotNull('attendance_rate');
            $gradeAttendanceComparison[] = [
                'grade'          => $grade,
                'count'          => $matching->count(),
                'avg_attendance' => $withAtt->count() > 0 ? round($withAtt->avg('attendance_rate'), 1) : 0,
                'avg_score'      => $matching->count() > 0 ? round($matching->avg('score'), 1) : 0,
            ];
        }

        $quadrants = [
            'high_att_high_score' => $withAttendance->filter(fn ($r) => $r->attendance_rate >= 75 && $r->score >= 60)->count(),
            'high_att_low_score'  => $withAttendance->filter(fn ($r) => $r->attendance_rate >= 75 && $r->score < 60)->count(),
            'low_att_high_score'  => $withAttendance->filter(fn ($r) => $r->attendance_rate < 75 && $r->score >= 60)->count(),
            'low_att_low_score'   => $withAttendance->filter(fn ($r) => $r->attendance_rate < 75 && $r->score < 60)->count(),
        ];

        $correlation = $this->computeCorrelationMetrics($withAttendance);

        $scatterData = $withAttendance->map(fn ($r) => [
            'name'       => $r->student_name,
            'studentId'  => $r->student_id,
            'attendance' => (float) $r->attendance_rate,
            'score'      => (float) $r->score,
            'grade'      => $r->grade,
        ])->values();

        return [
            'summary' => [
                'total_students' => $results->count(),
                'avg_score'      => $avgScore,
                'avg_attendance' => $avgAttendance,
                'pass_rate'      => $passRate,
                'at_risk'        => $atRisk,
            ],
            'correlation'                 => $correlation,
            'grade_distribution'          => $gradeDistribution,
            'grade_attendance_comparison' => $gradeAttendanceComparison,
            'quadrants'                   => $quadrants,
            'scatter_data'                => $scatterData,
            'all_results'                 => $results,
        ];
    }

    public function computeCorrelationMetrics(Collection $withAttendance): array
    {
        $correlation = $rSquared = $slope = $intercept = $strength = $direction = $insight = null;
        $regressionLine = [];

        if ($withAttendance->count() >= 3) {
            $xs = $withAttendance->pluck('attendance_rate')->map(fn ($v) => (float) $v)->toArray();
            $ys = $withAttendance->pluck('score')->map(fn ($v) => (float) $v)->toArray();
            [$r, $m, $b] = $this->pearsonWithRegression($xs, $ys);

            $correlation = round($r, 4);
            $rSquared = round($r * $r, 4);
            $slope = round($m, 4);
            $intercept = round($b, 4);
            $absR = abs($r);

            $strength = $absR >= 0.70 ? 'Strong' : ($absR >= 0.40 ? 'Moderate' : ($absR >= 0.20 ? 'Weak' : 'Negligible'));
            $direction = $r >= 0 ? 'positive' : 'negative';
            $pct = round($rSquared * 100, 1);

            $insight = match (true) {
                $absR >= 0.70 && $r > 0 => "Strong positive correlation (r = {$correlation}). Students who attend more classes consistently score higher. Attendance explains {$pct}% of score variance.",
                $absR >= 0.70 && $r < 0 => "Strong negative correlation (r = {$correlation}). Higher attendance is associated with lower scores — this warrants investigation.",
                $absR >= 0.40 && $r > 0 => "Moderate positive correlation (r = {$correlation}). Meaningful link between attendance and performance, explaining {$pct}% of score variance.",
                $absR >= 0.40 && $r < 0 => "Moderate negative correlation (r = {$correlation}). A counterintuitive relationship exists — consider confounding factors.",
                $absR >= 0.20           => "Weak correlation (r = {$correlation}). Attendance has a small but present relationship with exam scores.",
                default                 => "Negligible correlation (r = {$correlation}). No strong linear relationship found for this cohort.",
            };

            $regressionLine = [
                ['attendance' => 0,   'score' => round(max(0, $b), 2)],
                ['attendance' => 100, 'score' => round(min(100, $m * 100 + $b), 2)],
            ];
        }

        return [
            'r'               => $correlation,
            'r_squared'       => $rSquared,
            'slope'           => $slope,
            'intercept'       => $intercept,
            'strength'        => $strength,
            'direction'       => $direction,
            'insight'         => $insight,
            'sample_size'     => $withAttendance->count(),
            'regression_line' => $regressionLine,
        ];
    }

    public function resolveStudentsByIdentifiers(array $identifiers): array
    {
        $clean = array_values(array_unique(array_filter($identifiers)));
        if (empty($clean)) {
            return [];
        }

        $uuidCandidates = array_values(array_filter($clean, fn ($id) => Str::isUuid($id)));
        $query = Student::whereIn('index_number', $clean);
        if (!empty($uuidCandidates)) {
            $query->orWhereIn('id', $uuidCandidates);
        }

        $map = [];
        foreach ($query->get(['id', 'index_number']) as $student) {
            $map[$student->index_number] = $student;
            $map[$student->id] = $student;
        }

        return $map;
    }

    private function pearsonWithRegression(array $xs, array $ys): array
    {
        $n = count($xs);
        $meanX = array_sum($xs) / $n;
        $meanY = array_sum($ys) / $n;
        $cov = $varX = $varY = 0.0;

        for ($i = 0; $i < $n; $i++) {
            $dx = $xs[$i] - $meanX;
            $dy = $ys[$i] - $meanY;
            $cov += $dx * $dy;
            $varX += $dx * $dx;
            $varY += $dy * $dy;
        }

        if ($varX == 0 || $varY == 0) {
            return [0, 0, $meanY];
        }

        $r = $cov / sqrt($varX * $varY);
        $m = $cov / $varX;
        $b = $meanY - $m * $meanX;

        return [$r, $m, $b];
    }
}
