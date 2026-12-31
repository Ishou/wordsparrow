set -eu
fail() {
  echo "backup-check failed kind=matomo reason=$1"
  exit 1
}
# Not a setting: another prefix could reach the Postgres backups of the same bucket.
prefix=matomo
key="$prefix/$(date -u +%Y-%m-%dT%H%M%SZ).sql.gz"
aws s3 cp --only-show-errors /work/dump.sql.gz "s3://$BUCKET/$key" || fail upload
aws s3 cp --only-show-errors "s3://$BUCKET/$key" /work/stored.sql.gz || fail download
cmp /work/dump.sql.gz /work/stored.sql.gz || fail stored-copy-differs

# A lock longer than the retention would otherwise only show when the first dump expires.
lock_days=""
if aws s3api get-object-lock-configuration --bucket "$BUCKET" --output json > /tmp/lock.json 2> /tmp/lock.err; then
  lock_days=$(jq -r '.ObjectLockConfiguration.Rule.DefaultRetention // {} | (.Days // 0) + (.Years // 0) * 366' /tmp/lock.json) || lock_days=""
elif grep -q ObjectLockConfigurationNotFound /tmp/lock.err; then
  lock_days=0
elif aws s3api get-object-retention --bucket "$BUCKET" --key "$key" --output json > /tmp/lock.json 2>> /tmp/lock.err; then
  lock_days=$(jq -r '((.Retention.RetainUntilDate[0:19] + "Z" | fromdateiso8601) - now) / 86400 | ceil' /tmp/lock.json) || lock_days=""
elif grep -q NoSuchObjectLockConfiguration /tmp/lock.err; then
  lock_days=0
fi
[ -n "$lock_days" ] || echo "matomo bucket lock unreadable: $(tr '\n' ' ' < /tmp/lock.err)"

# The bucket keeps versions: only deleting each version by its id removes the data.
aws s3api list-object-versions --bucket "$BUCKET" --prefix "$prefix/" --output json > /tmp/versions.json || fail list
jq -r --argjson limit "$(( $(date -u +%s) - RETENTION_DAYS * 86400 ))" '
  (.Versions[]?, .DeleteMarkers[]?)
  | select((.LastModified[0:19] + "Z" | fromdateiso8601) < $limit)
  | [.Key, .VersionId] | @tsv' /tmp/versions.json > /tmp/expired || fail list
kept=0
while IFS="$(printf '\t')" read -r old version; do
  aws s3api delete-object --bucket "$BUCKET" --key "$old" --version-id "$version" > /dev/null || kept=$((kept + 1))
done < /tmp/expired
[ "${lock_days:-0}" -le "$RETENTION_DAYS" ] || fail "lock lock_days=$lock_days retention_days=$RETENTION_DAYS stored=$key"
[ "$kept" -eq 0 ] || fail "expiry kept=$kept stored=$key"
echo "backup-check ok kind=matomo key=$key bytes=$(wc -c < /work/dump.sql.gz) expired=$(wc -l < /tmp/expired) lock_days=${lock_days:-unknown}"
