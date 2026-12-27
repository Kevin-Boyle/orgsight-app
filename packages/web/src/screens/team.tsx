import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { COVERAGE_LABEL, OPENNESS, RELATIONSHIP, SENTIMENT, TEAM_STATUS, TOOL_USE, WORK_TYPE, type TeamView } from '@orgsight/shared';
import { EvidencePanel, FactMarker } from '../components/evidence.tsx';
import { DataTable, type Column } from '../components/table.tsx';
import { Avatar, BASIS_WORD, Card, Chip, Columns, Empty, Failed, Later, Loading, Mark, Page, Row, STATUS_TONE, TOOL_TONE } from '../components/ui.tsx';
import { age, fullDate, initials, monthYear, plural, shortDate, teamQuery, year } from '../lib.ts';

const route = getRouteApi('/teams/$id');
export function Team() {
  const { id } = route.useParams();
  const q = useQuery(teamQuery(id));
  if (q.isPending) return <Loading top={60} />;
  if (q.isError) return <Failed what="team" error={q.error} retry={() => q.refetch()} />;
  return <TeamBody key={id} d={q.data} />;
}

const More = ({ open, set, total, noun }: { open: boolean; set: (o: boolean) => void; total: number; noun: string }) => (
  <button type="button" className="btn mt-1 self-start" aria-expanded={open} onClick={() => set(!open)}>{open ? 'Show fewer' : `Show all ${total} ${noun}`}</button>
);

function Coverage({ d }: { d: TeamView }) {
  return (
    <section aria-label="Coverage" className="card flex flex-wrap items-center gap-x-6 gap-y-3.5 px-[18px] py-3.5">
      <div className="flex items-baseline gap-2"><h2 className="label !font-sans">Coverage</h2><span className="font-head text-[20px] font-semibold">{d.coverage.filter((c) => c.met).length} of {d.coverage.length}</span></div>
      <ul className="grid flex-[1_1_min(520px,100%)] grid-cols-[repeat(auto-fit,minmax(110px,1fr))] gap-2">
        {d.coverage.map((c) => {
          const bar = <><span aria-hidden className={`block h-[5px] rounded-[3px] ${c.met ? 'bg-stated' : 'bg-track'}`} /><span className={`mt-[5px] block text-chip ${c.met ? '' : 'text-muted'}`}>{COVERAGE_LABEL[c.part]}<span className="sr-only">{c.met ? ', filled in' : ', missing'}</span></span></>;
          return <li key={c.part}>{c.met ? bar : <a href={`#gap-${c.part}`} className="block hover:underline">{bar}</a>}</li>;
        })}
      </ul>
    </section>
  );
}

function Standing({ d }: { d: TeamView }) {
  const r = d.relationship;
  const contact = r?.lastContactAt ? `${shortDate(r.lastContactAt, d.now)}${r.contact ? `, ${r.contact}` : ''}` : 'None recorded';
  return (
    <section aria-label="Where we stand" className="flex flex-col gap-3 rounded-[12px] border border-accent-border bg-accent-wash px-[18px] py-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <Mark basis="entered" /><h2 className="flex-1 text-[16px]">Where we stand</h2>
        {r?.old && <Chip tone="amber">Old</Chip>}
        <span className="text-caption text-muted">{r ? <><span title={fullDate(r.enteredAt)}>Entered by you {age(r.enteredAt, d.now)}.</span> {r.old ? 'Over 90 days, so check it is still true.' : 'Marked old after 90 days.'}</> : 'Only you can fill this in'}</span>
        <Later m={1}>Update</Later>
      </div>
      {r ? (
        <>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(190px,100%),1fr))] gap-3.5">
            {([['Relationship', RELATIONSHIP[r.relationship]], ['Sentiment toward us', SENTIMENT[r.sentiment]], ['Openness', OPENNESS[r.openness]], ['Last contact', contact]] as const).map(([k, v]) => <div key={k}><dt className="label">{k}</dt><dd className="mt-[3px] text-[15px] font-semibold">{v}</dd></div>)}
          </dl>
          {r.note && <p className="text-control text-ink-2">Note: {r.note}</p>}
        </>
      ) : <p className="text-ink-2">You have not recorded a relationship with this team yet.</p>}
    </section>
  );
}

