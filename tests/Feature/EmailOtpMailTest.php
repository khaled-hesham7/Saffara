<?php

namespace Tests\Feature;

use App\Mail\EmailOtpMail;
use Illuminate\Contracts\Queue\ShouldQueue;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

final class EmailOtpMailTest extends TestCase
{
    public static function messages(): array
    {
        return [
            'verification' => ['verify_email', 'تأكيد بريدك الإلكتروني', 5, '5 دقائق'],
            'player' => ['player', 'إنشاء حساب لاعب', 5, '5 دقائق'],
            'owner' => ['tenant_owner', 'تسجيل حساب صاحب نادي', 5, '5 دقائق'],
            'staff' => ['tenant_staff', 'تأكيد بريد موظف النادي', 5, '5 دقائق'],
            'email change' => ['email_change', 'تغيير بريد الحساب', 5, '5 دقائق'],
            'reset' => ['reset_password', 'إعادة تعيين كلمة المرور', 15, '15 دقيقة'],
        ];
    }

    #[DataProvider('messages')]
    public function test_both_parts_keep_leading_zeroes_and_explain_the_intended_action(
        string $purpose, string $action, int $minutes, string $duration
    ): void {
        $mail = new EmailOtpMail('012345', $purpose, $minutes);
        $this->assertNotInstanceOf(ShouldQueue::class, $mail);
        $this->assertSame("رمز {$action} | صفارة", $mail->envelope()->subject);
        $html = $mail->render();
        $this->assertStringContainsString('dir="rtl"', $html);
        $this->assertMatchesRegularExpression('/<div dir="ltr"[^>]*>012345<\/div>/', $html);
        $this->assertSame(1, substr_count($html, '012345'));
        $this->assertStringNotContainsString('https://', $html);
        foreach ([$action, $duration, '012345', 'لا تشارك الرمز', 'Saffara'] as $message) {
            $mail->assertSeeInHtml($message)->assertSeeInText($message);
        }
    }
}
