set -eu
now=$(date -u +%s)
failed=0
kubectl get backups.postgresql.cnpg.io -o json > /tmp/backups.json
for cluster in $CLUSTERS; do
  last=$(jq -r --arg c "$cluster" '[.items[] | select(.spec.cluster.name == $c and .status.phase == "completed") | .status.stoppedAt | fromdateiso8601] | max // 0' /tmp/backups.json)
  age=$(( (now - last) / 3600 ))
  archiving=$(kubectl get clusters.postgresql.cnpg.io "$cluster" -o json | jq -r '[.status.conditions[]? | select(.type == "ContinuousArchiving") | .status] | first // "Unknown"')
  if [ "$last" -eq 0 ]; then
    echo "backup-check failed kind=freshness cluster=$cluster reason=no-completed-backup"
    failed=1
  elif [ "$age" -ge "$MAX_AGE_HOURS" ]; then
    echo "backup-check failed kind=freshness cluster=$cluster reason=old-backup age_hours=$age"
    failed=1
  elif [ "$archiving" != "True" ]; then
    echo "backup-check failed kind=freshness cluster=$cluster reason=wal-archiving status=$archiving"
    failed=1
  else
    echo "backup-check recent cluster=$cluster age_hours=$age"
  fi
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
