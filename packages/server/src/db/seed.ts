/**
 * The sample workspace. Every company, person, quote and figure is invented.
 * It reproduces the drawn screens and is frozen at SAMPLE_NOW.
 */
import { createHash } from 'node:crypto';
import type { Basis, ChangeType, Relationship, Sentiment, Openness, ToolUse, WorkType, TeamStatus } from '@orgsight/shared';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import { quoteFound } from '../domain/quote.ts';
import type { Db } from './client.ts';
import * as s from './schema.ts';

export const SAMPLE_NOW = '2026-12-26T09:00:00';
const WS = 'sample';
const FOUND = '2026-12-24';

type SourceKind = 'greenhouse' | 'talk' | 'pasted_profile' | 'company_page' | 'company_blog' | 'github';
type Cite = [docKey: string, quote: string];

const slug = (t: string) => t.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function seed(db: Db) {
  const rows = new Map<SQLiteTable, Record<string, unknown>[]>();
  let n = 0;
  const add = (table: SQLiteTable, values: Record<string, unknown>, id?: string) => {
    const row = { id: id ?? `s${++n}`, workspaceId: WS, createdAt: SAMPLE_NOW, updatedAt: SAMPLE_NOW, ...values };
    const list = rows.get(table) ?? [];
    list.push(row);
    rows.set(table, list);
    return row.id;
  };

  // ------------------------------------------------ sources and claims
  const docs = new Map<string, { id: string; source: SourceKind; title: string; publishedAt: string | null; text: string }>();
  const doc = (key: string, source: SourceKind, title: string, publishedAt: string | null, intro = title) => {
    if (!docs.has(key)) docs.set(key, { id: `doc-${key}`, source, title, publishedAt, text: intro });
    return key;
  };
  const claim = (type: string, id: string, field: string, value: unknown, basis: Basis, cites: Cite[] = []) => {
    if (basis !== 'entered' && !cites.length) throw new Error(`${field} on ${id} has no evidence`);
    const claimId = add(s.claim, {
      subjectType: type, subjectId: id, field, value, basis, status: 'active',
      confidence: basis === 'inferred' ? 0.7 : 1, createdBy: 'sample',
    });
    for (const [key, quote] of cites) {
      const d = docs.get(key);
      if (!d) throw new Error(`No source ${key}`);
      if (!quoteFound(quote, d.text)) d.text += `\n\n${quote}`;
      add(s.evidence, { claimId, sourceDocId: d.id, quote, quoteVerified: quoteFound(quote, d.text), publishedAt: d.publishedAt, foundAt: FOUND });
    }
    return claimId;
  };

  // ------------------------------------------------------------ people
  const FIRST = ['Amara', 'Bram', 'Celia', 'Dario', 'Edda', 'Farid', 'Greta', 'Hollis', 'Imani', 'Joris', 'Kavya', 'Leif', 'Maren', 'Nadim', 'Odile', 'Pavel', 'Quinn', 'Rosalind', 'Soren', 'Tamsin', 'Umar', 'Vera', 'Wendell', 'Xiomara', 'Yusuf', 'Zelda', 'Anselm', 'Britta', 'Cormac'];
  const LAST = ['Ashgrove', 'Birkwell', 'Calloway', 'Dunmarrow', 'Eastlake', 'Fennimore', 'Garrowby', 'Hartwick', 'Ingleton', 'Jessamy', 'Kilbride', 'Larkmoor', 'Merriwick', 'Northam', 'Oakhurst', 'Pemberly', 'Quillon', 'Ravensby', 'Stanmoor', 'Thornley', 'Underhay', 'Vantongen', 'Westerby', 'Yarrowick', 'Zelenko'];
  let nameIndex = 0;
  const inventName = () => {
    const i = nameIndex++;
    return `${FIRST[i % FIRST.length]} ${LAST[(i + Math.floor(i / FIRST.length) * 3) % LAST.length]}`;
  };
  const TITLES = ['Staff Engineer', 'Senior Software Engineer', 'Software Engineer', 'Senior Software Engineer', 'Software Engineer', 'Site Reliability Engineer', 'Software Engineer'];
  const takenIds = new Set<string>();

  interface PersonIn { name: string; title: string | null; location?: string; current?: boolean; identity?: 'confirmed' | 'needs_review' | 'entered'; [k: string]: unknown }
  const person = (accountId: string, p: PersonIn) => {
    let id = slug(p.name);
    while (takenIds.has(id)) id += '-2';
    takenIds.add(id);
    return add(s.person, { accountId, current: true, identity: 'confirmed', lastCheckedAt: FOUND, ...p }, id);
  };

  interface MemberIn { basis?: Basis; since?: string | null; until?: string; cite?: Cite; lead?: 1 | 2; leadReason?: string; leadConfirmed?: boolean; order?: number }
  const member = (accountName: string, accountId: string, teamId: string, teamName: string, p: PersonIn, m: MemberIn = {}) => {
    const current = !m.until;
    const personId = person(accountId, { ...p, current });
    const basis = m.basis ?? 'stated';
    const key = doc(`${accountId}-people`, 'company_page', 'People page', null);
    const cite: Cite = m.cite ?? [key, `${p.name}, ${p.title}, ${teamName}`];
    const cites = basis === 'entered' ? [] : [cite];
    const membershipId = add(s.membership, {
      personId, teamId, title: p.title, startDate: m.since ?? null, endDate: m.until ?? null, current,
      leadRank: m.lead ?? null, leadReason: m.leadReason ?? null, leadConfirmed: m.leadConfirmed ?? false, sortOrder: m.order ?? 100,
    });
    claim('membership', membershipId, 'member', { personId, teamId }, basis, cites);
    if (m.lead && m.leadConfirmed) claim('team', teamId, 'lead', personId, 'stated', [cite]);
    return { personId, membershipId, accountName };
  };
  const plainRole = (personId: string, employer: string, title: string, teamId: string | null, teamName: string | null, start: string | null, end: string | null, basis: Basis, cites: Cite[]) => {
    const id = add(s.role, { personId, employer, title, startDate: start, endDate: end, teamId, teamName });
    claim('role', id, 'role', { employer, title }, basis, cites);
    if (teamName) claim('role', id, 'team', teamName, basis, cites);
  };

  // ------------------------------------------------- teams and accounts
  const tools = new Map<string, string>();
  const tool = (name: string) => {
    if (!tools.has(name)) tools.set(name, add(s.tool, { name }, `tool-${slug(name)}`));
    return tools.get(name)!;
  };
  const teamTool = (teamId: string, name: string, use: ToolUse, cites: Cite[], order: number) => {
    const dates = cites.map(([k]) => docs.get(k)!.publishedAt).filter((d): d is string => !!d).sort();
    const id = add(s.teamTool, { teamId, toolId: tool(name), use, lastSeenAt: dates.at(-1) ?? null, sortOrder: order });
    claim('team_tool', id, 'use', use, 'stated', cites);
  };
  const relationship = (subjectType: 'account' | 'team', subjectId: string, r: Relationship, enteredAt: string, more: { sentiment?: Sentiment; openness?: Openness; [k: string]: unknown } = {}) =>
    add(s.relationshipEntry, { subjectType, subjectId, relationship: r, sentiment: 'unknown', openness: 'unknown', enteredAt, ...more });
  const change = (type: ChangeType, accountId: string, occurredAt: string, text: string, shortText: string, teamId?: string, personId?: string) =>
    add(s.changeEvent, { type, accountId, teamId: teamId ?? null, personId: personId ?? null, text, shortText, occurredAt, detectedAt: FOUND });
  const posting = (accountId: string, teamId: string, title: string, postedAt: string, names: string | null, docKey: string | null, open = true) =>
    add(s.posting, { accountId, teamId, title, postedAt, names, open, sourceDocId: docKey && docs.get(docKey)!.id });

  type Part = 'work' | 'priorities' | 'tools' | 'lead' | 'reporting';
  interface TeamIn {
    account: string; accountName: string; name: string; group: string | null; order: number;
    people: number; has: Part[]; status?: TeamStatus; existence?: Basis; lead?: string; tools?: [string, ToolUse?][]; does?: string; id?: string;
  }
  const TOOLSETS = [['Kubernetes', 'PostgreSQL', 'Go'], ['Terraform', 'Python', 'Kafka'], ['Java', 'Redis', 'Kubernetes'], ['TypeScript', 'PostgreSQL', 'Grafana']];
  const quickTeam = (t: TeamIn) => {
    const id = t.id ?? `${t.account}-${slug(t.name)}`;
    const key = doc(`${id}-posting`, 'greenhouse', `Software Engineer, ${t.name}`, '2026-10-14');
    add(s.team, {
      accountId: t.account, parentTeamId: t.group, name: t.name, function: 'Engineering',
      status: t.status ?? 'active', sortOrder: t.order, refreshedAt: FOUND,
    }, id);
    claim('team', id, 'name', t.name, t.existence ?? 'stated', [[key, `You will join the ${t.name} team.`]]);
    if (t.group) claim('team', id, 'parent', t.group, t.has.includes('reporting') ? 'stated' : 'inferred', [[key, `Department: ${t.group.split('-').at(-1)}, ${t.name}`]]);
    if (t.has.includes('work')) {
      const does = t.does ?? `the services behind ${t.name.toLowerCase()}`;
      claim('team', id, 'summary', `Builds and runs ${does}.`, 'inferred', [[key, `The team builds and runs ${does}.`]]);
      claim('team', id, 'responsibility', `Design and operation of ${does}`, 'stated', [[key, `You will help design and operate ${does}.`]]);
      claim('team', id, 'responsibility', 'On-call for its own services', 'inferred', [[key, 'Engineers share an on-call rotation for the services they own.']]);
    }
    if (t.has.includes('priorities')) {
      claim('team', id, 'priority', `Make ${t.name.toLowerCase()} releases smaller and more frequent`, 'stated', [[key, `This year the ${t.name} team is moving to smaller, more frequent releases.`]]);
    }
    if (t.has.includes('tools')) {
      const list = t.tools ?? TOOLSETS[t.order % TOOLSETS.length]!.map((x): [string, ToolUse?] => [x]);
      list.forEach(([name, use = 'in_use'], i) => teamTool(id, name, use, [[key, use === 'being_replaced' ? `You will help us move off ${name}.` : `Experience running ${name} in production.`]], i));
    }
    for (let i = 0; i < t.people; i++) {
      const isLead = i === 0 && t.has.includes('lead');
      const name = isLead && t.lead ? t.lead : inventName();
      const title = isLead ? `Engineering Manager, ${t.name}` : TITLES[i % TITLES.length]!;
      const since = i % 3 === 2 ? null : `${2019 + (i % 7)}-0${1 + (i % 9)}`;
      const { personId } = member(t.accountName, t.account, id, t.name, { name, title }, {
        since, order: i, basis: i % 5 === 4 ? 'inferred' : 'stated',
        ...(isLead ? { lead: 1, leadConfirmed: true, leadReason: 'The company people page names the team lead.' } as const : {}),
      });
      plainRole(personId, t.accountName, title, id, t.name, since, null, 'stated', [[`${t.account}-people`, `${name}, ${title}, ${t.name}`]]);
    }
    return id;
  };
  const group = (accountId: string, name: string, order: number, line: { managerPersonId?: string; managerLabel?: string; basis: Basis; cite: Cite }) => {
    const id = `${accountId}-group-${slug(name)}`;
    add(s.team, { accountId, kind: 'group', name, function: 'Engineering', status: 'active', sortOrder: order, refreshedAt: FOUND }, id);
    claim('team', id, 'name', name, line.basis, [line.cite]);
    const lineId = add(s.reportingLine, { groupTeamId: id, managerPersonId: line.managerPersonId ?? null, managerLabel: line.managerLabel ?? null });
    claim('reporting_line', lineId, 'manager', line.managerLabel ?? line.managerPersonId, line.basis, [line.cite]);
    return id;
  };
  const account = (id: string, name: string, shortName: string, refreshedAt: string, hq: string, size: number) => {
    add(s.account, { name, shortName, website: `${slug(name)}.example`, owner: 'you', refreshedAt }, id);
    const page = doc(`${id}-leadership`, 'company_page', 'Leadership page', null);
    const people = doc(`${id}-people`, 'company_page', 'People page', null);
    claim('account', id, 'Parent', 'None', 'stated', [[page, `${name} is an independent company.`]]);
    claim('account', id, 'Headquarters', hq, 'stated', [[page, `Headquartered in ${hq}.`]]);
    claim('account', id, 'Engineering size', `About ${size}, from postings and profiles`, 'inferred', [[people, `Our engineering group has grown to around ${size} people.`]]);
    return id;
  };
  const leader = (accountId: string, name: string) => {
    const cite: Cite = [`${accountId}-leadership`, `${name}, Chief Technology Officer`];
    const id = person(accountId, { name, title: 'Chief Technology Officer' });
    claim('account', accountId, 'leader', id, 'stated', [cite]);
    return id;
  };

  add(s.workspace, { name: 'Sample workspace', isSample: true, asOf: SAMPLE_NOW, workspaceId: undefined }, WS);

  // ================================================= Kestrel Logistics
  const K = 'kestrel-logistics', KN = 'Kestrel Logistics';
  account(K, KN, 'Kestrel', FOUND, 'Rotterdam', 310);
  claim('account', K, 'Salesforce', 'Linked to account 001...K7', 'entered');
  add(s.sfLink, { subjectType: 'account', subjectId: K, sfObject: 'Account', sfId: '001SAMPLE000000K7' });
  leader(K, 'Elena Vasquez');
  const lead = `${K}-leadership`;
  const jonas = person(K, { name: 'Jonas Meyer', title: 'VP Infrastructure', location: 'Rotterdam' });
  const carla = person(K, { name: 'Carla Nunez', title: 'VP Engineering', location: 'Rotterdam' });
  const infra = group(K, 'Infrastructure', 0, { managerPersonId: jonas, basis: 'stated', cite: [lead, 'Jonas Meyer, VP Infrastructure'] });
  const data = group(K, 'Data', 1, { managerLabel: 'Reports to CTO (inferred from titles)', basis: 'inferred', cite: [`${K}-people`, 'Data teams work with the office of the CTO.'] });
  const product = group(K, 'Product Engineering', 2, { managerPersonId: carla, basis: 'stated', cite: [lead, 'Carla Nunez, VP Engineering'] });

  // ------------------------------------------- Storage Platform, in full
  const SP = `${K}-storage-platform`;
  doc('sp-swe', 'greenhouse', 'Senior Software Engineer, Storage Platform', '2026-11-18');
  doc('sp-sre', 'greenhouse', 'Senior SRE, Storage', '2026-12-20');
  doc('sp-control', 'greenhouse', 'Software Engineer, Storage Control Plane', '2026-10-30');
  doc('sp-old1', 'greenhouse', 'Storage Engineer', '2026-07-08');
  doc('sp-old2', 'greenhouse', 'Staff Engineer, Storage', '2026-04-15');
  doc('sp-talk1', 'talk', 'Seven years of shipment records, Marcus Bell', '2026-09-09');
  doc('sp-talk2', 'talk', 'What a storage migration costs in on-call hours, Priya Raman', '2026-06-11');
  doc('sp-blog', 'company_blog', 'Capacity models that survive peak season', '2026-02-17');
  doc('priya-profile', 'pasted_profile', 'Priya Raman, pasted profile', null);
  doc('dana-profile', 'pasted_profile', 'Dana Okafor, pasted profile', null);
  doc('hiro-profile', 'pasted_profile', 'Hiro Tanabe, pasted profile', null);

  add(s.team, { accountId: K, parentTeamId: infra, name: 'Storage Platform', function: 'Engineering', status: 'active', sortOrder: 0, refreshedAt: FOUND }, SP);
  add(s.teamAlias, { teamId: SP, name: 'Storage Eng' });
  add(s.teamAlias, { teamId: SP, name: 'Blob Storage' });
  claim('team', SP, 'name', 'Storage Platform', 'stated', [['sp-swe', 'Join the Storage Platform team.']]);
  claim('team', SP, 'parent', infra, 'inferred', [['sp-swe', 'Department: Infrastructure']]);
  claim('team', SP, 'summary', 'Owns the object and block storage services behind shipment tracking and the document archive. Runs the storage control plane, capacity planning and the durability program.', 'inferred', [
    ['sp-swe', 'We own object and block storage for every product at Kestrel.'],
    ['sp-sre', 'You will keep the storage behind shipment tracking and the document archive healthy.'],
    ['sp-control', 'The control plane decides where each block lives and when to add capacity.'],
    ['sp-talk1', 'Our team stores every shipment record the company has ever made.'],
    ['sp-blog', 'We plan storage capacity a full peak season ahead.'],
    ['priya-profile', 'I manage the storage services group.'],
  ]);
  claim('team', SP, 'responsibility', 'Object and block storage services', 'stated', [
    ['sp-swe', 'We own object and block storage for every product at Kestrel.'], ['sp-old1', 'Work on our object and block storage services.'],
    ['sp-talk1', 'We run both the object store and the block store.'], ['priya-profile', 'I manage the storage services group.'],
  ]);
  claim('team', SP, 'responsibility', 'Storage control plane and capacity planning', 'stated', [
    ['sp-control', 'The control plane decides where each block lives and when to add capacity.'], ['sp-blog', 'We plan storage capacity a full peak season ahead.'],
    ['priya-profile', 'Worked on the block storage control plane and the capacity model.'],
  ]);
  claim('team', SP, 'responsibility', 'Durability and replication program', 'inferred', [
    ['sp-sre', 'You will run failure drills against our replication layer.'], ['sp-talk1', 'Losing a record is the one thing we are not allowed to do.'],
  ]);
  claim('team', SP, 'responsibility', 'On-call for the document archive', 'inferred', [['sp-sre', 'You will keep the storage behind shipment tracking and the document archive healthy.']]);

  claim('team', SP, 'priority', 'Move the metadata service from Cassandra to FoundationDB', 'stated', [
    ['sp-swe', 'You will lead the migration of our metadata tier from Cassandra to FoundationDB and retire the legacy cluster by mid-2027.'],
  ]);
  claim('team', SP, 'priority', 'Cut storage cost per shipment record by 30%', 'stated', [
    ['sp-talk1', 'Our goal for next year is a thirty percent drop in what it costs us to keep one shipment record for seven years.'],
  ]);
  claim('team', SP, 'priority', 'Fewer replication incidents before peak season', 'inferred', [
    ['sp-sre', 'Experience testing distributed systems under failure, ideally with fault injection, is a strong plus.'],
    ['sp-control', 'You will make replication boring before the next peak season.'],
    ['sp-talk2', 'Most of our pages last winter came from replication lag.'],
  ]);

  const post = (k: string, t: string): Cite => [k, t];
  teamTool(SP, 'FoundationDB', 'adopting', [post('sp-swe', 'our metadata tier from Cassandra to FoundationDB'), post('sp-control', 'The new metadata store runs on FoundationDB.')], 0);
  teamTool(SP, 'Cassandra', 'being_replaced', [post('sp-swe', 'our metadata tier from Cassandra to FoundationDB'), post('sp-control', 'Some services still read from Cassandra during the migration.'), post('sp-talk2', 'Every Cassandra repair cost us a night of on-call.')], 1);
  teamTool(SP, 'Ceph', 'in_use', [post('sp-talk1', 'The cold tier sits on Ceph.'), post('priya-profile', 'Skills: Ceph, Go, capacity planning'), post('dana-profile', 'Operate Ceph clusters across two regions.'), post('hiro-profile', 'Contributed fixes to our Ceph deployment.')], 2);
  teamTool(SP, 'Kubernetes', 'in_use', ['sp-swe', 'sp-sre', 'sp-control', 'sp-old1', 'sp-old2'].map((k) => post(k, 'Our services run on Kubernetes.')), 3);
  teamTool(SP, 'Fault injection tooling', 'evaluating', [post('sp-control', 'We are comparing fault injection tools this winter.')], 4);
  teamTool(SP, 'Go', 'in_use', [post('sp-swe', 'Most of our code is written in Go.'), post('sp-control', 'Go, Kubernetes operators and capacity planning.')], 5);
  teamTool(SP, 'Prometheus', 'in_use', [post('sp-sre', 'Dashboards and alerts are built on Prometheus.')], 6);
  teamTool(SP, 'Terraform', 'in_use', [post('sp-old2', 'Infrastructure is defined in Terraform.')], 7);
  teamTool(SP, 'gRPC', 'built_with', [post('sp-control', 'Internal services talk over gRPC.')], 8);

  posting(K, SP, 'Senior SRE, Storage', '2026-12-20', 'Names fault injection and on-call for the archive.', 'sp-sre');
  posting(K, SP, 'Senior Software Engineer, Storage Platform', '2026-11-18', 'Names the Cassandra to FoundationDB migration.', 'sp-swe');
  posting(K, SP, 'Software Engineer, Storage Control Plane', '2026-10-30', 'Names Go, Kubernetes operators, capacity planning.', 'sp-control');
  posting(K, SP, 'Storage Engineer', '2026-07-08', null, 'sp-old1', false);
  posting(K, SP, 'Staff Engineer, Storage', '2026-04-15', null, 'sp-old2', false);

  const sp = (p: PersonIn, m: MemberIn) => member(KN, K, SP, 'Storage Platform', p, m).personId;
  const priya = sp({
    name: 'Priya Raman', title: 'Engineering Manager', location: 'Rotterdam', matchScore: 0.94,
    matchSignals: [
      { label: 'Same employer on two sources', weight: 0.4 }, { label: 'Company page links to the GitHub profile', weight: 0.3 },
      { label: 'Talk biography names the earlier job', weight: 0.2 }, { label: 'Same city', weight: 0.04 },
    ],
  }, { since: '2024', order: 0, lead: 1, leadReason: 'Title names the team and a management level. 1 source.', cite: ['priya-profile', 'Engineering Manager, Storage Platform, 2024 to now'] });
  const marcus = sp({ name: 'Marcus Bell', title: 'Staff Engineer', location: 'Rotterdam' }, { since: '2021', order: 1, lead: 2, leadReason: 'Most senior known member. Named as hiring contact in one posting.', cite: ['sp-talk1', 'Marcus Bell is a staff engineer on the storage team at Kestrel Logistics.'] });
  const tomas = sp({ name: 'Tomas Lindqvist', title: 'Senior Software Engineer', identity: 'entered' }, { since: '2023', order: 2, basis: 'entered' });
  const dana = sp({ name: 'Dana Okafor', title: 'Site Reliability Engineer' }, { order: 3, basis: 'inferred', cite: ['dana-profile', 'Operate Ceph clusters across two regions.'] });
  const hiro = sp({ name: 'Hiro Tanabe', title: 'Software Engineer' }, { order: 4, basis: 'inferred', cite: ['hiro-profile', 'Contributed fixes to our Ceph deployment.'] });
  const others: [string, string | null][] = [
    ['Senior Software Engineer', '2020'], ['Software Engineer', '2022'], ['Software Engineer', '2025'], ['Senior Software Engineer', '2022'], ['Site Reliability Engineer', '2024'],
    ['Software Engineer', '2023'], ['Software Engineer', null], ['Software Engineer', null], ['Senior Software Engineer', null],
  ];
  others.forEach(([title, since], i) => {
    const name = inventName();
    const id = sp({ name, title }, { since, order: 5 + i });
    plainRole(id, KN, title, SP, 'Storage Platform', since, null, 'stated', [[`${K}-people`, `${name}, ${title}, Storage Platform`]]);
  });
  plainRole(marcus, KN, 'Staff Engineer', SP, 'Storage Platform', '2021', null, 'stated', [['sp-talk1', 'Marcus Bell is a staff engineer on the storage team at Kestrel Logistics.']]);
  plainRole(tomas, KN, 'Senior Software Engineer', SP, 'Storage Platform', '2023', null, 'entered', []);
  plainRole(dana, KN, 'Site Reliability Engineer', SP, 'Storage Platform', null, null, 'inferred', [['dana-profile', 'Operate Ceph clusters across two regions.']]);
  plainRole(hiro, KN, 'Software Engineer', SP, 'Storage Platform', null, null, 'inferred', [['hiro-profile', 'Contributed fixes to our Ceph deployment.']]);
  const wei = sp({ name: 'Wei Zhang', title: 'Senior Software Engineer' }, { since: '2020', until: '2026-12-09' });
  sp({ name: inventName(), title: 'Software Engineer' }, { since: '2019', until: '2023-05' });
  sp({ name: inventName(), title: 'Software Engineer' }, { since: '2021', until: '2024-08' });

  relationship('team', SP, 'aware', '2026-08-03', { sentiment: 'neutral', openness: 'unknown' });
  relationship('team', SP, 'in_conversation', '2026-12-12', {
    sentiment: 'positive', openness: 'open', lastContactAt: '2026-12-12', contactPersonId: tomas,
    note: 'Tomas said they will look at vendors again after the Q1 migration freeze ends. Impression from Tomas Lindqvist.',
  });

  // --------------------------------------------------- published work
  const work = (type: WorkType, title: string, w: { date?: string; updated?: string; venue: string; summary?: string; by?: [string, string][]; mentions?: string[]; order?: number; team?: boolean; github?: boolean }) => {
    const id = add(s.publishedWork, { type, title, publishedAt: w.date ?? null, updatedOn: w.updated ?? null, venue: w.venue, summary: w.summary ?? null, notForOutreach: w.github ?? false });
    for (const [personId, howMatched] of w.by ?? []) add(s.publishedWorkPerson, { workId: id, personId, howMatched });
    for (const t of w.mentions ?? []) add(s.publishedWorkTool, { workId: id, toolId: tool(t) });
    if (w.team !== false) add(s.publishedWorkTeam, { workId: id, teamId: SP, sortOrder: w.order ?? 50 });
  };
  work('talk', 'Seven years of shipment records', { date: '2026-09-09', venue: 'Conference talk', summary: 'Mentions cost per record, Ceph, tiering.', by: [[marcus, 'speaker biography']], mentions: ['Ceph'], order: 0 });
  work('talk', 'What a storage migration costs in on-call hours', { date: '2026-06-11', venue: 'Conference talk', summary: 'Mentions Cassandra, FoundationDB.', by: [[priya, 'speaker biography']], mentions: ['Cassandra', 'FoundationDB'], order: 1 });
  work('article', 'Capacity models that survive peak season', { date: '2026-02-17', venue: 'Company engineering blog', by: [[priya, 'author page']], order: 2 });
  work('code', 'kestrel-logistics/blockctl', { updated: '2026-12-02', venue: 'Public repository', summary: 'Go', order: 3, github: true });
  work('talk', 'Paging less by planning more', { date: '2025-10-07', venue: 'Conference talk', summary: 'Mentions capacity planning.', by: [[priya, 'speaker biography']], order: 4 });
  work('article', 'Why we keep records for seven years', { date: '2025-05-20', venue: 'Company engineering blog', by: [[marcus, 'author page']], order: 5 });
  work('code', 'kestrel-logistics/tierwalk', { updated: '2026-08-19', venue: 'Public repository', summary: 'Go', order: 6, github: true });
  work('code', 'kestrel-logistics/fdb-metadata', { updated: '2026-11-27', venue: 'Public repository', summary: 'Go', order: 7, github: true });
  work('code', 'kestrel-logistics/shardcheck', { updated: '2026-03-04', venue: 'Public repository', summary: 'Python', order: 8, github: true });
  work('code', 'priyaraman/blockbench', { updated: '2026-11-15', venue: 'GitHub repository', summary: 'Go', by: [[priya, 'profile link']], team: false, github: true });
  work('podcast', 'Running storage for a logistics network', { date: '2025-03-12', venue: 'Guest', by: [[priya, 'employer and name']], team: false });

  // ----------------------------------------------- Priya Raman, in full
  const role = (r: { title: string; employer: string; start: string; end: string | null; description: string; teamId?: string; teamName: string; teamNote?: string; basis: Basis }, cites: Cite[], teamCites: Cite[]) => {
    const id = add(s.role, { personId: priya, employer: r.employer, title: r.title, startDate: r.start, endDate: r.end, description: r.description, teamId: r.teamId ?? null, teamName: r.teamName, teamNote: r.teamNote ?? null });
    claim('role', id, 'role', { employer: r.employer, title: r.title }, 'stated', cites);
    claim('role', id, 'team', r.teamName, r.basis, teamCites);
  };
  role({ title: 'Engineering Manager, Storage Platform', employer: KN, start: '2024', end: null, teamId: SP, teamName: 'Storage Platform', basis: 'stated', description: 'Manages the storage services group. Named as hiring manager in two postings.' },
    [['priya-profile', 'Engineering Manager, Storage Platform, 2024 to now'], [lead, 'Priya Raman, Engineering Manager']], [['priya-profile', 'Engineering Manager, Storage Platform, 2024 to now']]);
  role({ title: 'Senior Software Engineer', employer: KN, start: '2021', end: '2024', teamId: SP, teamName: 'Storage Platform', teamNote: 'inferred from role description', basis: 'inferred', description: 'Worked on the block storage control plane and the capacity model.' },
    [['priya-profile', 'Senior Software Engineer, 2021 to 2024']], [['priya-profile', 'Worked on the block storage control plane and the capacity model.']]);
  role({ title: 'Software Engineer', employer: 'Halden Data', start: '2017', end: '2021', teamName: 'Replication', teamNote: 'stated in a talk biography', basis: 'stated', description: 'Built replication for a distributed key-value store.' },
    [['priya-profile', 'Software Engineer, Halden Data, 2017 to 2021']], [['sp-talk2', 'Before Kestrel, Priya worked on the Replication team at Halden Data.']]);
  const link = (kind: string, howConfirmed: string, basis: Basis, cites: Cite[]) =>
    claim('profile_link', add(s.profileLink, { personId: priya, kind, howConfirmed }), 'link', kind, basis, cites);
  link('Company', 'Listed on the leadership page', 'stated', [[lead, 'Priya Raman, Engineering Manager']]);
  link('GitHub', 'Linked from the company author page', 'stated', [['sp-blog', 'Written by Priya Raman. Find Priya on GitHub: priyaraman.']]);
  link('LinkedIn', 'Address from your connections export', 'entered', []);
  doc('priya-github', 'github', 'priyaraman on GitHub', null);
  link('Personal site', 'Linked from the GitHub profile', 'stated', [['priya-github', 'Website: priyaraman.example']]);
  add(s.note, { subjectType: 'person', subjectId: priya, notedAt: '2026-12-12', body: 'Tomas says Priya decides on tooling for the migration and prefers a short trial over a long evaluation.' });

  // ------------------------------------------- the other Kestrel teams
  const k = (t: Omit<TeamIn, 'account' | 'accountName'>) => quickTeam({ account: K, accountName: KN, ...t });
  const compute = k({ name: 'Compute', group: infra, order: 1, people: 18, has: ['work', 'tools'], tools: [['Kubernetes'], ['Go'], ['Nomad']], does: 'the clusters that every service runs on' });
  const networking = k({ name: 'Networking', group: infra, order: 2, people: 9, has: ['lead', 'tools'], lead: 'Sara Idris', tools: [['Kubernetes'], ['Go'], ['Envoy']] });
  const dataPlatform = k({ name: 'Data Platform', group: data, order: 0, people: 16, has: ['lead', 'tools', 'work', 'priorities'], lead: 'Ahmed Farouk', tools: [['Kubernetes'], ['Kafka'], ['Go'], ['Airflow']], does: 'the event streams and warehouse' });
  const ml = k({ name: 'ML Infrastructure', group: data, order: 1, people: 7, has: ['tools'], existence: 'inferred', tools: [['Kubernetes'], ['Kafka'], ['Python']] });
  k({ name: 'Analytics', group: data, order: 2, people: 0, has: [], existence: 'inferred', status: 'unclear' });
  const tracking = k({ name: 'Tracking', group: product, order: 0, people: 21, has: ['lead', 'tools', 'work', 'reporting'], lead: 'Ben Ortiz', tools: [['Kubernetes'], ['Go'], ['Kafka'], ['Cassandra'], ['PostgreSQL']], does: 'live shipment tracking' });
  k({ name: 'Billing', group: product, order: 1, people: 8, has: ['lead', 'tools'], lead: 'Mei Lin', tools: [['Kubernetes'], ['Go'], ['Kafka', 'being_replaced']] });
  const mobile = k({ name: 'Mobile', group: product, order: 2, people: 0, has: ['work'], status: 'possibly_disbanded', does: 'the driver and customer apps' });
  for (let i = 0; i < 4; i++) member(KN, K, mobile, 'Mobile', { name: inventName(), title: 'Mobile Engineer' }, { since: '2022', until: i === 3 ? '2026-12-14' : `2026-0${4 + i}` });
  relationship('team', networking, 'aware', '2026-11-20', { sentiment: 'neutral', openness: 'unknown' });
  relationship('team', dataPlatform, 'in_conversation', '2026-08-21', { sentiment: 'mixed', openness: 'not_now', lastContactAt: '2026-08-21', note: 'Asked us to come back when the warehouse move is done.' });
  relationship('team', tracking, 'customer', '2026-12-01', { sentiment: 'positive', openness: 'open', lastContactAt: '2026-12-01' });
  // Listed on the job board, not read yet.
  ['Senior Engineer, Compute', 'Engineer, Compute', 'SRE, Compute', 'Engineering Lead, Compute'].forEach((t) => posting(K, compute, t, '2026-12-05', null, null));
  ['ML Platform Engineer', 'Senior ML Platform Engineer'].forEach((t) => posting(K, ml, t, '2026-12-08', null, null));

  // ==================================================== other accounts
  const NG = account('northgate-freight', 'Northgate Freight', 'Northgate', '2026-12-26T06:10:00', 'Columbus', 240);
  const AB = account('alder-bank', 'Alder Bank', 'Alder', '2026-12-26T06:10:00', 'Hartford', 420);
  const JH = account('juniper-health-systems', 'Juniper Health Systems', 'Juniper', '2026-12-26T06:10:00', 'Boise', 150);
  const CR = account('corvid-robotics', 'Corvid Robotics', 'Corvid', '2026-12-26T06:10:00', 'Pittsburgh', 110);
  const TE = account('tessel-energy', 'Tessel Energy', 'Tessel', '2026-12-26T06:10:00', 'Tulsa', 90);
  for (const a of [NG, AB, JH, CR, TE]) leader(a, inventName());
  const g = (a: string, name: string, order: number) => group(a, name, order, { managerLabel: 'Reports to CTO (inferred from titles)', basis: 'inferred', cite: [`${a}-people`, `${name} works with the office of the CTO.`] });

  const PARTS: Part[] = ['tools', 'work', 'lead', 'reporting', 'priorities'];
  /** parts counts every met part, including members when there are three or more. */
  const quick = (a: string, an: string, grp: string | null, list: [name: string, people: number, parts: number][], first = 0) =>
    list.map(([name, people, parts], i) => quickTeam({
      account: a, accountName: an, group: grp, name, people, order: first + i,
      has: PARTS.filter((p) => grp || p !== 'reporting').slice(0, parts - (people >= 3 ? 1 : 0)),
    }));

  const [routing] = quick(NG, 'Northgate Freight', g(NG, 'Operations Software', 0), [['Network Optimization', 14, 5], ['Yard Systems', 9, 3], ['Carrier Integrations', 12, 4], ['Driver Apps', 8, 3]]);
  quick(NG, 'Northgate Freight', g(NG, 'Platform', 1), [['Cloud Platform', 11, 5], ['Data Engineering', 10, 3], ['Pricing', 6, 3]]);
  add(s.teamAlias, { teamId: routing!, name: 'Routing' });
  relationship('team', routing!, 'active', '2026-09-10', { sentiment: 'positive', openness: 'open', lastContactAt: '2026-09-10' });

  const [payments, paymentsCore] = quick(AB, 'Alder Bank', g(AB, 'Payments and Cards', 0), [['Payments', 13, 4], ['Payments Core', 12, 5], ['Cards', 10, 4], ['Fraud Detection', 11, 5]]);
  quick(AB, 'Alder Bank', g(AB, 'Banking Systems', 1), [['Core Ledger', 14, 5], ['Mobile Banking', 12, 4], ['Identity', 8, 3], ['Risk Modeling', 7, 3]]);
  quick(AB, 'Alder Bank', g(AB, 'Engineering Platform', 2), [['Developer Platform', 12, 6], ['Data Warehouse', 11, 4], ['Site Reliability', 9, 4]]);
  relationship('team', payments!, 'none', '2026-08-30');
  for (let i = 0; i < 2; i++) member('Alder Bank', AB, paymentsCore!, 'Payments Core', { name: inventName(), title: 'Senior Software Engineer' }, { since: '2021', until: '2026-12-15' });

  const jh = quick(JH, 'Juniper Health Systems', g(JH, 'Clinical Software', 0), [['Patient Records', 12, 4], ['Clinical Integrations', 9, 3], ['Scheduling', 6, 2], ['Patient Portal', 7, 2]]);
  quick(JH, 'Juniper Health Systems', null, [['Infrastructure', 6, 2], ['Reporting', 3, 2]]);
  relationship('team', jh[0]!, 'aware', '2026-11-05', { sentiment: 'neutral' });

  const [fleet] = quick(CR, 'Corvid Robotics', g(CR, 'Robotics Software', 0), [['Fleet Software', 11, 6], ['Motion Planning', 8, 5], ['Perception', 7, 5]]);
  quick(CR, 'Corvid Robotics', g(CR, 'Cloud', 1), [['Cloud Services', 6, 5], ['Developer Tools', 4, 4]]);
  const lena = person(CR, { name: 'Lena Hoff', title: 'Director, Fleet Software' });
  plainRole(lena, 'Corvid Robotics', 'Director, Fleet Software', fleet!, 'Fleet Software', '2026-12-22', null, 'stated', [[`${CR}-people`, 'Lena Hoff, Director, Fleet Software']]);
  relationship('account', CR, 'customer', '2026-11-30', { sentiment: 'positive', openness: 'open', lastContactAt: '2026-11-30' });

  quick(TE, 'Tessel Energy', null, [['Grid Software', 9, 2], ['Metering', 6, 2], ['Field Tools', 3, 1]]);

  // =========================================================== changes
  change('new_posting', K, '2026-12-20', 'Storage Platform at Kestrel is hiring a Senior SRE', 'new posting, Storage', SP);
  change('departure', K, '2026-12-09', 'Wei Zhang left Storage Platform at Kestrel', 'Wei Zhang left the team for another company', SP, wei);
  change('tool_added', K, '2026-11-18', 'Storage Platform at Kestrel is adopting FoundationDB', 'Tool added: FoundationDB, marked as adopting', SP);
  change('may_be_disbanded', K, '2026-12-14', 'Mobile at Kestrel: all 4 known members have left', 'Mobile may be disbanded', mobile);
  change('promotion', CR, '2026-12-22', 'Lena Hoff is now Director, Fleet Software at Corvid', 'promotion', fleet, lena);
  change('departure', AB, '2026-12-15', 'Two engineers left Payments Core at Alder Bank', '2 departures', paymentsCore);
  change('renamed', NG, '2026-12-18', 'Routing at Northgate is now Network Optimization', 'team renamed', routing);
  change('new_team', JH, '2026-12-11', 'Scheduling at Juniper was found in two postings', 'new team found', jh[2]);

  // =========================================== review, jobs, spending
  const review = (type: string, items: string[]) => items.forEach((question) => add(s.reviewItem, { type, payload: { question }, status: 'open' }));
  review('person_match', ['Is D. Okafor on the conference page Dana Okafor?', 'Is H. Tanabe on GitHub Hiro Tanabe?', 'Are these two Farouk profiles one person?', 'Is M. Bell on the podcast Marcus Bell?', 'Is Sara Idris on the panel the Kestrel lead?']);
  review('team_merge', ['Is Storage Engineering the same team as Storage Platform?', 'Is Compute Infra the same team as Compute?', 'Is Payments Engineering the same team as Payments?', 'Is Fleet the same team as Fleet Software?']);
  review('conflict', ['A posting gives Tomas Lindqvist another title', 'A page disagrees with your Kestrel owner', 'A source gives another start date for Tomas Lindqvist']);

  add(s.job, { type: 'research_account', label: 'Tessel Energy, first research', accountId: TE, state: 'running', progress: 45, stepText: 'Reading job boards: 14 of 31 postings.', costUsd: 0.42 });
  add(s.job, { type: 'extract_paste', label: 'Paste inbox', state: 'running', progress: 10, stepText: '2 pasted profiles waiting for extraction.' });
  add(s.job, { type: 'refresh_account', label: 'Kestrel Logistics, weekly refresh', accountId: K, state: 'queued', progress: 0, stepText: 'Queued. Starts after Tessel Energy.' });

  add(s.budget, { scope: 'month', monthlyCapUsd: 50 });
  const spend = (at: string, service: string, purpose: string, sentInWords: string, costUsd: number, personalData = false) => add(s.requestLog, { at, service, purpose, sentInWords, costUsd, personalData });
  spend('2026-12-03T10:12:00', 'Claude API', 'Extract facts', '61 saved pages', 7.9);
  spend('2026-12-12T15:40:00', 'Claude API', 'Extract a pasted profile', '1 pasted profile', 0.08, true);
  spend('2026-12-24T06:10:00', 'Claude API', 'Weekly refresh', '74 saved pages', 10);
  spend('2026-12-26T08:21:00', 'Claude API', 'First research, Tessel Energy', '14 job postings', 0.42);

  const sync = add(s.sfSync, { orgName: 'Sample sandbox' });
  const sf = (subjectId: string, field: string, before: unknown, after: unknown, state = 'ready') => add(s.sfChange, { syncId: sync, subjectType: 'team', subjectId, field, before, after, state });
  sf(SP, 'Relationship', 'Aware', 'In conversation'); sf(SP, 'Sentiment', null, 'Positive'); sf(SP, 'Openness', null, 'Open');
  sf(tracking, 'Relationship', 'In conversation', 'Customer'); sf(networking, 'Relationship', null, 'Aware');
  sf(mobile, 'Status', 'Active', 'May be disbanded'); sf(routing!, 'Name', 'Routing', 'Network Optimization');
  sf(dataPlatform, 'Openness', 'Open', 'Not now', 'conflict');

  // ------------------------------------------------------------- write
  for (const d of docs.values()) {
    add(s.sourceDoc, { ...d, fetchedAt: FOUND, contentHash: createHash('sha256').update(d.text).digest('hex') });
  }
  const order: SQLiteTable[] = [s.workspace, s.account, s.sourceDoc, s.team, s.tool, s.person, s.claim, s.evidence];
  const write = (t: SQLiteTable) => {
    const list = rows.get(t) ?? [];
    for (let i = 0; i < list.length; i += 200) db.insert(t).values(list.slice(i, i + 200) as never).run();
    rows.delete(t);
  };
  order.forEach(write);
  [...rows.keys()].forEach(write);
}
