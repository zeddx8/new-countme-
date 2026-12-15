<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class RequireParent
{
    public function handle(Request $request, Closure $next)
    {
        if ($request->user()?->status !== 'ACTIVE' || $request->user()?->role !== 'PARENT') {
            return response()->json(['message' => 'Parent access required.'], 403);
        }

        $token = $request->user()->currentAccessToken();
        if (
            $token
            && str_starts_with($token->name, 'parent_phone_only_local')
            && !app()->environment(['local', 'testing'])
        ) {
            return response()->json(['message' => 'Phone-only parent access is available only in local development.'], 403);
        }

        return $next($request);
    }
}
