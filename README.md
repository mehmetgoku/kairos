# FocusDeck

Pomodoro, tasks, notes and habit tracking with analytics. Local-first: everything works offline and
syncs across devices through your own Supabase project.

- `packages/core` — IDs, hybrid logical clock, frequency/streak/metric engines, markdown, sync types (pure TS, tested)
- `apps/web` — React PWA (Mac, Android, iPhone, any browser); Tauri can wrap it for a native Mac app
- `supabase/migrations` — Postgres schema + row-level security; `supabase/tests` runs them in PGlite

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm test       # core + web + database tests
pnpm build
```

## Turning on sync

1. In your Supabase project open **SQL Editor** and run `supabase/migrations/0001_init.sql`, then `0002_sync_hardening.sql`.
2. **Authentication → Providers → Email**: keep it enabled. For a personal app you may switch off "Confirm email".
3. **Project Settings → API**: copy the *Project URL* and the *anon / publishable* key into `apps/web/.env.local`:

   ```
   VITE_SUPABASE_URL=https://<your-project>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon key>
   ```

   Never put the `service_role` key in the app. The anon key is public by design; row-level security keeps each account's data private.
4. Restart `pnpm dev`, open **Settings → Sync**, create an account, then sign in with the same account on your other devices.

How it works: every edit is stored as a field-level change with a hybrid logical clock. Devices upload their
changes and download others'; for each field the latest write wins, so edits made offline on two devices merge
without losing either one. Deletions are tombstones.

## Installing on a phone

The app is a PWA, so it needs to be served over HTTPS (any static host: Cloudflare Pages, Netlify, Vercel, GitHub Pages).
Build with the two `VITE_SUPABASE_*` variables set, deploy `apps/web/dist`, and add the site URL under
**Authentication → URL Configuration** in Supabase.

- **iPhone:** open the site in Safari → Share → *Add to Home Screen*.
- **Android:** open in Chrome → menu → *Install app*.
