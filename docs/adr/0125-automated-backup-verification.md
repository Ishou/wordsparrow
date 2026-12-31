# ADR-0125: Backups are verified automatically

## Status

Accepted

## Context

Every Postgres cluster takes a base backup at 02:00 UTC and archives its WAL to
Object Storage (ADR-0010). Nothing reports when that stops, and no restore has
been recorded. On 2026-07-11 four of the five clusters turned out never to have
taken a base backup (ADR-0101). A backup that has not been restored is not known
to work.

## Decision

A chart, `infra/backup-check`, runs two kinds of job in the `wordsparrow`
namespace.

- **Freshness, daily and at each deploy.** For each cluster, the last completed
  base backup must be under 26 hours old and the operator must report continuous
  WAL archiving. Each restore job must also have succeeded in the last nine days,
  because logs are kept for only three.
- **Restore, weekly, one job per cluster.** The job restores the backup into a
  temporary single-instance cluster, waits for it to accept connections, then
  runs one query against the data. For `grid` the query requires a puzzle written
  in the last two days, which also proves that WAL is replayed. For the others it
  requires a successful schema migration, since their tables can be empty.

The temporary cluster is owned by its Job, so Kubernetes removes it when the Job
expires, whether the check passed, failed or was killed. Its volume uses a
dedicated `StorageClass` that deletes the disk; the default one retains it.

Each job logs one line, `backup-check ok …` or `backup-check failed …`. SigNoz
alerts on a failure, and on the absence of a success, so a job that never runs
is reported too.

### Threat model

- **Personal data.** A restore copies production data, including player accounts,
  for at most two hours, in the same namespace, under the same access rules as
  the original. The copy has its own generated password. Jobs log counts only.
- **Write access.** The service account can read backups, clusters and CronJobs, and create
  clusters in the namespace. It cannot delete or change an existing cluster, read
  secrets, or run commands in pods.
- **Deleting backup records.** CNPG creates no scheduled backup while an earlier
  one is stuck in `walArchivingFailing`. A Job started by hand, under its own
  account, deletes that record. RBAC cannot restrict it by phase, so the script
  does: exactly one such record, over a day old, with WAL archiving working. The
  account cannot reach the bucket, so stored backups are safe from it.
- **Backups.** The temporary cluster has no `backup` section, so it never writes
  to the bucket.

### Considered

- **Restoring by hand on a schedule.** Depends on somebody remembering.
- **Comparing row counts with production.** Stronger, but gives the job write
  credentials to the live databases.
- **One job restoring all five.** One slow restore would hide the others.

## Consequences

- A stopped or unusable backup is reported within a day, or a week for a restore
  failure.
- Five short restores a week use about 256 MiB of memory and a 20 GB disk each,
  one at a time.
- This does not cover losing the Hetzner account, which holds both the cluster
  and the bucket (ADR-0010).

## Amendment 2026-12-31: the Matomo database

Matomo keeps its data in MariaDB (ADR-0025), which CNPG does not back up. A
CronJob of the `infra/matomo` chart, `matomo-backup`, does it every night:

1. dump the database and restore the dump into a private MariaDB in the same
   container; it must hold as many tables as the source, and a site;
2. store the dump in the Postgres backups' bucket, under `matomo/`, and compare
   the stored copy with it;
3. delete every version of the dumps older than 30 days, and fail from the first
   night if the bucket locks objects for longer than that.

Matomo deletes visits after 365 days, so that a visit leaves the last dump within
the 13 months of ADR-0025.

It logs the same `backup-check` lines, so the existing alert covers it. An
eviction, a pod killed for its memory or the time limit logs nothing: the daily
freshness check, which fails when the job is missing or has not succeeded for two
days, reports it on the second morning.

**Threat model.** The job runs in the `wordsparrow` namespace, where the bucket
key already is, and gets there a copy of the Matomo database password. The other
way round, the key that opens every Postgres backup would sit in the namespace of
a public PHP application. The job has no Kubernetes token, and its
prefix is fixed in the script, so that no setting reaches the Postgres backups.
A dump holds the visits, without full IP addresses, and Matomo's admin accounts:
logins, email addresses, password hashes. It is as protected as the Postgres
backups.

**Considered.** A volume snapshot stays with the same provider's disks and is not
known to restore. Copying the bucket key into the `matomo` namespace is refused
above. Matomo's own volume is not backed up: the runbook,
[`matomo-restore.md`](../runbooks/matomo-restore.md), recreates it.
