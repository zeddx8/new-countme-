<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Jobs\SendStudentFaceEnrollmentInvite;
use App\Models\AttendanceRecord;
use App\Models\AttendanceFaceVerification;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\CourseOffering;
use App\Models\Department;
use App\Models\Enrollment;
use App\Models\Student;
use App\Models\StudentFaceEnrollmentToken;
use App\Models\StudentResult;
use App\Models\SystemSetting;
use App\Models\User;
use App\Services\AtRiskAnalyticsService;
use App\Services\CorrelationAnalyticsService;
use App\Services\FaceEnrollmentInvitationService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;

class AdminController extends Controller
{
    // ─── OVERVIEW ────────────────────────────────────────────────────────────

    public function stats(AtRiskAnalyticsService $atRiskService)
    {
        $user = auth()->user();
        $deptId = $user->role === 'HOD' ? $user->department_id : null;

        $totalStudentsQuery = \App\Models\Student::query();
        if ($deptId) $totalStudentsQuery->where('department_id', $deptId);
        $totalStudents = $totalStudentsQuery->count();

        $totalLecturersQuery = User::where('role', 'LECTURER')->where('status', 'ACTIVE');
        if ($deptId) $totalLecturersQuery->where('department_id', $deptId);
        $totalLecturers = $totalLecturersQuery->count();

        $totalCoursesQuery = CourseOffering::query();
        if ($deptId) {
            $totalCoursesQuery->whereHas('course', function ($q) use ($deptId) {
                $q->where('department_id', $deptId);
            });
        }
        $totalCourses = $totalCoursesQuery->count();

        $totalDepts = Department::count();
        
        $activeSessionsQuery = ClassSession::where('status', 'ACTIVE');
        if ($deptId) {
            $activeSessionsQuery->whereHas('offering.course', function ($q) use ($deptId) {
                $q->where('department_id', $deptId);
            });
        }
        $activeSessions = $activeSessionsQuery->count();

        $endedSessionIdsQuery = ClassSession::where('status', 'ENDED');
        if ($deptId) {
            $endedSessionIdsQuery->whereHas('offering.course', function ($q) use ($deptId) {
                $q->where('department_id', $deptId);
            });
        }
        $endedSessionIds = $endedSessionIdsQuery->pluck('id');
        
        $totalPresent    = 0;
        $totalExpected   = 0;

        if ($endedSessionIds->count() > 0) {
            $totalPresent  = AttendanceRecord::whereIn('class_session_id', $endedSessionIds)
                ->where('status', 'PRESENT')->count();
            $totalExpected = DB::table('class_sessions as cs')
                ->join('enrollments as e', 'e.course_offering_id', '=', 'cs.course_offering_id')
                ->where('cs.status', 'ENDED')
                ->where('e.status', 'ACTIVE')
                ->whereIn('cs.id', $endedSessionIds)
                ->count();
        }

        $attendanceRate = $totalExpected > 0
            ? round($totalPresent / $totalExpected * 100, 1)
            : null;

        $atRiskCount = $atRiskService->getAtRiskStudents($deptId)->count();

        $trendQuery = ClassSession::where('status', 'ENDED')
            ->where('start_time', '>=', Carbon::now()->subDays(29)->startOfDay());
        if ($deptId) {
            $trendQuery->whereHas('offering.course', function ($q) use ($deptId) {
                $q->where('department_id', $deptId);
            });
        }
        
        $trend = $trendQuery->selectRaw("DATE(start_time) as date, COUNT(*) as sessions")
            ->groupBy('date')->orderBy('date')->get()
            ->map(fn($r) => ['date' => $r->date, 'sessions' => (int) $r->sessions]);

        return response()->json([
            'total_students'  => $totalStudents,
            'total_lecturers' => $totalLecturers,
            'total_courses'   => $totalCourses,
            'total_depts'     => $totalDepts,
            'active_sessions' => $activeSessions,
            'attendance_rate' => $attendanceRate,
            'at_risk_count'   => $atRiskCount,
            'trend'           => $trend,
        ]);
    }

    // ─── LIVE SESSIONS ────────────────────────────────────────────────────────

    public function liveSessions()
    {
        $user = auth()->user();
        $query = ClassSession::where('status', 'ACTIVE')
            ->with(['offering.course', 'lecturer:id,name,email'])
            ->withCount(['attendanceRecords as present_count' => fn ($q) => $q->where('status', 'PRESENT')])
            ->orderBy('start_time', 'desc');
            
        if ($user->role === 'HOD') {
            $query->whereHas('offering.course', function ($q) use ($user) {
                $q->where('department_id', $user->department_id);
            });
        }

        $sessions = $query->get();
        $enrolledByOffering = $this->enrolledCountsByOffering($sessions->pluck('course_offering_id')->unique()->all());

        return response()->json(
            $sessions->map(function ($s) use ($enrolledByOffering) {
                return [
                    'id'          => $s->id,
                    'course_code' => $s->offering->course->course_code ?? '—',
                    'course_name' => $s->offering->course->course_name ?? '—',
                    'lecturer'    => $s->lecturer->name ?? '—',
                    'start_time'  => $s->start_time,
                    'present'     => (int) $s->present_count,
                    'enrolled'    => (int) ($enrolledByOffering[$s->course_offering_id] ?? 0),
                    'radius'      => $s->allowed_radius,
                ];
            })
        );
    }

    // ─── AT-RISK ─────────────────────────────────────────────────────────────

    public function atRiskStudents(AtRiskAnalyticsService $atRiskService)
    {
        $user = auth()->user();
        $deptId = $user && $user->role === 'HOD' ? $user->department_id : null;

        return response()->json($atRiskService->getAtRiskStudents($deptId)->values());
    }

    // ─── USERS ───────────────────────────────────────────────────────────────

