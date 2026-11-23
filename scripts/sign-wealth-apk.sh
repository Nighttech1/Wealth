#!/usr/bin/env bash
set -euo pipefail
stage=$1
keys=/opt/wealth/android-signing
install -d -m 700 "$keys"
if [[ -f "$stage/wealth-sign.gz" ]]; then gzip -dc "$stage/wealth-sign.gz" | docker load; fi
docker image inspect wealth-apk-signer:17 >/dev/null
docker run --rm --network none -v "$keys:/keys" -v "$stage:/stage" wealth-apk-signer:17 sh -eu -c '
  umask 077
  if [ ! -s /keys/store.p12 ]; then
    if [ ! -s /keys/pass ]; then head -c 48 /dev/urandom | base64 > /keys/pass; fi
    keytool -genkeypair -storetype PKCS12 -keystore /keys/next.p12 -alias wealth -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Wealth SMS" -storepass:file /keys/pass
    mv /keys/next.p12 /keys/store.p12
  fi
  java -jar /opt/apksigner.jar sign --ks /keys/store.p12 --ks-pass file:/keys/pass --out /stage/signed.apk /stage/wealth.apk
  java -jar /opt/apksigner.jar verify --verbose --print-certs /stage/signed.apk
'
install -d -m 700 /opt/wealth/downloads
install -m 600 "$stage/signed.apk" /opt/wealth/downloads/wealth-sms.apk.next
mv /opt/wealth/downloads/wealth-sms.apk.next /opt/wealth/downloads/wealth-sms.apk
# Publish only after the site's protected HTTPS root is active.
if [[ "$(curl --max-time 12 -s -o /dev/null -w '%{http_code}' https://wealth.nighttech.ru/ || true)" == 303 ]] && grep -q '# wealth-owner-login' /etc/nginx/sites-enabled/wealth.nighttech.ru; then
  install -d -m 755 /var/www/wealth.nighttech.ru/downloads
  install -m 644 "$stage/signed.apk" /var/www/wealth.nighttech.ru/downloads/wealth-sms.apk.next
  mv /var/www/wealth.nighttech.ru/downloads/wealth-sms.apk{.next,}
fi
sha256sum /opt/wealth/downloads/wealth-sms.apk
