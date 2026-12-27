# Orgsight

A local app for seeing the teams inside your accounts: what they work on, who is in them and where you stand. This is milestone 0: the app shell and four screens (Home, Account, Team, Person) on invented sample data. It reads only. Nothing here comes from a real company or person.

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

The database is `~/Library/Application Support/Orgsight/orgsight.db`, readable only by your user account. The first start fills it with the sample workspace. `npm run db:reset` puts the sample back. Set `ORGSIGHT_DB` or `ORGSIGHT_PORT` to use another file or port.

## Work on it

| To | Run |
| --- | --- |
| Run with live reload | `npm run dev` (page on port 4311) |
| Check types | `npm run typecheck` |
| Unit and API tests | `npm test` |
| Browser and accessibility tests | `npm run test:e2e` (port 4319, temporary database) |
| Make a migration after a schema change | `npm run db:generate` |

- `packages/shared`: value lists, coverage rules and the shape of each screen's data
- `packages/server`: database, rules and API
- `packages/web`: the screens
- `DECISIONS.md`: choices made where the plan or drawings left room

## Not built yet

Search, adding and editing, refresh, export, review queue, changes, ask, sources, Salesforce sync and settings. Their controls say which milestone brings them.