    public function listUsers(Request $request)
    {
        $query = User::query();

        $user = auth()->user();
        if ($user->role === 'HOD') {
            $query->where('department_id', $user->department_id)
                  ->whereIn('role', ['LECTURER', 'PARENT']);
            if ($request->role && in_array($request->role, ['LECTURER', 'PARENT'], true)) {
                $query->where('role', $request->role);
            }
        } else {
            if ($request->role && in_array($request->role, ['SUPER_ADMIN', 'HOD', 'LECTURER', 'PARENT'])) {
                $query->where('role', $request->role);
            }
        }

        if ($request->filled('search')) {
            $escaped = $this->escapeLike(trim((string) $request->search));
            $query->where(function ($q) use ($escaped) {
                $q->whereRaw("name LIKE ? ESCAPE '!'", ["%{$escaped}%"])
                  ->orWhereRaw("email LIKE ? ESCAPE '!'", ["%{$escaped}%"]);
            });
        }

        return $this->boundedListResponse(
            $request,
            $query->with('department:id,name')->orderBy('name'),
            ['id', 'name', 'email', 'role', 'status', 'created_at', 'department_id'],
        );
    }

    public function createUser(Request $request)
    {
        $user = auth()->user();

        $request->validate([
            'name'     => 'required|string|max:255',
            'email'    => 'required|email|unique:users,email',
            'password' => 'required|string|min:8',
            'role'     => 'required|in:HOD,LECTURER,PARENT',
            'department_id' => $user->role === 'SUPER_ADMIN' && in_array($request->role, ['HOD', 'LECTURER'], true)
                ? 'required|uuid|exists:departments,id'
                : 'nullable|uuid|exists:departments,id',
            'course_ids' => $request->role === 'LECTURER' ? 'required|array|min:1' : 'nullable|array',
            'course_ids.*' => 'required|uuid|distinct|exists:courses,id',
            'academic_year' => $request->role === 'LECTURER' ? 'required|string|max:20' : 'nullable|string|max:20',
        ]);

        if ($user->role === 'HOD' && in_array($request->role, ['SUPER_ADMIN', 'HOD'])) {
            return response()->json(['message' => 'Unauthorized role assignment.'], 403);
        }

        $deptId = $user->role === 'HOD' ? $user->department_id : $request->department_id;
        $courses = collect();
        if ($request->role === 'LECTURER') {
            $courses = Course::whereIn('id', $request->course_ids)
                ->where('department_id', $deptId)
                ->get();

            if ($courses->count() !== count($request->course_ids)) {
                return response()->json([
                    'message' => 'All assigned courses must belong to your department.',
                    'errors' => ['course_ids' => ['Choose courses from your department only.']],
                ], 422);
            }
        }

        $newUser = DB::transaction(function () use ($request, $deptId, $courses) {
            $newUser = User::create([
                'name'          => $request->name,
                'email'         => $request->email,
                'password'      => Hash::make($request->password),
                'role'          => $request->role,
                'department_id' => $deptId,
                'status'        => 'ACTIVE',
            ]);

            foreach ($courses as $course) {
                $offering = CourseOffering::create([
                    'course_id' => $course->id,
                    'lecturer_id' => $newUser->id,
                    'semester' => $course->semester,
                    'academic_year' => $request->academic_year,
                ]);
                $this->enrollMatchingStudentsInOffering($offering, $course);
            }

            return $newUser;
        });

        \App\Models\AuditLog::record('USER_CREATED', 'User', (string) $newUser->id, ['role' => $newUser->role], $request->ip());

        return response()->json($newUser->load('department:id,name'), 201);
    }

    public function updateUser(Request $request, $id)
    {
        $actor = $request->user();
        $user = User::findOrFail($id);

        if ($user->role === 'SUPER_ADMIN' && $actor->id !== $user->id) {
            return response()->json(['message' => 'Super Admin accounts cannot be modified by another user.'], 403);
        }

        if ($actor->role === 'HOD' && (
            $user->department_id !== $actor->department_id
            || !in_array($user->role, ['LECTURER', 'PARENT'], true)
        )) {
            return response()->json(['message' => 'Unauthorized to modify this user.'], 403);
        }

        $request->validate([
            'name'          => 'sometimes|string|max:255',
            'email'         => "sometimes|email|unique:users,email,{$id}",
            'role'          => 'sometimes|in:HOD,LECTURER,PARENT',
            'department_id' => 'sometimes|nullable|uuid|exists:departments,id',
        ]);

        if ($user->role === 'SUPER_ADMIN') {
            $user->update($request->only(['name', 'email']));
            \App\Models\AuditLog::record('USER_UPDATED', 'User', (string) $user->id, ['fields' => array_keys($request->only(['name', 'email']))], $request->ip());
            return response()->json($user);
        }

        if ($actor->role === 'HOD') {
            if ($request->filled('role') && !in_array($request->role, ['LECTURER', 'PARENT'], true)) {
                return response()->json(['message' => 'Unauthorized role assignment.'], 403);
            }
            if ($request->has('department_id') && $request->department_id !== $actor->department_id) {
                return response()->json(['message' => 'Cannot reassign user to another department.'], 403);
            }
        }

        $prevRole = $user->role;
        $prevDeptId = $user->department_id;

        $user->update($request->only(['name', 'email', 'role', 'department_id']));

        // Synchronize Department.hod_id if HOD role or department assignment changed
        if ($prevRole === 'HOD' && ($user->role !== 'HOD' || $user->department_id !== $prevDeptId)) {
            if ($prevDeptId) {
                Department::whereKey($prevDeptId)->where('hod_id', $user->id)->update(['hod_id' => null]);
            }
        }
        if ($user->role === 'HOD' && $user->department_id && ($prevRole !== 'HOD' || $prevDeptId !== $user->department_id)) {
            Department::whereKey($user->department_id)->update(['hod_id' => $user->id]);
        }

        \App\Models\AuditLog::record('USER_UPDATED', 'User', (string) $user->id, ['fields' => array_keys($request->only(['name', 'email', 'role', 'department_id']))], $request->ip());

        return response()->json($user);
    }

