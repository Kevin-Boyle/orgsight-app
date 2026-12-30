# Orgsight

Orgsight maps the teams inside your target accounts: what each team works on, who is in it, and where you stand with it. Each value shows whether a source states it, the app inferred it, or you entered it.

It is a web app that runs on your own Mac, for a person who sells or consults into large organizations.

![An account drawn as a map of nine teams under three leaders. Each card shows the team's lead, the state of the relationship and how much is known.](docs/images/org-map.png)

*An account in the sample workspace. A solid border means that a source states the team exists. A dashed border means that it is inferred. All companies and people in these pictures are invented.*

> **Status: working prototype, tested only with invented data.** You can add, import and organize your own accounts today. The research that would fill in teams from public sources is designed but not built, and the app does not call an AI model yet. The sample workspace shows some of these planned parts. See [Not built yet](#not-built-yet).

## Why it exists

Contact data usually arrives as a flat list: a name, a title, a company. The list does not say which team a person is on, what that team is trying to do this year, or whether the title is still true. When you sell into a large company, those answers decide which team you approach and what you say.

Many of the answers are in public places such as job postings, conference talks and engineering blogs. Orgsight gives that research a structure, so that the picture of an account builds up over time and you can check each part of it.

## What you can do with it

### See what is known about a team, and what is missing

A team page holds the team's work, priorities, tools, members, likely lead, reporting line and your relationship with it. A coverage score counts how many of these seven parts are filled in. The page lists the gaps, with the most useful one to fill first.

### Tell a fact from a guess

Stated, inferred and entered values each have their own marker. Select a marker to see the evidence. A quote from a source counts only when its exact words are in the saved page text.

![A team page with the evidence for one value open: a quoted sentence from a job posting, its dates, and buttons to confirm it or mark it wrong](docs/images/source.png)

### Bring in a list you already have

Import a CSV file and see what each row will do before anything is saved. A value that you typed wins over a later file. People in the EU, EEA, UK and Switzerland are left out unless you change that in Settings.

![The import preview, with rows marked as new, changed or skipped](docs/images/import.png)

### Keep up with changes

When you edit or import data, the app records departures, moves, promotions and renamed teams in one list. If a change was only a correction, you can remove it.

### Prepare for a meeting

A brief puts a team on one page, or a whole account in a longer document. Each statement lists its source. You can copy it as Markdown, or print it to PDF, and leave your private notes out.

![A one-page brief on a team, with a numbered source for each statement](docs/images/brief.png)

### Schedule the routine checks

An agent runs on a schedule while the app is open. It can read a Google Alerts feed that you give it, list duplicates and gaps, and mark old relationships. These steps use rules and cost nothing. Agents do not merge or delete records.

## Try it

You need a Mac and [Node.js](https://nodejs.org) 22.18 or later.

```sh
git clone https://github.com/Kevin-Boyle/orgsight-app.git
cd orgsight-app
npx -y pnpm@12.31.0 install
npm start
```

The browser opens at http://127.0.0.1:4310. Select **Look around the sample** to see six invented companies. You do not need an account or a key.

On Linux, you can look at the sample with `ORGSIGHT_SECRETS=memory npm start`, and open the address yourself. Do not keep real data that way, because the app needs the Mac Keychain to keep the key for its backups.

| To | Run |
| --- | --- |
| Start, and open the browser | `npm start` (Ctrl+C stops it) |
| Start in the background | `npm start -- --background` |
| Stop | `npm stop` |

Only your own computer can reach the app. It does not start by itself after a restart. The background log is `.run/server.log`.

## Not built yet

- Pasting in profiles, reading public sources, and refreshing what was found
- Changes found by research, and the review queue for them
- The agent steps that call a model or cost money
- The Ask screen
- Salesforce sync

In the app, the controls for these parts say which milestone brings them.

## Where the data goes

Everything is in `~/Library/Application Support/Orgsight/`, readable only by your user account.

- `orgsight.db`: your own workspace.
- `orgsight-sample.db`: the invented sample workspace. Settings opens or removes it. `npm run db:reset` puts it back.
- `backups/`: one encrypted copy of your own workspace a day, newest seven kept. The key is in the Mac Keychain. To restore one, stop the app and run `npm run db:restore -- <file name>`. The file it replaces is kept beside it.

Every change except deleting a person can be undone for 30 days in Settings, under Recent changes. Set `ORGSIGHT_DB` or `ORGSIGHT_PORT` to use another file or port.

## Let other programs read it

In Settings, under Access for other programs, create a key. It is shown once. Send it as `Authorization: Bearer <key>` to `http://127.0.0.1:4310/api/v1/…`, for example `/accounts`, `/teams`, `/people`, `/changes?since=2026-12-01`, `/search?q=…`, `/teams/<id>/brief` or `/export/teams`. The same window gives the command that connects Claude Code. That connection only reads. Automated tests cover it, but it has not been used from Claude Code yet.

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
- [DECISIONS.md](DECISIONS.md): choices made where the plan or drawings left room

Claude Code wrote the code from Kevin Boyle's plan and screen drawings. The decisions file records each place where it departed from them.
