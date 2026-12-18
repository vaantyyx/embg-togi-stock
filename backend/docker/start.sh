#!/bin/sh
# Démarrage sur Render : schéma, administrateur, cache de configuration, serveur.
set -e

# Clé d'application : l'API n'utilise ni cookies ni sessions chiffrées ; une clé est générée si absente.
if [ -z "$APP_KEY" ]; then
  export APP_KEY="$(php artisan key:generate --show --no-ansi)"
fi

php artisan migrate --force --no-interaction
php artisan togi:admin          # avant config:cache (lit ADMIN_EMAIL / ADMIN_PASSWORD)
php artisan config:cache
php artisan route:cache

# Serveur PHP intégré avec plusieurs processus (requêtes courtes : la synchro interroge toutes les 3 s).
export PHP_CLI_SERVER_WORKERS="${PHP_CLI_SERVER_WORKERS:-8}"
cd public  # le routeur de Laravel sert index.php depuis le dossier courant
exec php -S "0.0.0.0:${PORT}" ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php
