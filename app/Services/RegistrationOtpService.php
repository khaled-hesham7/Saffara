<?php

namespace App\Services;

use App\Models\User;
use App\Support\AccountContact;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;

/** Prove possession of a mailbox before creating an account, without reserving its phone or email. */
final class RegistrationOtpService
{
    public const PROOF_MINUTES = 10;

    public function __construct(private EmailOtpService $mail) {}

    public function send(string $email, string $phone, string $purpose, ?int $scope): string
    {
        abort_unless($this->mail->configured(), 503, 'إرسال البريد غير متاح حاليًا. حاول لاحقًا.');
        $mailbox = $this->digest('inbox', AccountContact::gmailMailbox($email));
        $bucket = "registration-otp:$mailbox";
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $id = bin2hex(random_bytes(20));
        $record = [
            'mailbox_key' => $mailbox, 'challenge_id' => $id,
            'contact_hash' => $this->contactHash($email, $phone, $purpose, $scope),
            'code_hash' => $this->digest('otp', $id, $code),
            'proof_hash' => null, 'attempts' => 0,
            'sent_at' => now(), 'expires_at' => now()->addMinutes(EmailOtpService::MINUTES),
        ];

        DB::transaction(function () use ($record, $bucket) {
            // The unique inbox row serializes even two concurrent first requests.
            $created = DB::table('registration_otps')->insertOrIgnore($record);
            $row = DB::table('registration_otps')->where('mailbox_key', $record['mailbox_key']);
            $current = $row->lockForUpdate()->first();
            abort_if((!$created && now()->subSeconds(EmailOtpService::RESEND_SECONDS)->lt($current->sent_at))
                || RateLimiter::tooManyAttempts($bucket, EmailOtpService::SENDS_PER_HOUR),
                429, 'انتظر قبل طلب كود جديد. الحد ٥ رسائل في الساعة.');
            if (!$created) {
                $row->update($record);
            }
            RateLimiter::hit($bucket, 3600);
        }, 3);

        if (!$this->mail->deliver($email, $code, $purpose)) {
            DB::table('registration_otps')->where('challenge_id', $id)->delete();
            abort(503, 'تعذّر إرسال الكود. راجع البريد وحاول لاحقًا.');
        }

        return $id;
    }

    public function verify(string $id, string $code): ?string
    {
        return DB::transaction(function () use ($id, $code) {
            $query = DB::table('registration_otps')->where('challenge_id', $id);
            $row = $query->lockForUpdate()->first();
            if (!$row || !$row->code_hash || $row->attempts >= EmailOtpService::GUESSES || now()->gte($row->expires_at)) {
                return null;
            }
            if (!hash_equals($row->code_hash, $this->digest('otp', $id, $code))) {
                $query->increment('attempts');

                return null; // Commit failed guesses, including the final one.
            }

            $token = bin2hex(random_bytes(24));
            $query->update([
                'code_hash' => null, 'proof_hash' => hash('sha256', $token),
                'expires_at' => now()->addMinutes(self::PROOF_MINUTES),
            ]);

            return $token;
        }, 3);
    }

    /** Consume within the caller's transaction: a failed club/account write must not lose its proof. */
    public function consume(?string $token, string $email, string $phone, string $purpose, ?int $scope = null): void
    {
        $used = $token && DB::table('registration_otps')
            ->where('proof_hash', hash('sha256', $token))
            ->where('contact_hash', $this->contactHash($email, $phone, $purpose, $scope))
            ->where('expires_at', '>', now())->delete() === 1;
        if (!$used) {
            throw ValidationException::withMessages(['verification_token' => 'أكد Gmail لنفس رقم الهاتف ونوع الحساب أولًا.']);
        }
    }

    /** Apply authorized changes to a locked account and report whether its email changed. */
    public function updateAccount(User $user, array $changes, ?string $token): bool
    {
        $changing = isset($changes['email']) && $changes['email'] !== $user->email;
        if ($changing) {
            $this->consume($token, $changes['email'], $changes['phone'] ?? $user->phone ?? '', 'email_change', $user->id);
        }
        $user->update($changes);
        if ($changing) {
            // The User model invalidates the previous address and its pending OTPs on update.
            $user->markEmailAsVerified();
        }

        return $changing;
    }

    private function contactHash(string $email, string $phone, string $purpose, ?int $scope): string
    {
        return $this->digest('contact', $purpose, (string) $scope, AccountContact::email($email), AccountContact::phone($phone));
    }

    private function digest(string ...$parts): string
    {
        return hash_hmac('sha256', implode("\0", $parts), config('app.key'));
    }
}
