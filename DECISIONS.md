# Decisions in milestone 0

## Waiting for Kevin
- Where the code lives. This folder is a local git repository with no remote.
- Whether the look is right. Later milestones wait for that.

## Setup
- pnpm is not installed on this Mac, so it runs through npx. Daily commands use npm.
- Node runs the TypeScript directly. Only the web app has a build step.
- Playwright is pinned to 1.65.1 because its browser was already installed.
- Zod's parser compilation is off, because it needs eval and the page's security policy blocks eval.
- A `posting` table was added beyond the spec's list.
- Full-text search and the session cookie move to milestone 1. The server already checks Host and Origin and listens on 127.0.0.1 only.

## Where the screens differ from the drawings
- Coverage is calculated from the spec's rules. Home therefore shows Kestrel at 46%, not the drawn 68%, which the drawing's own team cards do not average to.
- The drawing says nine Kestrel teams and draws eight. "Analytics" was added as the ninth.
- Storage Platform's parent group is inferred, so its reporting line stays unmet (5 of 7). The gap text was reworded to agree.
- Northgate's team uses its new name, Network Optimization.
- A second talk by Priya Raman was added so the sentence about conference talks is true.
- A "Sample data" label was added to the top bar.

## Behaviour
- The sample clock is fixed at December 26, 2026, 9:00 AM, so relative dates do not drift.
- A team card's border shows whether the team's existence is stated or inferred.
- Accounts sort by last change. "Last 30 days" uses the date a change was found.
- Accounts, Teams and People in the side menu open one sample record each until their lists are built.
