import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { MATCH_ACCEPT_AT, WORK_TYPE, type PersonView } from '@orgsight/shared';
import { FactMarker } from '../components/evidence.tsx';
import { useOpen } from '../components/forms.tsx';
import { useSave } from '../components/save.tsx';
import { Avatar, Card, Chip, Columns, Empty, Failed, Later, Loading, Notes, Page, Row, WORK_TONE } from '../components/ui.tsx';
import { fullDate, initials, personQuery, shortDate, year } from '../lib.ts';

const route = getRouteApi('/people/$id');
export function Person() {
  const { id } = route.useParams();
  const q = useQuery(personQuery(id));
  if (q.isPending) return <Loading />;
  if (q.isError) return <Failed what="person" error={q.error} retry={() => q.refetch()} />;
  return <PersonBody d={q.data} />;
}

const IDENTITY = { confirmed: ['green', 'Identity confirmed'], needs_review: ['amber', 'Needs review'], entered: ['indigo', 'Entered by you'] } as const;
const span = (r: PersonView['roles'][number]) => (r.start ? `${year(r.start)} to ${r.end ? year(r.end) : 'now'}` : r.end ? `Until ${year(r.end)}` : 'No dates');

const RoleTimeline = ({ roles }: { roles: PersonView['roles'] }) => (
  <ol className="flex flex-col">
    {roles.map((r) => (
      <li key={r.id} className="flex gap-3.5">
        <div className="w-24 flex-none pt-0.5 text-caption text-muted max-rail:w-16">{span(r)}</div>
        <div aria-hidden className="flex flex-none flex-col items-center"><div className={`mt-[5px] size-[11px] rounded-full ${r.end ? 'bg-line-dashed' : 'bg-accent'}`} /><div className="w-0 flex-1 border-l-[1.5px] border-line-strong" /></div>
        <div className="flex min-w-0 flex-1 flex-col gap-[3px] pb-[18px]">
          <h3 className="!font-sans text-[14px] !tracking-normal">{r.title}</h3><div className="text-ink-2">{r.employer}</div>
          {r.team && <div className="flex items-center gap-[7px] text-caption text-muted"><FactMarker fact={r.team.fact} about={`the team for ${r.title}`} /><span>Team: {r.team.id ? <Link to="/teams/$id" params={{ id: r.team.id }} className="link">{r.team.name}</Link> : r.team.name}{r.team.note && `, ${r.team.note}`}</span></div>}
          {r.description && <p className="text-control text-pretty text-ink-2">{r.description}</p>}
        </div>
      </li>
    ))}
  </ol>
);

