import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// Every table carries these four columns. There is one workspace today; the
// column exists so shared use later does not need a rewrite.
const base = () => ({
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});
const bool = (name: string) => integer(name, { mode: 'boolean' });
const json = <T>(name: string) => text(name, { mode: 'json' }).$type<T>();

export const workspace = sqliteTable('workspace', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  isSample: bool('is_sample').notNull().default(false),
  /** The sample workspace is frozen at this moment so its ages stay true. */
  asOf: text('as_of'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

// ---------------------------------------------------------------- facts

export const claim = sqliteTable('claim', {
  ...base(),
  subjectType: text('subject_type').notNull(),
  subjectId: text('subject_id').notNull(),
  field: text('field').notNull(),
  value: json<unknown>('value').notNull(),
  basis: text('basis', { enum: ['stated', 'inferred', 'entered'] }).notNull(),
  status: text('status', { enum: ['active', 'pending_review', 'superseded', 'rejected'] }).notNull(),
  confidence: real('confidence'),
  validFrom: text('valid_from'),
  validTo: text('valid_to'),
  createdBy: text('created_by').notNull(),
}, (t) => [index('claim_subject').on(t.subjectType, t.subjectId, t.field)]);

export const sourceDoc = sqliteTable('source_doc', {
  ...base(),
  source: text('source').notNull(),
  url: text('url'),
  title: text('title').notNull(),
  fetchedAt: text('fetched_at').notNull(),
  publishedAt: text('published_at'),
  contentHash: text('content_hash').notNull(),
  /** Cleared after the retention period. */
  text: text('text'),
  vendor: text('vendor'),
});

export const evidence = sqliteTable('evidence', {
  ...base(),
  claimId: text('claim_id').notNull().references(() => claim.id),
  sourceDocId: text('source_doc_id').notNull().references(() => sourceDoc.id),
  quote: text('quote').notNull(),
  quoteVerified: bool('quote_verified').notNull(),
  publishedAt: text('published_at'),
  foundAt: text('found_at').notNull(),
}, (t) => [index('evidence_claim').on(t.claimId)]);

// --------------------------------------------------------- organisation

export const account = sqliteTable('account', {
  ...base(),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  website: text('website'),
  parentName: text('parent_name'),
  owner: text('owner'),
  refreshedAt: text('refreshed_at'),
});

/** A group and a team are both teams. A group has kind "group". */
export const team = sqliteTable('team', {
  ...base(),
  accountId: text('account_id').notNull().references(() => account.id),
  parentTeamId: text('parent_team_id'),
  kind: text('kind', { enum: ['team', 'group'] }).notNull().default('team'),
  name: text('name').notNull(),
  function: text('function').notNull(),
  status: text('status', { enum: ['active', 'unclear', 'possibly_disbanded', 'disbanded'] }).notNull(),
  successorTeamId: text('successor_team_id'),
  sortOrder: integer('sort_order').notNull().default(0),
  refreshedAt: text('refreshed_at'),
}, (t) => [index('team_account').on(t.accountId)]);

export const teamAlias = sqliteTable('team_alias', {
  ...base(),
  teamId: text('team_id').notNull().references(() => team.id),
  name: text('name').notNull(),
});

export const tool = sqliteTable('tool', {
  ...base(),
  name: text('name').notNull(),
  category: text('category'),
});

export const teamTool = sqliteTable('team_tool', {
  ...base(),
  teamId: text('team_id').notNull().references(() => team.id),
  toolId: text('tool_id').notNull().references(() => tool.id),
  use: text('use', { enum: ['in_use', 'built_with', 'adopting', 'being_replaced', 'evaluating'] }).notNull(),
  lastSeenAt: text('last_seen_at'),
  sortOrder: integer('sort_order').notNull().default(100),
}, (t) => [index('team_tool_team').on(t.teamId)]);

// --------------------------------------------------------------- people

export const person = sqliteTable('person', {
  ...base(),
  accountId: text('account_id').notNull().references(() => account.id),
  name: text('name').notNull(),
  title: text('title'),
  location: text('location'),
  identity: text('identity', { enum: ['confirmed', 'needs_review', 'entered'] }).notNull(),
  matchScore: real('match_score'),
  matchSignals: json<{ label: string; weight: number }[]>('match_signals'),
  /** False once the person has left the account. */
  current: bool('current').notNull().default(true),
  lastCheckedAt: text('last_checked_at'),
}, (t) => [index('person_account').on(t.accountId)]);

export const personAlias = sqliteTable('person_alias', {
  ...base(),
  personId: text('person_id').notNull().references(() => person.id),
  name: text('name').notNull(),
});

export const profileLink = sqliteTable('profile_link', {
  ...base(),
  personId: text('person_id').notNull().references(() => person.id),
  kind: text('kind').notNull(),
  url: text('url'),
  howConfirmed: text('how_confirmed').notNull(),
});

export const role = sqliteTable('role', {
  ...base(),
  personId: text('person_id').notNull().references(() => person.id),
  employer: text('employer').notNull(),
  title: text('title').notNull(),
  startDate: text('start_date'),
  endDate: text('end_date'),
  location: text('location'),
  description: text('description'),
  teamId: text('team_id'),
  teamName: text('team_name'),
  teamNote: text('team_note'),
}, (t) => [index('role_person').on(t.personId)]);

export const membership = sqliteTable('membership', {
  ...base(),
  personId: text('person_id').notNull().references(() => person.id),
  teamId: text('team_id').notNull().references(() => team.id),
  title: text('title'),
  startDate: text('start_date'),
  endDate: text('end_date'),
  current: bool('current').notNull(),
  leadRank: integer('lead_rank'),
  leadReason: text('lead_reason'),
  leadConfirmed: bool('lead_confirmed').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(100),
}, (t) => [index('membership_team').on(t.teamId), index('membership_person').on(t.personId)]);

export const reportingLine = sqliteTable('reporting_line', {
  ...base(),
  personId: text('person_id'),
  groupTeamId: text('group_team_id'),
  managerPersonId: text('manager_person_id'),
  /** Used when the manager's role is known but the person is not. */
  managerLabel: text('manager_label'),
});

// ------------------------------------------------------- published work

export const publishedWork = sqliteTable('published_work', {
  ...base(),
  type: text('type', { enum: ['talk', 'article', 'code', 'podcast', 'paper', 'press', 'video'] }).notNull(),
  title: text('title').notNull(),
  publishedAt: text('published_at'),
  updatedOn: text('updated_on'),
  url: text('url'),
  summary: text('summary'),
  venue: text('venue'),
  notForOutreach: bool('not_for_outreach').notNull().default(false),
});
export const publishedWorkPerson = sqliteTable('published_work_person', {
  ...base(),
  workId: text('work_id').notNull().references(() => publishedWork.id),
  personId: text('person_id').notNull().references(() => person.id),
  howMatched: text('how_matched').notNull(),
});
export const publishedWorkTeam = sqliteTable('published_work_team', {
  ...base(),
  workId: text('work_id').notNull().references(() => publishedWork.id),
  teamId: text('team_id').notNull().references(() => team.id),
  sortOrder: integer('sort_order').notNull().default(100),
});
export const publishedWorkTool = sqliteTable('published_work_tool', {
  ...base(),
  workId: text('work_id').notNull().references(() => publishedWork.id),
  toolId: text('tool_id').notNull().references(() => tool.id),
});

/** Roles a company is hiring for, read from its job board. */
export const posting = sqliteTable('posting', {
  ...base(),
  accountId: text('account_id').notNull().references(() => account.id),
  teamId: text('team_id').references(() => team.id),
  title: text('title').notNull(),
  names: text('names'),
  postedAt: text('posted_at').notNull(),
  open: bool('open').notNull().default(true),
  sourceDocId: text('source_doc_id').references(() => sourceDoc.id),
});

// ----------------------------------------------------------- user input

/** One row per update, so history is kept. Newest row wins. */
export const relationshipEntry = sqliteTable('relationship_entry', {
  ...base(),
  subjectType: text('subject_type', { enum: ['account', 'team'] }).notNull(),
  subjectId: text('subject_id').notNull(),
  relationship: text('relationship', { enum: ['none', 'aware', 'in_conversation', 'active', 'customer', 'former_customer'] }).notNull(),
  sentiment: text('sentiment', { enum: ['negative', 'mixed', 'neutral', 'positive', 'unknown'] }).notNull(),
  openness: text('openness', { enum: ['closed', 'not_now', 'open', 'actively_looking', 'unknown'] }).notNull(),
  lastContactAt: text('last_contact_at'),
  contactPersonId: text('contact_person_id'),
  note: text('note'),
  enteredAt: text('entered_at').notNull(),
}, (t) => [index('relationship_subject').on(t.subjectType, t.subjectId)]);

export const note = sqliteTable('note', {
  ...base(),
  subjectType: text('subject_type').notNull(),
  subjectId: text('subject_id').notNull(),
  body: text('body').notNull(),
  notedAt: text('noted_at').notNull(),
});

export const goldenFact = sqliteTable('golden_fact', {
  ...base(),
  subjectType: text('subject_type').notNull(),
  subjectId: text('subject_id').notNull(),
  field: text('field').notNull(),
  value: json<unknown>('value').notNull(),
});

// --------------------------------------------------------------- review

export const reviewItem = sqliteTable('review_item', {
  ...base(),
  type: text('type', { enum: ['person_match', 'team_merge', 'conflict'] }).notNull(),
  payload: json<Record<string, unknown>>('payload').notNull(),
  status: text('status', { enum: ['open', 'answered', 'skipped'] }).notNull(),
  answer: text('answer'),
});

export const mergeLog = sqliteTable('merge_log', {
  ...base(),
  kind: text('kind', { enum: ['person', 'team'] }).notNull(),
  keptId: text('kept_id').notNull(),
  mergedId: text('merged_id').notNull(),
  before: json<Record<string, unknown>>('before').notNull(),
  reversedAt: text('reversed_at'),
});

// --------------------------------------------------------------- change

export const changeEvent = sqliteTable('change_event', {
  ...base(),
  type: text('type', { enum: ['new_team', 'renamed', 'departure', 'arrival', 'promotion', 'new_posting', 'tool_added', 'tool_removed', 'may_be_disbanded', 'relationship_old'] }).notNull(),
  accountId: text('account_id').notNull().references(() => account.id),
  teamId: text('team_id'),
  personId: text('person_id'),
  /** Sentence for feeds, and a shorter form for tables and the team page. */
  text: text('text').notNull(),
  shortText: text('short_text').notNull(),
  occurredAt: text('occurred_at').notNull(),
  detectedAt: text('detected_at').notNull(),
  evidenceId: text('evidence_id'),
  /** The fact that shows it, when there is one. */
  claimId: text('claim_id'),
  /** Set when the user takes it out of the feed. The row stays, so it is not reported again. */
  hiddenAt: text('hidden_at'),
}, (t) => [index('change_account').on(t.accountId)]);

// -------------------------------------------------------- jobs and cost

export const job = sqliteTable('job', {
  ...base(),
  type: text('type').notNull(),
  label: text('label').notNull(),
  accountId: text('account_id'),
  state: text('state', { enum: ['queued', 'running', 'paused', 'cap_reached', 'done', 'failed', 'stopped'] }).notNull(),
  progress: integer('progress').notNull().default(0),
  stepText: text('step_text').notNull(),
  costUsd: real('cost_usd').notNull().default(0),
  /** Set when a research agent started this job. */
  agentId: text('agent_id'),
});

export const jobStep = sqliteTable('job_step', {
  ...base(),
  jobId: text('job_id').notNull().references(() => job.id),
  key: text('key').notNull(),
  state: text('state', { enum: ['waiting', 'running', 'done', 'failed'] }).notNull(),
  attempts: integer('attempts').notNull().default(0),
  output: json<unknown>('output'),
});

export const requestLog = sqliteTable('request_log', {
  ...base(),
  at: text('at').notNull(),
  service: text('service').notNull(),
  purpose: text('purpose').notNull(),
  sentInWords: text('sent_in_words').notNull(),
  personalData: bool('personal_data').notNull(),
  costUsd: real('cost_usd').notNull().default(0),
  jobId: text('job_id'),
  agentId: text('agent_id'),
});

export const budget = sqliteTable('budget', {
  ...base(),
  scope: text('scope').notNull(),
  monthlyCapUsd: real('monthly_cap_usd').notNull(),
});

export const sourceSetting = sqliteTable('source_setting', {
  ...base(),
  sourceId: text('source_id').notNull(),
  enabled: bool('enabled').notNull(),
  mayReceiveNames: bool('may_receive_names').notNull(),
  monthlyCapUsd: real('monthly_cap_usd'),
  retentionDays: integer('retention_days'),
});

// ----------------------------------------------------- research agents

/** A standing instruction: what to do, for which accounts, how often, and how much it may spend. */
export const agent = sqliteTable('agent', {
  ...base(),
  name: text('name').notNull(),
  kind: text('kind', { enum: ['scan', 'cleanup', 'enrich', 'research'] }).notNull(),
  /** The steps it runs in order, and any words of guidance from the user. */
  plan: json<{ steps: string[]; guidance: string | null; feeds?: { accountId: string; url: string }[] }>('plan').notNull(),
  /** Null means every account. */
  accountIds: json<string[] | null>('account_ids'),
  schedule: json<{ every: 'day' | 'week' | 'month' | 'manual'; weekday?: number; day?: number; time?: string }>('schedule').notNull(),
  monthlyCapUsd: real('monthly_cap_usd').notNull().default(0),
  runCapUsd: real('run_cap_usd'),
  enabled: bool('enabled').notNull().default(false),
  nextRunAt: text('next_run_at'),
  lastRunAt: text('last_run_at'),
});

/** One thing a run found. key stops the same item from being listed twice. */
export interface AgentFinding { key: string; step: string; text: string; on: { type: 'account' | 'team' | 'person'; id: string } | null; url: string | null; at: string | null }
export const agentRun = sqliteTable('agent_run', {
  ...base(),
  agentId: text('agent_id').notNull().references(() => agent.id),
  jobId: text('job_id').references(() => job.id),
  dueAt: text('due_at').notNull(),
  startedAt: text('started_at'),
  finishedAt: text('finished_at'),
  state: text('state', { enum: ['waiting', 'running', 'done', 'failed', 'cap_reached', 'skipped', 'stopped'] }).notNull(),
  summary: text('summary'),
  findings: json<AgentFinding[]>('findings'),
  costUsd: real('cost_usd').notNull().default(0),
}, (t) => [index('agent_run_agent').on(t.agentId)]);

// ----------------------------------------------------------- Salesforce

export const sfLink = sqliteTable('sf_link', {
  ...base(),
  subjectType: text('subject_type').notNull(),
  subjectId: text('subject_id').notNull(),
  sfObject: text('sf_object').notNull(),
  sfId: text('sf_id').notNull(),
  lastSent: json<Record<string, unknown>>('last_sent'),
});

export const sfSync = sqliteTable('sf_sync', {
  ...base(),
  orgName: text('org_name').notNull(),
  sentAt: text('sent_at'),
  undoneAt: text('undone_at'),
});

export const sfChange = sqliteTable('sf_change', {
  ...base(),
  syncId: text('sync_id'),
  subjectType: text('subject_type').notNull(),
  subjectId: text('subject_id').notNull(),
  field: text('field').notNull(),
  before: json<unknown>('before'),
  after: json<unknown>('after'),
  state: text('state', { enum: ['ready', 'conflict', 'held_back', 'sent', 'undone'] }).notNull(),
});

// --------------------------------------------------- privacy and access

export const tombstone = sqliteTable('tombstone', { ...base(), identifierHash: text('identifier_hash').notNull() });

export const apiToken = sqliteTable('api_token', {
  ...base(),
  label: text('label').notNull(),
  tokenHash: text('token_hash').notNull(),
  scope: text('scope', { enum: ['read', 'read_write'] }).notNull(),
  lastUsedAt: text('last_used_at'),
});

export const setting = sqliteTable('setting', { ...base(), key: text('key').notNull(), value: json<unknown>('value') });

/** One row per thing the user did, with the rows it touched, so it can be undone. Cleared after 30 days. */
export const editLog = sqliteTable('edit_log', {
  ...base(),
  label: text('label').notNull(),
  changes: json<RowChange[]>('changes').notNull(),
  undoneAt: text('undone_at'),
});
export interface RowChange { table: string; id: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null }
