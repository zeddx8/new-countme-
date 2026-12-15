<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CountMe Attendance Alert</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
            background-color: #F8FAFC;
            color: #1E293B;
            margin: 0;
            padding: 24px;
        }
        .container {
            max-width: 600px;
            margin: 0 auto;
            background: #FFFFFF;
            border-radius: 12px;
            border: 1px solid #E2E8F0;
            overflow: hidden;
            box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);
        }
        .header {
            background: linear-gradient(135deg, #1E40AF 0%, #3B82F6 100%);
            color: #FFFFFF;
            padding: 24px 32px;
        }
        .header h1 {
            margin: 0;
            font-size: 20px;
            font-weight: 800;
            letter-spacing: -0.02em;
        }
        .header p {
            margin: 6px 0 0;
            font-size: 13px;
            opacity: 0.9;
        }
        .content {
            padding: 32px;
        }
        .badge {
            display: inline-block;
            padding: 4px 12px;
            border-radius: 9999px;
            font-size: 12px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }
        .badge-present {
            background-color: #DCFCE7;
            color: #15803D;
        }
        .badge-late {
            background-color: #FEF3C7;
            color: #B45309;
        }
        .badge-absent {
            background-color: #FEE2E2;
            color: #B91C1C;
        }
        .fallback-banner {
            background-color: #FEF3C7;
            border-left: 4px solid #F59E0B;
            padding: 12px 16px;
            border-radius: 6px;
            margin-bottom: 20px;
            font-size: 13px;
            color: #92400E;
            line-height: 1.4;
        }
        .details-table {
            width: 100%;
            border-collapse: collapse;
            margin: 20px 0;
        }
        .details-table tr {
            border-bottom: 1px solid #F1F5F9;
        }
        .details-table tr:last-child {
            border-bottom: none;
        }
        .details-table td {
            padding: 10px 0;
            font-size: 14px;
        }
        .details-table td.label {
            color: #64748B;
            width: 38%;
            font-weight: 500;
        }
        .details-table td.value {
            color: #0F172A;
            font-weight: 600;
        }
        .btn {
            display: inline-block;
            background-color: #2563EB;
            color: #FFFFFF !important;
            text-decoration: none;
            padding: 12px 24px;
            border-radius: 8px;
            font-weight: 600;
            font-size: 14px;
            text-align: center;
            margin-top: 12px;
        }
        .footer {
            background: #F8FAFC;
            padding: 20px 32px;
            border-top: 1px solid #E2E8F0;
            font-size: 12px;
            color: #94A3B8;
            line-height: 1.5;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>CountMe Attendance Alert</h1>
            <p>Verified Student Attendance Notification</p>
        </div>

        <div class="content">
            @if($isFallback)
            <div class="fallback-banner">
                <strong>Redundant Channel Alert:</strong> SMS delivery to your phone encountered a network delay or gateway timeout. This email has been delivered automatically to guarantee you receive immediate notice of this attendance record.
            </div>
            @endif

            <p style="margin-top: 0; font-size: 15px; line-height: 1.5;">
                Hello <strong>{{ $guardian->name }}</strong>,
            </p>
            <p style="font-size: 14px; color: #475569; line-height: 1.5;">
                Attendance has just been recorded for your ward, <strong>{{ $student->name }}</strong>. Below are the verified session details:
            </p>

            <div style="margin: 20px 0 16px;">
                @if($record->status === 'PRESENT')
                    <span class="badge badge-present">Marked Present</span>
                @elseif($record->status === 'LATE')
                    <span class="badge badge-late">Marked Late</span>
                @else
                    <span class="badge badge-absent">{{ $record->status }}</span>
                @endif
            </div>

            <table class="details-table">
                <tr>
                    <td class="label">Student Name</td>
                    <td class="value">{{ $student->name }}</td>
                </tr>
                <tr>
                    <td class="label">Index Number</td>
                    <td class="value">{{ $student->index_number }}</td>
                </tr>
                <tr>
                    <td class="label">Course</td>
                    <td class="value">{{ $course->course_code }} - {{ $course->course_name }}</td>
                </tr>
                <tr>
                    <td class="label">Date &amp; Time</td>
                    <td class="value">{{ $record->created_at->format('M j, Y \a\t g:i A') }}</td>
                </tr>
                <tr>
                    <td class="label">Verification Method</td>
                    <td class="value">{{ $record->method }}</td>
                </tr>
            </table>

            <div style="text-align: center; margin-top: 24px;">
                <a href="{{ rtrim((string) config('services.countme.frontend_url', 'http://localhost:5173'), '/') }}/parent" class="btn">
                    View Full Attendance History
                </a>
            </div>
        </div>

        <div class="footer">
            <p style="margin: 0 0 6px;">
                CountMe Biometric &amp; Geofenced Attendance Management Platform.
            </p>
            <p style="margin: 0;">
                This is an automated academic alert sent to verified guardians. You may manage your SMS and Email notification preferences inside the Parent Portal.
            </p>
        </div>
    </div>
</body>
</html>
