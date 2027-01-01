# Habit tracker: spec and handoff

Personal web app that replaces a Google Sheet ("Deal sheet"). Single user, filled in on a PC browser.
Status: plan approved 2026-12-29, building step 1.

Order of work:
1. Web app, running locally.
2. Later: home server, full GitOps with Argo CD. Not part of step 1, but do not block it (see "Later: infrastructure").

All items once marked "(assumed)" were confirmed or changed on 2026-12-29. See "Decisions".

## Decisions (2026-12-29)

| Topic | Decision |
|---|---|
| Padel results | Not tracked. "Victory" and "Defeat" import as one plain game. No win rate report. |
| Padel XP cap | None. |
| Skill XP floor | Clamped at 0 while replaying the log day by day. |
| Blank cells | Only logged entries count. A blank cell never earns or costs XP, even on a partly logged day, so days can be filled in later. Weekly targets are still judged in full. |
| Bed time "Late" | A night can be logged as just "Late" with no time. Shown red, -10 XP. |
| Reading target | 120 minutes a week instead of 3 sessions. -5 per started 30 minutes short. |
| Bed time colours | 01:00-01:59 orange, 02:00 or later red (changed 2026-12-30). |
| Daily targets | Nutrition 2 of 3 meals Good, Self-care 2 of 3, Supplements 4 of 5, Sleep in bed before 02:00 (was 01:00, changed 2026-12-31). Shown as a count in the group header and as days met in the "This week" panel. +5 XP to the skill for each day a target is met; missing one costs nothing extra. Switched on 2026-12-30. |
| XP values | Retuned by the owner on 2026-12-30, see "XP". The app applies them to all days since launch. |
| Day off | No day-off button. Skills may slide during trips. Any past day can be edited without limit, including padel activities. |
| Imported history | Earns no XP. Used for reports only. All skills start at level 1 on launch day. |
| Bed time date | Stored on the day you woke up, like sleep trackers (night of 15 to 16 Nov = 16 Nov). In the sheet a bed time sits on the evening's column, so the importer moves it one day later. Switched on 2026-12-30; existing data migrated, backup in `data/`. |
| Level curve | Going from level n to n+1 costs `100 + 50*(n-1)` XP. Kept in the XP config. |
| Peak level | Derived from the log, so correcting an old day can lower it. |
| Launch day | Monday 2026-12-28 (moved from 2027-01-04 on 2026-12-30), set with `LAUNCH_DATE`. Sheet values on or after it are skipped on import. |
| Stack | TypeScript. Node 22, Hono, PostgreSQL 18 with Drizzle, React with Vite, ECharts, Vitest. |
| Database | PostgreSQL instead of SQLite (changed 2026-12-31). In the cluster it is a CloudNativePG cluster with 2 instances on different hosts, so losing a host loses no data. A local SQLite volume would have been stuck on one node. Locally: docker compose. Tests: PGlite in memory. Data moved with a JSON dump, verified identical. |

## Look

- Clean, not game-like. Desktop first.
- Main view works like the sheet: habits down, days across, coloured cells. The colours are a motivator, so keep them prominent.
- Easy to edit today and past days.
- Skills, levels and reports sit beside or below the table.

| Meaning | Colour in the sheet |
|---|---|
| Good / Yes / gym done / victory | dark green, white text |
| ok | light green |
| Bad / No / defeat | light yellow |
| Padel session (class) | blue |
| Padel tournament | purple |
| none / empty | no fill |

## Habits

| Group (skill) | Habits | Input | Target |
|---|---|---|---|
| Nutrition | Breakfast, Lunch, Dinner | Good / ok / Bad | 2 good meals a day |
| Athlete | Gym | done, with score 1-5 | 2x a week |
| Athlete | Padel | several activities a day, see below | none |
| Self-care | Toothbrushing morning, Toothbrushing evening, Evening face care | yes / no | daily |
| Supplements | Omega-3, D3, Creatine, Magnesium, Melatonin | yes / no each, plus one "all taken" button | daily |
| Cats | Water refill | yes / no | 2x a week |
| Cats | Cleaning | yes / no | daily |
| Cats | Walking | yes / no | 3x a week |
| Mind | Book reading | "+5 min" button, adds up | 120 min a week |
| Social | Friend call | yes / no | 4x a week |
| Sleep | Bed time | time typed in the morning from a fitness tracker, saved to that day (the day you woke up); or just "Late" | before 02:00 (was 01:00 to start) |
| No skill | GT | 0 / 1 / 2 / 3, empty = none | none, never affects XP |

### Padel

A day holds a list of activities, any number of each type. Example: 1 class + 2 games.

- Types: class, game, tournament. Each has its own count or entry.
- The table cell shows a short summary, for example "Class 1, Game 2".

