FROM ubuntu:22.04
LABEL Author="Yash Talaiche" Description="A comprehensive docker image to run Apache-2.4 PHP-8.4 applications like Wordpress, Laravel, etc"

WORKDIR /var/www/html
# Stop dpkg-reconfigure tzdata from prompting for input
ENV DEBIAN_FRONTEND=noninteractive

# Install apache and php8
RUN apt-get update && apt install -qq -y software-properties-common
RUN add-apt-repository ppa:ondrej/php

#dependency
RUN apt-get update && \
    apt-get -y install \
        apache2 \
        php8.4 \
        git \
        sqlite3 \
        unzip \
        libsqlite3-dev \
        libapache2-mod-php8.4  \
        libapache2-mod-auth-openidc \
        libcap2-bin \
        supervisor \
        cron \
        nano

RUN apt-get update && \
    apt-get -y install \
        apache2 \
        php8.4 \
        libapache2-mod-php8.4 \
        php8.4-cli \
        php8.4-common \
        php8.4-mysql \
        php8.4-pgsql \
        php8.4-sqlite3 \
        php8.4-xml \
        php8.4-curl \
        php8.4-gd \
        php8.4-imagick \
        php8.4-dev \
        php8.4-imap \
        php8.4-mbstring \
        php8.4-opcache \
        php8.4-soap \
        php8.4-zip \
        php8.4-bcmath \
        php8.4-intl
    
#install composer
RUN curl -sS https://getcomposer.org/installer | php -- --install-dir=/usr/local/bin --filename=composer

# Setup apache
RUN a2enmod rewrite headers expires ext_filter

# Override default apache and php config
COPY .docker/000-default.conf /etc/apache2/sites-available
COPY .docker/local.ini /etc/php/8.4/apache2/conf.d

RUN crontab -l | { cat; echo "* * * * * cd /var/www/html && php artisan schedule:run >> /var/log/cron.log 2>&1"; } | crontab -


COPY . /var/www/html
RUN composer install --no-interaction
RUN chmod -R 775 /var/www/html/storage /var/www/html/bootstrap/cache
#setup superviser
COPY .docker/laravel-worker.conf /etc/supervisor/conf.d/laravel-worker.conf
COPY .docker/start.sh /usr/local/bin/start.sh

RUN apt-get install dos2unix -y && dos2unix -k -o /usr/local/bin/start.sh && chmod +x /usr/local/bin/start.sh

EXPOSE 80 8080

CMD ["/usr/local/bin/start.sh"]