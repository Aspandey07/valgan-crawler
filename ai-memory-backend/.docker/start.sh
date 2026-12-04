#!/bin/bash
cd /var/www/html

# Wait for database to be ready (optional but good practice)
sleep 5

echo "Installing dependencies..."
composer install --no-interaction

echo "Running migrations..."
php artisan migrate --force

echo "Clearing caches..."
php artisan config:clear
php artisan cache:clear
php artisan view:clear

echo "Starting cron daemon..."
service cron start

echo "Starting Supervisor (Queues and Reverb)..."
service supervisor start

echo "Starting Apache..."
exec /usr/sbin/apachectl -D FOREGROUND