<?php

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/*
 * Premier administrateur (à lancer après « php artisan migrate »).
 * - ADMIN_EMAIL / ADMIN_PASSWORD définis : crée ce compte, ou lui redonne ce mot de passe
 *   si son mot de passe date de l'ancien serveur Node (format incompatible).
 * - Sinon, en local uniquement : comptes de démonstration admin123 / appro123.
 */
Artisan::command('togi:admin', function () {
    $email = env('ADMIN_EMAIL');
    $password = env('ADMIN_PASSWORD');

    if ($email && $password) {
        if (strlen($password) < 12) {
            $this->error('ADMIN_PASSWORD doit contenir au moins 12 caractères.');

            return 1;
        }
        $u = DB::selectOne('SELECT id, password_hash FROM utilisateurs WHERE lower(email) = lower(?)', [$email]);
        if (! $u) {
            DB::insert(
                "INSERT INTO utilisateurs (id, email, name, role, active, password_hash) VALUES (?, ?, ?, 'admin', true, ?)",
                [DB::selectOne("SELECT 1 AS x FROM utilisateurs WHERE id = 'u-admin'") ? 'u-'.bin2hex(random_bytes(6)) : 'u-admin',
                    $email, env('ADMIN_NAME', 'Administrateur'), Hash::make($password)]
            );
            $this->info("Administrateur créé : {$email}");
        } elseif (! str_starts_with($u->password_hash, '$2y$')) {
            DB::update("UPDATE utilisateurs SET password_hash = ?, active = true, deleted = false, rev = nextval('rev_seq') WHERE id = ?", [Hash::make($password), $u->id]);
            $this->info("Mot de passe de {$email} converti au format Laravel.");
        } else {
            $this->line("Administrateur {$email} déjà en place.");
        }

        return 0;
    }

    if (! app()->environment('local')) {
        $this->error('Définissez ADMIN_EMAIL et ADMIN_PASSWORD (les comptes de démonstration sont interdits en ligne).');

        return 1;
    }
    $demo = [
        ['u-admin', 'admin@togi.dz', 'Responsable administration', 'admin', 'admin123'],
        ['u-appro', 'appro@togi.dz', 'Responsable approvisionnements', 'appro', 'appro123'],
    ];
    foreach ($demo as [$id, $mail, $name, $role, $pw]) {
        $u = DB::selectOne('SELECT password_hash FROM utilisateurs WHERE id = ?', [$id]);
        if (! $u) {
            DB::insert('INSERT INTO utilisateurs (id, email, name, role, active, password_hash) VALUES (?, ?, ?, ?, true, ?)', [$id, $mail, $name, $role, Hash::make($pw)]);
        } elseif (! str_starts_with($u->password_hash, '$2y$')) {
            DB::update('UPDATE utilisateurs SET password_hash = ? WHERE id = ?', [Hash::make($pw), $id]);
        }
    }
    $this->info('Comptes de démonstration prêts (admin123 / appro123) — poste local uniquement.');

    return 0;
})->purpose('Crée ou met à jour le premier administrateur TOGI Stock');
