# habit-tracker

A personal habit tracker that replaces my "Deal sheet" Google Sheet. One user, used from a desktop browser. Habits are logged in a table that looks like the sheet. They feed skills with XP and levels, and reports show the trends.

What it does and why is in [tracker-SPEC.md](tracker-SPEC.md). All XP numbers are in [src/core/xp.config.ts](src/core/xp.config.ts).

## Stack

TypeScript on Node 22 · Hono · PostgreSQL 18 with Drizzle · React with Vite · ECharts · Vitest (with PGlite)

XP and levels are never stored. They are rebuilt from the log on every request, so changing a number in the XP config or editing an old day updates everything.

## Run it locally

```sh
npm install
docker compose up -d   # Postgres 18 on localhost:5434
npm run dev            # app on http://localhost:5173, API on :3000
```

Tests need no database server: they run on [PGlite](https://pglite.dev), an in-memory Postgres.

| Script | What it does |
|---|---|
| `npm run dev` | API with watch, plus the Vite dev server |
| `npm test` | Unit and API tests |
| `npm run typecheck` | TypeScript, no output |
| `npm run build` | Client into `dist/client`, server into `dist/node` |
| `npm start` | Runs the build: app and API on one port |
| `npm run import -- <file.csv>` | Imports the Google Sheet export. Dry run unless `--write` is given |
| `npm run -s db:dump > backup.json` | Everything as JSON |
| `npm run -s db:load < backup.json` | Loads a dump into an empty database. Add `-- --replace` to overwrite |
| `npm run db:generate` | New migration in `drizzle/` after a change to [schema.ts](src/server/db/schema.ts) |

Use `-s` with `db:dump`, or npm's banner lands in the JSON. Migrations run when the app starts.

## Configuration

Environment variables, see [.env.example](.env.example):

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DATABASE_URL` | the docker-compose database; **required** when `NODE_ENV=production` | Postgres connection string |
| `LAUNCH_DATE` | `2026-12-28` | First day that earns XP. Must be a Monday |

`GET /healthz` returns `{"status":"ok"}` once Postgres answers.

## Personal data

The sheet export (`*.csv`), `data/` and dumps are personal. `.gitignore` keeps them out of git and `.dockerignore` keeps them out of the image.

## Container

```sh
docker build -t habit-tracker .
docker run -p 3000:3000 -e DATABASE_URL=postgres://... habit-tracker
```

- It runs as the `node` user (uid 1000) and works with a read-only root filesystem.
- It is stateless, so any number of copies can run. Copies that start together take turns applying migrations, using a Postgres advisory lock.

## Kubernetes and GitOps

This repo ships an environment-agnostic base in [k8s/base](k8s/base):

- a ConfigMap
- a CloudNativePG `Cluster` (2 instances)
- an Argo Rollout (2 replicas, blue-green: a new version waits 30 s behind the `habit-tracker-preview` Service, then takes over)
- a PodDisruptionBudget
- the active and preview Services
- an Ingress with a placeholder host

The database copies and the app pods are spread across hosts first, then nodes.

CNPG creates the Secret `habit-tracker-db-app`. Its `uri` key is the app's `DATABASE_URL`, and it points at the `-rw` Service, which follows the primary. No database secret is kept in git.

The cluster side lives in [k3s-lab](https://github.com/MagmaOps/k3s-lab) under `apps/habit-tracker`. It pulls this base as a remote resource, pins the image tag, sets the host (`habits.lab.local`), and sets the storage class and AppArmor profile for Postgres. Argo CD syncs it.

**What survives what:**
- **A host goes down:** CNPG promotes the replica and the app keeps running.
- **A bad write or a bad migration:** this is copied to the replica straight away, so replication doesn't help. Only a dump or backup does.

### Release flow

1. Bump `newTag` in [k8s/base/kustomization.yaml](k8s/base/kustomization.yaml) in the same PR as the change.
2. The PR runs `habit-tracker-validate` from [k3s-lab-ci](https://github.com/MagmaOps/k3s-lab-ci): typecheck, tests, build, kubeconform on the base, and an image build.
3. Merging to `main` validates again, then `habit-tracker-publish` pushes `magmakomer/habit-tracker:<newTag>` and `:latest`. An existing version tag is never overwritten.
4. A PR in k3s-lab bumps `newTag` in `apps/habit-tracker/workload/prod/kustomization.yaml`. Once it merges, Argo CD rolls it out.

### Loading data into the cluster

The app pod already has the dump tool and the database URL, so no port-forward or credentials are needed:

```sh
npm run -s db:dump > habits.json        # from the local database
kubectl -n habit-tracker exec -i svc/habit-tracker -- node dist/node/server/db/dump-cli.js load < habits.json
```

`kubectl exec` can't target a Rollout, so it goes through the Service, which picks one of the live pods.

Loading into a database that already has entries is refused unless `--replace` is added after `load`. Delete `habits.json` afterwards: it is personal data.

### Taking a backup

```sh
kubectl -n habit-tracker exec svc/habit-tracker -- node dist/node/server/db/dump-cli.js dump > habits-$(date +%F).json
```

Restore it the same way with `load --replace`. There are no scheduled backups yet. CNPG can run them (`ScheduledBackup`), but it needs S3-compatible storage, and there is none in the lab yet.

### Not decided yet

- Login. The app has none, so keep it on the home network only.
- Access from outside the home.
- Scheduled backups.
