set -eu
now=$(date -u +%s)
failed=0
# Read in raw pages: one full list outgrows the memory limit as backup records accumulate.
next=""
: > /tmp/backups
: > /tmp/attempts
while :; do
  kubectl get --raw "/apis/postgresql.cnpg.io/v1/namespaces/$NAMESPACE/backups?limit=100&continue=$next" > /tmp/page.json
  jq -r '.items[] | select(.status.phase == "completed") | "\(.spec.cluster.name) \(.status.stoppedAt | fromdateiso8601)"' /tmp/page.json >> /tmp/backups
  jq -r '.items[] | [.spec.cluster.name, .metadata.creationTimestamp, .status.phase // "none", .status.startedAt // "none", .status.error // "none"] | @tsv' /tmp/page.json >> /tmp/attempts
  next=$(jq -r '.metadata.continue // ""' /tmp/page.json)
  [ -n "$next" ] || break
done
for cluster in $CLUSTERS; do
  last=$(awk -v c="$cluster" '$1 == c && $2 > max { max = $2 } END { print max + 0 }' /tmp/backups)
  age=$(( (now - last) / 3600 ))
  archiving=$(kubectl get clusters.postgresql.cnpg.io "$cluster" -o json | jq -r '[.status.conditions[]? | select(.type == "ContinuousArchiving") | .status] | first // "Unknown"')
  if [ "$last" -eq 0 ]; then
    echo "backup-check failed kind=freshness cluster=$cluster reason=no-completed-backup"
    failed=1
  elif [ "$age" -ge "$MAX_AGE_HOURS" ]; then
    echo "backup-check failed kind=freshness cluster=$cluster reason=old-backup age_hours=$age wal_archiving=$archiving"
    failed=1
  elif [ "$archiving" != "True" ]; then
    echo "backup-check failed kind=freshness cluster=$cluster reason=wal-archiving status=$archiving"
    failed=1
  else
    echo "backup-check recent cluster=$cluster age_hours=$age"
    continue
  fi
  awk -F '\t' -v c="$cluster" '$1 == c { count[$3]++; if ($2 > created) { created = $2; last = "phase=" $3 " started=" $4 " error=" $5 } }
    END { if (created) print "backup-check last-attempt cluster=" c " created=" created " " last; for (p in count) print "backup-check attempts cluster=" c " phase=" p " count=" count[p] }' /tmp/attempts
done
# A restore check that never ran logs nothing, so its age is checked here; a new one gets a full period first.
for check in $RESTORE_CHECKS; do
  age=$(kubectl get cronjobs.batch "$check" -o json | jq -r --argjson now "$now" '($now - ((.status.lastSuccessfulTime // .metadata.creationTimestamp) | fromdateiso8601)) / 86400 | floor')
  if [ "$age" -ge "$MAX_RESTORE_AGE_DAYS" ]; then
    echo "backup-check failed kind=restore check=$check reason=no-recent-success age_days=$age"
    failed=1
  fi
done
[ "$failed" -eq 0 ] || exit 1
echo "backup-check ok kind=freshness"
