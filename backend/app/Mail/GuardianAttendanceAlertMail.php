<?php

namespace App\Mail;

use App\Models\AttendanceRecord;
use App\Models\Course;
use App\Models\Student;
use App\Models\StudentGuardian;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class GuardianAttendanceAlertMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public readonly Student $student,
        public readonly Course $course,
        public readonly AttendanceRecord $record,
        public readonly StudentGuardian $guardian,
        public readonly bool $isFallback = false,
    ) {}

    public function envelope(): Envelope
    {
        $prefix = $this->isFallback ? '[Alert Fallback] ' : '';
        $replyAddress = config('mail.reply_to.address');
        $replyName = config('mail.reply_to.name', 'CountMe Support');
        $replyTo = $replyAddress ? [new Address($replyAddress, $replyName)] : [];

        return new Envelope(
            subject: "{$prefix}CountMe Attendance Alert: {$this->student->name} - {$this->course->course_code} ({$this->record->status})",
            replyTo: $replyTo,
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.guardian-attendance-alert',
            text: 'emails.guardian-attendance-alert-text',
        );
    }
}
