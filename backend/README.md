# TOGI Stock — backend (Laravel 13 / PHP 8.5)

API qui partage les données entre l'application de bureau (Windows) et l'application Android.

```
App PC / Android (React + Tauri)  ⇄  API Laravel (/api/*)  ⇄  PostgreSQL (local ou Supabase)
```

## Versions
- **Laravel 13.48** (correctifs de sécurité de novembre 2026 inclus à partir de 13.43) — `composer audit` : aucune alerte.
- **PHP 8.5.14** (correctifs de sécurité du 17/12/2026). Sur Render : image officielle `php:8.5-cli`.

## API
| Méthode | Route | Rôle |
|---|---|---|
| GET | `/api/health` | état du service et de la base |
| POST | `/api/login`, `/api/register` | connexion (jeton Bearer), demande de compte (validée par un admin) |
| GET | `/api/me`, `/api/state` | utilisateur courant, toutes les données |
| GET | `/api/changes?since=REV` | changements des autres appareils (l'app interroge toutes les 3 s) |
| POST | `/api/sync` | envoi des modifications de l'appareil |
| POST | `/api/users/{id}/password`, `/api/logout` | mot de passe, déconnexion |
| POST | `/api/import` | remplacement complet (admin : sauvegarde, démo) |

Code : [routes/api.php](routes/api.php), [ApiController](app/Http/Controllers/ApiController.php),
[StockStore](app/Support/StockStore.php) (accès aux données), [TokenAuth](app/Http/Middleware/TokenAuth.php).
Schéma SQL : [database/sql/schema.sql](database/sql/schema.sql) (tables JSONB, vues `v_mouvements` / `v_stock`, RLS pour Supabase).

Sécurité : mots de passe bcrypt, jetons aléatoires (table `sessions`), blocage après 10 échecs de connexion
par e-mail / 30 par IP sur 15 min, comptes de démonstration interdits hors poste local.

## Poste local
```bat
scripts\db-start.cmd                       :: démarre PostgreSQL portable
php artisan migrate                        :: crée / met à jour le schéma
php artisan togi:admin                     :: comptes démo (local) ou ADMIN_EMAIL / ADMIN_PASSWORD
php artisan serve --port=3001              :: API sur http://127.0.0.1:3001
cd ..\app && npm run seed:server           :: (facultatif) recharge les données de démonstration
```
PHP 8.5 : `%LOCALAPPDATA%\Programs\php85\php.exe` · Composer : `%LOCALAPPDATA%\Programs\composer\composer.phar`.
Dans l'app : écran de connexion → Configurer → `http://localhost:3001` (PC) ou `http://10.0.2.2:3001` (émulateur).

## En ligne (Render + Supabase)
`render.yaml` (racine du dépôt) décrit le service ; Render construit [Dockerfile](Dockerfile) et lance
[docker/start.sh](docker/start.sh) : migration, administrateur, cache de configuration, serveur.
Secrets à saisir dans Render : `DB_URL` (Supabase, *Session pooler*), `ADMIN_EMAIL`, `ADMIN_PASSWORD`
— ils sont dans `.env.render` sur le poste de développement (jamais versionné).
