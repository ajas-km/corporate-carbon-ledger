import TreasuryAudit, { type TreasuryChange } from './TreasuryAudit';
import { useEffect, useState } from 'react';
import { api, ApiError, Identity, message } from '../lib/api';
import dynamic from 'next/dynamic';
import Overview, { type Destination } from './Overview';
import Brand from './Brand';
import Ledger, { Review, PendingCount } from './Ledger';

const roles: Record<string, string> = {
  SYSTEM_ADMIN: 'System administrator', ORG_ADMIN: 'Organization administrator',
  SUSTAINABILITY_ANALYST: 'Sustainability analyst', TREASURY_MANAGER: 'Treasury manager',
  AUDITOR_VIEWER: 'Auditor',
};

type Member = { id: string; fullName: string; email: string; role: string; status: string };
type Event = {
  actorId: string; actorRole: string;
  treasury?: TreasuryChange;
  report?: { reportingPeriod: string; format: string; recordCount: number; filters?: { mappedCategory?: string; vendorKey?: string } };
  _id: string; actionType: string; targetCollection: string; createdAt: string };

const directories = [
  { label: 'Users & access', permission: 'users.manage', resource: 'users' },
  { label: 'Audit history', permission: 'audit.read', resource: 'audit-logs' },
] as const;
type DirectoryOption = typeof directories[number];

function Administration({ sections }: { sections: DirectoryOption[] }) {
  const [selected, select] = useState(sections[0].resource);
  const active = sections.find(section => section.resource === selected) ?? sections[0];
  return <>
    {sections.length > 1 ? <div className="ledgerNav" role="group" aria-label="Administration sections">
      {sections.map(({ resource, label }) => <button key={resource} aria-pressed={active.resource === resource}
        onClick={() => select(resource)}>{label}</button>)}
    </div> : <h2>{active.label}</h2>}
    <Directory key={active.resource} section={active}/>
  </>;
}

function Directory({ section }: { section: DirectoryOption }) {
  const { resource, label } = section;
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [rows, setRows] = useState<(Member | Event)[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setRows(undefined);
    setError('');
    api<(Member | Event)[]>('admin/' + resource + '?page=' + page, undefined, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setRows(result.data);
        setPages(result.meta.pagination?.totalPages || 0);
      }).catch(err => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && [401, 403].includes(err.status)) window.location.reload();
        else setError(message(err));
      });
    return () => controller.abort();
  }, [resource, page]);
  return <section className="panel" aria-label={label}>
    {error ? <p role="alert">{error}</p> : !rows ? <p role="status">Loading {label.toLowerCase()}…</p> : !rows.length ? 'No records yet.' :
      rows.map(row => 'email' in row ? <div key={row.id} className="record">
        <div><b>{row.fullName}</b><small>{row.email}</small></div>
        <div>{roles[row.role]}<small>{row.status}</small></div>
      </div> : row.treasury ? <TreasuryAudit key={row._id} change={row.treasury} id={row._id}
        actor={row.actorId} role={roles[row.actorRole] ?? row.actorRole} date={row.createdAt}/> : <div key={row._id} className="record">
        <div><b>{row.actionType.replaceAll('_', ' ')}</b><small>{row.targetCollection.replaceAll('_', ' ')}</small>
          {row.report && <>
            <small>{[row.report.reportingPeriod, row.report.filters?.mappedCategory, row.report.filters?.vendorKey,
              row.report.format.toUpperCase(), row.report.recordCount + ' transactions'].filter(Boolean).join(' · ')}</small>
            <small>{row.actorRole} · {row.actorId}</small>
          </>}</div>
        <time>{new Date(row.createdAt).toLocaleString()}</time>
      </div>)}
    {pages > 1 && <div className="record">
      <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
      {page} / {pages}
      <button disabled={page === pages} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </section>;
}

type Props = { identity: Identity; signOut: () => Promise<void>; error: string };

