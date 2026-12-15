<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class ResetPasswordNotification extends Notification
{
    public function __construct(public readonly string $token)
    {
    }

    /**
     * @return array<int, string>
     */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $frontendUrl = rtrim((string) config('services.countme.frontend_url'), '/');
        $email = method_exists($notifiable, 'getEmailForPasswordReset')
            ? $notifiable->getEmailForPasswordReset()
            : $notifiable->email;

        $resetUrl = $frontendUrl
            . '/reset-password?token=' . urlencode($this->token)
            . '&email=' . urlencode((string) $email);

        $expireMinutes = (int) config('auth.passwords.' . config('auth.defaults.passwords') . '.expire', 60);

        $mail = (new MailMessage)
            ->subject('CountMe Password Reset Token')
            ->greeting("Hello {$notifiable->name},")
            ->line('We received a request to reset the password for your CountMe account.')
            ->action('Reset Password', $resetUrl)
            ->line("Your password reset token is: {$this->token}")
            ->line("This password reset token will expire in {$expireMinutes} minutes.")
            ->line('If you did not request a password reset, no further action is required.');

        if ($replyAddress = config('mail.reply_to.address')) {
            $mail->replyTo($replyAddress, (string) config('mail.reply_to.name', 'CountMe Support'));
        }

        return $mail;
    }
}