    public function toggleUserStatus(Request $request, $id)
    {
        $actor = $request->user();
        $user = User::findOrFail($id);

        if ($user->id === $actor->id) {
            return response()->json(['message' => 'You cannot deactivate your own account.'], 422);
        }

        if ($user->role === 'SUPER_ADMIN') {
            return response()->json(['message' => 'Super Admin accounts cannot be deactivated.'], 403);
        }

        if ($actor->role === 'HOD' && (
            $user->department_id !== $actor->department_id
            || !in_array($user->role, ['LECTURER', 'PARENT'], true)
        )) {
            return response()->json(['message' => 'Unauthorized to modify this user status.'], 403);
        }

        $user->status = $user->status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
        $user->save();
        \App\Models\AuditLog::record('USER_STATUS_CHANGED', 'User', (string) $user->id, ['status' => $user->status], $request->ip());

        if ($user->status === 'INACTIVE') {
            $user->tokens()->delete();
            if ($user->role === 'HOD') {
                Department::where('hod_id', $user->id)->update(['hod_id' => null]);
            }
        } elseif ($user->status === 'ACTIVE' && $user->role === 'HOD' && $user->department_id) {
            Department::whereKey($user->department_id)->whereNull('hod_id')->update(['hod_id' => $user->id]);
        }

        return response()->json(['status' => $user->status]);
    }

    // ─── STUDENTS ────────────────────────────────────────────────────────────

    public function listStudents(Request $request)
    {
        $user = auth()->user();
        if ($user->role !== 'HOD') {
            return response()->json(['message' => 'Only HOD can view students directly.'], 403);
        }

        $query = \App\Models\Student::where('department_id', $user->department_id);

        if ($request->filled('search')) {
            $escaped = $this->escapeLike(trim((string) $request->search));
            $query->where(function ($q) use ($escaped) {
                $q->whereRaw("name LIKE ? ESCAPE '!'", ["%{$escaped}%"])
                  ->orWhereRaw("index_number LIKE ? ESCAPE '!'", ["%{$escaped}%"]);
            });
        }

        return $this->boundedListResponse(
            $request,
            $query->orderBy('name'),
            ['id', 'name', 'index_number', 'email', 'level', 'face_enrolled_at'],
        );
    }

