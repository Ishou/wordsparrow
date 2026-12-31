# ADR-0131: Measuring a share without following anyone

## Status

Accepted (amends ADR-0025 §2, §3 and §5; keeps ADR-0094 §4: no consent banner)

## Context

Issue #1980 asks four questions: where players come from, whether they start and
finish a grid, whether they come back, and whether they tell others. Matomo
(ADR-0025) answers only part of the second.

**What the CNIL texts say** (read 2026-12-29; quotations are verbatim):

- Reading or writing in the browser is covered whatever the data: article 82
  applies « indépendamment du fait que les données concernées soient à caractère
  personnel ou non », and « local storage » is named
  ([guidelines 2020-091, §13-14](https://www.cnil.fr/sites/cnil/files/atoms/files/lignes_directrices_de_la_cnil_sur_les_cookies_et_autres_traceurs.pdf)).
- Audience measurement is exempt when it has « une finalité strictement limitée à
  la seule mesure de l'audience sur le site ou l'application pour le compte
  exclusif de l'éditeur » and serves « uniquement […] à produire des données
  statistiques anonymes » (same, §51).
- A tracer may last « treize mois », « pas prorogée automatiquement lors des
  nouvelles visites », and exempt tracers should serve « une seule et même
  finalité » ([recommendation, §5-6](https://www.cnil.fr/sites/default/files/2026-01/recommandation_cookies_consolidee.pdf)).
- An objection must be « aisément accessible »
  ([FAQ, question 10](https://www.cnil.fr/fr/cookies-et-autres-traceurs/regles/cookies/FAQ));
  the [self-assessment tool](https://www.cnil.fr/sites/default/files/2025-07/outil_d_auto-evaluation_mesure_d_audience.pdf)
  expects « un bouton ou lien cliquable au sein de la politique de confidentialité ».
- **The same tool puts acquisition outside the exemption**: « mesure des canaux
  d'acquisition » must be off by default, with « désactivation de toute collecte
  […] d'UTM ou d'identifiant de campagne dans les URLs ». Its criteria are
  sufficient, not necessary: a solution that departs from them may still qualify
  if the departure is documented.

**What the code does today:**

- The only way to object is Do Not Track, which a browser may not offer, and
  which the events sent by `grid-api` and `game-api` cannot see.
- Matomo groups those server events by address and software: without a match on
  the visitor hash it falls back to that fingerprint, so different players can
  land in one visit. Automatic rematches (ADR-0113) also count as games started.
- Four keys of the Helm fragment (`anonymize_ip_mask_length`, `do_not_track`,
  `enable_geoip_city_lookup`, `enable_first_party_cookies`) are neither in Matomo
  5.11.1's `global.ini.php` nor read by its privacy settings, which live in the
  database and are set from the admin pages.

## Decision

1. **Addresses are sent as route templates.** `/join/$code`, never the value. The
   template comes from the router, so a new route is covered by default.

2. **Objecting is a switch on the privacy page**, kept in
   `wordsparrow.audience`. Off: no `matomo.js`, no event, no day kept, and the
   days already kept are erased. Do Not Track still counts as off.

3. **Audience events leave from the browser only.** `grid-api` and `game-api`
   stop sending theirs: they cannot honour an objection and answer none of the
   four questions. Playing together is reported by each player's browser, as
   `mode=group` on `grid_started:v1` and `grid_finished:v1`. A start is the
   player's first letter in that game, unless the game already held one of theirs;
   a finish counts only for someone who played, while they are there to see it.

4. **Coming back is counted from the days a grid was started.**
   `wordsparrow.audience.days` holds dates only, at most fourteen days old, no
   identifier and no grid. The first start of a day sends
   `frontend:day_played:v1` with `days=1`, `2`, `3` or `4+`: how many days, out of
   the last fourteen, this browser started a grid. The key serves nothing else,
   and game progress is never read to measure. "Effacer mes données" and the
   switch both erase it.

5. **Places are counted apart from the audience, without a visitor.** A shared
   address carries `?de=<place>`: 1 to 16 characters among `a-z`, `0-9` and `-`,
   anything else is ignored. The app removes it from the address bar at once and
   keeps it in memory for the life of the page. Three counts leave, once each:
   `arrived`, `started`, `finished`, the last only after a start. They go to a
   **second Matomo site** (`VITE_MATOMO_PLACES_SITE_ID`, empty: nothing leaves) whose
   `config_ID` is randomised, which makes every count a visit of its own, tied to
   no other. No visitor id, no storage, no `matomo.js`. The switch and Do Not
   Track stop these counts too.
   The place names are never listed in the repository.

6. **Word of mouth is a place.** The link shared after a win carries
   `de=partage`; a first page under `/join/` counts as `invitation`, unless its
   address already names a place. Both names are reserved. That address keeps its
   form, so a reload, going back, or a page opened from the site or after signing
   in is told apart by the browser, and counts nothing.

7. **Reading rule.** Under ten arrivals a place says nothing. Read event totals,
   never the visits log.

### What each measure is for

| Measure | Decision it serves | What it cannot say |
|---|---|---|
| Place: arrived, started, finished | Go back there, or try elsewhere | Who returned; a link stripped by hand or copied from the bar; a finish in a later page load |
| `grid_started` / `grid_finished`, solo and group | Improve the start, or the grid itself | Why someone stopped; group counts are players, not games |
| `day_played` | Improve the game before sharing more | People: it counts browsers. Two devices count twice; cleared storage starts over |
| `partage`, `invitation` | Invest in sharing, or not | New from known players; an address copied by hand or a spoken recommendation |

### Remaining legal risk

Decision 5 is the uncertain one. No text says that a place name shared by
everyone, read from the address and kept nowhere, needs consent; but the CNIL
places acquisition outside its self-assessment, and has recalled that "the use of
tracking links is subject to Article 5.3 of the ePrivacy Directive"
([email pixels, 2026](https://www.cnil.fr/sites/default/files/2026-05/recommandation_tracking_pixels_emails.pdf)),
about links individual to a recipient. We document this departure: the place
designates no one, reaches no third party, and carries nothing that ties it to a
visit. It
sits in its own site, so removing it leaves the audience measurement untouched.
The maintainer accepted this risk on 29 December 2026.

Decision 4 rests on a deduction: texts that accept a tracer able to recognise a
browser for thirteen months accept a shorter one without an identifier. They
never name returning visitors.

### Alternatives considered

- **Campaign parameters in the audience site** (`mtm_campaign`, `utm_*`): built in
  and richer, but ties the place to a visit, which the CNIL tool rules out.
- **No place at all**: no risk, and the first question stays unanswered.
- **Asking the player how they found the game**: no risk, reaches spoken
  recommendations, but few answer and one more screen interrupts play.
- **A counter in `grid-api`**: truly aggregated, but a schema, a table and a page
  to read it, for the same numbers.
- **A list of allowed places**: blocks invented names, but publishes the list and
  needs a release per place. Invented names are visible and can be ignored.
- **Days derived from saved grids**: no new key, but a second purpose for game
  data, and games played together are not there.
- **Returns per place**: would need the place kept in the browser, for figures far
  too small to read.
- **Counting signed-in players on the server**: leaves out guests.

## Consequences

- The privacy page and `docs/privacy/` must describe the switch, the days kept and
  the places before any of it ships.
- Lobby counts (created, joined, left, renamed), hints and generated grids are no
  longer measured.
- Someone can forge a place or a count. The totals guide a choice; they are not
  accounts.
- Until the server events are removed, emptying `MATOMO_URL` on `grid-api` and
  `game-api` stops them; the switch only governs what the browser sends.
- Browsers that block trackers are not counted; how many is unknown.
- A reload cannot repeat a place, and a day is sent once. An app restart between
  `started` and `finished` loses the finish of that place.
- A new Matomo site has to be created and configured by hand before the first
  share. Without its number, places are not counted and nothing else changes.

### Threat model

The change reads one value written by strangers. It is matched against a strict
pattern before use, sent as an event field, never rendered by the app nor used as
an address. Game, session and account identifiers never enter a measure; a test checks
this on every route with a parameter.
