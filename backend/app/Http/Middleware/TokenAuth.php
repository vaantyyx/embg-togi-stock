<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * Authentification par jeton « Bearer » (table sessions).
 * Le jeton est créé à la connexion ; il est rejeté si le compte est désactivé ou supprimé.
 */
class TokenAuth
{
    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->bearerToken();
        $user = $token ? DB::selectOne(
            'UPDATE sessions s SET last_seen = now() FROM utilisateurs u
             WHERE s.token = ? AND u.id = s.user_id AND u.active AND NOT u.deleted RETURNING u.*',
            [$token]
        ) : null;

        if (! $user) {
            return response()->json(['error' => 'Session expirée. Reconnectez-vous.'], 401);
        }

        $request->attributes->set('user', $user);
        $request->attributes->set('token', $token);

        return $next($request);
    }
}
