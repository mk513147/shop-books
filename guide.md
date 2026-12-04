# Move the database from Neon to Supabase: do this now

Time needed: about 1 hour. Do every step in order. Tick each box when done.

You will use 5 things:

- **PowerShell** (Windows: press Start, type `PowerShell`, press Enter)
- **Neon** website: https://console.neon.tech
- **Supabase** website: https://supabase.com/dashboard
- **Render** website: https://dashboard.render.com
- **GitHub** (only through the commands below)

How to run a command: copy the grey box, paste it into PowerShell (right-click pastes), press Enter.
Where a command contains `<...>`, replace the whole `<...>` (including `<` and `>`) with your own value.

---

## Part 1: Put the new server code online

- [X] **1.1** Open PowerShell and run:

```powershell
cd D:\Projects\Shop-Books
git add server/src/config/env.ts server/src/database/connection.ts server/tests/env.test.ts
git commit -m "feat(server): support DATABASE_SSL_CA for verified TLS to Supabase"
git push origin main
```

If it asks you to sign in to GitHub, sign in.

- [X] **1.2** Go to https://dashboard.render.com and click your service **shop-books-api**.
- [X] **1.3** Click **Manual Deploy** (top right), then **Deploy latest commit**.
- [X] **1.4** Wait until the page shows **Live** (2–5 minutes).

## Part 2: Stop the app while you copy the data

- [X] **2.1** In Render, still on **shop-books-api**, click **Settings** (left menu).
- [X] **2.2** Scroll to the bottom. Click **Suspend Web Service** and confirm.

## Part 3: Unlock the Neon database for a short time

**Skip this part if Neon works again** (for example after its monthly reset). Also skip step 10.3 then.

Neon has locked your database for this month. To copy the data out today, switch Neon to the paid plan for about one hour. You will switch back to Free in Part 10. It costs only a few cents; Neon shows the price before you confirm.

- [ ] **3.1** Go to https://console.neon.tech and open your project.
- [ ] **3.2** Click **Billing** (left menu), then **Change plan** / **Upgrade**.
- [ ] **3.3** Choose **Launch**. Add a card if asked. Confirm.

## Part 4: Create the Supabase database

- [X] **4.1** Go to https://supabase.com/dashboard and sign in (or sign up, free).
- [X] **4.2** Click **New project**. Fill in:

  - **Name:** `shop-books`
  - **Database password:** make up a password of **25 letters and numbers only** (no symbols). Write it down in a safe place. You will call it **SUPABASE PASSWORD**.
  - **Region:** pick the one that matches your Render region. (Render → shop-books-api → Settings → Region.)| Render region | Pick this in Supabase      |
    | ------------- | -------------------------- |
    | Oregon        | West US (Oregon)           |
    | Ohio          | East US (Ohio)             |
    | Virginia      | East US (North Virginia)   |
    | Frankfurt     | Central EU (Frankfurt)     |
    | Singapore     | Southeast Asia (Singapore) |
  - **Plan:** Free.
  - If you see **Security options**, choose **Only Connection String** (turn the "Data API" off).
- [X] **4.3** Click **Create new project**. Wait until it says the project is ready (2–3 minutes).
- [X] **4.4** If you did not see the "Security options" in 4.2: click **Project Settings** (gear icon, bottom left), then **Data API**, and switch **Enable Data API** off. Save.
- [X] **4.5** Click **Project Settings**, then **Database**. Scroll to **SSL Configuration**:

  - Switch **Enforce SSL on incoming connections** on.
  - Click **Download certificate**. A file ending in `.crt` goes to your Downloads folder.
- [X] **4.6** Click **Connect** (button at the top of the project page). Choose:

  - **Type:** URI
  - **Method / Source:** **Session pooler** (not "Direct connection", not "Transaction pooler")

  Copy the text that starts with `postgresql://postgres.`. It contains `[YOUR-PASSWORD]`. In a Notepad file, replace `[YOUR-PASSWORD]` (including the brackets) with your SUPABASE PASSWORD. Keep this line. You will call it **SUPABASE ADDRESS**.

  It looks like: `postgresql://postgres.abcdefgh:YourPassword123@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres`

