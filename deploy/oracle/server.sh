#!/bin/bash
# Läuft AUF dem Testserver als Benutzer deploy (per SSH aus deploy-test.yml / wartung-test.yml), Ordner /opt/planer-lager.
# Aufruf: bash server.sh <aktion> [argumente]; Geheimnisse kommen nur über stdin, nie als Argument.
# Ausgaben landen in öffentlichen Actions-Logs: nie .env oder Passwörter ausgeben, Logs werden gefiltert.
set -euo pipefail
cd /opt/planer-lager
AKTION="${1:-status}"
C=(docker compose -p lager-test -f docker-compose.yml -f test.override.yml)

# Ersetzt geheime Werte aus .env (Passwörter, Schlüssel, Token) durch *** – für Logs und Fehlerausgaben.
gefiltert() {
  if [ -f .env ]; then
    local muster; muster=$(sed -n -E 's/^[A-Z_]*(PASSWORT|SCHLUESSEL|TOKEN)[A-Z_]*=(.{12,})$/\2/p' .env | sed 's/[][\.*^$/|+?(){}]/\\&/g' | paste -sd'|' -)
    if [ -n "$muster" ]; then sed -E "s/($muster)/***/g"; return; fi
  fi
  cat
}
setze() { # Schlüssel Wert in .env setzen/ersetzen
  if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi
}
setze_neu() { # Zufallswert nur setzen, wenn der Schlüssel fehlt (Passwörter bleiben über Bespielen hinweg)
  grep -q "^$1=" .env || echo "$1=$(openssl rand -hex 32)" >> .env
}
wert() { sed -n "s/^$1=//p" .env; }

# WordPress (Scrollplaner-Tests) unter /wordpress/: Testzugang-Plugin, .htaccess, Installation beim ersten Mal.
wp_einrichten() {
  local W=("${C[@]}" exec -T -u www-data wordpress)
  for i in $(seq 1 60); do "${W[@]}" test -f wp-config.php 2>/dev/null && break; sleep 2; done
  "${W[@]}" test -f wp-config.php || { echo "WordPress: wp-config.php fehlt nach 2 min"; return 1; }
  "${W[@]}" mkdir -p wp-content/mu-plugins
  "${W[@]}" sh -c 'cat > wp-content/mu-plugins/pl-testzugang.php' < wordpress/pl-testzugang.php
  "${W[@]}" sh -c 'cat > .htaccess' < wordpress/htaccess
  "${W[@]}" sh -c 'cat > /tmp/einrichten.php' < wordpress/einrichten.php
  wert WP_ADMIN_PASSWORT | "${W[@]}" php /tmp/einrichten.php installieren 2>&1 | gefiltert
}

bespielen() {
  local tag="$1" zurueck="$2" domain="$3" gh_user="$4" token gh_token
  read -r token; read -r gh_token
  umask 077
  if [ ! -f .env ]; then
    echo "Erzeuge .env (neue Zufallspasswörter)"
    { echo "POSTGRES_PASSWORT=$(openssl rand -hex 32)"; echo "BACKUP_SCHLUESSEL=$(openssl rand -hex 32)"
      echo "ADMIN_PASSWORT=$(openssl rand -hex 32)"; echo "DOMAIN=$domain"; echo "ADMIN_BENUTZER=admin"; echo "LAGER_MODUS=test"; } > .env
  fi
  chmod 600 .env
  setze SERVER_IMAGE "ghcr.io/nomisimo/planer-lager-server:$tag"
  setze LAGER_TEST_TOKEN "$token"
  setze_neu WP_DB_PASSWORT; setze_neu WP_ADMIN_PASSWORT
  # Speicher: AMD-Micro (1 GB) knapp, A1 (12 GB) großzügig
  if [ "$(awk '/MemTotal/ {print $2}' /proc/meminfo)" -gt 4000000 ]; then
    setze PG_SPEICHER 2g; setze SERVER_SPEICHER 2g; setze CADDY_SPEICHER 256m; setze SERVER_HEAP_MB 1536
    setze WP_SPEICHER 512m; setze WPDB_SPEICHER 512m
  else
    setze PG_SPEICHER 256m; setze SERVER_SPEICHER 384m; setze CADDY_SPEICHER 64m; setze SERVER_HEAP_MB 256
    setze WP_SPEICHER 192m; setze WPDB_SPEICHER 192m
  fi
  printf '%s' "$gh_token" | docker login ghcr.io -u "$gh_user" --password-stdin >/dev/null
  "${C[@]}" pull -q
  docker logout ghcr.io >/dev/null
  if [ "$zurueck" = "true" ]; then
    # Nur die Lager-Daten; WordPress (wp_daten, wp_db) und Zertifikate bleiben
    echo "Zurücksetzen: Container stoppen, Lager-Daten löschen"; "${C[@]}" down
    docker volume rm lager-test_pg_daten lager-test_server_daten >/dev/null 2>&1 || true
  fi
  "${C[@]}" up -d --remove-orphans --no-build
  wp_einrichten
  docker image prune -f >/dev/null
  docker image inspect "ghcr.io/nomisimo/planer-lager-server:$tag" --format '{{range .Config.Env}}{{println .}}{{end}}' | grep -E '^LAGER_(VERSION|COMMIT)=' | sed 's/^/IMAGE_/'
}

