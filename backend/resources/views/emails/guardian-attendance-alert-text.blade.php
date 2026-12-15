CountMe Attendance Alert

Hello {{ $guardian->name }},

Attendance has been recorded for your student:
- Student: {{ $student->name }} ({{ $student->index_number }})
- Course: {{ $course->course_code }} - {{ $course->course_name }}
- Status: {{ $record->status }}
- Verification Method: {{ $record->method }}
- Date & Time: {{ $record->created_at->format('M j, Y \a\t g:i A') }}

@if($isFallback)
Note: This email was delivered as a redundancy fallback because SMS delivery to your phone network encountered a carrier or gateway delay.
@endif

View the complete attendance history on the CountMe Parent Portal:
{{ rtrim((string) config('services.countme.frontend_url', 'http://localhost:5173'), '/') }}/parent

Thank you,
CountMe Attendance System
