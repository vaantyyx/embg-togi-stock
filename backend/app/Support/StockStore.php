<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

/**
 * Accès aux données de l'application TOGI Stock.
 *
 * Chaque collection de l'application est une table PostgreSQL (id, data JSONB, rev, deleted).
 * « rev » vient d'une séquence globale : un appareil demande « tout ce qui a changé depuis rev N ».
 */
class StockStore
{
    /** Collections de l'application => tables PostgreSQL */
    public const TABLES = [
        'products' => 'produits',
        'depots' => 'depots',
        'lots' => 'lots',
        'movements' => 'mouvements',
        'inventories' => 'inventaires',
        'audit' => 'journal',
    ];

    public static function publicUser(object $u): array
    {
        return [
            'id' => $u->id,
            'name' => $u->name,
            'email' => $u->email,
            'phone' => $u->phone,
            'role' => $u->role,
            'active' => (bool) $u->active,
            'createdAt' => $u->created_at,
        ];
    }

    public static function currentRev(): int
    {
        return (int) DB::selectOne('SELECT last_value::bigint AS rev FROM rev_seq')->rev;
    }

    /** Identifiant de « génération » : change à chaque import complet (les appareils rechargent tout). */
    public static function generation(): string
    {
        $row = DB::selectOne("SELECT value FROM meta WHERE key = 'generation'");

        return $row ? json_decode($row->value) : '0';
    }

    /** État complet, au format attendu par l'application. */
    public static function readState(): array
    {
        $rev = self::currentRev(); // lu avant les données : au pire un changement est reçu deux fois
        $state = [];
        foreach (self::TABLES as $col => $table) {
            $order = $table === 'journal' ? "ORDER BY data->>'at' DESC LIMIT 2000" : 'ORDER BY rev';
            $state[$col] = array_map(fn ($r) => json_decode($r->data), DB::select("SELECT data FROM {$table} WHERE NOT deleted {$order}"));
        }
        $state['users'] = array_map([self::class, 'publicUser'], DB::select('SELECT * FROM utilisateurs WHERE NOT deleted ORDER BY created_at'));
        foreach (DB::select("SELECT key, value FROM meta WHERE key IN ('settings', 'counters', 'seq')") as $m) {
            $state[$m->key] = json_decode($m->value);
        }
        $state['settings'] ??= (object) ['windowDays' => 30, 'company' => 'EMBG TOGI', 'site' => 'Chorfa, Bouira'];
        $state['counters'] ??= new \stdClass;
        $state['seq'] ??= 0;
        $state['schema'] = 1;

        return ['rev' => $rev, 'generation' => self::generation(), 'state' => $state];
    }

    /** Changements faits par les autres appareils depuis $since. */
    public static function changesSince(int $since, ?string $clientId): array
    {
        $rev = self::currentRev();
        $changes = [];
        foreach (self::TABLES as $col => $table) {
            $rows = DB::select("SELECT id, data, deleted FROM {$table} WHERE rev > ? AND client_id IS DISTINCT FROM ? ORDER BY rev", [$since, $clientId]);
            foreach ($rows as $r) {
                $changes[] = ['col' => $col, 'id' => $r->id, 'data' => $r->deleted ? null : json_decode($r->data)];
            }
        }
        foreach (DB::select('SELECT * FROM utilisateurs WHERE rev > ? AND client_id IS DISTINCT FROM ? ORDER BY rev', [$since, $clientId]) as $u) {
            $changes[] = ['col' => 'users', 'id' => $u->id, 'data' => $u->deleted ? null : self::publicUser($u)];
        }
        $meta = [];
        foreach (DB::select("SELECT key, value FROM meta WHERE key IN ('settings', 'counters', 'seq') AND rev > ? AND client_id IS DISTINCT FROM ?", [$since, $clientId]) as $m) {
            $meta[$m->key] = json_decode($m->value);
        }

        return ['rev' => $rev, 'generation' => self::generation(), 'changes' => $changes, 'meta' => (object) $meta];
    }

