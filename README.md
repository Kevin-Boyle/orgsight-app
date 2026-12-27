# Orgsight

A local app for seeing the teams inside your accounts: what they work on, who is in them and where you stand. Milestone 1 is done: you can add, change, import and find your own accounts, teams and people. The free part of the research agents is done too: they run on a schedule while the app is open. The only thing fetched from the internet is a Google Alerts feed whose link you paste into an agent.

## Run it

You need Node 22.18 or later (tested on 26). Run these in this folder.

| To | Run |
| --- | --- |
| Install, first time only | `npx -y pnpm@12.31.0 install` |
| Start, and open the browser | `npm start` (Ctrl+C stops it) |
| Start in the background | `npm start -- --background` |
| Stop | `npm stop` |

The app is at http://127.0.0.1:4310. Only this Mac can reach it. It does not start by itself after a restart. The background log is `.run/server.log`.

## Data

Everything is in `~/Library/Application Support/Orgsight/`, readable only by your user account.

- `orgsight.db`: your own workspace.
- `orgsight-sample.db`: the invented sample workspace. Settings opens or removes it. `npm run db:reset` puts it back.
- `backups/`: one encrypted copy of your own workspace a day, newest seven kept. The key is in the Mac Keychain. To restore one, stop the app and run `npm run db:restore -- <file name>`. The file it replaces is kept beside it.

Every change except deleting a person can be undone for 30 days in Settings, under Recent changes. Set `ORGSIGHT_DB` or `ORGSIGHT_PORT` to use another file or port.

## Let other programs read it

In Settings, under Access for other programs, create a key. It is shown once. Send it as `Authorization: Bearer <key>` to `http://127.0.0.1:4310/api/v1/…`, for example `/accounts`, `/teams`, `/people`, `/changes?since=2026-12-01`, `/search?q=…`, `/teams/<id>/brief` or `/export/teams`. The same window gives the command that connects Claude Code. That connection only reads.

## Work on it

| To | Run |
| --- | --- |
| Run with live reload | `npm run dev` (page on port 4311) |
| Check types | `npm run typecheck` |
| Unit and API tests | `npm test` |
| Browser and accessibility tests | `npm run test:e2e` (ports 4319 and 4320, temporary databases) |
| Make a migration after a schema change | `npm run db:generate` |

- `packages/shared`: value lists, coverage rules and the shape of each screen's data
- `packages/server`: database, rules and API
- `packages/web`: the screens
- `DECISIONS.md`: choices made where the plan or drawings left room

## Not built yet

Pasting profiles, public sources, refresh, changes found by research, the agent steps that research or cost money, Ask and Salesforce sync. Their controls say which milestone brings them.