## Part 5: Get the Neon address

- [X] **5.1** In https://console.neon.tech open your project and click **Connect** (or **Connection details**) on the dashboard.
- [X] **5.2** Make sure **Connection pooling** is **off**. Click **Show password** if there is such a button.
- [X] **5.3** Copy the full line that starts with `postgresql://`. Paste it in the same Notepad file. You will call it **NEON ADDRESS**.

## Part 6: Prepare PowerShell

- [X] **6.1** In PowerShell, run this (it makes a work folder and puts the certificate in it):

```powershell
New-Item -ItemType Directory -Force C:\shop-books | Out-Null
Get-ChildItem "$HOME\Downloads\*.crt" | Sort-Object LastWriteTime -Descending | Select-Object -First 1 | Copy-Item -Destination C:\shop-books\supabase-ca.crt
Get-Item C:\shop-books\supabase-ca.crt
```

The last line must show the file. If it shows an error, repeat step 4.5.

- [X] **6.2** Run this. Replace `<NEON ADDRESS>` and `<SUPABASE ADDRESS>` with the lines from your Notepad file. Keep the quotes `"`.

```powershell
$PG = "C:\Program Files\PostgreSQL\18\bin"
Remove-Item Env:PGSSLROOTCERT -ErrorAction SilentlyContinue
$NEON = "<NEON ADDRESS>"
$SUPA = "<SUPABASE ADDRESS>?sslmode=verify-full&sslrootcert=C:/shop-books/supabase-ca.crt"
```

- [X] **6.3** Test both connections:

```powershell
& "$PG\psql.exe" $NEON -c "select 'neon works';"
& "$PG\psql.exe" $SUPA -c "select 'supabase works';"
```

You must see `neon works` and `supabase works`. If one fails:

- `password authentication failed`: the password in that address is wrong. Fix it in Notepad and run 6.2 again.
- Neon says the compute is suspended or over its limit: Part 3 is not finished.
- Supabase says certificate verify failed: repeat 4.5 and 6.1, then 6.2.
- Neon says certificate verify failed: you used an old version of step 6.2. Run 6.2 again exactly as written now.

**Important:** if you close PowerShell before you finish, open it again and redo 6.2 first.

## Part 7: Copy the data

- [X] **7.1** Make two copies from Neon:

```powershell
cd C:\shop-books
& "$PG\pg_dump.exe" $NEON --format=custom --file=neon-full-backup.dump
& "$PG\pg_dump.exe" $NEON --schema=public --no-owner --no-privileges --no-comments --format=plain --file=shopbooks.sql
Get-ChildItem C:\shop-books
```

You must see `neon-full-backup.dump` and `shopbooks.sql`, both bigger than 0 KB. Keep `neon-full-backup.dump` forever (copy it to Google Drive or a USB stick).

- [X] **7.2** Put the data into Supabase:

```powershell
& "$PG\psql.exe" $SUPA -v ON_ERROR_STOP=1 -c "create extension if not exists citext with schema public; create extension if not exists pg_trgm with schema public;"
& "$PG\psql.exe" $SUPA -v ON_ERROR_STOP=1 --single-transaction -f shopbooks.sql
```

The second command prints many lines. It is finished when PowerShell shows the prompt again.

If it stops with `ERROR:`:

| The error says                                                     | Do this                                                                                                                            |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `schema "public" already exists`                                 | Run `notepad C:\shop-books\shopbooks.sql`, delete the line `CREATE SCHEMA public;`, save, run the second command of 7.2 again. |
| `unrecognized configuration parameter`                           | Open the file the same way, delete the `SET ...` line named in the error, save, run it again.                                    |
| `extension ... already exists` or `must be owner of extension` | Open the file, delete the `CREATE EXTENSION` or `COMMENT ON EXTENSION` line named in the error, save, run it again.            |

A failed run changes nothing in Supabase, so it is safe to run again.

- [X] **7.3** Lock the tables against Supabase's public API (one command):

```powershell
& "$PG\psql.exe" $SUPA -v ON_ERROR_STOP=1 -c "do `$`$ declare t record; begin for t in select tablename from pg_tables where schemaname = 'public' loop execute format('alter table public.%I enable row level security', t.tablename); end loop; end `$`$;"
```

