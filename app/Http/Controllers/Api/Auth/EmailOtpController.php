<?php

namespace App\Http\Controllers\Api\Auth;

use App\Http\Controllers\Controller;
use App\Services\EmailOtpService;
use App\Services\RegistrationOtpService;
use App\Support\AccountContact;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

use function Illuminate\Support\defer;

final class EmailOtpController extends Controller
{
    public function __construct(private EmailOtpService $otp) {}

    public function sendRegistration(Request $request, RegistrationOtpService $registration): JsonResponse
    {
        $input = $request->post();
        $input['email'] = AccountContact::email($input['email'] ?? null);
        $input['phone'] = AccountContact::phone($input['phone'] ?? null);
        $change = ($input['purpose'] ?? null) === 'email_change';
        $staff = ($input['purpose'] ?? null) === 'tenant_staff';
        $data = Validator::make($input, [
            'purpose' => ['bail', 'required', 'string', Rule::in(['player', 'tenant_owner', 'tenant_staff', 'email_change'])],
            'email' => [...AccountContact::gmailRules(), Rule::unique('users', 'email')],
            'phone' => $change ? AccountContact::phoneRules() : AccountContact::uniquePhoneRules(),
            'tenant_id' => $staff
                ? ['bail', 'required', 'integer', 'min:1', Rule::exists('tenants', 'id')->whereNull('deleted_at')]
                : ['missing'],
            'user_id' => $change ? ['bail', 'required', 'integer', 'min:1'] : ['missing'],
        ], AccountContact::messages())->validate();

        $id = $registration->send($data['email'], $data['phone'], $data['purpose'], $data['tenant_id'] ?? $data['user_id'] ?? null);

        return response()->json(['success' => true, 'data' => [
            'challenge_id' => $id,
            'expires_in' => EmailOtpService::MINUTES * 60,
            'resend_after' => EmailOtpService::RESEND_SECONDS,
        ]], 202)->header('Cache-Control', 'private, no-store');
    }

    public function verifyRegistration(Request $request, RegistrationOtpService $registration): JsonResponse
    {
        $data = $this->body($request, [
            'challenge_id' => ['required', 'string', 'regex:/^[a-f0-9]{40}$/D'],
            'otp' => $this->codeRules(),
        ]);
        $token = $registration->verify($data['challenge_id'], $data['otp']);
        if (!$token) {
            $this->invalidCode();
        }

        return response()->json(['success' => true, 'data' => [
            'verification_token' => $token,
            'expires_in' => RegistrationOtpService::PROOF_MINUTES * 60,
        ]])->header('Cache-Control', 'private, no-store');
    }

    public function send(Request $request): JsonResponse
    {
        abort_unless($request->user()->status === 'active', 403);
        $this->body($request, ['email' => ['missing'], 'purpose' => ['missing']]);

        return match ($this->otp->sendVerification($request->user())) {
            'sent' => response()->json([
                'success' => true, 'message' => 'أرسلنا الكود لبريد حسابك.',
                'data' => ['expires_in' => EmailOtpService::MINUTES * 60, 'resend_after' => EmailOtpService::RESEND_SECONDS],
            ], 202),
            'inactive' => abort(403),
            'ineligible' => abort(409, 'البريد الإلكتروني مؤكد بالفعل.'),
            'throttled' => abort(429, 'انتظر قبل إعادة الإرسال. الحد ٥ رسائل في الساعة.'),
            default => $this->unavailable(),
        };
    }

    public function verify(Request $request): JsonResponse
    {
        abort_unless($request->user()->status === 'active', 403);
        $data = $this->body($request, ['otp' => $this->codeRules(), 'email' => ['missing'], 'purpose' => ['missing']]);
        if (!$this->otp->verify($request->user(), $data['otp'])) {
            $this->invalidCode();
        }

        return response()->json(['success' => true, 'data' => ['email_verified' => true]]);
    }

    public function forgot(Request $request): JsonResponse
    {
        $data = $this->body($request, ['email' => ['required', 'string', 'email', 'max:255']]);
        if (!$this->otp->configured()) {
            return $this->unavailable();
        }

        // Return the same response before account lookup and SMTP, even for an unknown or throttled address.
        defer(fn () => $this->otp->sendReset($data['email']));

        return response()->json([
            'success' => true, 'message' => 'لو البريد مرتبط بحساب نشط ومؤكد، هيوصلك كود إعادة تعيين كلمة المرور.',
            'data' => ['expires_in' => EmailOtpService::MINUTES * 60, 'resend_after' => EmailOtpService::RESEND_SECONDS],
        ], 202);
    }

    public function reset(Request $request): JsonResponse
    {
        $data = $this->body($request, [
            'email' => ['required', 'string', 'email', 'max:255'],
            'otp' => $this->codeRules(),
            'password' => ['required', 'string', 'min:8', 'confirmed'],
            'password_confirmation' => ['required', 'string'],
        ]);
        if (!$this->otp->reset($data['email'], $data['otp'], $data['password'])) {
            $this->invalidCode();
        }

        return response()->json(['success' => true, 'message' => 'اتغيّرت كلمة المرور. سجّل الدخول من جديد.']);
    }

    private function body(Request $request, array $rules): array
    {
        // Never use URL parameters for a code or a new password.
        abort_if($request->query->has('otp') || $request->query->has('password')
            || $request->query->has('password_confirmation'), 422, 'أرسل البيانات في جسم الطلب فقط.');

        return Validator::make($request->post(), $rules)->validate();
    }

    private function codeRules(): array
    {
        return ['required', 'string', 'regex:/^[0-9]{6}$/D'];
    }

    private function invalidCode(): never
    {
        throw ValidationException::withMessages(['otp' => 'الكود غير صحيح أو انتهت صلاحيته.']);
    }

    private function unavailable(): JsonResponse
    {
        return response()->json(['success' => false, 'message' => 'إرسال البريد غير متاح حاليًا. حاول لاحقًا.'], 503);
    }
}
