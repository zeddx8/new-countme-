<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class EnsureActiveUser
{
    public function handle(Request $request, Closure $next)
    {
        if ($request->user()?->status !== 'ACTIVE') {
            return response()->json(['message' => 'Account is inactive.'], 403);
        }

        return $next($request);
    }
}