status() {
  echo "== Container"; "${C[@]}" ps --format 'table {{.Service}}\t{{.State}}\t{{.Status}}' 2>&1 | gefiltert
  echo "== Speicherplatz"; df -h / /var/lib/docker 2>/dev/null | uniq
  echo "== Arbeitsspeicher"; free -m
  echo "== Laufzeit"; uptime
  echo "== Docker-Volumes"; docker volume ls --filter name=lager-test --format '{{.Name}}'
}

case "$AKTION" in
  bespielen) shift; bespielen "$@" ;;
  pruefen) echo "== Docker"; docker info --format 'Docker {{.ServerVersion}}, {{.NCPU}} CPU, {{.MemTotal}} Byte, {{.OperatingSystem}} ({{.Architecture}})'; df -h /; free -m ;;
  status) status ;;
  logs) "${C[@]}" logs --no-color --tail 300 2>&1 | gefiltert ;;
  fehler) "${C[@]}" ps 2>&1 | gefiltert; "${C[@]}" logs --no-color --tail 200 2>&1 | gefiltert ;;
  aufraeumen) docker system prune -af; df -h / ;;
  neustart) "${C[@]}" down; "${C[@]}" up -d --no-build; sleep 5; "${C[@]}" ps --format 'table {{.Service}}\t{{.State}}\t{{.Status}}' ;;
  sicherung) "${C[@]}" exec -T server node packages/server/src/cli.js sicherung 2>&1 | gefiltert ;;
  sam-zugang)
    domain=$(sed -n 's/^DOMAIN=//p' .env)
    pw=$("${C[@]}" exec -T server node packages/server/src/cli.js einmal-zugang sam Administrator)
    umask 077
    printf 'Planer-Lager Testserver\nAdresse:      https://%s/\nBenutzername: sam\nPasswort:     %s\n\nBeim ersten Login vergibst du ein eigenes Passwort und richtest die Zwei-Faktor-Anmeldung ein.\nDiese Datei danach löschen.\n' "$domain" "$pw" > sam-zugang.txt
    chmod 600 sam-zugang.txt
    unset pw
    echo "sam-zugang.txt angelegt (nur für deploy lesbar)." ;;
  wp-zuruecksetzen)
    echo "WordPress: Container und Daten löschen, neu installieren"
    "${C[@]}" rm -sf wordpress wpdb
    docker volume rm lager-test_wp_daten lager-test_wp_db >/dev/null 2>&1 || true
    "${C[@]}" up -d --no-build wordpress
    wp_einrichten ;;
  wp-zugang)
    pw=$(openssl rand -hex 16)
    "${C[@]}" exec -T -u www-data wordpress sh -c 'cat > /tmp/einrichten.php' < wordpress/einrichten.php
    printf '%s\n' "$pw" | "${C[@]}" exec -T -u www-data wordpress php /tmp/einrichten.php passwort
    domain=$(wert DOMAIN)
    umask 077
    printf 'WordPress Testserver\nAdresse:      https://%s/wordpress/wp-admin/\nBenutzername: admin\nPasswort:     %s\n\nDiese Datei danach löschen.\n' "$domain" "$pw" > wp-zugang.txt
    chmod 600 wp-zugang.txt
    setze WP_ADMIN_PASSWORT "$pw"; unset pw
    echo "wp-zugang.txt angelegt (nur für deploy lesbar)." ;;
  *) echo "Unbekannte Aktion: $AKTION"; exit 1 ;;
esac
