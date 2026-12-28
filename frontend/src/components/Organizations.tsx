import { useEffect, useRef, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import styles from './AccessEditor.module.css';

type Organization = {
  id: string; name: string; country: string; baseCurrency: string; isPlatformOrg: boolean;
  createdAt: string; status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED'; statusVersion: number;
};
export type OrganizationDetail = Organization & { members: number; activeMembers: number };
type OpenDirectory = (id: string, section: 'users' | 'audit-logs') => void;
const path = 'admin/organizations';

export default function Organizations({ open }: { open: OpenDirectory }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ rows: Organization[]; pages: number }>();
  const [selected, select] = useState<string>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, refresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setResult(undefined);
    api<Organization[]>(path + '?page=' + page, undefined, controller.signal)
      .then(({ data, meta }) => {
        if (!controller.signal.aborted) setResult({ rows: data, pages: meta.pagination?.totalPages ?? 0 });
      }).catch(err => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && [401, 403].includes(err.status)) window.location.reload();
        else setError(message(err));
      });
    return () => controller.abort();
  }, [page, revision]);

  return <section className="panel" aria-label="Organization directory">
    <div className="record"><b>Registered organizations</b>
      <button onClick={() => { setNotice(''); refresh(n => n + 1); }}>Refresh organizations</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {error ? <p role="alert">{error}</p> : !result ? <p role="status">Loading organizations…</p> :
      !result.rows.length ? <p>No organizations found.</p> : result.rows.map(org =>
        <div className="record" key={org.id}>
          <div><b>{org.name}</b><small>{org.country} · {org.baseCurrency} · {org.id}</small></div>
          <span>{org.status}{org.isPlatformOrg && ' · Protected platform'}</span>
          <button className={styles.edit} aria-label={'Details for ' + org.name}
            onClick={() => { setNotice(''); select(org.id); }}>Details</button>
        </div>)}
    {result && result.pages > 1 && <div className="record">
      <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
      {page} / {result.pages}
      <button disabled={page >= result.pages} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
    {selected && <Details id={selected} open={open} close={() => select(undefined)}
      saved={updated => {
        setNotice(updated.name + (updated.status === 'ACTIVE' ? ' reactivated. Members must sign in again.' : ' suspended. Member sessions invalidated.'));
        refresh(n => n + 1);
      }}/>}
  </section>;
}

function Details({ id, open, close, saved }: {
  id: string; open: OpenDirectory; close: () => void; saved: (org: Organization) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [org, setOrg] = useState<OrganizationDetail>();
  const [reason, setReason] = useState('');
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endpoint = path + '/' + id;
  useEffect(() => {
    const controller = new AbortController();
    dialog.current?.showModal();
    api<OrganizationDetail>(endpoint, undefined, controller.signal)
      .then(({ data }) => { if (!controller.signal.aborted) setOrg(data); })
      .catch(err => { if (!controller.signal.aborted) setError(message(err)); });
    return () => controller.abort();
  }, [endpoint]);

  const suspend = org?.status === 'ACTIVE';
  const action = suspend ? 'Suspend' : 'Reactivate';
  async function confirm() {
    if (!org || busy || !review || !reason.trim()) return;
    setBusy(true);
    try {
      const { data } = await api<Organization>(endpoint, {
        statusVersion: org.statusVersion, status: suspend ? 'SUSPENDED' : 'ACTIVE',
        confirmed: true, reason: reason.trim(),
      }, undefined, 'PATCH');
      dialog.current?.close();
      saved(data);
    } catch (err) {
      setError(err instanceof ApiError ? message(err) : 'Result uncertain. Close and refresh organizations.');
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className={styles.dialog} aria-label="Organization details"
    onClose={close} onCancel={event => { if (busy) event.preventDefault(); }}>
    {org ? <>
      <h2>{org.name}</h2>
      <p>{org.id}</p>
      <div className={styles.summary}>
        <b>{org.status} · {org.country} · {org.baseCurrency}</b>
        <span>Registered {new Date(org.createdAt).toLocaleDateString()}</span>
        <span>Accounts · {org.activeMembers} active of {org.members}</span>
      </div>
      {!review && <div className={styles.actions}>
        <button onClick={() => open(org.isPlatformOrg ? '' : id, 'users')}>View users</button>
        <button onClick={() => open(org.isPlatformOrg ? '' : id, 'audit-logs')}>View audit history</button>
      </div>}
      {org.isPlatformOrg ? <p>The platform organization is protected from suspension.</p> :
        org.status === 'ARCHIVED' ? <p>Archived organizations are read-only.</p> : <>
          <p>{suspend ? 'Suspension blocks sign-in and ends all member sessions. Individual account settings and historical records are preserved.' :
            'Reactivation allows active members to sign in again. Suspended accounts remain suspended.'}</p>
          {review ? <div className={styles.summary} role="status">
            <b>{suspend ? 'Active → Suspended' : 'Suspended → Active'}</b>
            <span>Reason · {reason.trim()}</span>
          </div> : <label>Reason for {suspend ? 'suspension' : 'reactivation'}
            <textarea rows={3} required maxLength={500} value={reason} onChange={event => setReason(event.target.value)}/>
          </label>}
          <small>Visible in the organization’s audit history. Omit sensitive information.</small>
        </>}
    </> : !error && <p role="status">Loading details…</p>}
    {error && <p role="alert" className="alert">{error}</p>}
    <div className={styles.actions}>
      <button disabled={busy} onClick={() => dialog.current?.close()}>{review ? 'Cancel' : 'Close'}</button>
      {org && !org.isPlatformOrg && org.status !== 'ARCHIVED' && !error && (review ? <>
        <button disabled={busy} onClick={() => setReview(false)}>Back</button>
        <button className="primary" disabled={busy} onClick={confirm}>{busy ? 'Saving…' : suspend ? 'Confirm suspension' : 'Confirm reactivation'}</button>
      </> : <button className="primary" disabled={!reason.trim()} onClick={() => setReview(true)}>{action} organization</button>)}
    </div>
  </dialog>;
}
