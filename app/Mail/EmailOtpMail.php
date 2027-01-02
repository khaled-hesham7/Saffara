<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use InvalidArgumentException;

final class EmailOtpMail extends Mailable
{
    private readonly string $action;

    public function __construct(
        public readonly string $code,
        public readonly string $purpose,
        public readonly int $minutes,
    ) {
        $this->action = match ($purpose) {
            'verify_email' => 'تأكيد بريدك الإلكتروني',
            'player' => 'إنشاء حساب لاعب',
            'tenant_owner' => 'تسجيل حساب صاحب نادي',
            'tenant_staff' => 'تأكيد بريد موظف النادي',
            'email_change' => 'تغيير بريد الحساب',
            'reset_password' => 'إعادة تعيين كلمة المرور',
            default => throw new InvalidArgumentException('Unsupported email verification purpose.'),
        };
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: "رمز {$this->action} | صفارة");
    }

    public function content(): Content
    {
        $duration = match (true) {
            $this->minutes === 1 => 'دقيقة واحدة',
            $this->minutes === 2 => 'دقيقتين',
            $this->minutes <= 10 => "{$this->minutes} دقائق",
            default => "{$this->minutes} دقيقة",
        };

        return new Content(
            view: 'mail.email-otp',
            text: 'mail.email-otp-text',
            with: ['action' => $this->action, 'duration' => $duration],
        );
    }
}
