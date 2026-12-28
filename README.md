<div align="center">

<img src="apps/web/public/icon-192.png" width="88" alt="Kairos logo" />

# Kairos

**Focus timer, tasks, habits, notes and mind maps, with analytics, in one local-first app.**

Works offline on Mac, iPhone, Android and the web. Syncs across your devices when you sign in.

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/mehmetgoku/kairos?label=release&color=f97316)](../../releases/latest)
![Platforms](https://img.shields.io/badge/platforms-macOS%20%C2%B7%20iOS%20%C2%B7%20Android%20%C2%B7%20web-0f172a)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)

[**Try it in your browser**](https://kairos.focusdeck.workers.dev) ·
[**Download for Mac**](../../releases/latest) ·
[Features](#features) · [How it works](#how-it-works) · [Run it yourself](#run-it-yourself)

<br />

<img src="docs/screenshots/mind-map.jpg" alt="Kairos mind map board with branches, a sticky note, shapes and an arrow" width="900" />

</div>

## Why

Most productivity apps measure one thing. Kairos connects them: the minutes you focus, the tasks those minutes
went into, the habits you keep and the ideas you map out, so you can see what actually moved. Everything lives
on your device first; the cloud is only a sync channel.

## Features

| | |
|---|---|
| **Focus timer** | Pomodoro cycles or a stopwatch you can start and stop all day and save when you choose, editable durations (click the clock), long breaks, auto-start, a daily goal, end-of-session sounds, and a live countdown (or count-up) in the Mac menu bar that keeps running when the window is closed. |
| **Tasks** | Priorities, due dates, projects, sub-tasks, repeats and pomodoro estimates. Start a focus session straight from a task. |
| **Habits** | Daily, specific weekdays, every N days, X per week or month, a day of the month, "first Monday of the month", yearly. Numeric targets (e.g. 20 pages), tolerance days with a reason, streaks. |
| **Notes** | Markdown notes with folders, hashtags and pinning; session notes are linked to the focus session they came from. |
| **Mind maps & boards** | Auto-laid-out mind maps (Tab / Enter to branch, drag to re-parent) plus a whiteboard: sticky notes, 11 shapes, tables (resizable columns, paste from a spreadsheet), free rotation, comment threads pinned to items (reply, edit, resolve), connectors (straight, elbow, curved), frames you can present as slides, images, pen and highlighter, stamps, templates (Kanban, retro, SWOT, flowchart…), smart alignment guides, align and distribute, group and lock, copy and paste between boards, search, mini map, PNG and Markdown export, undo/redo. |
| **Analytics** | Focus time, completion rate, goal streaks, estimate accuracy, habit consistency and insights, each compared with the previous period. Export to CSV or JSON. |
| **Everywhere** | Installable PWA for phones, a native Mac app (Tauri) with in-app updates, English and Turkish. |

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/timer.jpg" alt="Focus timer" /></td>
    <td width="50%"><img src="docs/screenshots/analytics.jpg" alt="Analytics with comparison to the previous period" /></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/habits.jpg" alt="Habits with flexible schedules and tolerance days" /></td>
    <td width="50%"><img src="docs/screenshots/maps.jpg" alt="Mind map library with previews" /></td>
  </tr>
</table>

## How it works

```
┌────────────── each device ──────────────┐            ┌──────── Supabase ────────┐
│ React UI ──► Repo ──► IndexedDB (Dexie) │   push ──► │ changes  (append-only,   │
│               │                         │            │          row-level sec.) │
│               └──► change log ──────────┼──► pull ◄──│ records  (snapshots)     │
└─────────────────────────────────────────┘  realtime  └──────────────────────────┘
```

- **Local-first.** Every read and write goes to IndexedDB, so the app is instant and fully usable offline.
  Signing in is optional.
- **Field-level sync.** Each edit is recorded as a change to one field, stamped with a
  [hybrid logical clock](packages/core/src/hlc.ts). Devices exchange changes and, per field, the latest write wins,
  so two devices editing different fields of the same record offline both keep their edits. Deletes are tombstones.
- **Safe by construction.** Incoming changes are validated before they touch local data; the database only accepts
  known tables and safe field names, and row-level security keeps every account's data private.
- **Mind maps without coordinates.** Tree nodes store structure, not positions; the layout is computed, so two
  devices can't fight over where a node sits.

### Tech stack

React 19 · TypeScript (strict) · Vite · Dexie (IndexedDB) · react-i18next · Supabase (Postgres, auth, realtime) ·
Tauri 2 (Rust) for the Mac app · Cloudflare Workers for hosting · Vitest + PGlite for tests

### Repository layout

| Path | What's inside |
|---|---|
| [`packages/core`](packages/core) | Framework-free domain logic: hybrid logical clock, change merging, habit schedules and streaks, analytics metrics, pomodoro state machine, mind map layout and board geometry. Fully unit-tested. |
| [`apps/web`](apps/web) | The React app (PWA) and its data layer, sync engine and UI. |
| [`apps/web/src-tauri`](apps/web/src-tauri) | The native Mac shell: menu bar countdown, notifications, system sounds, auto-updates. |
| [`supabase`](supabase) | Database schema, row-level security and migrations, tested against an in-memory Postgres (PGlite). |
| [`scripts`](scripts) | Signed desktop release and deploy helpers. |

## Run it yourself

Requirements: Node 22+, [pnpm](https://pnpm.io), and for the Mac app, Rust.

```bash
pnpm install
pnpm dev          # http://localhost:5173
pnpm test         # core + web + database tests
pnpm typecheck
pnpm build
```

The app runs fully without a backend. To turn on sync across devices:

1. Create a [Supabase](https://supabase.com) project and run [`supabase/setup.sql`](supabase/setup.sql) in its SQL editor.
2. Copy `apps/web/.env.example` to `apps/web/.env.local` and fill in your project URL and **anon / publishable** key.
   Never use the `service_role` key in the app; row-level security is what protects the data.
3. Restart `pnpm dev`, open **Settings → Sync**, and create an account. Sign in with the same account on your other devices.

**Phones:** deploy `apps/web/dist` to any HTTPS static host, then *Add to Home Screen* (Safari) or *Install app* (Chrome).

**Mac app:** `pnpm --filter @focusdeck/web exec tauri build`, or `node scripts/release-desktop.mjs <version> "<notes>"`
for a signed build with an update manifest.

<details>
<summary><b>Türkçe özet</b></summary>

Kairos; odak zamanlayıcısı (Pomodoro ya da kronometre), görevler, alışkanlıklar, notlar ve zihin haritalarını analizlerle birleştiren,
önce cihazda çalışan (local-first) bir uygulamadır. İnternet olmadan çalışır; giriş yapınca Mac, iPhone, Android ve web
arasında senkronize olur. Arayüz Türkçe ve İngilizcedir. Alışkanlıklarda "ayın ilk pazartesisi" gibi sıklıklar ve
gerekçeli tolerans günleri vardır; zihin haritalarının yanında yapışkan notlar, şekiller, tablolar, serbest döndürme, öğelere iğnelenen yorumlar, bağlayıcılar, çerçeveler ve sunum modu, görseller, kalem, şablonlar, hizalama, gruplama ve kilitleme içeren tam bir beyaz tahta bulunur.

</details>

## License

Copyright © 2026 [@mehmetgoku](https://github.com/mehmetgoku). All rights reserved.
The source is public so you can read it and learn from it; it is not licensed for reuse or redistribution.

---

<sub>Built by [@mehmetgoku](https://github.com/mehmetgoku).</sub>
