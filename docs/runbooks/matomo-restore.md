# Restore the audience statistics (Matomo)

The `matomo-backup` CronJob (namespace `wordsparrow`, chart `infra/matomo`) dumps
the Matomo database every night at 03:41 UTC, restores the dump into a private
server to prove it, then stores it in `bliss-cnpg-backups` under `matomo/`, for
30 days (ADR-0125, 2026-12-31 amendment). A restore loses at most the visits
since the last dump.

The dump holds the statistics, sites, users and settings. It does not hold
`config.ini.php` or added plugins: they are on Matomo's own volume, and §3
recreates them.

## 1. Take a dump now

Before updating Matomo or changing the MariaDB image, and before a restore
whenever the database still answers:

```sh
kubectl -n wordsparrow create job --from=cronjob/matomo-backup matomo-backup-manual
kubectl -n wordsparrow logs -f job/matomo-backup-manual --all-containers --pod-running-timeout=5m
kubectl -n wordsparrow delete job matomo-backup-manual
```

The last line logged must be `backup-check ok kind=matomo key=…`.

## 2. Restore the database

Read the bucket's key pair from the cluster, then choose a dump and download it:

```sh
key() { kubectl -n wordsparrow get secret cnpg-backup-creds -o jsonpath="{.data.$1}" | base64 -d; }
export AWS_ACCESS_KEY_ID="$(key ACCESS_KEY_ID)" AWS_SECRET_ACCESS_KEY="$(key ACCESS_SECRET_KEY)"
export AWS_ENDPOINT_URL=https://fsn1.your-objectstorage.com AWS_DEFAULT_REGION=fsn1
aws s3 ls s3://bliss-cnpg-backups/matomo/
aws s3 cp s3://bliss-cnpg-backups/matomo/<name>.sql.gz matomo.sql.gz
gzip -t matomo.sql.gz
```

If the MariaDB disk is lost, delete its claim and its pod first. The pod starts
on an empty disk with the same user and password, which are in the
`matomo-credentials` Secret:

```sh
kubectl -n matomo delete pvc data-matomo-mariadb-0 --wait=false
kubectl -n matomo delete pod matomo-mariadb-0
```

Stop Matomo, replace the database, start Matomo again. Visits are not counted
meanwhile; the site itself is not affected.

```sh
kubectl -n matomo scale deployment/matomo-app --replicas=0
kubectl -n matomo exec matomo-mariadb-0 -- sh -c \
  'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -e "DROP DATABASE IF EXISTS $MARIADB_DATABASE; CREATE DATABASE $MARIADB_DATABASE"'
gunzip -c matomo.sql.gz | kubectl -n matomo exec -i matomo-mariadb-0 -- sh -c \
  'mariadb -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE"'
kubectl -n matomo scale deployment/matomo-app --replicas=1
rm matomo.sql.gz
```

After a failed Matomo update, the code on the volume is still the new one: it asks
to update the database again at the first visit of the admin screen.

## 3. Recreate Matomo's own volume

Only if that disk is lost too. Restore the database first (§2).

1. Read the version the dump comes from. The image must carry the same version or
   a newer one (`matomo.image` in `infra/matomo/values.yaml` and `values-prod.yaml`):

   ```sh
   kubectl -n matomo exec matomo-mariadb-0 -- sh -c \
     'mariadb -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE" -e "SELECT option_value FROM matomo_option WHERE option_name = \"version_core\""'
   ```

2. Delete the claim `matomo-app` and the pod, then run the `deploy-matomo`
   workflow, which creates the claim again.
3. Open <https://analytics.wordsparrow.io>. In the installer, keep the database
   settings; the prefix must be that of the restored tables (`matomo_`). Choose
   **Reuse the existing tables**, never "Delete the detected tables".
4. On the last page, keep the anonymisation of IP addresses ticked.
5. Install again any plugin that had been added, and create new API tokens: the
   old ones depend on the lost `config.ini.php`. Passwords still work.

## 4. Check

- The report of the day before the dump shows its visits.
- **Settings → Privacy** still anonymises 2 bytes of the address and deletes
  visits after 365 days. A restore brings back visits deleted since the dump;
  Matomo deletes them again at its next cleanup.
- A visit to the site appears in the real-time report.

## When the alert fires

`BlissBackupCheckFailed` with `kind=matomo` names the step in `reason=`. With
`check=matomo-backup`, the job is missing or has not succeeded for two days: look
at the CronJob in the `wordsparrow` namespace. With `reason=lock` or `expiry`, the
new dump is stored, but the bucket locks objects for longer than
`backup.retentionDays`, or old dumps could not be deleted.