    /**
     * Applique les changements envoyés par un appareil.
     * $changes : objets { col, id, data } (data null = suppression) ; $meta : { settings?, counters?, seq? }
     * Les données restent des objets JSON (stdClass) : un {} vide n'est jamais transformé en [].
     */
    public static function applyChanges(object $user, array $changes, object $meta, ?string $clientId): array
    {
        $applied = 0;
        $isAdmin = $user->role === 'admin';
        foreach ($changes as $ch) {
            $col = $ch->col ?? null;
            $id = (string) ($ch->id ?? '');
            $data = $ch->data ?? null;
            if ($id === '') {
                continue;
            }

            if ($col === 'users') {
                if (! $isAdmin && $id !== $user->id) {
                    continue;
                }
                if ($data === null) {
                    if (! $isAdmin || $id === $user->id) {
                        continue;
                    }
                    DB::update("UPDATE utilisateurs SET deleted = true, rev = nextval('rev_seq'), client_id = ? WHERE id = ?", [$clientId, $id]);
                } else {
                    // Un non-administrateur ne modifie que son nom et son téléphone.
                    $canManage = $isAdmin && $id !== $user->id;
                    DB::update(
                        "UPDATE utilisateurs SET name = coalesce(?, name), phone = coalesce(?, phone),
                           role = coalesce(?, role), active = coalesce(?, active), rev = nextval('rev_seq'), client_id = ?
                         WHERE id = ? AND NOT deleted",
                        [$data->name ?? null, $data->phone ?? null,
                            $canManage && in_array($data->role ?? null, ['appro', 'admin'], true) ? $data->role : null,
                            $canManage && isset($data->active) ? ($data->active ? 'true' : 'false') : null,
                            $clientId, $id]
                    );
                }
                $applied++;

                continue;
            }

            $table = self::TABLES[$col] ?? null;
            if (! $table) {
                continue;
            }
            if ($data === null) {
                if ($table === 'journal') {
                    continue; // le journal ne s'efface jamais
                }
                DB::update("UPDATE {$table} SET deleted = true, rev = nextval('rev_seq'), updated_at = now(), updated_by = ?, client_id = ? WHERE id = ?", [$user->id, $clientId, $id]);
            } else {
                DB::insert(
                    "INSERT INTO {$table} (id, data, updated_by, client_id) VALUES (?, ?::jsonb, ?, ?)
                     ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, deleted = false, rev = nextval('rev_seq'),
                       updated_at = now(), updated_by = EXCLUDED.updated_by, client_id = EXCLUDED.client_id",
                    [$id, json_encode($data, JSON_UNESCAPED_UNICODE), $user->id, $clientId]
                );
            }
            $applied++;
        }

        return ['applied' => $applied, 'meta' => (object) self::applyMeta($meta, $clientId)];
    }

    private static function putMeta(string $key, mixed $value, ?string $clientId): void
    {
        DB::insert(
            "INSERT INTO meta (key, value, client_id) VALUES (?, ?::jsonb, ?)
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, rev = nextval('rev_seq'), client_id = EXCLUDED.client_id",
            [$key, json_encode($value, JSON_UNESCAPED_UNICODE), $clientId]
        );
    }

    private static function applyMeta(object $meta, ?string $clientId): array
    {
        $out = [];
        if (! empty($meta->settings)) {
            self::putMeta('settings', $meta->settings, $clientId);
            $out['settings'] = $meta->settings;
        }
        if (isset($meta->counters) || isset($meta->seq)) {
            // Compteurs de documents : on garde toujours le maximum, pour ne jamais réutiliser un numéro.
            $cur = [];
            foreach (DB::select("SELECT key, value FROM meta WHERE key IN ('counters', 'seq') FOR UPDATE") as $r) {
                $cur[$r->key] = json_decode($r->value, true);
            }
            if (isset($meta->counters)) {
                $merged = $cur['counters'] ?? [];
                foreach ((array) $meta->counters as $k => $v) {
                    $merged[$k] = max((int) ($merged[$k] ?? 0), (int) $v);
                }
                self::putMeta('counters', (object) $merged, $clientId);
                $out['counters'] = (object) $merged;
            }
            if (isset($meta->seq)) {
                $seq = max((int) ($cur['seq'] ?? 0), (int) $meta->seq);
                self::putMeta('seq', $seq, $clientId);
                $out['seq'] = $seq;
            }
        }

        return $out;
    }

    /** Remplace toutes les données (restauration d'une sauvegarde, jeu de démonstration). */
    public static function replaceAll(object $user, object $state): void
    {
        foreach (self::TABLES as $table) {
            DB::delete("DELETE FROM {$table}");
        }
        DB::delete("DELETE FROM meta WHERE key IN ('settings', 'counters', 'seq')");
        foreach (self::TABLES as $col => $table) {
            foreach (array_chunk($state->{$col} ?? [], 500) as $chunk) {
                $rows = array_map(fn ($item) => [
                    'id' => (string) $item->id,
                    'data' => json_encode($item, JSON_UNESCAPED_UNICODE),
                    'updated_by' => $user->id,
                ], $chunk);
                DB::table($table)->insert($rows);
            }
        }
        self::applyMeta((object) [
            'settings' => $state->settings ?? null,
            'counters' => $state->counters ?? new \stdClass,
            'seq' => $state->seq ?? 0,
        ], null);
        self::putMeta('generation', bin2hex(random_bytes(8)), null);
    }
}