function Priorities({ d }: { d: TeamView }) {
  const [sel, setSel] = useState(0);
  const chosen = d.priorities[sel];
  if (!chosen) return <Card title="Priorities"><Empty action={<Later m={3}>Read postings</Later>}>What this team cares about most will appear here, each with a quote and a date.</Empty></Card>;
  return (
    <section aria-label="Priorities" className="card flex flex-col">
      <div className="flex flex-wrap items-center gap-2.5 px-[18px] pt-[18px] pb-2.5"><h2 className="flex-1 text-[16px]">Priorities</h2><span className="text-caption text-muted">Select one to see its evidence</span></div>
      <div className="flex flex-wrap">
        <div className="flex min-w-0 flex-[1_1_min(320px,100%)] flex-col px-2 pb-2.5">
          {d.priorities.map((p, i) => (
            <button key={p.text} type="button" aria-pressed={i === sel} onClick={() => setSel(i)} className={`flex items-start gap-2.5 rounded-[9px] border p-2.5 text-left ${i === sel ? 'border-accent-border bg-accent-tint' : 'border-transparent hover:bg-field'}`}>
              <span className="mt-[5px] flex"><Mark basis={p.fact.basis} silent /></span>
              <span className="flex flex-col gap-0.5"><span className="font-semibold">{p.text}</span><span className="text-caption text-muted">{p.meta}</span></span>
            </button>
          ))}
        </div>
        <div role="region" aria-live="polite" aria-label={`Evidence for ${chosen.text}`} className="mx-3.5 mb-3.5 min-w-0 flex-[1_1_min(340px,calc(100%-28px))] rounded-[10px] border border-line bg-inset px-4 py-3.5">
          <EvidencePanel key={sel} data={chosen.evidence} />
        </div>
      </div>
    </section>
  );
}

type Tool = TeamView['tools'][number] & { id: string };
const toolColumns: Column<Tool>[] = [
  { key: 'name', head: 'Tool', width: '28%', rowHead: true, cell: (t) => t.name },
  { key: 'use', head: 'How the team uses it', width: '24%', cell: (t) => <Chip tone={TOOL_TONE[t.use]}>{TOOL_USE[t.use]}</Chip> },
  { key: 'evidence', head: 'Evidence', width: '30%', cell: (t) => <span className="flex items-center gap-2.5"><FactMarker fact={{ basis: 'stated', claimId: t.claimId }} about={t.name} />{t.evidence}</span> },
  { key: 'seen', head: 'Last seen', width: '18%', cell: (t) => (t.lastSeenAt ? monthYear(t.lastSeenAt) : 'No date') },
];