### Bed time colours

| Went to bed | Colour | XP |
|---|---|---|
| before 00:00 | green | +15 |
| 00:00-00:59 | light green | +8 |
| 01:00-01:59 | orange | 0 |
| 02:00 or later | red | -10 |
| "Late", no time logged | red | -10 |

Treat times from 12:00 to 23:59 as before midnight, and 00:00 to 11:59 as after midnight.

## XP

Draft numbers. Keep them in one config file so they are easy to tune.

| Habit | Done | Missed |
|---|---|---|
| Gym | +30 per session | -30 per session short of the weekly target |
| Padel class | +10 | none |
| Padel game | +10 | none |
| Padel tournament | +15 | none |
| Meal | Good +5, ok +2 | Bad -5 |
| Self-care item | +5 | -5 |
| Supplement | +2 | -2 |
| Cat cleaning | +5 | -10 |
| Cat water | +5 | -5 per one short of the weekly target |
| Cat walking | +5 | -5 per one short of the weekly target |
| Friend call | +5 | -5 per one short of the weekly target |
| Book reading | +5 per 5 min | -5 per started 30 min short of 120 min a week |
| Bed time | see table above | see table above |
| GT | none | none |

- Padel XP is not capped (see "Decisions").
- Full-day bonus: +10 for all three meals Good, +5 for all self-care, +5 for all supplements.
- Daily target: +5 each day a skill hits its target (see "Decisions"). Stacks with the full-day bonus.
- Habits with a weekly target are judged once, when the week ends (Monday to Sunday), not daily.
- XP of a skill never goes below 0.
- Compute XP from the log each time, or make it fully rebuildable. Editing an old day must update everything after it.

## Levels

- Each skill has a level from its current XP, plus one overall level.
- Levels **can go down**.
- Always keep and show the highest level ever reached. Design it as fading: the level bar shows the current level solid, and the lost part up to the peak in a faded tint of the same colour, labelled for example "Level 6, best 8".
- Level curve is open. Suggestion: cost grows with each level.


## Reports

- Calendar heatmap per habit.
- Monthly trend per habit and per skill.
- Padel: activities per month.
- Bed time trend, and how late nights relate to the next day.
- Weekly review: what improved, what slipped, one focus for next week.

## Importing the history

Source: Google Sheet, tab "notes", exported by the owner with File > Download > CSV. The CSV includes hidden rows and columns.
It is personal data: **never commit it to git**. Add it to .gitignore from the first commit.

- Row 1: dates as D/M/YY from column B. Row 2: weekdays. Habit name in column A, one column per day.
- Data runs from 2026-07-20 to 2026-12-20. Blank days exist: 20-21 Nov, 3-5 Dec, and part of 2 Dec. Later columns are empty.
- Values: Good/ok/Bad, Yes/No, none, gym 1-5, durations like "0h 26m", bed times like "0:45", "04:10" or "23:20".
- Old bed times: each sits on the evening's column in the sheet and is imported onto the next day (the day you woke up).
- GT history has 0 and half values (1.5, 2.5). Keep them as they are; new entries are 0, 1, 2, 3.
- Padel text needs parsing: "Session", "Session x2", "Game x4", "Game + Session", "Ses x2 Game x1", "Class x1 Game x2", "Tournament x2 + Game", "Victory", "Defeat".
  Session = class, Victory and Defeat = one plain game.
- The Comment row becomes a daily note.
- Archived habits, keep history but hide from the daily view: Cardio, DevOps Learning, Morning SPF, Dry clean, Wet clean, Surface clean, Gaming, Instagram, Youtube.

Check the import against these totals:

| Check | Expected |
|---|---|
| Breakfast | Good 141, ok 2, Bad 6 |
| Lunch | Good 74, ok 24, Bad 51 |
| Gym days with a score | 37 |
| Cat cleaning | Yes 143, No 4 |
| Friend call | Yes 88, No 59 |
| Book reading | 1044 min |
| DevOps Learning | 1209 min |
| Bed time | 88 nights, 16 before midnight |

## Later: infrastructure

- Runs on the owner's home server, fully GitOps with Argo CD. He is a DevOps engineer, so plain, standard manifests are fine.
- What step 1 should do to make this easy: config from environment variables, one data directory for a volume, a health endpoint, no dependency on outside services.
- Decided 2026-12-31: stateless app with 2 replicas, plus a CloudNativePG Postgres cluster with 2 instances.
- Decide later: access from outside the home, login, backups, secrets.
- Prepared 2026-12-30/31: Dockerfile, `k8s/base`, CI workflows in k3s-lab-ci, and `apps/habit-tracker` in k3s-lab. Host: `habits.lab.local`. Image registry: Docker Hub `magmakomer/habit-tracker`, like the other lab apps. See the README.