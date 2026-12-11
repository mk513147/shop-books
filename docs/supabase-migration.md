# Moving the database from Neon to Supabase

Runbook for moving Shop-Books' production database from Neon (free plan, metered in CU-hours) to Supabase (free plan, no compute-hour meter). Written for Windows PowerShell. Nothing in the application's SQL, migrations or business rules changes: Supabase is plain PostgreSQL.

> **Done on 2026-12-11.** Production now runs on Supabase (Session pooler) with migrations 0001–0020. Neon is kept untouched as a fallback until about 2027-01-10. Lessons from the move, already folded into the steps below:
> - **Copy the data before pointing Render at Supabase.** Render was switched first, so the API met an empty database and every request (sign-in included) answered 500 until it was pointed back at Neon.
> - **Don't set `PGSSLROOTCERT` for the whole session.** psql then verifies Neon against the Supabase certificate (`SSL error: certificate verify failed`). Put `sslrootcert=` in the Supabase URL only.
> - The restore always stops once at `CREATE SCHEMA public;` on Supabase: remove that line first (step 4).
> - `npm run db:status` showing **every** migration as PENDING means the URL points at an empty or wrong database: never run `db:migrate` then.

**Why:** Neon's free plan stops the database for the rest of the month once its 100 CU-hours are used. The keep-alive Worker pinging `/api/v1/health` every 5 minutes kept Neon awake 24/7 (≈ 180 CU-hours/month). Supabase's free plan has no compute meter; its limits are 500 MB of database storage and a pause after 7 days with no activity (the keep-alive ping prevents that).

**Size check:** at typical shop volumes two years of data is roughly 100–250 MB. Check the real figure in the Neon dashboard before you start (project → Storage).

---

## 0. What you need

| Item                                                        | Where                                                                                                                                                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The code change that adds `DATABASE_SSL_CA`               | Already in this repository (`server/src/config/env.ts`, `server/src/database/connection.ts`). It must be **deployed to Render before step 5**.                                                                  |
| PostgreSQL client tools 17 or newer (`pg_dump`, `psql`) | Your local PostgreSQL installation. Check: `pg_dump --version`. Use a version ≥ both Neon's and Supabase's server version.                                                                                             |
| Access to the Neon data                                     | Neon keeps the data but refuses connections until the monthly reset. Either wait for the reset (Neon console → Billing shows the date) or upgrade to Launch for an hour (usage-based, cents) and downgrade after step 3. |
| A Supabase account                                          | supabase.com, free plan                                                                                                                                                                                                   |

Plan for **about an hour**. The app is unusable while Neon is locked anyway, so do this on the morning of the reset, before the shop opens.

**Stop Neon burning compute on reset day:** before the reset, open Render → the `shop-books-api` service → **Suspend**. The keep-alive pings then fail harmlessly and Neon stays asleep until you dump it.

---

## 1. Create the Supabase project

1. supabase.com → **New project**. Organisation: free plan.
2. **Region:** the same region as the Render service (Render → service → Settings → Region), so every query stays close to the API.
3. Set a long, random **database password** and keep it in your password manager.
4. Wait until the project shows *Healthy*.

Then collect three things:

