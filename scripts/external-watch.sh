#!/usr/bin/env bash
# Checks the public surface from outside the cluster (ADR-0032). Exits 1 when a check still fails after every attempt.
set -euo pipefail

SITE=wordsparrow.io
ATTEMPTS="${ATTEMPTS:-4}"
PAUSE_SECONDS="${PAUSE_SECONDS:-60}"
MIN_CERT_DAYS="${MIN_CERT_DAYS:-14}"

# The daily list is never cached at the edge and reads the database, so it covers the ingress, the API and Postgres.
CHECKS="${CHECKS:-
url https://$SITE/
url https://www.$SITE/
url https://api.$SITE/v1/health
url https://api.$SITE/v1/puzzles/daily/list
url https://auth.$SITE/v1/health
url https://game.$SITE/v1/health
url https://billing.$SITE/v1/health
url https://survey.$SITE/v1/health
cert $SITE $SITE:443
cert api.$SITE game.$SITE:443
cert auth.$SITE game.$SITE:443
cert game.$SITE game.$SITE:443
cert billing.$SITE billing.$SITE:443
cert survey.$SITE survey.$SITE:443
cert otlp.$SITE otlp.$SITE:443
cert analytics.$SITE analytics.$SITE:443
}"

check_url() {
  curl -fsSL --max-time 8 -o /dev/null -w "%{http_code} in %{time_total}s\n" "$1" 2>&1
}

# api and auth are proxied (ADR-0089): asked by their own name, they would show Cloudflare's certificate, so `$2` names a direct host.
check_cert() {
  local pem end days
  pem=$(timeout 8 openssl s_client -connect "$2" -servername "$1" -verify_return_error -verify_hostname "$1" </dev/null 2>/dev/null) \
    || { echo "certificate of $1 is invalid or $2 does not answer"; return 1; }
  end=$(openssl x509 -noout -enddate <<<"$pem" | cut -d= -f2)
  days=$((($(date -d "$end" +%s) - $(date +%s)) / 86400))
  if ((days < MIN_CERT_DAYS)); then
    echo "certificate of $1 expires in $days days"
    return 1
  fi
  echo "certificate valid for $days days"
}

pending=$(sed '/^$/d' <<<"$CHECKS")
for ((attempt = 1; attempt <= ATTEMPTS; attempt++)); do
  echo "attempt $attempt/$ATTEMPTS"
  failed=""
  while read -r kind target ingress; do
    if message=$("check_$kind" "$target" "$ingress"); then
      echo "ok    $target: $message"
    else
      echo "FAIL  $target: $message"
      failed+="$kind $target $ingress"$'\n'
    fi
  done <<<"$pending"
  [ -z "$failed" ] && exit 0
  pending=${failed%$'\n'}
  if ((attempt < ATTEMPTS)); then sleep "$PAUSE_SECONDS"; fi
done

while read -r kind target _; do
  echo "::error::$kind check of $target failed $ATTEMPTS times"
done <<<"$pending"
exit 1
