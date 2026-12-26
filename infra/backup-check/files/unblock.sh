set -eu
now=$(date -u +%s)
list_backups() {
  # Same paging as the freshness check, for the same memory limit.
  next=""
  : > /tmp/backups
  while :; do
    kubectl get --raw "/apis/postgresql.cnpg.io/v1/namespaces/$NAMESPACE/backups?limit=100&continue=$next" > /tmp/page.json
    jq -r --arg c "$CLUSTER" '.items[] | select(.spec.cluster.name == $c) | [.metadata.name, (.metadata.creationTimestamp | fromdateiso8601), .status.phase // "none", .status.error // "none"] | @tsv' /tmp/page.json >> /tmp/backups
    next=$(jq -r '.metadata.continue // ""' /tmp/page.json)
    [ -n "$next" ] || break
  done
}
archiving=$(kubectl get clusters.postgresql.cnpg.io "$CLUSTER" -o json | jq -r '[.status.conditions[]? | select(.type == "ContinuousArchiving") | .status] | first // "Unknown"')
if [ "$archiving" != "True" ]; then
  echo "backup-unblock refused cluster=$CLUSTER reason=wal-archiving status=$archiving"
  exit 1
fi
list_backups
stuck=$(awk -F '\t' -v limit="$((now - 86400))" '$3 == "walArchivingFailing" && $2 < limit { print $1 }' /tmp/backups)
count=$(printf '%s\n' "$stuck" | awk 'NF { n++ } END { print n + 0 }')
if [ "$count" -ne 1 ]; then
  echo "backup-unblock refused cluster=$CLUSTER reason=expected-one-stuck-backup found=$count"
  exit 1
fi
# Waiting for the deletion needs the watch permission, which this account lacks.
kubectl delete --wait=false backups.postgresql.cnpg.io "$stuck"
echo "backup-unblock deleted cluster=$CLUSTER backup=$stuck"
deadline=$((now + WAIT_SECONDS))
seen=""
while [ "$(date -u +%s)" -lt "$deadline" ]; do
  list_backups
  latest=$(awk -F '\t' -v since="$now" '$2 >= since && $2 >= created { created = $2; line = "backup=" $1 " phase=" $3 " error=" $4 } END { print line }' /tmp/backups)
  if [ "$latest" != "$seen" ]; then
    printf '%s\n' "backup-unblock new cluster=$CLUSTER $latest"
    seen=$latest
  fi
  case "$latest" in
    *" phase=completed "*) echo "backup-unblock ok cluster=$CLUSTER"; exit 0 ;;
    *" phase=failed "* | *" phase=walArchivingFailing "*) exit 1 ;;
  esac
  sleep "$POLL_SECONDS"
done
echo "backup-unblock failed cluster=$CLUSTER reason=no-backup-in-time"
exit 1
