# FocusDeck

Pomodoro, tasks, notes and habit tracking with deep analytics. Local-first, syncs via Supabase.

- `packages/core` — IDs, hybrid logical clock, sync types (pure TS, tested)
- `apps/web` — React PWA (iPhone/Android/browser); Tauri wraps it for Mac
- `supabase/migrations` — Postgres schema + RLS

```bash
pnpm install
pnpm dev      # http://localhost:5173
pnpm test
```
