<?php

namespace App\Services;

use App\Mail\EmailOtpMail;
use App\Models\User;
use App\Support\AccountContact;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Throwable;

final class EmailOtpService
{
    private const VERIFY = 'verify_email';
    private const RESET = 'reset_password';
    public const MINUTES = 5;
    public const RESEND_SECONDS = 60;
    public const GUESSES = 5;
    public const SENDS_PER_HOUR = 5;

    public function configured(): bool
    {
        $sender = config('mail.mailers.gmail');

        return ($sender['transport'] ?? null) === 'smtp'
            && filter_var($sender['username'] ?? '', FILTER_VALIDATE_EMAIL)
            && filled($sender['password'] ?? null);
    }

    public function sendVerification(User $user): string
    {
        return $this->issue($user->id, self::VERIFY);
    }

    public function sendReset(string $email): void
    {
        $this->issue($email, self::RESET);
    }

    private function issue(int|string $identifier, string $purpose): string
    {
        if (!$this->configured()) {
            return 'unavailable';
        }

        $delivery = DB::transaction(function () use ($identifier, $purpose) {
            $user = $this->lockAccount($identifier, $purpose);
            if (!$user || $user->status !== 'active') {
                return 'inactive';
            }
            if (($purpose === self::RESET) !== ($user->email_verified_at !== null)) {
                return 'ineligible';
            }

            $key = ['user_id' => $user->id, 'purpose' => $purpose];
            $previous = DB::table('email_otps')->where($key)->lockForUpdate()->first();
            $bucket = "email-otp:{$user->id}:$purpose";
            if (($previous && now()->subSeconds(self::RESEND_SECONDS)->lt($previous->sent_at))
                || RateLimiter::tooManyAttempts($bucket, self::SENDS_PER_HOUR)) {
                return 'throttled';
            }

            RateLimiter::hit($bucket, 3600);
            do {
                $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
                $digest = $this->digest($user, $purpose, $code);
            } while ($previous && hash_equals($previous->code_hash, $digest));

            DB::table('email_otps')->updateOrInsert($key, [
                'code_hash' => $digest, 'attempts' => 0,
                'sent_at' => now(), 'expires_at' => now()->addMinutes(self::MINUTES),
            ]);

            return [$user->email, $code, $key + ['code_hash' => $digest]];
        }, 3);

        if (is_string($delivery)) {
            return $delivery;
        }

        // SMTP runs outside the row locks. Never serialize a usable code into a job or the log mailer.
        [$recipient, $code, $record] = $delivery;
        if (!$this->deliver($recipient, $code, $purpose)) {
            // A later request may have already replaced this exact challenge.
            DB::table('email_otps')->where($record)->delete();

            return 'unavailable';
        }

        return 'sent';
    }

    public function deliver(string $recipient, string $code, string $purpose): bool
    {
        try {
            Mail::mailer('gmail')->to($recipient)
                ->send(new EmailOtpMail($code, $purpose, self::MINUTES));
        } catch (Throwable $error) {
            Log::warning('Email OTP delivery failed', ['purpose' => $purpose, 'exception_type' => $error::class]);

            return false;
        }

        return true;
    }

    public function verify(User $user, string $code): bool
    {
        return $this->consume($user->id, self::VERIFY, $code);
    }

    public function reset(string $email, string $code, string $password): bool
    {
        return $this->consume($email, self::RESET, $code, $password);
    }

    private function consume(int|string $identifier, string $purpose, string $code, ?string $password = null): bool
    {
        return DB::transaction(function () use ($identifier, $purpose, $code, $password) {
            $user = $this->lockAccount($identifier, $purpose);
            if (!$user || $user->status !== 'active'
                || ($purpose === self::RESET) !== ($user->email_verified_at !== null)) {
                return false;
            }

            $challenge = DB::table('email_otps')->where(['user_id' => $user->id, 'purpose' => $purpose]);
            $record = $challenge->lockForUpdate()->first();
            if (!$record || $record->attempts >= self::GUESSES || now()->gte($record->expires_at)) {
                return false;
            }
            if (!hash_equals($record->code_hash, $this->digest($user, $purpose, $code))) {
                // Return rather than throw so the failed attempt is committed.
                $challenge->increment('attempts');

                return false;
            }

            $challenge->delete();
            if ($purpose === self::VERIFY) {
                $user->email_verified_at = now();
                $user->save();
            } else {
                $user->password = Hash::make($password);
                $user->setRememberToken(Str::random(60));
                $user->save();
                $user->tokens()->delete();
                if (config('session.driver') === 'database') {
                    DB::connection(config('session.connection'))->table(config('session.table'))
                        ->where('user_id', $user->id)->delete();
                }
            }

            return true;
        }, 3);
    }

    private function lockAccount(int|string $identifier, string $purpose): ?User
    {
        $account = User::where($purpose === self::VERIFY ? 'id' : 'email', $identifier)->lockForUpdate()->first();
        if (!$account && $purpose === self::RESET && AccountContact::email($identifier) !== $identifier) {
            return User::where('email', AccountContact::email($identifier))->lockForUpdate()->first();
        }

        return $account;
    }

    private function digest(User $user, string $purpose, string $code): string
    {
        // A standalone hash of a six-digit number is not enough to protect it at rest.
        $payload = implode("\0", [$purpose, $user->id, $user->email, $user->password, $code]);

        return hash_hmac('sha256', $payload, config('app.key'));
    }
}
