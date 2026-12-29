import { useEffect, useRef, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import { decimalKey } from '../lib/decimalKey';
import { registries, types, type Project } from './ProjectCatalog';
import styles from './Factors.module.css';
import css from './ProjectAdmin.module.css';

const endpoint = 'admin/projects';
const statuses = { PENDING_REVIEW: 'Pending review', VERIFIED: 'Verified', SUSPENDED: 'Suspended' };
type Terms = { pricePerTonne: number; availableTonnes: number; isActive: boolean; verificationStatus: keyof typeof statuses };
type Details = Omit<Project, 'projectId'> & Terms & { totalIssuedTonnes: number };
type RecordView = Details & { id: string; projectVersion: number; maximumAvailableTonnes: number };
export type ProjectEvidence = { before: Details | null; after: Details; reason: string };
const options = (entries: Record<string, string>) => Object.entries(entries).map(([key, title]) =>
  <option key={key} value={key}>{title}</option>);
const listed = (p: Terms) => p.isActive && p.verificationStatus === 'VERIFIED';
const stock = (value: number) => value.toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' tCO₂e';
const price = (p: Details) => p.currency + ' ' + p.pricePerTonne.toLocaleString('en-IN',
  { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Identity({ item }: { item: Details }) {
  return <div className={styles.summary}>
    <small>{item.projectCode} · {registries[item.registry]} · {item.vintageYear}</small>
    <b>{item.name}</b>
    <small>{types[item.projectType]} · {[item.region, item.country].filter(Boolean).join(', ')}</small>
    {item.description && <small>{item.description}</small>}
    <small>Issued · {stock(item.totalIssuedTonnes)}</small>
  </div>;
}

export function ProjectChanges({ before, after }: Pick<ProjectEvidence, 'before' | 'after'>) {
  const rows: [string, (p: Details) => string][] = [
    ['Price per tonne', price], ['Available', p => stock(p.availableTonnes)],
    ['Verification', p => statuses[p.verificationStatus]], ['Status', p => p.isActive ? 'Active' : 'Inactive'],
  ];
  return <div className={css.evidence}>
    <Identity item={after}/>
    {rows.map(([key, format]) => <small key={key}>{key} · {before && format(before) !== format(after) &&
      <>{format(before)} → </>}<b>{format(after)}</b></small>)}
    <small>{listed(after) ? after.availableTonnes ? 'Listed in Treasury' : 'Listed in Treasury · Out of stock' : 'Hidden from Treasury'}</small>
  </div>;
}

function amount(raw: string) {
  const value = Number(raw);
  return /^\d{1,14}(?:\.\d{1,2})?$/.test(raw) && value < 2 ** 46 &&
    decimalKey(raw) === decimalKey(String(value)) ? value : NaN;
}

function Editor({ original, done }: { original: RecordView | null; done: (saved?: RecordView) => void }) {
  const [reason, setReason] = useState('');
  const [draft, setDraft] = useState<Details>();
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (draft) dialog.current?.showModal(); }, [draft]);

  function review(form: HTMLFormElement) {
    const data = new FormData(form);
    const get = (key: string) => String(data.get(key) ?? '').trim();
    const terms: Terms = {
      pricePerTonne: amount(get('price')), availableTonnes: amount(get('available')),
      verificationStatus: get('verification') as Terms['verificationStatus'], isActive: get('active') === 'yes',
    };
    const totalIssuedTonnes = original?.totalIssuedTonnes ?? amount(get('issued'));
    if (![terms.pricePerTonne, terms.availableTonnes, totalIssuedTonnes].every(Number.isFinite)) {
      return setError('Use nonnegative amounts below 70,368,744,177,664 with up to two decimals and no commas.');
    }
    if (terms.pricePerTonne < 0.01) return setError('Price per tonne must be at least 0.01.');
    const limit = original?.maximumAvailableTonnes ?? totalIssuedTonnes;
    if (terms.availableTonnes > limit) return setError('Availability cannot exceed ' + stock(limit) + '.');
    if (original && Object.entries(terms).every(([key, value]) => original[key as keyof Terms] === value)) {
      return setError('Change a project term before reviewing.');
    }
    const identity = original ?? {
      projectCode: get('code').toUpperCase(), name: get('name'), registry: get('registry'),
      projectType: get('type'), country: get('country'), region: get('region'), vintageYear: Number(get('year')),
      currency: get('currency'), totalIssuedTonnes, description: get('description'),
    };
    if (identity.projectCode.length < 3 || identity.name.length < 2 || identity.country.length < 2) {
      return setError('Check the project code, name and country.');
    }
    setError('');
    setDraft({ ...identity, ...terms });
  }

  async function confirm() {
    if (busy || blocked || !draft || !reason.trim()) return;
    setBusy(true);
    const { pricePerTonne, availableTonnes, verificationStatus, isActive } = draft;
    const body = original ? { pricePerTonne, availableTonnes, verificationStatus, isActive,
      projectVersion: original.projectVersion } : draft;
    try {
      const result = await api<RecordView>(endpoint + (original ? '/' + original.id : ''),
        { ...body, reason: reason.trim(), confirmed: true }, undefined, original ? 'PATCH' : 'POST');
      done(result.data);
    } catch (err) {
      if (err instanceof ApiError && [401, 403].includes(err.status)) return window.location.reload();
      const unknown = !(err instanceof ApiError) || err.status >= 500;
      setBlocked(unknown || !!original && err instanceof ApiError && [404, 409].includes(err.status));
      setError(unknown ? 'Save result unknown. Return to the catalog and check the project before retrying.' :
        !original && err.status === 409 ? 'This project code is already in use.' : message(err));
      dialog.current?.close();
      setBusy(false);
    }
  }

  return <section className={'panel ' + styles.registry}>
    <button onClick={() => done()}>← Back to projects</button>
    <h2>{original ? 'Edit project terms' : 'Create simulated project'}</h2>
    <p>Global simulation only. No live registry, real credits or payments.</p>
    {original ? <div className={css.box}>
      <Identity item={original}/>
      <b>Maximum available · {stock(original.maximumAvailableTonnes)}</b>
      <small>Issued tonnes less completed simulated retirements across all organizations.</small>
    </div> : <p>Project identity, currency and issued tonnes are fixed after creation.</p>}
    <form onSubmit={e => { e.preventDefault(); if (!blocked && reason.trim()) review(e.currentTarget); }}>
      {!original && <>
        <div className={styles.grid}>
          <label>Project code<input name="code" required minLength={3} maxLength={40}/></label>
          <label>Project name<input name="name" required minLength={2} maxLength={160}/></label>
          <label>Registry<select name="registry" defaultValue="SIMULATED_VERIFIED">{options(registries)}</select></label>
          <label>Project type<select name="type" required defaultValue=""><option value="">Choose type</option>{options(types)}</select></label>
          <label>Country<input name="country" required minLength={2} maxLength={80}/></label>
          <label>Region (optional)<input name="region" maxLength={80}/></label>
          <label>Vintage year<input name="year" required inputMode="numeric" pattern="201[5-9]|202[0-9]|203[0-5]" title="2015 to 2035"/></label>
          <label>Currency<select name="currency"><option>INR</option><option>USD</option><option>EUR</option></select></label>
          <label>Issued tonnes<input name="issued" required inputMode="decimal"/></label>
        </div>
        <label>Description (optional)<textarea name="description" rows={2} maxLength={1000}/></label>
      </>}
      <div className={styles.grid}>
        <label>Price per tonne{original && ' (' + original.currency + ')'}<input name="price" required inputMode="decimal" defaultValue={original?.pricePerTonne}/></label>
        <label>Available tonnes<input name="available" required inputMode="decimal" defaultValue={original?.availableTonnes}/></label>
        <label>Verification<select name="verification" defaultValue={original?.verificationStatus ?? 'PENDING_REVIEW'}>{options(statuses)}</select></label>
        <label>Status<select name="active" defaultValue={original?.isActive === false ? 'no' : 'yes'}>
          <option value="yes">Active</option><option value="no">Inactive</option></select></label>
      </div>
      <small>Only active, verified simulations appear in Treasury. Zero stock prevents checkout. Enter up to two decimal places.</small>
      <label>Reason for change<textarea rows={2} maxLength={500} required placeholder="Omit confidential information"
        value={reason} onChange={e => setReason(e.target.value)}/></label>
      {error && <div role="alert" className="alert">{error}</div>}
      <div className={styles.actions}><button type="button" onClick={() => done()}>Discard</button>
        <button className="primary" disabled={busy || blocked || !reason.trim()}>Review changes</button></div>
    </form>
    <dialog ref={dialog} className={styles.dialog} aria-label="Confirm simulated project" onClose={() => setDraft(undefined)}
      onCancel={e => { if (busy) e.preventDefault(); }}>
      <h2>{original ? 'Change project terms?' : 'Create simulated project?'}</h2>
      {draft && <ProjectChanges before={original} after={draft}/>}
      <p>Reason · {reason.trim()}</p>
      <p>Applies across organizations. Open quotes may need a fresh review. Saved receipts stay unchanged.</p>
      <div className={styles.actions}><button disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
        <button disabled={busy} className="primary" onClick={confirm}>{busy ? 'Saving…' : 'Confirm changes'}</button></div>
    </dialog>
  </section>;
}

export default function ProjectAdmin() {
  const [editor, setEditor] = useState<RecordView | null>();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [revision, reload] = useState(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ rows: RecordView[]; count: number; pages: number }>();
  const filters = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    setError('');
    api<RecordView[]>(endpoint + '?page=' + page + '&limit=10&' + query, undefined, controller.signal)
      .then(({ data, meta }) => {
        if (!controller.signal.aborted) setResult({ rows: data, count: meta.pagination!.total, pages: meta.pagination!.totalPages });
      }).catch(err => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && [401, 403].includes(err.status)) window.location.reload();
        else setError(message(err));
      });
    return () => controller.abort();
  }, [query, page, revision]);

  function apply(search: string) {
    setPage(1);
    setQuery(search);
    setNotice('');
    reload(n => n + 1);
  }
  function open(item: RecordView | null) {
    setEditor(item);
    setNotice('');
    window.scrollTo(0, 0);
  }
  return <>
    {editor !== undefined && <Editor original={editor} done={saved => {
      setEditor(undefined);
      window.scrollTo(0, 0);
      if (saved) {
        filters.current?.reset();
        apply('');
        setNotice(saved.projectCode + ' saved. ' + (listed(saved) ? 'Listed in Treasury.' : 'Hidden from Treasury.'));
      } else reload(n => n + 1);
    }}/>}
    <section hidden={editor !== undefined} className={'panel ' + styles.registry} aria-label="Offset project administration">
      <div className="record"><h2>Offset projects</h2>
        <button className="primary" onClick={() => open(null)}>Create project</button></div>
      <p>Simulated supply shared across all organizations. Verification labels are illustrative. No real credits are issued or purchased.</p>
      <form ref={filters} onSubmit={event => {
        event.preventDefault();
        const params = new URLSearchParams();
        new FormData(event.currentTarget).forEach((value, key) => {
          if (String(value).trim()) params.set(key, String(value).trim());
        });
        apply(params.toString());
      }}>
        <div className={styles.grid}>
          <label>Exact project code<input name="projectCode" minLength={3} maxLength={40}/></label>
          <label>Filter by verification<select name="verificationStatus"><option value="">All verification states</option>{options(statuses)}</select></label>
          <label>Filter by status<select name="isActive"><option value="">All statuses</option>
            <option value="true">Active</option><option value="false">Inactive</option></select></label>
        </div>
        <div className={styles.actions}>
          <button type="reset" onClick={() => apply('')}>Clear filters</button>
          <button className="primary">Apply filters</button>
        </div>
      </form>
      {notice && <p className={css.box} role="status">{notice}</p>}
      {error ? <div role="alert">{error} <button onClick={() => reload(n => n + 1)}>Retry</button></div> :
        !result ? <p role="status">Loading projects…</p> : <>
          <div className="record"><small role="status">{result.count ? result.count + (result.count === 1 ? ' project' : ' projects') : 'No matching projects.'}</small>
            <button onClick={() => { setNotice(''); reload(n => n + 1); }}>Refresh inventory</button></div>
          {result.rows.map(item => <article className={css.item} key={item.id} aria-label={item.projectCode}>
            <Identity item={item}/>
            <div>
              <span className={listed(item) ? css.visible : css.hidden}>{listed(item) ? 'Listed' : 'Hidden'}</span>
              <small>{statuses[item.verificationStatus]} · {item.isActive ? 'Active' : 'Inactive'}</small>
              <b>{price(item)} per tonne</b>
              <small>{item.availableTonnes ? stock(item.availableTonnes) + ' available' : 'Out of stock'} · Limit {stock(item.maximumAvailableTonnes)}</small>
            </div>
            <button onClick={() => open(item)}>Edit terms</button>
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
