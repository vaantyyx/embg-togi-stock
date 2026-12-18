<?php

namespace App\Http\Controllers;

use App\Support\StockStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * API de synchronisation TOGI Stock : mêmes routes et mêmes réponses JSON
 * que celles attendues par l'application de bureau et l'application Android.
 */
class ApiController extends Controller
{
    /** Corps JSON décodé en objets ({} reste un objet, jamais un tableau). */
    private function body(Request $request): object
    {
        $raw = $request->getContent();
        if ($raw === '') {
            return new \stdClass;
        }
        try {
            $data = json_decode($raw, false, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw new HttpException(400, 'JSON invalide.');
        }

        return is_object($data) ? $data : new \stdClass;
    }

    private function user(Request $request): object
    {
        return $request->attributes->get('user');
    }

    public function health(): JsonResponse
    {
        $db = false;
        try {
            $db = DB::selectOne('SELECT 1 AS ok')->ok === 1;
        } catch (\Throwable) {
        }

        return response()->json(['ok' => true, 'app' => 'togi-stock', 'db' => $db, 'backend' => 'laravel']);
    }

    public function login(Request $request): JsonResponse
    {
        $b = $this->body($request);
        $email = Str::lower(trim((string) ($b->email ?? '')));
        // Sur 15 minutes : 10 échecs pour un même e-mail, 30 pour une même adresse IP.
        $keys = ['login-mail:'.$email => 10, 'login-ip:'.$request->ip() => 30];
        foreach ($keys as $key => $max) {
            if (RateLimiter::tooManyAttempts($key, $max)) {
                return response()->json(['error' => 'Trop de tentatives. Réessayez dans quelques minutes.'], 429);
            }
        }

        $u = DB::selectOne('SELECT * FROM utilisateurs WHERE lower(email) = ? AND NOT deleted', [$email]);
        $ok = $u && str_starts_with($u->password_hash, '$2y$') && Hash::check((string) ($b->password ?? ''), $u->password_hash);
        if (! $ok) {
            foreach ($keys as $key => $max) {
                RateLimiter::hit($key, 15 * 60);
            }

            return response()->json(['error' => 'E-mail ou mot de passe incorrect.'], 401);
        }
        RateLimiter::clear('login-mail:'.$email);
        if (! $u->active) {
            return response()->json(['error' => "Votre compte attend la validation d'un administrateur."], 403);
        }

        $token = Str::random(64);
        DB::insert('INSERT INTO sessions (token, user_id) VALUES (?, ?)', [$token, $u->id]);

        return response()->json(['token' => $token, 'user' => StockStore::publicUser($u)]);
    }

    public function register(Request $request): JsonResponse
    {
        $b = $this->body($request);
        $email = trim((string) ($b->email ?? ''));
        $name = trim((string) ($b->fullName ?? ''));
        $password = (string) ($b->password ?? '');
        if (! filter_var($email, FILTER_VALIDATE_EMAIL) || $name === '' || strlen($password) < 8) {
            return response()->json(['error' => 'Données incomplètes.'], 400);
        }
        if (! in_array($b->role ?? null, ['appro', 'admin'], true)) {
            return response()->json(['error' => 'Rôle invalide.'], 400);
        }
        if (DB::selectOne('SELECT 1 AS x FROM utilisateurs WHERE lower(email) = lower(?)', [$email])) {
            return response()->json(['error' => 'Un compte existe déjà avec cette adresse e-mail.'], 409);
        }
        // Le compte reste inactif tant qu'un administrateur ne l'a pas validé.
        $u = DB::selectOne(
            'INSERT INTO utilisateurs (id, email, name, phone, role, active, password_hash) VALUES (?, ?, ?, ?, ?, false, ?) RETURNING *',
            ['u-'.bin2hex(random_bytes(6)), $email, $name, (string) ($b->phone ?? ''), $b->role, Hash::make($password)]
        );

        return response()->json(['user' => StockStore::publicUser($u)], 201);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json(['user' => StockStore::publicUser($this->user($request))]);
    }

    public function state(): JsonResponse
    {
        return response()->json(StockStore::readState());
    }

    /** Changements des autres appareils depuis la révision « since » (interrogé toutes les 3 s). */
    public function changes(Request $request): JsonResponse
    {
        return response()->json(StockStore::changesSince((int) $request->query('since', 0), $request->header('X-Client-Id')));
    }

    public function logout(Request $request): JsonResponse
    {
        DB::delete('DELETE FROM sessions WHERE token = ?', [$request->attributes->get('token')]);

        return response()->json(null, 204);
    }

    public function sync(Request $request): JsonResponse
    {
        $b = $this->body($request);
        $changes = is_array($b->changes ?? null) ? $b->changes : [];
        $meta = is_object($b->meta ?? null) ? $b->meta : new \stdClass;
        $r = DB::transaction(fn () => StockStore::applyChanges($this->user($request), $changes, $meta, $request->header('X-Client-Id')));

        return response()->json(['ok' => true, 'applied' => $r['applied'], 'meta' => $r['meta']]);
    }

    public function password(Request $request, string $id): JsonResponse
    {
        $user = $this->user($request);
        if ($user->role !== 'admin' && $id !== $user->id) {
            return response()->json(['error' => "Action réservée à l'administration."], 403);
        }
        $password = (string) ($this->body($request)->password ?? '');
        if (strlen($password) < 8) {
            return response()->json(['error' => '8 caractères minimum.'], 400);
        }
        DB::update('UPDATE utilisateurs SET password_hash = ? WHERE id = ?', [Hash::make($password), $id]);
        // Les autres sessions de ce compte sont fermées.
        DB::delete('DELETE FROM sessions WHERE user_id = ? AND token <> ?', [$id, $request->attributes->get('token')]);

        return response()->json(null, 204);
    }

    public function import(Request $request): JsonResponse
    {
        $user = $this->user($request);
        if ($user->role !== 'admin') {
            return response()->json(['error' => "Action réservée à l'administration."], 403);
        }
        $state = $this->body($request)->state ?? null;
        if (! is_object($state) || ! is_array($state->movements ?? null) || ! is_array($state->products ?? null)) {
            return response()->json(['error' => 'Données invalides.'], 400);
        }
        DB::transaction(fn () => StockStore::replaceAll($user, $state));

        return response()->json(['ok' => true]);
    }
}
