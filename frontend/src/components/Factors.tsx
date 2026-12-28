import { useEffect, useRef, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import { categories, label } from './Ledger';
import styles from './Factors.module.css';

const endpoint = 'admin/emission-factors';
const options = categories.filter(key => key !== 'UNMAPPED').map(key => <option key={key} value={key}>{label(key)}</option>);
type Basis = {
  factorCode: string; version: string; category: string; methodologyType: string; region: string;
  currencyOrUnit: string; factorValueKgCo2e: number; sourceName: string; effectiveFrom: string;
  effectiveTo: string | null; isActive: boolean;
};
type Factor = Basis & { id: string; lifecycleVersion: number };
export type FactorEvidence = { before: Basis | null; after: Basis; reason: string };
type Editor = { original?: Factor; lifecycle: boolean };
const day = (date?: string | null) => date?.slice(0, 10) ?? '';
const availability = (f: Basis) => (f.isActive ? 'Enabled' : 'Disabled') + ' · ' +
  day(f.effectiveFrom) + ' to ' + (day(f.effectiveTo) || 'open end');

export function FactorChanges({ before, after }: Pick<FactorEvidence, 'before' | 'after'>) {
  return <div className={styles.summary}>
    <b>{after.factorCode} · {after.version}</b>
    <small>{label(after.category)} · {after.region} · {after.methodologyType === 'SPEND_BASED' ? 'Spend-based' : 'Activity-based (reference only)'}</small>
    <strong>{after.factorValueKgCo2e} kg CO₂e / {after.currencyOrUnit}</strong>
    <small>Source · {after.sourceName}</small>
    <small>{before && availability(before) + ' → '}{availability(after)}</small>
  </div>;
}

// Check decimal digits before JSON.stringify can round a typed rate.
function decimalKey(text: string) {
  const [mantissa, exponent = '0'] = text.split(/e/i);
  const [whole, fraction = ''] = mantissa.split('.');
  const digits = (whole + fraction).replace(/^0+/, '');
  const significant = digits.replace(/0+$/, '');
  return digits ? significant + 'e' + (Number(exponent) - fraction.length + digits.length - significant.length) : '0';
}

function FactorForm({ editor, done }: { editor: Editor; done: (saved?: Factor) => void }) {
  const { original, lifecycle } = editor;
  const previous = lifecycle ? original : undefined;
  const [method, setMethod] = useState(original?.methodologyType ?? 'SPEND_BASED');
  const [reason, setReason] = useState('');
  const [proposal, setProposal] = useState<Basis>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (proposal) dialog.current?.showModal(); }, [proposal]);

  function review(form: HTMLFormElement) {
    setError('');
    const data = new FormData(form);
    const get = (key: string) => String(data.get(key) ?? '').trim();
    const changes = { isActive: get('status') === 'enabled', effectiveTo: get('end') || null };
    const start = day(previous?.effectiveFrom) || get('start');
    if (changes.effectiveTo && changes.effectiveTo < start) return setError('End date precedes start date.');
    if (previous) {
      if (previous.isActive === changes.isActive && day(previous.effectiveTo) === get('end')) {
        return setError('Change availability or the end date before reviewing.');
      }
      return setProposal({ ...previous, ...changes });
    }
    const raw = get('rate');
    const rate = Number(raw);
    if (!/^\d+(\.\d+)?([eE][+-]?\d+)?$/.test(raw) || !Number.isFinite(rate) || rate >= 2 ** 46 ||
        decimalKey(raw) !== decimalKey(String(rate))) return setError('Use a nonnegative rate below 2⁴⁶ without precision loss.');
    const factorCode = get('code').toUpperCase();
    if (factorCode === original?.factorCode) return setError('Choose a new factor code.');
    if (factorCode.length < 3 || !get('version') || get('source').length < 2 || get('region').length < 2 || !get('unit')) {
      return setError('Check the code, version, source, region and unit.');
    }
    setProposal({ factorCode, version: get('version'), sourceName: get('source'), region: get('region').toUpperCase(),
      category: get('category'), currencyOrUnit: get('unit'), methodologyType: method,
      effectiveFrom: start, factorValueKgCo2e: rate, ...changes });
  }

  async function confirm() {
    if (!proposal || !reason.trim() || busy || blocked) return;
    setBusy(true);
    const body = previous ? { lifecycleVersion: previous.lifecycleVersion, isActive: proposal.isActive,
      effectiveTo: proposal.effectiveTo } : proposal;
    try {
      const result = await api<Factor>(endpoint + (previous ? '/' + previous.id : ''),
        { ...body, confirmed: true, reason: reason.trim() }, undefined, previous ? 'PATCH' : 'POST');
      done(result.data);
    } catch (err) {
      if (err instanceof ApiError && [401, 403].includes(err.status)) return window.location.reload();
      const unknown = !(err instanceof ApiError) || err.status >= 500;
      setBlocked(unknown || !!previous && err instanceof ApiError && [404, 409].includes(err.status));
      setError(unknown ? 'Save result unknown. Return to the registry and check before retrying.' : message(err));
      dialog.current?.close();
      setBusy(false);
    }
  }
  return <section className={'panel ' + styles.registry}>
    <button onClick={() => done()}>← Back to registry</button>
    <h2>{previous ? 'Edit availability' : original ? 'Publish new version' : 'Publish factor'}</h2>
    {original && <FactorChanges before={null} after={original}/>}
    <p>{previous ? 'The calculation basis is fixed. Clear the end date to reopen the window.' :
      'Use a unique code. Publishing leaves earlier versions open until you explicitly change them.'}</p>
    <form onSubmit={event => { event.preventDefault(); if (!blocked && reason.trim()) review(event.currentTarget); }}>
      {!previous && <div className={styles.grid}>
        <label>Factor code<input name="code" required minLength={3} maxLength={60}/></label>
        <label>Version<input name="version" required maxLength={24}/></label>
        <label>Category<select name="category" defaultValue={original?.category}>{options}</select></label>
        <label>Methodology<select value={method} onChange={e => setMethod(e.target.value)}>
          <option value="SPEND_BASED">Spend-based</option><option value="ACTIVITY_BASED">Activity-based · reference only</option>
        </select></label>
        <label>Region<input name="region" required minLength={2} maxLength={16} defaultValue={original?.region ?? 'IN'}/></label>
        {method === 'SPEND_BASED' ? <label>Currency<select name="unit" defaultValue={original?.currencyOrUnit}>
          <option>INR</option><option>USD</option><option>EUR</option></select></label> :
          <label>Activity unit<input name="unit" required maxLength={24} defaultValue={original?.methodologyType === method ? original.currencyOrUnit : ''}/></label>}
        <label>Rate (kg CO₂e per unit)<input name="rate" required inputMode="decimal" defaultValue={original?.factorValueKgCo2e}/></label>
        <label>Source<input name="source" required minLength={2} maxLength={160} defaultValue={original?.sourceName}/></label>
        <label>Effective from<input name="start" type="date" required max="9999-12-31"/></label>
      </div>}
      <div className={styles.grid}>
        <label>Availability<select name="status" defaultValue={previous?.isActive === false ? 'disabled' : 'enabled'}>
          <option value="enabled">Enabled</option><option value="disabled">Disabled</option></select></label>
        <label>Effective to (inclusive, optional)<input name="end" type="date" max="9999-12-31" defaultValue={day(previous?.effectiveTo)}/></label>
      </div>
      <label>Reason for change<textarea rows={2} required maxLength={500} value={reason}
        placeholder="Omit confidential information" onChange={e => setReason(e.target.value)}/></label>
      {error && <div className="alert" role="alert">{error}</div>}
      <div className={styles.actions}><button type="button" onClick={() => done()}>Discard</button>
        <button className="primary" disabled={busy || blocked || !reason.trim()}>Review changes</button></div>
    </form>
    <dialog ref={dialog} aria-label="Confirm factor changes" className={styles.dialog}
      onClose={() => setProposal(undefined)} onCancel={event => { if (busy) event.preventDefault(); }}>
      <h2>{previous ? 'Change availability?' : 'Publish this factor?'}</h2>
      {proposal && <FactorChanges before={previous ?? null} after={proposal}/>}
      <p>Reason · {reason.trim()}</p>
      <p>This applies across organizations. Existing rows stay unchanged. Future uploads and explicit recalculations can use a different rate.</p>
      <div className={styles.actions}><button disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
        <button className="primary" disabled={busy} onClick={confirm}>{busy ? 'Saving…' : 'Confirm changes'}</button></div>
    </dialog>
  </section>;
}