function PersonBody({ d }: { d: PersonView }) {
  const [tone, identity] = IDENTITY[d.identity], open = useOpen(), { act } = useSave();
  const addNote = () => open({ kind: 'note', subjectType: 'person', subjectId: d.id, name: d.name });
  return (
    <Page>
      <div className="flex flex-col gap-3.5">
        <nav aria-label="Breadcrumb" className="flex flex-wrap gap-1.5 text-caption text-muted">
          <Link to="/accounts/$id" params={{ id: d.account.id }} className="link">{d.account.name}</Link><span aria-hidden>/</span>
          {d.team && <><Link to="/teams/$id" params={{ id: d.team.id }} className="link">{d.team.name}</Link><span aria-hidden>/</span></>}<span aria-current="page" className="text-ink">{d.name}</span>
        </nav>
        <div className="flex flex-wrap items-center gap-4">
          <Avatar text={initials(d.name)} large />
          <div className="flex min-w-0 flex-[1_1_min(360px,calc(100%-80px))] flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2.5"><h1 className="text-[30px] leading-[1.15]">{d.name}</h1><Chip tone={tone}>{identity}</Chip>
              {d.leadOf && <Chip tone={d.leadOf.confirmed ? 'green' : 'amber'}>{`${d.leadOf.confirmed ? 'Lead' : 'Likely lead'}, ${d.leadOf.name}`}</Chip>}{!d.current && <Chip tone="grey">{`Left ${d.account.name}`}</Chip>}</div>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-control text-muted">{d.title && <span>{d.title}</span>}<span>{d.account.name}</span>{d.location && <span>{d.location}</span>}{d.lastCheckedAt && <span title={fullDate(d.lastCheckedAt)}>Last checked {shortDate(d.lastCheckedAt, d.now)}</span>}</div>
          </div>
          <div className="flex flex-wrap gap-2"><Later m={2}>Paste profile text</Later><button type="button" className="btn" onClick={() => open({ kind: 'person', edit: d })}>Edit</button><Later m={5} primary>Research public work</Later></div>
        </div>
      </div>
      <Columns
        main={
          <>
            <Card title="Career" aside={d.careerSource ?? undefined} className="gap-1.5">
              {d.roles.length ? <RoleTimeline roles={d.roles} /> : <Empty action={<Later m={2}>Paste profile text</Later>}>Past and current roles will appear here once a profile is pasted or found.</Empty>}
            </Card>
            <Card title="Public work" aside={d.publishesMost ?? undefined}>
              {d.work.map((w) => <Row key={w.id} className="!items-start !gap-3 !py-2.5"><div className="w-[76px] flex-none"><Chip tone={WORK_TONE[w.type]}>{WORK_TYPE[w.type]}</Chip></div><div className="flex min-w-0 flex-1 flex-col gap-0.5"><span className="font-semibold break-words">{w.title}</span><span className="text-caption text-muted">{w.meta}</span></div></Row>)}
              {!d.work.length && <Empty action={<Later m={5}>Research public work</Later>}>Talks, articles, code and podcasts will appear here.</Empty>}
            </Card>
            <Notes notes={d.notes} name={d.name} add={addNote} remove={(id) => void act('DELETE', `/notes/${id}`)} />
          </>
        }
        side={
          <>
            <Card title="Why this is one person">
              {d.match ? (
                <>
                  <p className="-mt-1 pb-2 text-caption text-muted">Match score {d.match.score.toFixed(2)}. {d.match.score >= MATCH_ACCEPT_AT ? `Accepted automatically at ${MATCH_ACCEPT_AT.toFixed(2)} or above.` : 'Waiting for your review.'}</p>
                  {d.match.signals.map((s) => <Row key={s.label} className="!py-1.5"><span className="flex-1">{s.label}</span><span className="font-semibold text-stated-text">{s.weight > 0 ? '+' : ''}{s.weight.toFixed(2)}</span></Row>)}
                  <Later m={2} className="mt-2.5 self-start">Split into two people</Later>
                </>
              ) : <Empty>Only one record mentions {d.name}, so nothing had to be matched.</Empty>}
            </Card>
            <Card title="Profile links" aside={<button type="button" className="link min-h-6 text-caption" onClick={() => open({ kind: 'link', personId: d.id })}>Add a link</button>}>
              {d.links.map((l) => <Row key={l.id}><FactMarker fact={l.fact} about={`the ${l.kind} link`} />{l.url && /^https?:/i.test(l.url) ? <a href={l.url} target="_blank" rel="noreferrer" className="link w-[92px] flex-none font-semibold">{l.kind}</a> : <span className="w-[92px] flex-none font-semibold">{l.kind}</span>}<span className="min-w-0 flex-1 text-caption text-muted">{l.how}</span></Row>)}
              {!d.links.length && <Empty>No profile links are known yet.</Empty>}
            </Card>
            <Card title="Privacy" className="gap-1.5"><p className="pb-1 text-control text-ink-2">Professional details only. Saved page text is deleted 90 days after it was fetched.</p><div className="flex flex-wrap gap-2"><a className="btn" href={`/api/v1/people/${d.id}/export`} download>Export everything held</a><button type="button" className="btn btn-danger" onClick={() => open({ kind: 'delete', what: 'person', id: d.id, name: d.name, leaveTo: d.team ? `/teams/${d.team.id}` : `/accounts/${d.account.id}`, detail: 'This removes every fact, note and link held about them, everywhere in the app. It cannot be undone. A coded marker stays, so that research and imports do not add them again.' })}>Delete this person</button></div></Card>
          </>
        }
      />
    </Page>
  );
}