| What                                       | Where in Supabase                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Session pooler** connection string | Project → **Connect** → *Session pooler* (port **5432**, user `postgres.<project-ref>`, host `aws-0-<region>.pooler.supabase.com`). **Not** the direct connection (IPv6 only; Render can't reach it) and **not** the transaction pooler on port 6543 (it breaks the advisory locks the migration runner and report scheduler use). |
| **SSL certificate**                  | Project Settings → Database → **SSL Configuration** → *Download certificate* (`prod-ca-2021.crt` or similar). Save it as `C:\shop-books\supabase-ca.crt`.                                                                                                                                                                                           |
| Postgres version                           | Project Settings → Infrastructure.                                                                                                                                                                                                                                                                                                                                |

**Harden the project (do it now):**

- Project Settings → Database → SSL Configuration → **Enforce SSL on incoming connections**: on.
- Project Settings → **Data API**: turn it **off** (Shop-Books never uses Supabase's auto-generated REST API; leaving it on exposes the `public` schema to anyone holding the project's API key). Step 4 also enables row-level security as a second lock.

---

## 2. Set up a PowerShell session

```powershell
# Neon: the DIRECT (non "-pooler") URL from the Neon console. psql/pg_dump treat sslmode=require as "encrypted".
$NEON = "postgresql://<neon-user>:<neon-password>@<neon-host>/<neon-db>?sslmode=require"

# Supabase: the Session pooler URL (Supabase -> Connect -> Session pooler; the host may start with aws-0- or aws-1-),
# verified against the downloaded certificate. The certificate goes in THIS URL only: a session-wide
# PGSSLROOTCERT would make psql verify Neon against it too and fail with "certificate verify failed".
$env:Path += ";C:\Program Files\PostgreSQL\18\bin"   # if psql / pg_dump are not found
$SUPA = "postgresql://postgres.<project-ref>:<supabase-password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=verify-full&sslrootcert=C:/shop-books/supabase-ca.crt"

psql $NEON -c "select version();"
psql $SUPA -c "select version();"
```

Both commands must print a version. If the password contains `@`, `:`, `/` or `#`, URL-encode it (`@` → `%40`, `:` → `%3A`, `/` → `%2F`, `#` → `%23`). Also check that Supabase is still empty: `psql $SUPA -c "select count(*) from information_schema.tables where table_schema='public';"` must print 0.

---

## 3. Back up Neon (two copies)

```powershell
New-Item -ItemType Directory -Force C:\shop-books\backup | Out-Null
Set-Location C:\shop-books\backup

# 1) A full archive to keep, whatever happens next.
pg_dump $NEON --format=custom --file=neon-full.dump

# 2) The copy we restore: the application's schema only, without Neon's owners, grants or comments.
pg_dump $NEON --schema=public --no-owner --no-privileges --no-comments --format=plain --file=shopbooks.sql
```

Keep `neon-full.dump` somewhere safe (not only on this PC). If you upgraded Neon to Launch for this, you can downgrade it to Free now.

---

## 4. Restore into Supabase

```powershell
# Supabase already has a public schema, so the dump's CREATE SCHEMA line must go (kept UTF-8: do not use Set-Content).
$t = [IO.File]::ReadAllText("$PWD\shopbooks.sql")
[IO.File]::WriteAllText("$PWD\shopbooks.sql", [regex]::Replace($t, '(?m)^CREATE SCHEMA public;\r?\n', ''))

# Extensions the migrations use (Supabase allows both).
psql $SUPA -v ON_ERROR_STOP=1 -c "create extension if not exists citext with schema public; create extension if not exists pg_trgm with schema public;"

# The whole restore runs in one transaction: it either fully succeeds or leaves the database untouched.
psql $SUPA -v ON_ERROR_STOP=1 --single-transaction -f shopbooks.sql
```

pg_dump writes all data **before** it creates triggers and foreign keys, so the append-only and no-delete triggers don't interfere with the restore.

If the restore stops:

| Error                                                               | Fix                                                                                                                 |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `schema "public" already exists`                                  | Delete the `CREATE SCHEMA public;` line from `shopbooks.sql`, run again.                                        |
| `unrecognized configuration parameter "..."`                      | Your `pg_dump` is newer than Supabase's server. Delete that `SET ...` line near the top of the file, run again. |
| `extension "..." already exists` / `must be owner of extension` | Delete that `CREATE EXTENSION` / `COMMENT ON EXTENSION` line, run again.                                        |

Because of `--single-transaction`, a failed run leaves nothing behind, so simply run it again after the fix.

**Row-level security as a second lock** (the app connects as the table owner, which RLS does not restrict; Supabase's API roles get nothing):

```powershell
psql $SUPA -v ON_ERROR_STOP=1 -c "do `$`$ declare t record; begin for t in select tablename from pg_tables where schemaname = 'public' loop execute format('alter table public.%I enable row level security', t.tablename); end loop; end `$`$;"
```

---

## 5. Check the copy

Run this against **both** databases and compare the numbers. They must match exactly:

```powershell
$COUNT = "select table_name, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text::bigint as rows from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1;"
psql $NEON -c $COUNT > neon-counts.txt
psql $SUPA -c $COUNT > supabase-counts.txt
Compare-Object (Get-Content neon-counts.txt) (Get-Content supabase-counts.txt)   # no output = identical
```

Then check that the migration runner sees every migration as applied:

```powershell
Set-Location D:\Projects\Shop-Books
$env:NODE_ENV = "production"
$env:DATABASE_URL = "postgresql://postgres.<project-ref>:<supabase-password>@aws-0-<region>.pooler.supabase.com:5432/postgres"
$env:DATABASE_SSL_CA = Get-Content C:\shop-books\supabase-ca.crt -Raw
npm run db:status        # every migration Neon had must be "applied"; only migrations newer than Neon may be PENDING
# if any are pending: npm --prefix server run build; npm --prefix server run db:migrate:built -- --yes --confirm-database=postgres
# then run the row-level security command from step 4 again, so tables created by those migrations are covered
Remove-Item Env:DATABASE_URL, Env:DATABASE_SSL_CA, Env:NODE_ENV
```

---

## 6. Point Render at Supabase

1. Make sure the commit with `DATABASE_SSL_CA` support is **deployed** (Render → Manual Deploy → *Deploy latest commit*; `autoDeploy` is off in `render.yaml`).
2. Render → `shop-books-api` → **Environment**:

| Variable                     | New value                                                                                                                                                                                                                                                                                             |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`             | The Session pooler URL **without** `?sslmode=...` (the certificate below does the TLS settings)                                                                                                                                                                                               |
| `DATABASE_SSL_CA`          | **New.** The full contents of `supabase-ca.crt`, including the `-----BEGIN/END CERTIFICATE-----` lines. If the field won't keep line breaks, paste the one-line form from: `(Get-Content C:\shop-books\supabase-ca.crt -Raw).Trim() -replace "\r?\n", '\n'` (the app accepts both forms). |
| `DATABASE_POOL_MAX`        | `5` (stays well inside the free session pooler's connection limit)                                                                                                                                                                                                                                  |
| `REPORT_SCHEDULER_ENABLED` | Check it is `false`                                                                                                                                                                                                                                                                                 |

3. Save, then **Resume** the service if you suspended it. Render restarts it with the new settings.

## 7. Smoke test

1. Open `https://<your-vercel-app>/api/v1/health`. Expect `{"status":"ok","database":"up",...}`. If it says `down`, check the Render logs: `self-signed certificate` = `DATABASE_SSL_CA` missing or wrong; `ENETUNREACH` / IPv6 address = you used the direct connection instead of the Session pooler; `password authentication failed` = user must be `postgres.<project-ref>`.
2. Sign in on a phone. Open the dashboard, a supplier ledger and a customer ledger; compare a few figures with what you remember.
3. Record one small real expense, then check it appears (Supabase → Table Editor → `expenses`).

The keep-alive Worker needs no change: its 5-minute ping now also counts as activity for Supabase, so the free project never reaches the 7-day inactivity pause.

---

## 8. Afterwards

- **Neon:** keep the project untouched for 30 days as a fallback (nothing connects to it, so it uses no compute), then delete it.
- **Rollback** (only if Supabase misbehaves in the first days): set `DATABASE_URL` back to the Neon URL and delete `DATABASE_SSL_CA`. Anything recorded in Supabase since the switch would have to be re-entered.
- **Backups:** the Supabase free plan has no backups you can download. Keep taking your own: `pg_dump $SUPA --format=custom --file=shopbooks-YYYY-MM-DD.dump`, at least weekly, stored off this PC (or automate it with a scheduled GitHub Actions job).
- **Storage watch:** Supabase → Reports → Database shows the size. Act well before 500 MB: the approved clean-up of old idempotency keys, sessions and auth events (docs/maintenance.md) is the biggest saving.
- **Docs to update after the move:** `render.yaml` (the `DATABASE_URL` comment says Neon), `docs/hosted-deployment.md`, `docs/database.md`.
