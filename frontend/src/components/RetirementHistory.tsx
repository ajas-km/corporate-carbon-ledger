import { useEffect, useRef, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import { formatTonnes } from './emissions';
import styles from './RetirementHistory.module.css';

export type Receipt = {
  retirementId: string; retirementCode: string; certificateSerial: string; reportingPeriod: string;
  projectId: string; projectSnapshot?: { name: string; projectCode: string; registry: string; country: string;
    region?: string; projectType: string; vintageYear: number };
  fiscalYear?: string; tonnesRetired: number; currency: string; totalCost: number; pricePerTonneSnapshot: number;
  retiredAt: string; beneficiaryName: string; retirementReason?: string; notice: string;
  actorId?: string; auditId?: string;
};
type History = { records: Receipt[]; periods: string[]; projects: { _id: string; name?: string; code?: string }[] };
const money = (value: number, currency: string) => value.toLocaleString('en-IN', {
  style: 'currency', currency, currencyDisplay: 'code',
});
const title = (r: Receipt) => r.projectSnapshot?.name || 'Project ' + r.projectId;

export function ReceiptDialog({ receipt: r, dismiss, created = false }: {
  receipt: Receipt; dismiss: () => void; created?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);
  const p = r.projectSnapshot;
  return <dialog ref={dialog} className={styles.receipt} aria-labelledby="receipt-title"
    onClose={event => { if (!event.currentTarget.open) dismiss(); }}>
    <h2 id="receipt-title">Simulated retirement receipt</h2>
    {created && <p role="status">Simulation recorded. The receipt is in Retirement history.</p>}
    <p className={styles.notice}>{r.notice}</p>
    <h3>{title(r)}</h3>
    {p?.projectCode ? <p>{p.projectCode} · {p.registry} · {p.projectType.replaceAll('_', ' ')} ·
      {' '}{[p.region, p.country].filter(Boolean).join(', ')} · Vintage {p.vintageYear}</p> :
      <p>Project details were unavailable for this historical record.</p>}
    <dl>
      <dt>Retirement reference</dt><dd>{r.retirementCode}</dd>
      <dt>Simulated certificate</dt><dd>{r.certificateSerial}</dd>
      <dt>Recorded</dt><dd>{new Date(r.retiredAt).toLocaleString()}</dd>
      <dt>Reporting period</dt><dd>{r.reportingPeriod}</dd>
      {r.fiscalYear && <><dt>Fiscal year</dt><dd>{r.fiscalYear}</dd></>}
      <dt>Quantity</dt><dd>{formatTonnes(r.tonnesRetired)} tCO₂e</dd>
      <dt>Price per tonne</dt><dd>{money(r.pricePerTonneSnapshot, r.currency)}</dd>
      <dt>Simulated cost</dt><dd><strong>{money(r.totalCost, r.currency)}</strong></dd>
      <dt>Beneficiary</dt><dd>{r.beneficiaryName}</dd>
      {r.retirementReason && <><dt>Reason</dt><dd>{r.retirementReason}</dd></>}
      {r.actorId && <><dt>Confirmed by user ID</dt><dd>{r.actorId}</dd></>}
      {r.auditId && <><dt>Audit reference</dt><dd>{r.auditId}</dd></>}
    </dl>
    <button className="prepare" onClick={() => dialog.current?.close()}>Close receipt</button>
  </dialog>;
}

export default function RetirementHistory() {
  const [period, setPeriod] = useState('');
  const [project, setProject] = useState('');
  const [page, setPage] = useState(1);
  const [attempt, retry] = useState(0);
  const [receipt, open] = useState<Receipt>();
  const [result, setResult] = useState<{ data: History; pages: number; total: number }>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page), limit: '10' });
    if (period) params.set('reportingPeriod', period);
    if (project) params.set('projectId', project);
    setLoading(true);
    setError('');
    api<History>('treasury/retirements?' + params, undefined, controller.signal).then(({ data, meta }) => {
      if (!controller.signal.aborted) setResult({ data, pages: meta.pagination!.totalPages, total: meta.pagination!.total });
    }).catch(err => {
      if (controller.signal.aborted) return;
      if (err instanceof ApiError && [401, 403].includes(err.status)) window.location.reload();
      else setError(message(err));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, period, project, attempt]);
  return <section className="panel" aria-labelledby="history-title">
    <h2 id="history-title">Retirement history</h2>
    <p>Simulated records only. Filters apply to history independently of the emissions estimate.</p>
    {result && result.data.periods.length > 0 && <div className={styles.filters}>
      <label>History period<select value={period} onChange={e => { setPage(1); setPeriod(e.target.value); }}>
        <option value="">All periods</option>
        {result.data.periods.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label>History project<select value={project} onChange={e => { setPage(1); setProject(e.target.value); }}>
        <option value="">All projects</option>
        {result.data.projects.map(p => <option key={p._id} value={p._id}>{p.name ? p.code + ' · ' + p.name : p._id}</option>)}
      </select></label>
    </div>}
    {loading ? <p role="status">Loading history…</p> : error ? <div role="alert">{error}
      <button onClick={() => retry(n => n + 1)}>Retry history</button></div> :
      !result?.total ? <p role="status">{period || project ? 'No matching simulations.' : 'No simulated retirements yet.'}</p> :
      <>
        {result.data.records.map(r => <article key={r.retirementId} className={styles.row}>
          <div><strong>{title(r)}</strong><small>{r.reportingPeriod} · {new Date(r.retiredAt).toLocaleDateString()} · {r.retirementCode}</small></div>
          <div>{formatTonnes(r.tonnesRetired)} tCO₂e<small>{money(r.totalCost, r.currency)}</small></div>
          <button onClick={() => open(r)} aria-label={'View receipt ' + r.retirementCode}>View receipt</button>
        </article>)}
        {result.pages > 1 && <div className="record">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span role="status">Page {page} of {result.pages} · {result.total} simulations</span>
          <button disabled={page === result.pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>}
      </>}
    {receipt && <ReceiptDialog receipt={receipt} dismiss={() => open(undefined)}/>}
  </section>;
}
