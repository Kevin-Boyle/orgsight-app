import { z } from 'zod';

/** What an agent can do today. All of it is free and needs no key. */
export const AGENT_STEPS = {
  google_alerts: { name: 'Read Google Alerts', detail: 'Lists each new result from the alert feeds you paste below.' },
  relationships_old: { name: 'Spot old relationships', detail: 'Adds a change when you have not updated where you stand for 90 days.' },
  duplicates: { name: 'Find duplicates', detail: 'Lists accounts, teams and people that look like the same one twice.' },
  gaps: { name: 'Find thin team pages', detail: 'Lists the ten teams with the most missing, and what is missing.' },
} as const;
export type AgentStep = keyof typeof AGENT_STEPS;
/** Shown in the form so the plan is clear, but they cannot be chosen yet. */
export const AGENT_STEPS_LATER = [['Research accounts from public pages', 3], ['Refresh teams and look for changes', 4], ['Look up people’s public work', 5]] as const;

export const SCHEDULE = { manual: 'Only when I run it', day: 'Every day', week: 'Every week', month: 'Every month' } as const;
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export const FEED = /^https:\/\/www\.google\.com\/alerts\/feeds\/\d+\/\d+$/;

const id = z.string().min(1).max(120).regex(/^[a-z0-9-]+$/);
const money = z.number('Enter an amount in US dollars.').min(0, 'Enter 0 or more.').max(10_000, 'Enter 10,000 or less.');
export const scheduleInput = z.object({
  every: z.enum(['manual', 'day', 'week', 'month']), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time.').default('07:00'),
  weekday: z.number().int().min(0).max(6).default(1), day: z.number().int().min(1).max(31).default(1),
});
export type Schedule = z.infer<typeof scheduleInput>;
export const agentInput = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(80, 'Keep the name under 80 characters.'),
  steps: z.array(z.enum(Object.keys(AGENT_STEPS) as [AgentStep, ...AgentStep[]])).min(1, 'Choose at least one thing for the agent to do.'),
  /** Null means every account. */
  accountIds: z.array(id).min(1, 'Choose at least one account, or all of them.').nullable(),
  feeds: z.array(z.object({ accountId: id, url: z.string().trim().regex(FEED, 'A Google Alerts feed link looks like https://www.google.com/alerts/feeds/123/456.') })).max(50, 'An agent can read 50 feeds at most.'),
  schedule: scheduleInput, monthlyCapUsd: money, runCapUsd: money.nullable(), enabled: z.boolean(),
}).refine((a) => !a.steps.includes('google_alerts') || a.feeds.length > 0, 'Add at least one Google Alerts feed, or untick that step.');
export type AgentInput = z.infer<typeof agentInput>;

const date = z.string();
export const RUN_STATE = { waiting: 'Waiting', running: 'Running', done: 'Done', failed: 'Had a problem', cap_reached: 'Stopped at cap', skipped: 'Skipped', stopped: 'Interrupted' } as const;
export const agentRunView = z.object({
  id: z.string(), startedAt: date.nullable(), state: z.enum(Object.keys(RUN_STATE) as [keyof typeof RUN_STATE, ...(keyof typeof RUN_STATE)[]]), summary: z.string().nullable(), costUsd: z.number(),
  findings: z.array(z.object({ key: z.string(), step: z.string(), text: z.string(), on: z.object({ type: z.enum(['account', 'team', 'person']), id: z.string() }).nullable(), url: z.string().nullable(), at: date.nullable() })),
});
export type AgentRunView = z.infer<typeof agentRunView>;
export const agentRow = z.object({
  id: z.string(), name: z.string(), steps: z.array(z.string()), accountIds: z.array(z.string()).nullable(), feeds: z.array(z.object({ accountId: z.string(), url: z.string() })),
  schedule: scheduleInput, monthlyCapUsd: z.number(), runCapUsd: z.number().nullable(), spentThisMonth: z.number(), enabled: z.boolean(), nextRunAt: date.nullable(), runs: z.array(agentRunView),
});
export type AgentRow = z.infer<typeof agentRow>;
export const agentsView = z.object({ now: date, isSample: z.boolean(), monthlyCapUsd: z.number(), accounts: z.array(z.object({ id: z.string(), name: z.string() })), agents: z.array(agentRow) });
