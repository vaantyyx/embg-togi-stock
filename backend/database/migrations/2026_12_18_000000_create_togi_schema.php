<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Schéma TOGI Stock (PostgreSQL).
 *
 * Le SQL complet (tables JSONB, vues v_mouvements / v_stock, sécurité RLS pour Supabase)
 * est dans database/sql/schema.sql : il est idempotent, donc sans risque sur une base
 * déjà initialisée (par exemple la base Supabase créée avec l'ancien serveur).
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(file_get_contents(database_path('sql/schema.sql')));

        // Synchronisation par interrogation : on note quel appareil a fait chaque modification,
        // pour ne pas lui renvoyer ses propres changements.
        foreach (['utilisateurs', 'produits', 'depots', 'lots', 'mouvements', 'inventaires', 'journal', 'meta'] as $table) {
            DB::statement("ALTER TABLE {$table} ADD COLUMN IF NOT EXISTS client_id text");
        }
        foreach (['utilisateurs', 'meta'] as $table) {
            DB::statement("CREATE INDEX IF NOT EXISTS {$table}_rev_idx ON {$table} (rev)");
        }
    }

    public function down(): void
    {
        // Les données métier ne sont jamais supprimées par un retour arrière.
    }
};
