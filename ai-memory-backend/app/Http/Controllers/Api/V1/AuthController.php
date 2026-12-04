<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Tymon\JWTAuth\Facades\JWTAuth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Password;
class AuthController extends Controller
{
    public $successStatus = 200;
    public $invalidStatus = 400;
    public $notfoundStatus = 404;
    public $validationFailed = 401;
    public $createStatus = 201;
    public function register(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'name' => 'required|string|max:255',
            'email' => 'required|string|email|max:255|unique:users',
            'password' => 'required|string|min:6',
        ]);

        if ($validator->fails()) {
            $response = [
                'message' => $validator->errors()->all()[0],
                'data' => ''
            ];
            return response()->json($response, $this->invalidStatus);
        }
        $user = DB::transaction(function () use ($request) {
            return User::create([
                'name' => $request->name,
                'email' => $request->email,
                'password' => Hash::make($request->password),
            ]);

        });
        $token = JWTAuth::fromUser($user);

        if ($user) {
            // Send email verification
            // $user->sendEmailVerificationNotification();
            $response = [
                'message' => "Registration complete, please verify your email",
                'data' => $user
            ];
            return response()->json($response, $this->createStatus);
        }
        $response = [
            'message' => 'Error while registration',
            'data' => ''
        ];
        return response()->json($response, $this->notfoundStatus);
    }

    public function login(Request $request)
    {
        $credentials = $request->only('email', 'password');

        if (!$token = JWTAuth::attempt($credentials)) {
            return response()->json(['error' => 'Invalid credentials'], 401);
        }

        $user = auth()->user();
        // if (!$user->hasVerifiedEmail()) {
        //     return response()->json(['error' => 'Email not verified'], 403);
        // }
        $response = [
            'message' => 'User successfully logged in',
            'token_type' => 'bearer',
            'access_token' => $token,
            'data' => $user,
            'expires_in' => JWTAuth::factory()->getTTL() * 60
        ];
        return response()->json($response, $this->successStatus);
    }

    //  Forgot Password
    public function forgotPassword(Request $request)
    {
        $request->validate(['email' => 'required|email']);
        $status = Password::sendResetLink($request->only('email'));

        return $status === Password::RESET_LINK_SENT
            ? response()->json(['message' => 'Reset link sent'])
            : response()->json(['error' => 'Unable to send reset link'], 500);
    }

    //  Reset Password
    public function resetPassword(Request $request)
    {
        $request->validate([
            'email' => 'required|email',
            'password' => 'required|string|min:6|confirmed'
        ]);

        $status = Password::reset(
            $request->only('email', 'password'),
            function ($user, $password) {
                $user->password = Hash::make($password);
                $user->save();
            }
        );

        return $status === Password::PASSWORD_RESET
            ? response()->json(['message' => 'Password reset successfully'])
            : response()->json(['error' => 'Failed to reset password'], 500);
    }

    //  Profile
    public function profile()
    {
        $user = auth()->user();
        return response()->json([
            'message' => 'Profile fetched successfully',
            'data' => $user,
        ], $this->successStatus);
    }

    public function logout()
    {
        auth()->logout();
        return response()->json(['message' => 'Successfully logged out']);
    }

    public function refresh()
    {
        return $this->respondWithToken(auth()->refresh());
    }

    protected function respondWithToken($token)
    {
        return response()->json([
            'access_token' => $token,
            'token_type' => 'bearer',
            'expires_in' => config('jwt.ttl') * 60
        ]);
    }
}
