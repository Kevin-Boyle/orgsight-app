# Decisions

## Waiting for Kevin
- Where the code lives. This folder is a local git repository with no remote.
- For milestone 2: a Claude API key and a monthly cap, entered in Settings, and three accounts to test on.
- For milestone 3: whether anyone else will use the app.

# Milestone 1

## Data
- Your data and the sample are two files. A new account or an import always goes to your own.
- A value from a CSV file counts as stated, with its row as the quote. A value you type counts as entered and wins over any later import.
- An import matches people by name and account, and skips a name that fits two people. Email and phone columns are not kept, because the plan has no field for them.
- Your monthly cap starts at 0, so nothing can be spent until you set one.
- Moving a person to another team ends the old membership today.

## Privacy
- Deleting a person is final and also removes the undo entries that name them. A coded marker stays so they are not added again by accident. Backups made before the deletion hold them until seven newer ones exist.
- People located in the EU, EEA, UK and Switzerland are left out unless you change it in Settings. This goes by the written place name, so a person with no location is saved.
- Backups are encrypted with a key in the Mac Keychain. They open only on this Mac.
- The API needs a cookie that only the app's own page receives.

## Screens
- The relationship editor opens as a window, not inline.
- "What is missing" offers "Fill in" by hand. The research actions in the drawings return with the milestones that build them.
- Adding a second person with the same name asks first.

## Research agents
- Kevin asked for scheduled agents with a plan and a budget. The tables are in place. The screens and the scheduler are planned with milestone 4.

# Milestone 0

## Setup
- pnpm is not installed on this Mac, so it runs through npx. Daily commands use npm.
- Node runs the TypeScript directly. Only the web app has a build step.
- Playwright is pinned to 1.65.1 because its browser was already installed.
- Zod's parser compilation is off, because it needs eval and the page's security policy blocks eval.
- A `posting` table was added beyond the spec's list.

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
