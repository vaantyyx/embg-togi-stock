# API TOGI Stock (Laravel 13) — image construite par Render, rien à installer sur le poste.
# php:8.5-cli suit la dernière version corrective de PHP 8.5 (8.5.14 au 18/12/2026, correctifs de sécurité du 17/12).
FROM php:8.5-cli

RUN apt-get update \
 && apt-get install -y --no-install-recommends libpq-dev libzip-dev libicu-dev unzip \
 && docker-php-ext-install pdo_pgsql intl zip opcache \
 && rm -rf /var/lib/apt/lists/* \
 && mv "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"
COPY docker/php.ini "$PHP_INI_DIR/conf.d/togi.ini"
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --no-interaction --prefer-dist
COPY . .
RUN composer dump-autoload --optimize --no-dev \
 && mkdir -p storage/framework/cache/data storage/framework/views storage/logs bootstrap/cache \
 && chown -R www-data:www-data storage bootstrap/cache

USER www-data
ENV PORT=10000
EXPOSE 10000
CMD ["sh", "docker/start.sh"]
