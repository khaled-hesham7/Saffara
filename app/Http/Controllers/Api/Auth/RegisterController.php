<?php

namespace App\Http\Controllers\Api\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\RegisterRequest;
use App\Http\Resources\Auth\RegisterResource;
use App\Models\User;
use App\Services\RegistrationOtpService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Spatie\Permission\Models\Role;

class RegisterController extends Controller
{
    /**
     * Handle Customer (Player) registration.
     */
    public function register(RegisterRequest $request, RegistrationOtpService $otp): JsonResponse
    {
        $data = $request->validated();

        return DB::transaction(function () use ($data, $otp) {
            $otp->consume($data['verification_token'], $data['email'], $data['phone'], 'player');
            $user = User::create([
                'name'     => $data['name'],
                'phone'    => $data['phone'],
                'email'    => $data['email'],
                'password' => Hash::make($data['password']),
                'status'   => 'active',
            ]);
            $user->markEmailAsVerified();
            $user->assignRole(Role::findOrCreate('player', 'web'));
            $token = $user->createToken('web_session_token')->plainTextToken;

            return response()->json([
                'success' => true,
                'message' => 'Player account registered successfully.',
                'data'    => new RegisterResource(compact('user', 'token')),
            ], 201);
        }, 3);
    }
}