const Treasury = dynamic(() => import('./Treasury'), { loading: () => <p role="status">Loading treasury…</p> });
const Reports = dynamic(() => import('./Reports'), { loading: () => <p role="status">Loading reports…</p> });
const Comparison = dynamic(() => import('./Comparison'), { loading: () => <p role="status">Loading comparison…</p> });

export default function Workspace({ identity, signOut, error }: Props) {
  const { organization, user, permissions } = identity;
  const allowed = (key: string) => permissions.includes(key);
  const canUpload = allowed('ledger.upload');
  const sections = directories.filter(section => allowed(section.permission));
  const tabs = ['Overview', ...(allowed('ledger.read') ? ['Ledger', 'Review', 'Hotspots', 'Compare periods'] : []),
    ...(allowed('treasury.read') ? ['Treasury'] : []), ...(allowed('reports.export') ? ['Reports'] : []),
    ...(sections.length ? ['Administration'] : []), 'My account'];
  const [tab, setTab] = useState('Overview');
  const [uploadVersion, setUploadVersion] = useState(0);
  const [reportPeriod, setReportPeriod] = useState('latest');
  const [period, selectPeriod] = useState('latest');
  const [entry, setEntry] = useState<{ destination: Destination; scope: string }>();
  function open(destination: Destination, scope: string) {
    setEntry({ destination, scope });
    setTab(destination === 'review' ? 'Review' : 'Ledger');
  }

  return <main className="workspace">
    <aside className="rail">
      <Brand/>
      <nav aria-label="Workspace">{tabs.map(label => <button key={label}
        aria-current={tab === label ? 'page' : undefined} onClick={() => { if (tab !== label) { setEntry(undefined); setReportPeriod('latest'); } setTab(label); }}>{label}{label === 'Review' && <PendingCount key={tab + uploadVersion}/>}</button>)}</nav>
      <button className="exit" onClick={signOut}>Sign out</button>
    </aside>
    <div className="content">
      <div className="top"><b>{organization.name}</b><span>{roles[user.role]}</span></div>
      {error && <p className="alert" role="alert">{error}</p>}
      <h1>{tab}</h1>
      {tab === 'Treasury' && allowed('treasury.read') ? <Treasury period={period} selectPeriod={selectPeriod}
        canEdit={allowed('treasury.budget')} canQuote={allowed('treasury.quote')}
        canRetire={allowed('treasury.retire')} organization={organization.name}/> : tab === 'Reports' && allowed('reports.export') ? <Reports initialPeriod={reportPeriod} audit={allowed('audit.export')}/> :
        tab === 'Compare periods' && allowed('analytics.read') ? <Comparison/> : tab === 'Overview' || tab === 'Hotspots' ? <Overview reports={scope => { setReportPeriod(scope); setTab('Reports'); }} hotspotsOnly={tab === 'Hotspots'} period={period} selectPeriod={selectPeriod} open={open}
        canUpload={canUpload} canReview={allowed('ledger.review')}/> :
        tab === 'Ledger' && allowed('ledger.read') ? <Ledger
          initialSample={entry?.destination === 'sample'} initialPeriod={entry?.scope}
          initialView={entry?.destination === 'transactions' ? 'Transactions' :
            entry?.destination === 'batches' ? 'Batches' : undefined}
          canRecalculate={allowed('ledger.recalculate')} canReview={allowed('ledger.review')}
          canUpload={canUpload} onUploaded={() => setUploadVersion(v => v + 1)}/> :
        tab === 'Review' && allowed('ledger.read') ? <Review initialPeriod={entry?.scope}
          onChanged={() => setUploadVersion(v => v + 1)} canReview={allowed('ledger.review')}/> : tab === 'My account' ? <section className="panel">
        <h2>{user.fullName}</h2><p>{user.email}</p><p>{organization.name} · {organization.country} · {organization.baseCurrency}</p>
        <a href="/change-password">Change password</a>
      </section> : tab === 'Administration' && sections.length > 0 ? <Administration sections={sections}/> : null}
      <footer>Local demo <span>·</span> <a href="/status">System status</a></footer>
    </div>
  </main>;
}
