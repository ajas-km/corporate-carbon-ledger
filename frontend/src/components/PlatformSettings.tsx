import { useEffect, useRef, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import styles from './Factors.module.css';

type Policy = { reviewDays: number; factorDays: number; policyVersion: number };
type View = {
  policy: Policy;
  notices: { factorCode: string; kind: string; date: string }[];
  disclosure: { version: string; scope: string; source: string; approval: string; text: string[] };
};
export type PolicyEvidence = { before: Policy; after: Policy; reason: string };
export function PolicyChanges({ before, after, reason }: PolicyEvidence) {
  return <div className={styles.summary}>
    <small>Review warning · {before.reviewDays} → {after.reviewDays} days</small>
    <small>Factor notice · {before.factorDays} → {after.factorDays} days</small>
    <small>Reason · {reason}</small>
  </div>;
}

const path = 'admin/platform-settings';
export default function PlatformSettings() {
  const [view, setView] = useState<View>();
  const [attempt, reload] = useState(0);
  const [error, fail] = useState('');
  const [saved, mark] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api<View>(path, undefined, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setView(data);
    }).catch(e => { if (!controller.signal.aborted) fail(message(e)); });
    return () => controller.abort();
  }, [attempt]);
  function refresh(success = false) {
    setView(undefined);
    fail('');
    mark(success);
    reload(n => n + 1);
  }
  return <section className={'panel ' + styles.registry}>
    <h2>Platform settings</h2>
    {saved && <p role="status">Platform settings saved.</p>}
    {error ? <div role="alert">{error} <button onClick={() => refresh()}>Retry</button></div> :
      view ? <Editor view={view} refresh={refresh}/> : <p role="status">Loading settings…</p>}
  </section>;
}

function Editor({ view: { policy, notices, disclosure }, refresh }: { view: View; refresh: (saved?: boolean) => void }) {
  const [review, setReview] = useState(String(policy.reviewDays));
  const [factor, setFactor] = useState(String(policy.factorDays));
  const [reason, setReason] = useState('');
  const [busy, saving] = useState(false);
  const [error, fail] = useState('');
  const [stale, block] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const after = { ...policy, reviewDays: Number(review), factorDays: Number(factor) };
  const unchanged = after.reviewDays === policy.reviewDays && after.factorDays === policy.factorDays;
  async function save() {
    saving(true);
    try {
      await api<Policy>(path, { ...after, reason: reason.trim(), confirmed: true }, undefined, 'PATCH');
      refresh(true);
    } catch (e) {
      fail(message(e));
      block(e instanceof ApiError && e.status === 409);
      saving(false);
      dialog.current?.close();
    }
  }
  return <>
    <p>These warnings apply across organizations. Use 1–365 calendar days (UTC). Calculation and security policies stay fixed.</p>
    <form onSubmit={e => { e.preventDefault(); dialog.current?.showModal(); }}>
      <div className={styles.grid}>
        <label>Review warning (days)<input required type="number" min="1" max="365" step="1"
          value={review} onChange={e => setReview(e.target.value)}/></label>
        <label>Factor notice (days)<input required type="number" min="1" max="365" step="1"
          value={factor} onChange={e => setFactor(e.target.value)}/></label>
      </div>
      <label>Reason for change<textarea required rows={2} maxLength={500} value={reason} onChange={e => setReason(e.target.value)}/></label>
      {error && <div role="alert">{error}</div>}
      <div className={styles.actions}>
        <button type="button" disabled={busy} onClick={() => refresh()}>Reload settings</button>
        <button className="primary" disabled={busy || stale || unchanged || !reason.trim()}>Review changes</button>
      </div>
    </form>
    <dialog ref={dialog} className={styles.dialog} onCancel={e => { if (busy) e.preventDefault(); }}>
      <h2>Change warnings for all organizations?</h2>
      <PolicyChanges before={policy} after={after} reason={reason.trim()}/>
      <div className={styles.actions}>
        <button disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
        <button disabled={busy} className="primary" onClick={save}>Confirm changes</button>
      </div>
    </dialog>
    <h3>Active factor dates · today through day {policy.factorDays} (UTC)</h3>
    {notices.length ? <ul>{notices.map(n => <li key={n.factorCode + n.kind}>
      {n.factorCode} · {n.kind} {n.date.slice(0, 10)}
    </li>)}</ul> : <p>No upcoming factor changes.</p>}
    <h3>Report disclosure · v{disclosure.version}</h3>
    <div className={styles.summary}>
      <small>{disclosure.scope}</small>
      <small>{disclosure.source}</small>
      {disclosure.text.map(line => <span key={line}>{line}</span>)}
      <strong>{disclosure.approval}</strong>
    </div>
  </>;
}
