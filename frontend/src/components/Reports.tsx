import RetirementWarning, { type ExcessPeriod } from './RetirementWarning';
import { formatTonnes } from './emissions';
import { useEffect, useRef, useState } from 'react';
import { api, message } from '../lib/api';
import { names } from './Hotspots';
import styles from './Reports.module.css';

type Preview = {
  excessPeriods: ExcessPeriod[];
  organization: { name: string }; reportingPeriod: string; periods: string[]; categories: string[]; vendors: string[];
  metrics: { grossEstimatedEmissionsTonnesCo2e: number | null; retiredOffsetsTonnesCo2e: number | null;
    totalTransactions: number; calculatedTransactions: number; pendingReview: number; excludedTransactions: number;
    calculationErrors: number; offsetCoveragePercent: number | null; remainingUnoffsetFootprintTonnesCo2e: number | null;
    greenTreasuryBudgetRemaining: number | null; budgetCurrency: string | null; budgetFiscalYear: string | null };
  spendByCurrency: { currency: string; eligibleSpendAmount: number; coveragePercent: number | null }[];
};
const formats = { zip: 'CSV package (.zip)', csv: 'Single CSV', json: 'JSON' };
type Choice = { audit: boolean; format: keyof typeof formats };
const label = (key: string) => names[key] ?? key;
const periodName = (p: string) => p === 'ALL_TIME' ? 'All time' : p === 'LATEST_UNAVAILABLE' ? 'No populated period' : p;
const title = (audit: boolean) => audit ? 'Audit evidence' : 'Standard emissions';

function Confirm({ choice, data, query, close }: {
  choice: Choice; data: Preview; query: string; close: (notice?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { audit, format } = choice;
  const params = new URLSearchParams(query);
  if (params.get('reportingPeriod') === 'latest') params.set('reportingPeriod', data.reportingPeriod);
  params.set('format', format);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  async function download() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/v1/' + (audit ? 'audit' : 'analytics') + '/export?' + params,
        { cache: 'no-store', signal: AbortSignal.timeout(90000) });
      if (!response.ok || !response.headers.get('content-disposition')?.startsWith('attachment')) {
        setError(response.status === 403 ? 'You do not have permission to export this report.' :
          response.status === 503 ? 'Could not generate the complete report. Try a smaller scope or retry later.' :
          'Report unavailable. Check your session and try again.');
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'carbon-' + (audit ? 'audit' : 'standard') + '-' + data.reportingPeriod + '.' + format;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      close('Download requested · ' + link.download);
    } catch { setError('The download was interrupted. Check your connection and try again.'); }
    finally { setBusy(false); }
  }
  return <dialog className={styles.dialog} ref={dialog} aria-labelledby="confirm-title"
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <h2 id="confirm-title">Download {title(audit).toLowerCase()} report?</h2>
    <p>{data.organization.name} · {periodName(data.reportingPeriod)} · {formats[format]}</p>
    <p>{label(params.get('category') || 'All categories')} · {params.get('vendorKey') || 'All vendors'}</p>
    <p>This file contains confidential financial and supplier data.
      {audit && ' It also includes reviewer identities, notes and decision history.'} Store and share it only with authorized recipients.</p>
    <small>Report generation is recorded in audit history. Figures reflect the ledger when generated.</small>
    {error && <p role="alert">{error}</p>}
    <div className={styles.actions}>
      <button disabled={busy} onClick={() => close()}>Cancel</button>
      <button disabled={busy} onClick={download}>{busy ? 'Generating…' : 'Confirm download'}</button>
    </div>
  </dialog>;
}

