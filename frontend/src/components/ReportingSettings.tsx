import { useEffect, useRef, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import styles from './ReportingSettings.module.css';

const frameworks = {
  BRSR_ALIGNED: 'BRSR aligned',
  CBAM_AWARE: 'CBAM aware',
  GENERAL_GHG: 'General GHG',
};
type Preferences = {
  legalEntityCode: string; country: string; baseCurrency: string;
  reportingFrameworkHint: keyof typeof frameworks; excludeTaxByDefault: boolean;
};
type Settings = Preferences & { id: string; name: string; settingsVersion: number; lockedBy: string | null };
export type SettingsEvidence = { before: Preferences; after: Preferences; reason: string };
export type UpdateBasis = (country: string, currency: string) => void;
const labels = {
  legalEntityCode: 'Legal entity code', country: 'Country code', baseCurrency: 'Base currency',
  reportingFrameworkHint: 'Reporting framework hint', excludeTaxByDefault: 'Default tax treatment',
};
const keys = Object.keys(labels) as (keyof Preferences)[];
const endpoint = 'org/reporting-settings';

function display(values: Preferences, key: keyof Preferences) {
  if (key === 'excludeTaxByDefault') return values[key] ? 'Exclude tax' : 'Include tax';
  if (key === 'reportingFrameworkHint') return frameworks[values[key]];
  return values[key] || 'Not set';
}

export function SettingsChanges({ before, after }: Pick<SettingsEvidence, 'before' | 'after'>) {
  return <div className={styles.changes}>
    {keys.filter(key => before[key] !== after[key]).map(key =>
      <small key={key}><b>{labels[key]}</b> · {display(before, key)} → {display(after, key)}</small>)}
  </div>;
}

export default function ReportingSettings({ updateBasis }: { updateBasis: UpdateBasis }) {
  const [saved, setSaved] = useState<Settings>();
  const [draft, setDraft] = useState<Preferences>();
  const [reason, setReason] = useState('');
  const [revision, reload] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setNotice('');
    setSaved(undefined);
    setReason('');
    api<Settings>(endpoint, undefined, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) {
        setSaved(data);
        setDraft(data);
      }
    }).catch(err => {
      if (controller.signal.aborted) return;
      if (err instanceof ApiError && [401, 403].includes(err.status)) window.location.reload();
      else setError(message(err));
    });
    return () => controller.abort();
  }, [revision]);

  if (!draft || !saved) return error ? <div role="alert">{error}
    <button onClick={() => reload(n => n + 1)}>Retry</button></div> : <p role="status">Loading reporting settings…</p>;

  function edit(fields: Partial<Preferences>) {
    setNotice('');
    setDraft(current => current && { ...current, ...fields });
  }
  const next = { ...draft, legalEntityCode: draft.legalEntityCode.trim(), country: draft.country.trim().toUpperCase() };
  const changed = keys.filter(key => saved[key] !== next[key]);
  const patch = Object.fromEntries(changed.map(key => [key, next[key]]));
  const settingsVersion = saved.settingsVersion;
  async function confirm() {
    if (busy || !changed.length || !reason.trim()) return;
    setBusy(true);
    try {
      const { data } = await api<Settings>(endpoint, { ...patch, settingsVersion, reason: reason.trim(), confirmed: true }, undefined, 'PATCH');
      setSaved(data);
      setDraft(data);
      setReason('');
      updateBasis(data.country, data.baseCurrency);
      setNotice('Reporting settings saved. Existing ledger batches are unchanged.');
    } catch (err) {
      if (err instanceof ApiError && [401, 403].includes(err.status)) return window.location.reload();
      setError(err instanceof ApiError ? message(err) : 'Save result unknown. Reload settings before retrying.');
    } finally {
      dialog.current?.close();
      setBusy(false);
    }
  }
  return <section className={'panel ' + styles.settings} aria-label="Organization reporting settings">
    <div className="record"><h2>{saved.name}</h2>
      <button onClick={() => reload(n => n + 1)}>Reload settings</button></div>
    <p>These preferences apply only to this workspace. Changes require a reason and appear in audit history.</p>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="alert">{error}</p>}
    <form onSubmit={event => { event.preventDefault(); if (changed.length && reason.trim() && !error) dialog.current?.showModal(); }}>
      <div className={styles.grid}>
        <label>Legal entity code (optional)<input value={draft.legalEntityCode} maxLength={80}
          onChange={e => edit({ legalEntityCode: e.target.value })}/></label>
        <label>Reporting framework hint<select value={draft.reportingFrameworkHint}
          onChange={e => edit({ reportingFrameworkHint: e.target.value as keyof typeof frameworks })}>
          {Object.entries(frameworks).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
      </div>
      <small>The hint is current metadata on newly generated reports, including past periods. It does not certify compliance.</small>
      <div className={styles.grid}>
        <label>Country code<input required maxLength={4} pattern="[a-zA-Z]{2,4}" title="Use 2 to 4 letters"
          disabled={!!saved.lockedBy} value={draft.country} onChange={e => edit({ country: e.target.value })}/></label>
        <label>Base currency<select disabled={!!saved.lockedBy} value={draft.baseCurrency}
          onChange={e => edit({ baseCurrency: e.target.value })}>
          {['INR', 'USD', 'EUR'].map(code => <option key={code}>{code}</option>)}
        </select></label>
      </div>
      <small>{saved.lockedBy ? saved.lockedBy + '. Country and base currency are locked.' :
        'Country affects factor selection. Country and base currency lock after the first batch, configured budget or simulated retirement.'}
        {' '}Treasury budget currency is managed separately.</small>
      <label>Default tax treatment<select value={String(draft.excludeTaxByDefault)}
        onChange={e => edit({ excludeTaxByDefault: e.target.value === 'true' })}>
        <option value="true">Exclude tax</option><option value="false">Include tax</option>
      </select></label>
      <small>Defaults apply to newly opened file uploads. The sample keeps INR and excludes tax. No existing calculations change.</small>
      <label>Reason for change<textarea rows={2} required maxLength={500} placeholder="Omit confidential information"
        value={reason} onChange={e => { setReason(e.target.value); setNotice(''); }}/></label>
      <div className={styles.actions}>
        <button type="button" onClick={() => { setDraft(saved); setReason(''); setNotice(''); }}>Discard edits</button>
        <button className="primary" disabled={busy || !changed.length || !reason.trim() || !!error}>Review changes</button>
      </div>
    </form>
    <dialog className={styles.dialog} ref={dialog} aria-label="Confirm reporting settings"
      onCancel={event => { if (busy) event.preventDefault(); }}>
      <h2>Review reporting settings</h2><p>{saved.name} · {saved.id}</p>
      <SettingsChanges before={saved} after={next}/>
      <p>Reason · {reason.trim()}</p>
      <p>Existing batches and Treasury records will stay unchanged.</p>
      <div className={styles.actions}>
        <button disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
        <button className="primary" disabled={busy} onClick={confirm}>{busy ? 'Saving…' : 'Confirm changes'}</button>
      </div>
    </dialog>
  </section>;
}
