set -eu
for attempt in 1 2 3 4 5 6; do
  if answer=$(psql "$RESTORED_URI" -v ON_ERROR_STOP=1 -tAc "$QUERY"); then
    if [ "$answer" = "t" ]; then
      echo "backup-check ok kind=restore cluster=$SOURCE"
      exit 0
    fi
    echo "backup-check failed kind=restore cluster=$SOURCE reason=stale-or-empty-data"
    exit 1
  fi
  sleep 10
done
echo "backup-check failed kind=restore cluster=$SOURCE reason=query"
exit 1