export default function Reports({ initialPeriod, audit }: { initialPeriod: string; audit: boolean }) {
  const [period, setPeriod] = useState(initialPeriod);
  const [category, setCategory] = useState('');
  const [vendor, setVendor] = useState('');
  const [choice, setChoice] = useState<Choice>();
  const [notice, setNotice] = useState('');
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ query: string; data?: Preview; error?: string }>();
  const params = new URLSearchParams();
  if (period) params.set('reportingPeriod', period);
  if (category) params.set('category', category);
  if (vendor) params.set('vendorKey', vendor);
  const query = params.toString();
  useEffect(() => {
    const controller = new AbortController();
    api<Preview>('analytics/export/preview?' + query, undefined, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ query, data });
    }).catch(e => { if (!controller.signal.aborted) setResult({ query, error: message(e) }); });
    return () => controller.abort();
  }, [query, attempt]);
  const current = result?.query === query ? result : undefined;
  const data = current?.data;
  const m = data?.metrics;
  const periods = new Set(result?.data?.periods ?? []);
  if (period && period !== 'latest') periods.add(period);
  return <div className={styles.reports}>
    <section className="panel">
      <div className={styles.filters} onChange={() => setNotice('')}>
        <label>Reporting period<select aria-label="Reporting period" value={period} onChange={e => {
          setPeriod(e.target.value); setVendor(''); setCategory('');
        }}>
          <option value="latest">Latest populated</option><option value="">All time</option>
          {[...periods].map(p => <option key={p}>{p}</option>)}
        </select></label>
        <label>Category<select aria-label="Category" value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {result?.data?.categories.map(c => <option key={c} value={c}>{label(c)}</option>)}
        </select></label>
        <label>Vendor<select aria-label="Vendor" value={vendor} onChange={e => setVendor(e.target.value)}>
          <option value="">All vendors</option>
          {result?.data?.vendors.map(v => <option key={v}>{v}</option>)}
        </select></label>
      </div>
    </section>
    {current?.error ? <p role="alert">{current.error} <button onClick={() => retry(n => n + 1)}>Retry</button></p> :
      !data || !m ? <p role="status">Preparing preview…</p> : <>
        <section className="panel">
          <h2>Report preview · {periodName(data.reportingPeriod)}</h2>
          <div className={styles.metrics}>
            <div>Gross emissions<strong>{m.grossEstimatedEmissionsTonnesCo2e === null ? '—' : formatTonnes(m.grossEstimatedEmissionsTonnesCo2e)} tCO₂e</strong></div>
            <div>Calculated rows<strong>{m.calculatedTransactions} / {m.totalTransactions}</strong></div>
            <div>Pending review<strong>{m.pendingReview}</strong></div>
          </div>
          <p>{m.excludedTransactions} excluded · {m.calculationErrors} errors · {m.retiredOffsetsTonnesCo2e === null ?
            'Offsets are not allocated to contributors' : formatTonnes(m.retiredOffsetsTonnesCo2e) + ' tCO₂e simulated retirements'}</p>
          {m.retiredOffsetsTonnesCo2e !== null && <p>Simulated offset coverage · <strong>
            {m.offsetCoveragePercent === null ? 'Unavailable' : m.offsetCoveragePercent + '% of gross'}
          </strong></p>}
          {m.remainingUnoffsetFootprintTonnesCo2e !== null && <p>
            Remaining footprint after simulation · <strong>{formatTonnes(m.remainingUnoffsetFootprintTonnesCo2e)} tCO₂e</strong>
          </p>}
          {m.greenTreasuryBudgetRemaining !== null && m.budgetCurrency && <p>
            Current organization budget remaining · <strong>{m.greenTreasuryBudgetRemaining.toLocaleString('en-IN', {
              style: 'currency', currency: m.budgetCurrency,
            })}</strong> · {m.budgetFiscalYear ?? 'Fiscal year unspecified'} · Independent of the ledger period
          </p>}
          <RetirementWarning periods={data.excessPeriods}/>
          {data.spendByCurrency.map(g => <p key={g.currency}>{g.currency} {g.eligibleSpendAmount.toLocaleString('en-IN')}
            {' eligible spend · '}{g.coveragePercent === null ? 'No eligible spend' : g.coveragePercent + '% coverage'}</p>)}
          {!m.totalTransactions && <p>No transactions in this scope.</p>}
          {(m.pendingReview > 0 || m.calculationErrors > 0) && <p>Incomplete coverage. Unresolved rows remain in the report.</p>}
          <small>Internal spend-based estimates. Replace illustrative factors before external use. No assurance or certification.</small>
        </section>
        {notice && <p role="status">{notice}</p>}
        {(audit ? [false, true] : [false]).map(privileged => <section className="panel" key={String(privileged)}>
          <h2>{title(privileged)} report</h2>
          <p>{privileged ? 'Restricted · Includes reviewer identities, notes, decisions and recalculation history.' :
            'Ledger rows, factor snapshots, hotspots, simulated retirements and methodology.'}</p>
          <div className={styles.actions}>
            {(Object.keys(formats) as Choice['format'][]).map(format => <button key={format}
              disabled={data.reportingPeriod === 'LATEST_UNAVAILABLE'}
              onClick={() => { setNotice(''); setChoice({ audit: privileged, format }); }}>{formats[format]}</button>)}
          </div>
        </section>)}
        <small>CSV packages separate each table. Single CSV lists transactions with report context in the first row. Empty scopes have one REPORT_METADATA row and no TRANSACTION rows. JSON retains nested evidence.</small>
        {choice && <Confirm choice={choice} data={data} query={query} close={text => { setChoice(undefined); setNotice(text ?? ''); }}/>}
      </>}
  </div>;
}
