# Alert: daily puzzles not generated cleanly

Freshness alert for the daily pre-generation CronJob (ADR-0042).

Rule: [`files/daily-puzzles-stale.json`](./files/daily-puzzles-stale.json),
applied to SigNoz by the chart's post-install Job.

## Identity

| Field    | Value                           |
|----------|---------------------------------|
| Name     | `BlissDailyPuzzlesStale`        |
| Severity | `warning`                       |
| Channels | `alerts@wordsparrow.io` (Email) |

## Trigger

Fires when no **clean** generation run has been logged for 26 hours. A run
is clean when its summary reports `failed_count=0 skipped_count=0`. A run
that never starts, crashes, or leaves a date without a puzzle therefore
fires the alert.

| Aspect      | Value                                                            |
|-------------|------------------------------------------------------------------|
| Signal      | logs, from `grid-worker`                                         |
| Aggregation | `count()` (in_total)                                             |
| Threshold   | `< 1` in a rolling **26h** window, or no data (eval every 1h)    |

The CronJob starts at 03:00 UTC and may run for 90 minutes, so 26 hours
leaves room for a slow run.

**Contract:** the filter matches `ensure_upcoming_dailies_summary` and
`failed_count=0 skipped_count=0 ` in the log line written by `runDailies`
(`grid/worker/.../Main.kt`). Keep the names and their order in sync.

## Response

- Search the logs for `ensure_upcoming_dailies_summary`: `failed_dates` and
  `skipped_dates` name the missing days. No line means the Job did not
  finish.
- Seven days are generated ahead, so players are not affected at once.
- A failed run is not retried (`backoffLimit: 0`); the next day's run picks
  up the work. To run it sooner:
  `kubectl create job --from=cronjob/wordsparrow-api-ensure-dailies
  ensure-dailies-backfill-$(date +%Y%m%d) -n wordsparrow`.
