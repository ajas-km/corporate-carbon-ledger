import { useEffect, useState } from 'react';
import { api, ApiError, Identity, message } from '../lib/api';
import Brand from './Brand';
import Ledger, { Review, PendingCount } from './Ledger';

const roles: Record<string, string> = {
  SYSTEM_ADMIN: 'System administrator', ORG_ADMIN: 'Organization administrator',
  SUSTAINABILITY_ANALYST: 'Sustainability analyst', TREASURY_MANAGER: 'Treasury manager',
  AUDITOR_VIEWER: 'Auditor',
};

type Member = { id: string; fullName: string; email: string; role: string; status: string };
type Event = { _id: string; actionType: string; targetCollection: string; createdAt: string };

function Directory({ members }: { members: boolean }) {
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [rows, setRows] = useState<(Member | Event)[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setRows(undefined);
    setError('');
    const resource = members ? 'users' : 'audit-logs';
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
  }, [members, page]);
  return <section className="panel">
    {error ? <p role="alert">{error}</p> : !rows ? 'Loading…' : !rows.length ? 'No records yet.' :
      rows.map(row => 'email' in row ? <div key={row.id} className="record">
        <div><b>{row.fullName}</b><small>{row.email}</small></div>
        <div>{roles[row.role]}<small>{row.status}</small></div>
      </div> : <div key={row._id} className="record">
        <div><b>{row.actionType.replaceAll('_', ' ')}</b><small>{row.targetCollection.replaceAll('_', ' ')}</small></div>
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

export default function Workspace({ identity, signOut, error }: Props) {
  const { organization, user, permissions } = identity;
  const allowed = (key: string) => permissions.includes(key);
  const canUpload = allowed('ledger.upload');
  const tabs = ['Overview', ...(allowed('ledger.read') ? ['Ledger', 'Review'] : []), ...(allowed('users.manage') ? ['Team'] : []),
    ...(allowed('audit.read') ? ['Audit history'] : []), 'My account'];
  const [tab, setTab] = useState('Overview');
  const [uploadVersion, setUploadVersion] = useState(0);
  const upcoming = [
    ['Hotspots', 'Explore emissions by supplier and category.'],
    ['Treasury', allowed('treasury.retire') ? 'Manage the budget and simulate retirements.'
      : allowed('treasury.quote') ? 'Browse projects and preview quotes.' : 'View simulated retirement history.'],
  ];

  return <main className="workspace">
    <aside className="rail">
      <Brand/>
      <nav aria-label="Workspace">{tabs.map(label => <button key={label}
        aria-current={tab === label ? 'page' : undefined} onClick={() => setTab(label)}>{label}{label === 'Review' && <PendingCount key={tab + uploadVersion}/>}</button>)}</nav>
      <button className="exit" onClick={signOut}>Sign out</button>
    </aside>
    <div className="content">
      <div className="top"><b>{organization.name}</b><span>{roles[user.role]}</span></div>
      {error && <p className="alert" role="alert">{error}</p>}
      <h1>{tab}</h1>
      {tab === 'Overview' ? <>
        <section className="welcome"><span className="eyebrow">Local demo</span>
          <h2>Welcome, {user.fullName}</h2>
          {canUpload ? <>
            <p>Upload illustrative spending data to estimate emissions and check coverage.</p>
            <button className="prepare" onClick={() => setTab('Ledger')}>Prepare ledger upload →</button>
          </> : <p>Open Ledger to inspect batches and transactions. You have read-only access.</p>}
        </section>
        <h2>Upcoming features for your role</h2>
        <div className="features">{upcoming.map(([name, description]) =>
          <section key={name} className="panel"><b>{name}</b><p>{description}</p></section>)}</div>
      </> : tab === 'Ledger' && allowed('ledger.read') ? <Ledger canRecalculate={allowed('ledger.recalculate')} canReview={allowed('ledger.review')} canUpload={canUpload} onUploaded={() => setUploadVersion(v => v + 1)}/> : tab === 'Review' && allowed('ledger.read') ?
        <Review onChanged={() => setUploadVersion(v => v + 1)} canReview={allowed('ledger.review')}/> : tab === 'My account' ? <section className="panel">
        <h2>{user.fullName}</h2><p>{user.email}</p><p>{organization.name} · {organization.country} · {organization.baseCurrency}</p>
        <a href="/change-password">Change password</a>
      </section> : <Directory key={tab} members={tab === 'Team'}/>}
      <footer>Local demo <span>·</span> <a href="/status">System status</a></footer>
    </div>
  </main>;
}