    public function createStudent(Request $request)
    {
        $user = $request->user();
        if ($user->role !== 'HOD') {
            return response()->json(['message' => 'Only HOD can add students.'], 403);
        }

        $request->merge([
            'name' => trim((string) $request->input('name')),
            'index_number' => trim((string) $request->input('index_number')),
            'email' => strtolower(trim((string) $request->input('email'))),
        ]);
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'index_number' => ['required', 'string', 'max:255', Rule::unique('students', 'index_number')],
            'email' => ['required', 'email', 'max:255', Rule::unique('students', 'email')],
            'level' => 'required|integer|in:100,200,300,400,500',
        ]);

        [$student, $enrollmentCount] = DB::transaction(function () use ($user, $validated) {
            $student = Student::create([
                'name' => $validated['name'],
                'index_number' => $validated['index_number'],
                'email' => $validated['email'],
                'department_id' => $user->department_id,
                'level' => $validated['level'],
            ]);

            $offerings = CourseOffering::whereHas('course', function ($query) use ($user, $validated) {
                $query->where('department_id', $user->department_id)
                    ->where('level', $validated['level']);
            })->get();

            foreach ($offerings as $offering) {
                Enrollment::create([
                    'student_id' => $student->id,
                    'course_offering_id' => $offering->id,
                    'status' => 'ACTIVE',
                ]);
            }

            return [$student, $offerings->count()];
        });

        $invitationSent = false;
        try {
            $this->sendFaceEnrollmentInvitation($student, $user);
            $invitationSent = true;
        } catch (TransportExceptionInterface $exception) {
            Log::error('Face enrollment invitation delivery failed.', [
                'student_id' => $student->id,
                'email' => $student->email,
                'message' => $exception->getMessage(),
            ]);
        }

        $message = "Student added. Enrolled in {$enrollmentCount} course offering(s).";
        $message .= $invitationSent
            ? ' A face-enrollment email was sent.'
            : ' The enrollment email could not be sent; retry it from the student list.';

        return response()->json([
            'message' => $message,
            'student' => $student,
            'enrollments_created' => $enrollmentCount,
            'enrollment_invitation_sent' => $invitationSent,
        ], 201);
    }

    public function uploadStudents(Request $request)
    {
        $user = auth()->user();
        if ($user->role !== 'HOD') {
            return response()->json(['message' => 'Only HOD can upload students.'], 403);
        }

        $request->validate([
            'level' => 'required|integer',
            'file'  => 'required|file|mimes:csv,txt|max:10240',
        ]);

        $file = $request->file('file');
        $handle = fopen($file->getRealPath(), 'r');
        if ($handle === false) {
            return response()->json(['message' => 'Unable to read the uploaded CSV file.'], 422);
        }

        $header = fgetcsv($handle);
        if (!$header) {
            fclose($handle);
            return response()->json(['message' => 'The CSV file is empty.'], 422);
        }

        $header = array_map(
            fn ($value) => strtolower(trim(str_replace([' ', '-'], '_', ltrim($value, "\xEF\xBB\xBF")))),
            $header,
        );
        $requiredColumns = ['name', 'index_number', 'email'];
        if (array_diff($requiredColumns, $header)) {
            fclose($handle);
            return response()->json([
                'message' => 'CSV must include name, index_number, and email columns.',
            ], 422);
        }

        $offerings = \App\Models\CourseOffering::whereHas('course', function ($q) use ($user, $request) {
            $q->where('department_id', $user->department_id)
              ->where('level', $request->level);
        })->get();

        $count = 0;
        $invitationsSent = 0;
        $rowErrors = [];
        $invitationErrors = [];
        $seenIds = [];
        $seenEmails = [];
        $lineNumber = 1;

        while (($data = fgetcsv($handle)) !== false) {
            $lineNumber++;
            if (count($data) !== count($header)) {
                $rowErrors[] = "Row {$lineNumber}: column count mismatch.";
                continue;
            }

            $values = array_combine($header, $data);
            $indexNumber = trim($values['index_number']);
            $email = strtolower(trim($values['email']));
            if (isset($seenIds[$indexNumber]) || isset($seenEmails[$email])) {
                $rowErrors[] = "Row {$lineNumber}: duplicate student ID or email in this upload.";
                continue;
            }

            $existingStudent = Student::where('index_number', $indexNumber)->first();
            $indexNumberRule = Rule::unique('students', 'index_number');
            $emailRule = Rule::unique('students', 'email');
            if ($existingStudent) {
                $indexNumberRule->ignore($existingStudent->id);
                $emailRule->ignore($existingStudent->id);
            }

            $validator = Validator::make([
                'name' => trim($values['name']),
                'index_number' => $indexNumber,
                'email' => $email,
            ], [
                'name' => 'required|string|max:255',
                'index_number' => [
                    'required',
                    'string',
                    'max:255',
                    $indexNumberRule,
                ],
                'email' => [
                    'required',
                    'email',
                    'max:255',
                    $emailRule,
                ],
            ]);
            if ($validator->fails()) {
                $rowErrors[] = "Row {$lineNumber}: " . implode(' ', $validator->errors()->all());
                continue;
            }

            $seenIds[$indexNumber] = true;
            $seenEmails[$email] = true;
            $student = Student::updateOrCreate(
                ['index_number' => $indexNumber],
                [
                    'name' => trim($values['name']),
                    'email' => $email,
                    'department_id' => $user->department_id,
                    'level' => $request->level,
                ],
            );

            foreach ($offerings as $offering) {
                Enrollment::updateOrCreate(
                    ['student_id' => $student->id, 'course_offering_id' => $offering->id],
                    ['status' => 'ACTIVE'],
                );
            }

            $count++;
            if (!$student->face_enrolled_at && $student->email) {
                SendStudentFaceEnrollmentInvite::dispatch($student->id, $user->id);
                $invitationsSent++;
            }
        }
        fclose($handle);

        return response()->json([
            'message' => "Uploaded {$count} students.",
            'students_imported' => $count,
            'enrollment_invitations_sent' => $invitationsSent,
            'invitation_failures' => $invitationErrors,
            'row_errors' => $rowErrors,
        ]);
    }

    public function sendFaceEnrollmentInvite(Request $request, Student $student, FaceEnrollmentInvitationService $invitations)
    {
        $user = $request->user();
        if (
            $user->role !== 'SUPER_ADMIN'
            && ($user->role !== 'HOD' || $student->department_id !== $user->department_id)
        ) {
            return response()->json(['message' => 'You are not authorized to invite this student.'], 403);
        }
        if (!$student->email) {
            return response()->json(['message' => 'Add a student email before sending an enrollment link.'], 422);
        }
        if ($student->face_enrolled_at) {
            return response()->json(['message' => 'This student already has an enrolled face.'], 409);
        }

        try {
            $invitations->send($student, $user);
        } catch (TransportExceptionInterface $exception) {
            Log::error('Face enrollment invitation delivery failed.', [
                'student_id' => $student->id,
                'email' => $student->email,
                'message' => $exception->getMessage(),
            ]);
            return response()->json(['message' => 'The enrollment email could not be sent. Check mail settings and retry.'], 503);
        }

        return response()->json(['message' => "A face-enrollment link was sent to {$student->email}."]);
    }

    public function inviteStudentPortal(Request $request, Student $student)
    {
        $actor = $request->user();
        if ($actor->role !== 'SUPER_ADMIN' && ($actor->role !== 'HOD' || $student->department_id !== $actor->department_id)) {
            return response()->json(['message' => 'You are not authorized to invite this student.'], 403);
        }
        if (!$student->email) return response()->json(['message' => 'A student email is required.'], 422);

        $account = User::whereRaw('LOWER(email) = ?', [strtolower($student->email)])->first();
        if ($account && $account->role !== 'STUDENT') {
            return response()->json(['message' => 'That email belongs to a non-student account.'], 409);
        }
        if (!$account) {
            $account = User::create([
                'name' => $student->name,
                'email' => strtolower($student->email),
                'password' => Hash::make(Str::random(48)),
                'role' => 'STUDENT',
                'status' => 'ACTIVE',
                'department_id' => $student->department_id,
            ]);
        }

        $status = Password::sendResetLink(['email' => $account->email]);
        if ($status !== Password::RESET_LINK_SENT) {
            return response()->json(['message' => 'The portal account exists, but its password setup email could not be sent. Check mail configuration and retry.'], 503);
        }
        \App\Models\AuditLog::record('STUDENT_PORTAL_INVITED', 'Student', (string) $student->id, ['email' => $student->email], $request->ip());
        return response()->json(['message' => 'Portal password setup link sent to the student email.']);
    }

    public function deleteStudentFaceData(Request $request, Student $student)
    {
        $user = $request->user();
        if (
            $user->role !== 'SUPER_ADMIN'
            && ($user->role !== 'HOD' || $student->department_id !== $user->department_id)
        ) {
            return response()->json(['message' => 'You are not authorized to delete this student face reference.'], 403);
        }

        DB::transaction(function () use ($student, $user) {
            $student->forceFill([
                'face_image_ciphertext' => null,
                'face_enrolled_at' => null,
                'face_consent_at' => null,
                'face_consent_version' => null,
            ])->save();
            StudentFaceEnrollmentToken::where('student_id', $student->id)
                ->whereNull('used_at')
                ->update(['used_at' => now()]);
            AttendanceFaceVerification::where('student_id', $student->id)
                ->whereNull('used_at')
                ->update(['used_at' => now()]);
            Log::info('Student face reference deleted by administrator.', [
                'student_id' => $student->id,
                'administrator_id' => $user->id,
            ]);
        });

        \App\Models\AuditLog::record('FACE_REFERENCE_DELETED', 'Student', (string) $student->id, [], $request->ip());

        return response()->json(['message' => 'The stored face reference has been deleted. Attendance can be handled through lecturer review.']);
    }

    public function resetStudentAttendanceDevice(Request $request, Student $student)
    {
        $user = $request->user();
        if (
            $user->role !== 'SUPER_ADMIN'
            && ($user->role !== 'HOD' || $student->department_id !== $user->department_id)
        ) {
            return response()->json(['message' => 'You are not authorized to reset this student device.'], 403);
        }

        $student->forceFill(['attendance_device_hash' => null])->save();
        \App\Models\AuditLog::record('ATTENDANCE_DEVICE_RESET', 'Student', (string) $student->id, [], $request->ip());
        Log::info('Student attendance device binding reset by administrator.', [
            'student_id' => $student->id,
            'administrator_id' => $user->id,
        ]);

        return response()->json(['message' => 'The attendance device binding was reset. The next successful face check-in will bind a new device.']);
    }

    private function sendFaceEnrollmentInvitation(Student $student, User $sender): void
    {
        app(FaceEnrollmentInvitationService::class)->send($student, $sender);
    }

    // ─── DEPARTMENTS ─────────────────────────────────────────────────────────

    public function listDepartments()
    {
        return response()->json(
            Department::with('hod:id,name,department_id')->withCount('courses')->orderBy('name')->get()
        );
    }

    public function createDepartment(Request $request)
    {
        if ($request->user()->role !== 'SUPER_ADMIN') {
            return response()->json(['message' => 'Only Super Admin can create departments.'], 403);
        }
        $request->validate([
            'name'   => 'required|string|max:255',
            'hod_id' => 'nullable|uuid|exists:users,id',
        ]);
        if ($request->filled('hod_id')) {
            $hodUser = User::findOrFail($request->hod_id);
            if ($hodUser->role !== 'HOD' || $hodUser->status !== 'ACTIVE' || $hodUser->department_id !== null) {
                return response()->json(['message' => 'Selected user must be an active unassigned HOD account.'], 422);
            }
        }
        $dept = DB::transaction(function () use ($request) {
            $dept = Department::create($request->only(['name', 'hod_id']));
            if ($request->filled('hod_id')) {
                $this->syncDepartmentHod($dept, (string) $request->hod_id);
            }
            return $dept;
        });
        return response()->json($dept->load('hod:id,name,department_id'), 201);
    }

    public function updateDepartment(Request $request, $id)
    {
        if ($request->user()->role !== 'SUPER_ADMIN') {
            return response()->json(['message' => 'Only Super Admin can update departments.'], 403);
        }
        $dept = Department::findOrFail($id);
        $request->validate([
            'name'   => 'sometimes|string|max:255',
            'hod_id' => 'nullable|uuid|exists:users,id',
        ]);
        if ($request->filled('hod_id')) {
            $hodUser = User::findOrFail($request->hod_id);
            if ($hodUser->role !== 'HOD' || $hodUser->status !== 'ACTIVE' || ($hodUser->department_id && $hodUser->department_id !== $dept->id)) {
                return response()->json(['message' => 'Selected HOD must be an active HOD assigned to this department or unassigned.'], 422);
            }
        }
        DB::transaction(function () use ($request, $dept) {
            $dept->update($request->only(['name', 'hod_id']));
            if ($request->exists('hod_id')) {
                $this->syncDepartmentHod($dept, $request->filled('hod_id') ? (string) $request->hod_id : null);
            }
        });
        return response()->json($dept->load('hod:id,name,department_id'));
    }

    // ─── COURSES ─────────────────────────────────────────────────────────────

    public function listCourses(Request $request)
    {
        $user = auth()->user();
        $query = Course::with('department:id,name')
                ->withCount('offerings')
                ->orderBy('course_code');
                
        if ($user->role === 'HOD') {
            $query->where('department_id', $user->department_id);
        }

        return $this->boundedListResponse($request, $query);
    }

    public function createCourse(Request $request)
    {
        $user = auth()->user();
        
        $request->validate([
            'department_id' => $user->role === 'HOD' ? 'nullable' : 'required|uuid|exists:departments,id',
            'course_code'   => 'required|string|max:20|unique:courses,course_code',
            'course_name'   => 'required|string|max:255',
            'credit_hours'  => 'required|integer|min:1|max:12',
            'level'         => 'required|integer',
            'semester'      => 'required|integer|in:1,2',
        ]);
        
        $deptId = $user->role === 'HOD' ? $user->department_id : $request->department_id;
        
        $course = Course::create([
            'department_id' => $deptId,
            'course_code' => $request->course_code,
            'course_name' => $request->course_name,
            'credit_hours' => $request->credit_hours,
            'level' => $request->level,
            'semester' => $request->semester
        ]);
        return response()->json($course->load('department:id,name'), 201);
    }

    public function updateCourse(Request $request, $id)
    {
        $user = $request->user();
        $course = Course::findOrFail($id);

        if ($user->role === 'HOD' && $course->department_id !== $user->department_id) {
            return response()->json(['message' => 'Unauthorized to modify courses outside your department.'], 403);
        }

        $request->validate([
            'department_id' => 'sometimes|uuid|exists:departments,id',
            'course_code'   => "sometimes|string|max:20|unique:courses,course_code,{$id}",
            'course_name'   => 'sometimes|string|max:255',
            'credit_hours'  => 'sometimes|integer|min:1|max:12',
            'level'         => 'sometimes|integer',
            'semester'      => 'sometimes|integer|in:1,2',
        ]);

        if ($user->role === 'HOD' && $request->filled('department_id') && $request->department_id !== $user->department_id) {
            return response()->json(['message' => 'Cannot move a course to another department.'], 403);
        }

        $course->update($request->only(['department_id', 'course_code', 'course_name', 'credit_hours', 'level', 'semester']));
        return response()->json($course->load('department:id,name'));
    }

    public function deleteCourse(Request $request, $id)
    {
        $user = $request->user();
        $course = Course::findOrFail($id);

        if ($user->role === 'HOD' && $course->department_id !== $user->department_id) {
            return response()->json(['message' => 'Unauthorized to delete courses outside your department.'], 403);
        }

        $course->delete();
        return response()->json(['message' => 'Course deleted successfully']);
    }

    // ─── OFFERINGS ───────────────────────────────────────────────────────────

    public function listOfferings(Request $request)
    {
        $user = auth()->user();
        $query = CourseOffering::with(['course' => fn ($q) => $q->withTrashed()->with('department:id,name'), 'lecturer:id,name,email'])
            ->withCount(['enrollments as enrolled_count' => fn($q) => $q->where('status', 'ACTIVE')])
            ->withCount('classSessions as session_count')
            ->withCount('results as results_count')
            ->orderByDesc('created_at');

        if ($user->role === 'HOD') {
            $query->whereHas('course', function ($q) use ($user) {
                $q->withTrashed()->where('department_id', $user->department_id);
            });
        }

        return $this->boundedListResponse(
            $request,
            $query,
            ['*'],
            200,
            fn ($o) => [
                'id'            => $o->id,
                'course_code'   => $o->course?->course_code ?? '—',
                'course_name'   => $o->course?->course_name ?? '—',
                'department'    => $o->course?->department?->name ?? '—',
                'lecturer_id'   => $o->lecturer_id,
                'lecturer_name' => $o->lecturer?->name ?? '—',
                'semester'      => $o->semester,
                'academic_year' => $o->academic_year,
                'enrolled'      => $o->enrolled_count,
                'sessions'      => $o->session_count,
                'results_count' => $o->results_count,
            ],
        );
    }

    public function createOffering(Request $request)
    {
        $user = $request->user();
        $request->validate([
            'course_id'     => 'required|uuid|exists:courses,id',
            'lecturer_id'   => 'required|uuid|exists:users,id',
            'semester'      => 'required|integer|in:1,2',
            'academic_year' => 'required|string|max:20',
        ]);

        $course = Course::findOrFail($request->course_id);
        $lecturer = User::findOrFail($request->lecturer_id);

        if ($lecturer->status !== 'ACTIVE' || !in_array($lecturer->role, ['LECTURER', 'HOD'], true)) {
            return response()->json(['message' => 'Assigned lecturer must be an active lecturer or HOD account.'], 422);
        }

        if ($user->role === 'HOD') {
            if ($course->department_id !== $user->department_id) {
                return response()->json(['message' => 'Unauthorized to create offerings for another department.'], 403);
            }
            if ($lecturer->department_id !== $user->department_id) {
                return response()->json(['message' => 'Assigned lecturer must belong to your department.'], 422);
            }
        }

        $duplicateExists = CourseOffering::where('course_id', $course->id)
            ->where('lecturer_id', $lecturer->id)
            ->where('semester', (string) $request->semester)
            ->where('academic_year', trim((string) $request->academic_year))
            ->exists();
        if ($duplicateExists) {
            return response()->json([
                'message' => 'This lecturer is already assigned to this course for the selected semester and academic year.',
            ], 422);
        }

        $offering = DB::transaction(function () use ($course, $lecturer, $request) {
            $offering = CourseOffering::create([
                'course_id'     => $course->id,
                'lecturer_id'   => $lecturer->id,
                'semester'      => (string) $request->semester,
                'academic_year' => trim((string) $request->academic_year),
            ]);
            $this->enrollMatchingStudentsInOffering($offering, $course);

            return $offering;
        });
        return response()->json($offering->load(['course', 'lecturer:id,name']), 201);
    }

    public function deleteOffering(Request $request, $id)
    {
        $user = $request->user();
        $offering = CourseOffering::with('course:id,department_id')->findOrFail($id);

        if ($user->role === 'HOD' && $offering->course?->department_id !== $user->department_id) {
            return response()->json(['message' => 'Unauthorized to remove offerings outside your department.'], 403);
        }

        $offering->delete();
        return response()->json(['message' => 'Offering removed.']);
    }

    // ─── SESSION HISTORY ─────────────────────────────────────────────────────

    public function listSessions(Request $request)
    {
        $user = auth()->user();
        $query = ClassSession::with(['offering.course', 'lecturer:id,name'])
            ->orderBy('start_time', 'desc');

        if ($user->role === 'HOD') {
            $query->whereHas('offering.course', function ($q) use ($user) {
                $q->where('department_id', $user->department_id);
            });
        }

        if ($request->status && in_array($request->status, ['ACTIVE', 'ENDED'])) {
            $query->where('status', $request->status);
        }
        if ($request->offering_id) {
            $query->where('course_offering_id', $request->offering_id);
        }
        if ($request->filled('semester')) {
            $sem = (int) $request->semester;
            $query->whereHas('offering', function ($oq) use ($sem) {
                $oq->where('semester', (string) $sem)
                   ->orWhere('semester', $sem)
                   ->orWhereHas('course', fn($cq) => $cq->where('semester', $sem));
            });
        }
        if ($request->filled('level')) {
            $level = (int) $request->level;
            $query->whereHas('offering.course', fn($cq) => $cq->where('level', $level));
        }
        if ($request->filled('date')) {
            $query->whereDate('start_time', $request->date);
        }

        $sessions = $query
            ->withCount(['attendanceRecords as present_count' => fn ($q) => $q->where('status', 'PRESENT')])
            ->limit(200)
            ->get();

        $enrolledByOffering = $this->enrolledCountsByOffering($sessions->pluck('course_offering_id')->unique()->all());

        return response()->json(
            $sessions->map(function ($s) use ($enrolledByOffering) {
                $duration = $s->end_time ? (int) $s->start_time->diffInMinutes($s->end_time) : null;
                return [
                    'id'           => $s->id,
                    'course_code'  => $s->offering->course->course_code ?? '—',
                    'course_name'  => $s->offering->course->course_name ?? '—',
                    'level'        => $s->offering->course->level ?? 100,
                    'semester'     => (int) ($s->offering->semester ?? $s->offering->course->semester ?? 1),
                    'lecturer'     => $s->lecturer->name ?? '—',
                    'start_time'   => $s->start_time,
                    'end_time'     => $s->end_time,
                    'duration_min' => $duration,
                    'status'       => $s->status,
                    'present'      => (int) $s->present_count,
                    'enrolled'     => (int) ($enrolledByOffering[$s->course_offering_id] ?? 0),
                ];
            })
        );
    }

    // ─── ATTENDANCE RECORDS ──────────────────────────────────────────────────

    public function listAttendance(Request $request)
    {
        $user = auth()->user();
        $query = AttendanceRecord::with(['student:id,name,index_number,level', 'session.offering.course'])
            ->where('status', 'PRESENT')
            ->orderBy('created_at', 'desc');

        if ($user->role === 'HOD') {
            $query->whereHas('session.offering.course', function ($q) use ($user) {
                $q->where('department_id', $user->department_id);
            });
        }

        if ($request->filled('offering_id')) {
            $sessionIds = ClassSession::where('course_offering_id', $request->offering_id)->pluck('id');
            $query->whereIn('class_session_id', $sessionIds);
        }

        if ($request->filled('course_id')) {
            $query->whereHas('session.offering', function ($q) use ($request) {
                $q->where('course_id', $request->course_id);
            });
        }

        if ($request->filled('date')) {
            $query->whereHas('session', function ($q) use ($request) {
                $q->whereDate('start_time', $request->date);
            });
        }

        if ($request->filled('level')) {
            $level = (int) $request->level;
            $query->where(function ($q) use ($level) {
                $q->whereHas('student', fn($sq) => $sq->where('level', $level))
                  ->orWhereHas('session.offering.course', fn($cq) => $cq->where('level', $level));
            });
        }

        if ($request->filled('semester')) {
            $sem = (int) $request->semester;
            $query->whereHas('session.offering', function ($oq) use ($sem) {
                $oq->where('semester', (string) $sem)
                   ->orWhere('semester', $sem)
                   ->orWhereHas('course', fn($cq) => $cq->where('semester', $sem));
            });
        }

        if ($request->filled('search')) {
            $escaped = $this->escapeLike(trim((string) $request->search));
            $query->whereHas('student', function ($q) use ($escaped) {
                $q->whereRaw("name LIKE ? ESCAPE '!'", ["%{$escaped}%"])
                  ->orWhereRaw("index_number LIKE ? ESCAPE '!'", ["%{$escaped}%"]);
            });
        }

        $totalCount = (clone $query)->count();
        $limit = min(max((int) $request->input('limit', 500), 1), 1000);

        $rows = $query->limit($limit)->get()->map(fn($r) => [
            'id'            => $r->id,
            'student_name'  => $r->student->name ?? '—',
            'index_number'  => $r->student->index_number ?? '—',
            'level'         => $r->student->level ?? ($r->session?->offering?->course?->level ?? 100),
            'semester'      => (int) ($r->session?->offering?->semester ?? $r->session?->offering?->course?->semester ?? 1),
            'course_code'   => $r->session?->offering?->course?->course_code ?? '—',
            'course_name'   => $r->session?->offering?->course?->course_name ?? '—',
            'session_date'  => $r->session?->start_time ?? null,
            'status'        => $r->status,
            'method'        => $r->method,
            'recorded_at'   => $r->created_at,
        ]);

        return response()->json($rows)
            ->header('X-Total-Count', (string) $totalCount)
            ->header('X-Truncated', $totalCount > $limit ? 'true' : 'false');
    }

    public function resultsCorrelationSummary(Request $request, CorrelationAnalyticsService $analyticsService)
    {
        $user = $request->user();
        $offeringsQuery = CourseOffering::with([
            'course' => fn ($q) => $q->withTrashed()->with('department:id,name'),
            'lecturer:id,name',
        ])
            ->whereHas('results')
            ->with('results');

        if ($user->role === 'HOD') {
            $offeringsQuery->whereHas('course', function ($q) use ($user) {
                $q->withTrashed()->where('department_id', $user->department_id);
            });
        }

        $offerings = $offeringsQuery->get();
        $allHydrated = collect();
        $offeringSummaries = [];

        foreach ($offerings as $offering) {
            $analytics = $analyticsService->buildOfferingAnalytics($offering, $offering->results);
            $allHydrated = $allHydrated->concat($offering->results);

            $offeringSummaries[] = [
                'offering_id'    => $offering->id,
                'course_code'    => $offering->course?->course_code ?? '—',
                'course_name'    => $offering->course?->course_name ?? '—',
                'department'     => $offering->course?->department?->name ?? '—',
                'lecturer_name'  => $offering->lecturer?->name ?? '—',
                'semester'       => $offering->semester,
                'academic_year'  => $offering->academic_year,
                'student_count'  => $analytics['summary']['total_students'],
                'avg_score'      => $analytics['summary']['avg_score'],
                'avg_attendance' => $analytics['summary']['avg_attendance'],
                'pass_rate'      => $analytics['summary']['pass_rate'],
                'at_risk'        => $analytics['summary']['at_risk'],
                'r'              => $analytics['correlation']['r'],
                'r_squared'      => $analytics['correlation']['r_squared'],
                'strength'       => $analytics['correlation']['strength'],
                'direction'      => $analytics['correlation']['direction'],
            ];
        }

        usort($offeringSummaries, fn ($a, $b) => strcmp($a['course_code'], $b['course_code']));

        $withAttendance = $allHydrated->whereNotNull('attendance_rate');
        $overallCorrelation = $analyticsService->computeCorrelationMetrics($withAttendance);

        return response()->json([
            'overall' => [
                'offerings_with_results' => count($offeringSummaries),
                'total_student_records'  => $allHydrated->count(),
                'avg_score'              => $allHydrated->count() > 0 ? round($allHydrated->avg('score'), 2) : null,
                'avg_attendance'         => $withAttendance->count() > 0 ? round($withAttendance->avg('attendance_rate'), 2) : null,
                'pass_rate'              => $allHydrated->count() > 0 ? round($allHydrated->where('score', '>=', 50)->count() / $allHydrated->count() * 100, 2) : null,
                'at_risk'                => $withAttendance->filter(fn ($r) => $r->attendance_rate < 75)->count(),
                'correlation'            => $overallCorrelation,
            ],
            'offerings' => $offeringSummaries,
        ]);
    }

    // ─── SYSTEM SETTINGS ─────────────────────────────────────────────────────

    public function getSettings()
    {
        return response()->json(SystemSetting::allWithDefaults());
    }

    public function updateSettings(Request $request)
    {
        if ($request->has('attendance_threshold') && $request->user()->role !== 'SUPER_ADMIN') {
            return response()->json(['message' => 'Only a Super Admin can change the institution-wide exam attendance threshold.'], 403);
        }
        $validated = $request->validate([
            'academic_year'    => 'required|string|max:20',
            'semester'         => 'required|integer|in:1,2',
            'require_location' => 'sometimes|boolean',
            'default_qr_ttl'   => 'sometimes|integer|min:10|max:60',
            'default_radius'   => 'sometimes|integer|min:10|max:500',
            'attendance_threshold' => 'sometimes|integer|min:1|max:100',
        ]);

        DB::transaction(function () use ($validated) {
            foreach ($validated as $key => $value) {
                $serialized = is_bool($value) ? ($value ? '1' : '0') : (string) $value;
                SystemSetting::updateOrCreate(['key' => $key], ['value' => $serialized]);
            }
        });

        \App\Models\AuditLog::record('SYSTEM_SETTINGS_UPDATED', 'SystemSetting', null, ['keys' => array_keys($validated)], $request->ip());

        return response()->json(SystemSetting::allWithDefaults());
    }

    // ─── PRIVATE HELPERS ─────────────────────────────────────────────────────

    private function syncDepartmentHod(Department $dept, ?string $hodId): void
    {
        User::where('department_id', $dept->id)
            ->where('role', 'HOD')
            ->when($hodId !== null, fn ($q) => $q->where('id', '!=', $hodId))
            ->update(['department_id' => null]);

        if ($hodId !== null) {
            User::whereKey($hodId)->update(['department_id' => $dept->id]);
        }
    }

    private function boundedListResponse(
        Request $request,
        $query,
        array $columns = ['*'],
        int $defaultLimit = 200,
        ?callable $transform = null,
    ) {
        $limit = min(max((int) $request->input('limit', $defaultLimit), 1), 1000);
        $page = max((int) $request->input('page', 1), 1);
        $totalCount = (clone $query)->toBase()->getCountForPagination();
        $rows = $query->forPage($page, $limit)->get($columns);
        if ($transform !== null) {
            $rows = $rows->map($transform)->values();
        }

        return response()->json($rows)
            ->header('X-Total-Count', (string) $totalCount)
            ->header('X-Truncated', $totalCount > $rows->count() ? 'true' : 'false')
            ->header('X-Page', (string) $page)
            ->header('X-Per-Page', (string) $limit);
    }

    private function escapeLike(string $value): string
    {
        return str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $value);
    }

    private function enrollMatchingStudentsInOffering(CourseOffering $offering, Course $course): void
    {
        $studentIds = Student::where('department_id', $course->department_id)
            ->where('level', $course->level)
            ->pluck('id');

        foreach ($studentIds as $studentId) {
            Enrollment::firstOrCreate(
                ['student_id' => $studentId, 'course_offering_id' => $offering->id],
                ['status' => 'ACTIVE'],
            );
        }
    }

    private function enrolledCountsByOffering(array $offeringIds): array
    {
        if (empty($offeringIds)) {
            return [];
        }

        return Enrollment::whereIn('course_offering_id', $offeringIds)
            ->where('status', 'ACTIVE')
            ->selectRaw('course_offering_id, COUNT(*) as aggregate')
            ->groupBy('course_offering_id')
            ->pluck('aggregate', 'course_offering_id')
            ->map(fn ($count) => (int) $count)
            ->all();
    }
}