function Members({ d }: { d: TeamView }) {
  const [open, setOpen] = useState(false);
  const total = d.members.length + d.pastMembers.length;
  const row = (m: TeamView['members'][number]) => (
    <Row key={m.personId}>
      <FactMarker fact={m.fact} about={`${m.name} being on this team`} />
      <div className="flex min-w-0 flex-1 flex-col"><Link to="/people/$id" params={{ id: m.personId }} className="self-start font-semibold hover:text-accent hover:underline">{m.name}</Link><span className="text-caption text-muted">{m.title}</span></div>
      <span className="flex-none text-caption text-muted">{m.until ? `left ${monthYearOrYear(m.until)}` : m.since ? `since ${year(m.since)}` : 'no date'}</span>
    </Row>
  );
  return (
    <Card title="Members" aside={total > 5 ? <button type="button" className="link min-h-6 text-caption" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Show fewer' : `All ${d.members.length}${d.pastMembers.length ? ` and ${d.pastMembers.length} past` : ''}`}</button> : undefined}>
      {(open ? d.members : d.members.slice(0, 5)).map(row)}
      {!d.members.length && <Empty action={<Later m={2}>Paste a profile</Later>}>{d.pastMembers.length ? 'Every known member has left this team.' : 'People on this team will appear here.'}</Empty>}
      {(open || !d.members.length) && d.pastMembers.length > 0 && <><h3 className="label !font-sans pt-3 pb-1.5">Past members</h3>{d.pastMembers.map(row)}</>}
    </Card>
  );
}
const monthYearOrYear = (s: string) => (s.length >= 7 ? monthYear(s) : s);

function TeamBody({ d }: { d: TeamView }) {
  const [allTools, setAllTools] = useState(false);
  const [allWork, setAllWork] = useState(false);
  const tools: Tool[] = (allTools ? d.tools : d.tools.slice(0, 5)).map((t) => ({ ...t, id: t.name }));
  const works = allWork ? d.published : d.published.slice(0, 4);
  return (
    <Page>
      <div className="flex flex-col gap-3.5">
        <nav aria-label="Breadcrumb" className="flex flex-wrap gap-1.5 text-caption text-muted">
          <Link to="/" className="link">Accounts</Link><span aria-hidden>/</span><Link to="/accounts/$id" params={{ id: d.account.id }} className="link">{d.account.name}</Link><span aria-hidden>/</span>
          {d.parent && <><span>{d.parent.name}</span><span aria-hidden>/</span></>}<span aria-current="page" className="text-ink">{d.name}</span>
        </nav>
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex flex-[1_1_min(420px,100%)] flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2.5"><h1 className="text-[30px] leading-[1.15]">{d.name}</h1><Chip large tone={STATUS_TONE[d.status]}>{TEAM_STATUS[d.status]}</Chip><Chip large tone="grey">{d.function}</Chip></div>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-control text-muted">
              <span>{plural(d.counts.members, 'known member')}</span><span>{plural(d.counts.openRoles, 'open role')}</span>{d.parent && <span>Parent: {d.parent.name}</span>}
              {d.aliases.length > 0 && <span>Also called {d.aliases.join(', ')}</span>}{d.refreshedAt && <span title={fullDate(d.refreshedAt)}>Refreshed {age(d.refreshedAt, d.now)}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2"><Later m={4}>Refresh</Later><Later m={6}>Export brief</Later><Link to="/sync" className="btn btn-primary">Review Salesforce changes</Link></div>
        </div>
      </div>
      <Coverage d={d} />
      <Standing d={d} />
      <Columns
        main={
          <>
            <Card title="What they work on" aside={d.summary ? <span className="flex items-center gap-2.5 text-caption text-muted"><FactMarker fact={d.summary.fact} about="this summary" />Summary {d.summary.fact.basis} from {plural(d.summary.sources, 'source')}</span> : undefined}>
              {d.summary && <p className="pt-1 pb-3 text-[14.5px] leading-[1.55] text-pretty">{d.summary.text}</p>}
              {d.responsibilities.map((r) => <Row key={r.text}><FactMarker fact={r.fact} about={r.text} /><span className="flex-1">{r.text}</span><span className="text-caption text-muted">{r.fact.basis === 'entered' ? BASIS_WORD.entered : plural(r.sources, 'source')}</span></Row>)}
              {!d.summary && !d.responsibilities.length && <Empty action={<Later m={3}>Read postings</Later>}>A short description of this team’s work will appear here once a source describes it.</Empty>}
            </Card>
            <Priorities d={d} />
            <section aria-label="Tools and systems" className="card flex flex-col overflow-hidden">
              <div className="flex items-center gap-2.5 px-[18px] pt-[18px] pb-3"><h2 className="flex-1 text-[16px]">Tools and systems</h2>{d.tools.length > 0 && <span className="text-caption text-muted">{d.toolsTotal} found, {tools.length} shown</span>}</div>
              {tools.length ? <DataTable label="Tools table" columns={toolColumns} rows={tools} minWidth={560} /> : <div className="px-[18px] pb-[18px]"><Empty action={<Later m={3}>Read postings</Later>}>The tools this team uses, and how, will appear here.</Empty></div>}
              {d.tools.length > 5 && <div className="border-t border-line-soft px-[18px] pt-2 pb-3"><More open={allTools} set={setAllTools} total={d.tools.length} noun="tools" /></div>}
            </section>
            <Card title="Published by this team" aside={d.publishedCounts || undefined}>
              {works.map((w) => <Row key={w.id} className="!items-start !gap-3 !py-2.5"><span className="w-16 flex-none text-chip font-semibold text-ink-2">{WORK_TYPE[w.type]}</span><div className="flex min-w-0 flex-1 flex-col gap-0.5"><span className="font-semibold break-words">{w.title}</span><span className="text-caption text-muted">{w.meta}</span></div></Row>)}
              {!works.length && <Empty>Talks, articles and code by people on this team will appear here.</Empty>}
              {d.published.length > 4 && <More open={allWork} set={setAllWork} total={d.published.length} noun="items" />}
            </Card>
            <Card title="Open roles" aside={d.openRoles.length ? 'Read from the company job board' : undefined}>
              {d.openRoles.map((r) => <Row key={r.id} className="!gap-3 !py-2.5"><div className="flex min-w-0 flex-1 flex-col gap-0.5"><span className="font-semibold">{r.title}</span>{r.names && <span className="text-caption text-muted">{r.names}</span>}</div><span className="flex-none text-caption text-muted">Posted {shortDate(r.postedAt, d.now)}</span></Row>)}
              {!d.openRoles.length && <Empty>No open roles are known for this team.</Empty>}
            </Card>
          </>
        }
        side={
          <>
            <Card title={d.leads[0]?.confirmed ? 'Lead' : 'Likely lead'} aside={d.leads.length ? <Chip tone={d.leads[0]!.confirmed ? 'green' : 'amber'}>{d.leads[0]!.confirmed ? 'Confirmed' : 'Not confirmed'}</Chip> : undefined} className="gap-3">
              {d.leads.map((l, i) => (
                <div key={l.personId} className={`flex gap-3 rounded-[10px] border p-3 ${i ? 'border-dashed border-line-dashed' : 'border-line'}`}>
                  <Avatar text={initials(l.name)} tone={i ? 'grey' : 'accent'} />
                  <div className="flex min-w-0 flex-col gap-[3px]"><Link to="/people/$id" params={{ id: l.personId }} className="link self-start font-semibold">{l.name}</Link><span className="text-caption text-ink-2">{l.title}</span><span className="text-caption text-muted">{l.reason}</span></div>
                </div>
              ))}
              {!d.leads.length && <Empty>Nobody is known to lead this team yet.</Empty>}
              {!d.leads[0]?.confirmed && <Later m={1}>Confirm a lead</Later>}
            </Card>
            <Card title="What is missing" aside={d.gaps.length ? 'Ordered by value' : undefined}>
              {d.gaps.map((g) => <Row key={g.part} className="!py-2.5"><div id={`gap-${g.part}`} className="flex flex-1 scroll-mt-6 flex-col gap-0.5"><span className="font-semibold">{g.title}</span><span className="text-caption text-muted">{g.how}</span></div><Later m={{ lead: 2, members: g.action === 'Look up' ? 3 : 2, relationship: 1, priorities: 3, tools: 3, reporting: 3, work: 3 }[g.part]} className="flex-none">{g.action}</Later></Row>)}
              {!d.gaps.length && <Empty>Nothing. All seven parts of this page are filled in.</Empty>}
            </Card>
            <Members d={d} />
            <Card title="Changes in the last 30 days">
              {d.changes.map((c) => <Row key={c.id} className="!items-start"><span className="w-12 flex-none text-caption text-muted">{shortDate(c.at, d.now)}</span><span className="flex-1">{c.text}</span></Row>)}
              {!d.changes.length && <Empty>Nothing has changed on this team in the last 30 days.</Empty>}
            </Card>
          </>
        }
      />
    </Page>
  );
}
