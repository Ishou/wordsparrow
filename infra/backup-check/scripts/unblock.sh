#!/usr/bin/env bash
# CNPG never retries a backup left in walArchivingFailing, and creates no other while it exists (ADR-0125).
set -euo pipefail

cluster=$1
max_wait_seconds=${2:-3600}
poll_seconds=${3:-15}
ns=wordsparrow

archiving=$(kubectl -n "$ns" get clusters.postgresql.cnpg.io "$cluster" \
  -o jsonpath='{.status.conditions[?(@.type=="ContinuousArchiving")].status}')
if [ "$archiving" != True ]; then
  echo "refused: WAL archiving of $cluster is '$archiving', so a new backup would block again"
  exit 1
fi

backups() {
  kubectl -n "$ns" get backups.postgresql.cnpg.io -o json |
    jq -r --arg c "$cluster" '.items[] | select(.spec.cluster.name == $c)
      | [.metadata.name, .metadata.creationTimestamp, .status.phase // "none", .status.error // "none"] | @tsv'
}

day_ago=$(date -u -d '24 hours ago' +%Y-%m-%dT%H:%M:%SZ)
stuck=$(backups | awk -F'\t' -v limit="$day_ago" '$3 == "walArchivingFailing" && $2 < limit { print $1 }')
if [ "$(printf '%s' "$stuck" | grep -c .)" != 1 ]; then
  echo "refused: expected one backup stuck for over a day, found: ${stuck:-none}"
  exit 1
fi

since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
kubectl -n "$ns" delete backups.postgresql.cnpg.io "$stuck"

deadline=$((SECONDS + max_wait_seconds))
last=
while [ "$SECONDS" -lt "$deadline" ]; do
  new=$(backups | awk -F'\t' -v since="$since" '$2 >= since' | sort -t"$(printf '\t')" -k2 | tail -1)
  if [ "$new" != "$last" ]; then
    echo "new backup: ${new:-none}"
    last=$new
  fi
  case $(printf '%s' "$new" | cut -f3) in
    completed) exit 0 ;;
    failed | walArchivingFailing) exit 1 ;;
  esac
  sleep "$poll_seconds"
done
echo "no backup completed within ${max_wait_seconds}s"
exit 1
