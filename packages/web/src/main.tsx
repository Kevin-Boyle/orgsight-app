import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRootRoute, createRoute, createRouter, Link, redirect, RouterProvider } from '@tanstack/react-router';
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import './app.css';
import { Shell } from './components/shell.tsx';
import { Page } from './components/ui.tsx';
import { ApiError } from './lib.ts';
import { Account } from './screens/account.tsx';
import { Home } from './screens/home.tsx';
import { Person } from './screens/person.tsx';
import { Team } from './screens/team.tsx';

const Message = ({ title, text }: { title: string; text: string }) => {
  useEffect(() => { document.title = `${title} · Orgsight`; }, [title]);
  return <Page><div className="card flex flex-col items-start gap-3 p-[18px]"><h1 className="text-[20px]">{title}</h1><p className="text-ink-2">{text}</p><Link to="/" className="btn">Go to Home</Link></div></Page>;
};

const root = createRootRoute({ component: Shell, notFoundComponent: () => <Message title="Page not found" text="There is no page at this address." /> });
const route = <P extends string>(path: P, component: () => React.ReactNode) => createRoute({ getParentRoute: () => root, path, component });
/** The three index entries open the fully worked sample record until the lists are built in M1. */
const sample = <P extends string>(path: P, to: string) => createRoute({ getParentRoute: () => root, path, beforeLoad: () => { throw redirect({ to, replace: true }); } });
const later = <P extends string>(path: P, title: string, m: number, what: string) => route(path, () => <Message title={title} text={`${what} This screen is not in the first build. It comes with milestone ${m}.`} />);

const router = createRouter({
  routeTree: root.addChildren([
    route('/', Home), route('/accounts/$id', Account), route('/teams/$id', Team), route('/people/$id', Person),
    sample('/accounts', '/accounts/kestrel-logistics'), sample('/teams', '/teams/kestrel-logistics-storage-platform'), sample('/people', '/people/priya-raman'),
    later('/review', 'Review queue', 2, 'Uncertain person matches, team merges and conflicts with your entries wait here for your answer.'),
    later('/changes', 'Changes', 4, 'A dated feed of what changed across all your accounts.'),
    later('/ask', 'Ask', 6, 'Questions answered from your own database, with the records used.'),
    later('/sources', 'Sources and spend', 3, 'A switch, a spending cap and a retention rule for each source, and a log of every outside request.'),
    later('/sync', 'Salesforce sync', 7, 'A preview of every change before anything is sent to Salesforce.'),
    later('/settings', 'Settings', 1, 'Keys, spending caps, excluded regions and backups.'),
  ]),
  scrollRestoration: true,
});
declare module '@tanstack/react-router' { interface Register { router: typeof router } }

const client = new QueryClient({ defaultOptions: { queries: {
  staleTime: 30_000, refetchOnWindowFocus: false,
  retry: (n, e) => n < 1 && !(e instanceof ApiError && e.status === 404),
} } });

createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></StrictMode>);
