#!/bin/bash
# Повторная выдача SSL для wealth.nighttech.ru (когда Let's Encrypt снова доступен).
set -e
DOMAIN=wealth.nighttech.ru
WEBROOT=/var/www/$DOMAIN

sudo certbot certonly --webroot -w "$WEBROOT" -d "$DOMAIN" \
  --non-interactive --agree-tos -m admin@nighttech.ru

sudo certbot --nginx -d "$DOMAIN" --non-interactive --redirect
sudo nginx -t && sudo systemctl reload nginx
echo "OK: https://$DOMAIN"