It must print `DO`.

## Part 8: Check nothing is missing

- [X] **8.1** Count every table in both databases and compare:

```powershell
$COUNT = "select table_name, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text::bigint as rows from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1;"
& "$PG\psql.exe" $NEON -c $COUNT > neon-counts.txt
& "$PG\psql.exe" $SUPA -c $COUNT > supabase-counts.txt
Compare-Object (Get-Content neon-counts.txt) (Get-Content supabase-counts.txt)
"CHECK DONE"
```

Good result: only `CHECK DONE` is printed. If you see lines with `=>` or `<=`, stop here and do not continue. Ask for help, and keep using Neon until it is fixed.

## Part 9: Point the app at Supabase

- [X] **9.1** Copy the certificate as one line (it goes to your clipboard):

```powershell
(Get-Content C:\shop-books\supabase-ca.crt -Raw).Trim() -replace "\r?\n", '\n' | Set-Clipboard
"Copied"
```

- [X] **9.2** In Render, open **shop-books-api**, then **Environment** (left menu). Change or add these 4 variables:

| Key                          | Value                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`             | your **SUPABASE ADDRESS** exactly as in Notepad, **without** `?sslmode=verify-full` |
| `DATABASE_SSL_CA`          | click in the value box and paste (Ctrl+V); it starts with `-----BEGIN CERTIFICATE-----`         |
| `DATABASE_POOL_MAX`        | `5`                                                                                             |
| `REPORT_SCHEDULER_ENABLED` | `false`                                                                                         |

To add a new key, click **Add Environment Variable**. Then click **Save** (if Render offers several save buttons, choose **Save only**).

- [X] **9.3** Open the service page and click **Resume Web Service**. Wait until it shows **Live**. If Render starts a deploy by itself, wait for it to finish.

## Part 10: Test, then finish

- [X] **10.1** Open this in your browser: https://shop-books-api.onrender.com/api/v1/health

  Good result: the text contains `"database":"up"`. If it says `"database":"down"`, open Render → shop-books-api → **Logs**:

  - `self-signed certificate`: redo 9.1 and paste `DATABASE_SSL_CA` again.
  - `password authentication failed`: fix the password inside `DATABASE_URL`.
  - `ENETUNREACH`: you copied the "Direct connection". Redo 4.6 with **Session pooler**.
- [X] **10.2** Open the Shop-Books app on your phone. Sign in. Open the dashboard and a supplier page. Check the numbers look right.
- [ ] **10.3** Only if you did Part 3: in Neon: **Billing**, then **Change plan**, then **Free**. Confirm. (Stops any further Neon charges.)
- [ ] **10.4** Do **not** delete the Neon project yet. Leave it for 30 days as a spare copy.
- [ ] **10.5** Close PowerShell (it remembers your passwords while open).

**Done.** The app now runs on Supabase. The keep-awake helper needs no change.

---

## Every Sunday: take a backup (2 minutes)

Supabase's free plan keeps no backup you can download, so make your own. Open PowerShell and run (replace `<SUPABASE ADDRESS>`):

* [ ] 
  ```powershell
  $PG = "C:\Program Files\PostgreSQL\18\bin"
  $SUPA = "<SUPABASE ADDRESS>?sslmode=verify-full&sslrootcert=C:/shop-books/supabase-ca.crt"
  & "$PG\pg_dump.exe" $SUPA --format=cuscol1	col2	col3
   	 	 
   	 	 
  tom --file="C:\shop-books\backup-$(Get-Date -Format yyyy-MM-dd).dump"
  Get-ChildItem C:\shop-books\*.dump
  ```

Copy the new `.dump` file to Google Drive or a USB stick.

## If something goes badly wrong after the switch

Go back to Neon (only works while Neon is still on a paid plan, or after Neon's monthly reset):

1. Render → shop-books-api → Environment.
2. Set `DATABASE_URL` back to your **NEON ADDRESS**.
3. Delete `DATABASE_SSL_CA`.
4. Save.

Anything recorded in Supabase since the switch would have to be typed again.
