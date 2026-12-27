export const BASES = ['stated', 'inferred', 'entered'] as const;
export type Basis = (typeof BASES)[number];

export const TEAM_STATUS = {
  active: 'Active',
  unclear: 'Unclear',
  possibly_disbanded: 'May be disbanded',
  disbanded: 'Disbanded',
} as const;
export type TeamStatus = keyof typeof TEAM_STATUS;

/** Ordered from least to most involved. */
export const RELATIONSHIP = {
  none: 'None yet',
  aware: 'Aware',
  former_customer: 'Former customer',
  in_conversation: 'In conversation',
  active: 'Active',
  customer: 'Customer',
} as const;
export type Relationship = keyof typeof RELATIONSHIP;

export const SENTIMENT = {
  unknown: 'Unknown', negative: 'Negative', mixed: 'Mixed', neutral: 'Neutral', positive: 'Positive',
} as const;
export type Sentiment = keyof typeof SENTIMENT;

export const OPENNESS = {
  unknown: 'Unknown', closed: 'Closed', not_now: 'Not now', open: 'Open', actively_looking: 'Actively looking',
} as const;
export type Openness = keyof typeof OPENNESS;

export const TOOL_USE = {
  adopting: 'Adopting',
  being_replaced: 'Being replaced',
  in_use: 'In use',
  built_with: 'Built with',
  evaluating: 'Evaluating',
} as const;
export type ToolUse = keyof typeof TOOL_USE;

export const CHANGE_TYPE = {
  new_team: 'New team',
  renamed: 'Renamed',
  departure: 'Departure',
  arrival: 'Arrival',
  promotion: 'Promotion',
  new_posting: 'New posting',
  tool_added: 'Tool added',
  tool_removed: 'Tool removed',
  may_be_disbanded: 'May be disbanded',
  relationship_old: 'Relationship old',
} as const;
export type ChangeType = keyof typeof CHANGE_TYPE;

export const WORK_TYPE = {
  talk: 'Talk', article: 'Article', code: 'Code', podcast: 'Podcast', paper: 'Paper', press: 'Press', video: 'Video',
} as const;
export type WorkType = keyof typeof WORK_TYPE;

export const RELATIONSHIP_OLD_AFTER_DAYS = 90;
export const MATCH_ACCEPT_AT = 0.9;
export const DEFAULT_PORT = 4310;