export default function Factors({ manage }: { manage: boolean }) {
  const [editor, setEditor] = useState<Editor>();
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [revision, reload] = useState(0);
  const [result, setResult] = useState<{ rows: Factor[]; pages: number; count: number }>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const filters = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    setError('');
    api<Factor[]>(endpoint + '?limit=10&page=' + page + '&' + query, undefined, controller.signal)
      .then(({ data, meta }) => {
        if (!controller.signal.aborted) setResult({ rows: data, pages: meta.pagination!.totalPages, count: meta.pagination!.total });
      }).catch(err => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && [401, 403].includes(err.status)) window.location.reload();
        else setError(message(err));
      });
    return () => controller.abort();
  }, [query, page, revision]);

  function refresh(search = '') {
    setPage(1);
    setQuery(search);
    setNotice('');
    reload(n => n + 1);
  }
  function open(next: Editor) {
    setEditor(next);
    window.scrollTo(0, 0);
  }
  return <>
    {editor && manage && <FactorForm editor={editor} done={saved => {
      setEditor(undefined);
      window.scrollTo(0, 0);
      if (saved) {
        filters.current?.reset();
        refresh();
        setNotice(saved.factorCode + ' saved. Existing calculations are unchanged.');
      } else reload(n => n + 1);
    }}/>}
    <section hidden={!!editor} aria-label="Emission factor registry" className={'panel ' + styles.registry}>
      <div className="record"><h2>Global factor registry</h2>
        {manage ? <button className="primary" onClick={() => open({ lifecycle: false })}>Publish factor</button> : <b>Read only</b>}
      </div>
      <p>Illustrative data · All organizations. The latest enabled spend-based version covering the reporting period end applies.
        Disabling a version can restore an earlier rate.</p>
      <form ref={filters} onSubmit={event => {
        event.preventDefault();
        const fields = new URLSearchParams();
        new FormData(event.currentTarget).forEach((value, key) => {
          if (String(value).trim()) fields.set(key, String(value).trim());
        });
        refresh(fields.toString());
      }}>
        <div className={styles.grid}>
          <label>Exact factor code<input name="factorCode" minLength={3} maxLength={60}/></label>
          <label>Filter by category<select name="category"><option value="">All categories</option>{options}</select></label>
          <label>Filter by availability<select name="isActive"><option value="">All versions</option>
            <option value="true">Enabled</option><option value="false">Disabled</option></select></label>
        </div>
        <div className={styles.actions}><button type="reset" onClick={() => refresh()}>Clear filters</button>
          <button className="primary">Apply filters</button></div>
      </form>
      {notice && <p role="status">{notice}</p>}
      {error ? <div role="alert">{error} <button onClick={() => reload(n => n + 1)}>Retry</button></div> :
        !result ? <p role="status">Loading factors…</p> : <>
          <p role="status">{result.count ? result.count + (result.count === 1 ? ' version' : ' versions') : 'No matching factors.'}</p>
          {result.rows.map(row => <article className={'record ' + styles.item} key={row.id} aria-label={row.factorCode}>
            <FactorChanges before={null} after={row}/>
            {manage && <div className={styles.actions}>
              <button onClick={() => open({ original: row, lifecycle: false })}>New version</button>
              <button onClick={() => open({ original: row, lifecycle: true })}>Edit availability</button>
            </div>}
          </article>)}
          {result.pages > 1 && <div className="record">
            <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
            {page} / {result.pages}
            <button disabled={page === result.pages} onClick={() => setPage(page + 1)}>Next</button>
          </div>}
        </>}
    </section>
  </>;
}
