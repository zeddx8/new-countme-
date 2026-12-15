<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Student;
use App\Models\StudentResult;
use App\Models\AttendanceRecord;
use App\Models\ClassSession;
use App\Models\CourseOffering;
use App\Services\CorrelationAnalyticsService;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class ResultsController extends Controller
{
    public function upload(Request $request, CourseOffering $offering, CorrelationAnalyticsService $analyticsService)
    {
        if (!$this->canAccessOffering($request, $offering)) {
            return response()->json(['message' => 'Unauthorized to upload results for this course offering.'], 403);
        }

        $request->validate(['file' => 'required|file|mimes:csv,txt|max:2048']);

        $file      = $request->file('file');
        $handle    = fopen($file->getPathname(), 'r');
        $batchId   = Str::uuid()->toString();

        $sessionIds    = ClassSession::where('course_offering_id', $offering->id)->pluck('id');
        $totalSessions = $sessionIds->count();
        $attendanceMap = [];

        if ($totalSessions > 0) {
            $records = AttendanceRecord::whereIn('class_session_id', $sessionIds)
                ->where('status', 'PRESENT')
                ->selectRaw('student_id, COUNT(*) as present_count')
                ->groupBy('student_id')->get()->keyBy('student_id');
            foreach ($records as $uid => $rec) {
                $attendanceMap[$uid] = round($rec->present_count / $totalSessions * 100, 2);
            }
        }

        $header = null; $parsedRows = []; $errors = []; $line_no = 0;

        while (($line = fgetcsv($handle)) !== false) {
            $line_no++;
            if ($line_no === 1) {
                $header = array_map(fn($h) => strtolower(trim(str_replace([' ','-'],'_', ltrim($h, "\xEF\xBB\xBF")))), $line);
                continue;
            }
            if (!$header || count($line) < count($header)) { $errors[] = "Row $line_no: column count mismatch."; continue; }

            $row   = array_combine($header, $line);
            $sid   = trim($row['student_id'] ?? $row['index_number'] ?? $row['index_no'] ?? '');
            $name  = trim($row['student_name'] ?? $row['name'] ?? '');
            $score = floatval($row['score'] ?? -1);

            if (!$sid || !$name) { $errors[] = "Row $line_no: missing student_id or student_name."; continue; }
            if ($score < 0 || $score > 100) { $errors[] = "Row $line_no: score must be 0-100."; continue; }

            $parsedRows[] = [
                'sid'   => $sid,
                'name'  => $name,
                'score' => $score,
            ];
        }
        fclose($handle);

        if (empty($parsedRows)) {
            return response()->json(['message' => 'No valid rows found.', 'errors' => $errors], 422);
        }

        $studentsByIdentifier = $analyticsService->resolveStudentsByIdentifiers(array_column($parsedRows, 'sid'));

        $rows = [];
        foreach ($parsedRows as $entry) {
            $student = $studentsByIdentifier[$entry['sid']] ?? null;
            $attendanceRate = null;
            if ($totalSessions > 0) {
                $attendanceRate = ($student && isset($attendanceMap[$student->id]))
                    ? $attendanceMap[$student->id]
                    : 0.0;
            }

            $rows[] = [
                'course_offering_id' => $offering->id,
                'uploaded_by'        => $request->user()->id,
                'student_id'         => $entry['sid'],
                'student_name'       => $entry['name'],
                'score'              => $entry['score'],
                'grade'              => StudentResult::computeGrade($entry['score']),
                'attendance_rate'    => $attendanceRate,
                'upload_batch'       => $batchId,
                'created_at'         => now(),
                'updated_at'         => now(),
            ];
        }

        StudentResult::where('course_offering_id', $offering->id)->delete();
        StudentResult::insert($rows);

        return response()->json([
            'message'       => count($rows).' student results uploaded successfully.',
            'batch_id'      => $batchId,
            'rows_imported' => count($rows),
            'errors'        => $errors,
        ]);
    }

    public function analytics(Request $request, CourseOffering $offering, CorrelationAnalyticsService $analyticsService)
    {
        if (!$this->canAccessOffering($request, $offering)) {
            return response()->json(['message' => 'Unauthorized to view analytics for this course offering.'], 403);
        }

        $results = StudentResult::where('course_offering_id', $offering->id)->get();
        if ($results->isEmpty()) {
            return response()->json(['message' => 'No results uploaded yet.', 'data' => null], 404);
        }

        return response()->json($analyticsService->buildOfferingAnalytics($offering, $results));
    }

    private function canAccessOffering(Request $request, CourseOffering $offering): bool
    {
        $user = $request->user();
        if (!$user) {
            return false;
        }
        if ($user->role === 'SUPER_ADMIN') {
            return true;
        }
        if ($user->role === 'HOD') {
            $offering->loadMissing('course:id,department_id');
            return $offering->course?->department_id === $user->department_id;
        }
        if ($user->role === 'LECTURER') {
            return $offering->lecturer_id === $user->id;
        }

        return false;
    }
}
