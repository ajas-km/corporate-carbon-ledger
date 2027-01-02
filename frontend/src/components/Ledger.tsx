import type { ReviewWarning } from '../lib/api';
import { navigate, validPeriod } from '../lib/workspaceNavigation';
import { formatTonnes } from './emissions';
import { startTransition, useEffect, useRef, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import { ReviewActions, HistoryEntry, RuleBasis, type RuleMatch, type Decision } from './ReviewActions';
import Recalculate from './Recalculate';
import LedgerUpload, { Batch, BatchResult, OpenRows } from './LedgerUpload';

type HistoryItem = Batch & { _id: string; createdAt: string; uploaderName: string | null; errorLog: string[] };
type Transaction = {
  _id: string; rowNumber: number; externalTxnId: string; vendorName: string; description: string;
  batchId: string; createdAt: string; updatedAt: string; decisionReason?: string; txnDate: string; reportingPeriod: string; currency: string; rawAmount: number; taxAmount: number;
  cleanedAmount: number; accountCode: string; mappedCategory: string; calculationStatus: string;
  exclusionReason: string; reviewReason: string; estimatedEmissionsKgCo2e: number;
  estimatedEmissionsTonnesCo2e: number; batch: { batchCode: string; fileName: string; excludeTax: boolean } | null;
  classification?: RuleMatch;
  emissionFactorSnapshot?: { effectiveFrom?: string; effectiveTo?: string | null; factorCode: string; version: string; sourceName: string; valueKgCo2ePerUnit: number };
};
export const categories = ['FREIGHT_LOGISTICS', 'RAW_MATERIALS_METALS', 'PACKAGING', 'CLOUD_IT_SERVICES',
  'OFFICE_FACILITIES', 'BUSINESS_TRAVEL', 'PROFESSIONAL_SERVICES', 'UNMAPPED'];
const labels: Record<string, string> = {
  FREIGHT_LOGISTICS: 'Freight & logistics', RAW_MATERIALS_METALS: 'Raw materials & metals',
  CLOUD_IT_SERVICES: 'Cloud & IT services', PARTIAL_REVIEW: 'Review needed',
  TAX_OR_DUTY: 'Tax or duty payment', NON_EMISSION_TRANSFER: 'Non-emission transfer',
  DUPLICATE_ROW: 'Duplicate of an earlier transaction', ZERO_OR_NEGATIVE_SPEND: 'Zero or negative spend',
  AMBIGUOUS_FACTOR: 'Multiple applicable factors share the latest start date',
  CURRENCY_MISMATCH: 'No applicable factor in this currency', NO_MATCHING_FACTOR: 'No applicable emission factor',
  LOW_CONFIDENCE: 'No qualifying category rule',
};
export function label(key: string) {
  return labels[key] ?? (key.slice(0, 1) + key.slice(1).toLowerCase().replaceAll('_', ' '));
}
function reason(row: Transaction) {
  if (row.calculationStatus === 'EXCLUDED') return label(row.exclusionReason);
  if (row.classification?.outcome === 'NO_MATCH') return 'No category rule matched';
  if (row.classification?.outcome === 'BELOW_THRESHOLD') return 'First matching rule scored below 75%';
  return row.reviewReason !== 'NONE' ? label(row.reviewReason) : label(row.mappedCategory);
}
const money = (value: number, currency: string) => currency + ' ' +
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Filters = Record<string, string>;
type View = 'Upload' | 'Batches' | 'Transactions';

function useLedger<T>(path: string) {
  const [result, setResult] = useState<{ path: string; warning?: ReviewWarning; data?: T; total?: number; pages?: number; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api<T>('ledger/' + path, undefined, controller.signal).then(({ data, meta }) => {
      if (!controller.signal.aborted) setResult({ path, data, warning: meta.reviewWarning, total: meta.pagination?.total, pages: meta.pagination?.totalPages });
    }).catch(err => {
      if (controller.signal.aborted) return;
      if (err instanceof ApiError && [401, 403].includes(err.status)) window.location.reload();
      else setResult({ path, error: message(err) });
    });
    return () => controller.abort();
  }, [path, attempt]);
  const current = result?.path === path ? result : undefined;
  const feedback = current?.error ? <div role="alert">{current.error}
    <button onClick={() => { setResult(undefined); setAttempt(attempt + 1); }}>Retry</button>
  </div> : <p role="status">Loading…</p>;
  return { ...current, feedback, refresh: () => setAttempt(n => n + 1) };
}

type LedgerProps = {
  initialSample: boolean; period: string; view: View;
  canRecalculate: boolean; canReview: boolean; canUpload: boolean; onUploaded: () => void;
};

function usePeriodFilters(tab: 'Ledger' | 'Review', view: string, period: string) {
  const [local, setLocal] = useState<Filters>({});
  const filters = validPeriod(period) ? { ...local, reportingPeriod: period } : local;
  function update({ reportingPeriod, ...rest }: Filters) {
    setLocal(rest);
    const next = validPeriod(reportingPeriod) ? reportingPeriod : 'latest';
    if (next !== period) navigate(tab, view, next);
  }
  return [filters, update] as const;
}

export default function Ledger({ initialSample, period, view, canRecalculate, canReview, canUpload, onUploaded }: LedgerProps) {
  const [history, setHistory] = usePeriodFilters('Ledger', 'batches', period);
  const [transactions, setTransactions] = usePeriodFilters('Ledger', 'transactions', period);
  // Only an opaque key travels with the entry. Batch details stay in this Ledger instance.
  type Drilldown = { batch: Batch; filters: Filters };
  const entries = useRef(new Map<string, Drilldown>());
  const [selection, setSelection] = useState<Drilldown>();
  useEffect(() => {
    function restore(event: PopStateEvent) {
      const entry = entries.current.get(event.state?.drilldownKey);
      startTransition(() => setSelection(entry));
    }
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  const active = selection?.batch.reportingPeriod === period ? selection : undefined;
  const batch = active?.batch;
  const openRows: OpenRows = (source, status) => {
    const key = crypto.randomUUID();
    const entry: Drilldown = { batch: source, filters: status ? { calculationStatus: status } : {} };
    entries.current.set(key, entry);
    setSelection(entry);
    navigate('Ledger', 'transactions', source.reportingPeriod, '', key);
  };
  const views: View[] = canUpload ? ['Upload', 'Batches', 'Transactions'] : ['Batches', 'Transactions'];
  return <div className="ledger">
    <div className="ledgerNav" role="group" aria-label="Ledger views">
      {views.map(item => <button key={item} aria-pressed={item === view}
        onClick={() => {
          if (item === view) return;
          setSelection(undefined);
          navigate('Ledger', item.toLowerCase(), period);
        }}>{item}</button>)}
      <small>Illustrative data</small>
    </div>
    {view === 'Upload' && canUpload ? <LedgerUpload key={initialSample ? "sample" : "file"} initialSample={initialSample} openRows={openRows} onUploaded={onUploaded}/> :
      view === 'Batches' ? <List key={'history'+period} onRecalculated={canRecalculate ? onUploaded : undefined} history filters={history} update={setHistory} openRows={openRows}/> :
      <List onSaved={canReview ? onUploaded : undefined} key={(batch?.batchId ?? 'all')+period}
        filters={active ? { ...active.filters, reportingPeriod: period } : transactions}
        update={active ? filters => setSelection({ ...active, filters }) : setTransactions}
        batch={batch} clearBatch={() => {
          entries.current.delete(window.history.state?.drilldownKey);
          setSelection(undefined);
          setTransactions({});
        }} openRows={openRows}/>}
  </div>;
}

export function PendingCount() {
  const { total } = useLedger<Transaction[]>('transactions?calculationStatus=NEEDS_REVIEW&limit=1');
  return total == null ? null : <span className="queueCount" title="Pending across all periods"> {total}</span>;
}

function queueAge(createdAt: string, asOf?: string) {
  const now = asOf ? Date.parse(asOf) : Date.now();
  const start = Date.parse(createdAt);
  const days = Math.floor(now / 86400000) - Math.floor(start / 86400000);
  if (days > 0) return 'Pending for ' + days + (days === 1 ? ' day' : ' days');
  const minutes = Math.max(0, Math.floor((now - start) / 60000));
  if (!Number.isFinite(minutes)) return 'Queue age unavailable';
  if (minutes < 1) return 'Queued just now';
  if (minutes < 60) return 'Pending for ' + minutes + ' min';
  return 'Pending for ' + Math.floor(minutes / 60) + ' hr';
}

const filterLabels: Record<string, string> = {
  reportingPeriod: 'Period', batchCode: 'Batch', mappedCategory: 'Category',
  currency: 'Currency', vendor: 'Vendor', search: 'Search',
};

function QueueSummary({ warning, filters, total }: { warning: ReviewWarning; filters: Filters; total?: number }) {
  const applied = Object.entries(filters).filter(([key]) => key in filterLabels)
    .map(([key, value]) => filterLabels[key] + ' · ' + (key === 'mappedCategory' ? label(value) : value));
  return <div className="record queueSummary">
    <div><b>{warning.overdue} overdue · {total} pending</b>
      <small>{applied.join(' / ') || 'All pending transactions'}</small>
      {warning.reasons.length > 0 && <ul aria-label="Pending by review reason">
        {warning.reasons.map(({ reason, count }) => <li key={reason}>
          <b>{count}</b> {reason === 'NONE' ? 'Reason not recorded' : label(reason)}
        </li>)}
      </ul>}
      <small>Warning after {warning.reviewDays} calendar days from import (UTC). Pending rows do not contribute to reported emissions.</small>
      {warning.overdue > 0 && <small>The organization administrator follows up with the sustainability reviewer, then the product lead if unresolved. No automatic notification is sent.</small>}
    </div>
  </div>;
}

function ReviewHistory() {
  const [page, setPage] = useState(1);
  const { data, feedback, pages } = useLedger<Decision[]>('review-history?page=' + page);
  return <section className="panel"><h2>Review History</h2>
    {!data ? feedback : data.length ? data.map(entry => <HistoryEntry key={entry._id} entry={entry}/>) :
      <p>No individual decisions yet.</p>}
    {pages && pages > 1 ? <div className="record">
      <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
      Page {page} of {pages}
      <button disabled={page === pages} onClick={() => setPage(page + 1)}>Next</button>
    </div> : null}
  </section>;
}

export function Review({ period, past, canReview, onChanged }: { period: string; past: boolean; canReview: boolean; onChanged: () => void }) {
  const [filters, setFilters] = usePeriodFilters('Review', '', period);
  return <div className="ledger">
    <div className="ledgerNav" role="group" aria-label="Review views">
      <button aria-pressed={!past} onClick={() => navigate('Review', '', period)}>Needs Review</button>
      <button aria-pressed={past} onClick={() => navigate('Review', 'history', period)}>Review History</button>
      <small>{canReview ? 'Individual review' : 'Read-only access'}</small>
    </div>
    {past ? <ReviewHistory/> :
      <List key={period} review onSaved={canReview ? onChanged : undefined} filters={filters} update={setFilters}/>}
  </div>;
}


export function SourceRows({ period, category, vendorKey }: { period: string; category?: string; vendorKey?: string }) {
  const [filters, update] = useState<Filters>(() => ({
    calculationStatus: 'CALCULATED',
    ...(period ? { reportingPeriod: period } : {}),
    ...(category ? { mappedCategory: category } : {}),
    ...(vendorKey ? { vendorKey } : {}),
  }));
  return <div className="ledger"><List source filters={filters} update={update}/></div>;
}

function List({ source, history, review, onSaved, onRecalculated, filters, update, batch, clearBatch, openRows }: {
  source?: boolean; history?: boolean; onRecalculated?: () => void; review?: boolean; onSaved?: () => void; filters: Filters; update: (next: Filters) => void; batch?: Batch;
  clearBatch?: () => void; openRows?: OpenRows;
}) {
  const [recalculate, setRecalculate] = useState<Batch>();
  const [selection, setSelection] = useState<Transaction[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const canSelect = review && !!onSaved;
  function toggle(item: Transaction) {
    setSelection(current => current.some(row => row._id === item._id)
      ? current.filter(row => row._id !== item._id) : [...current, item]);
  }
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<string>();
  const page = Number(filters.page || 1);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (title.current && title.current.getBoundingClientRect().top < 0) {
      title.current.scrollIntoView({ block: 'start' });
      title.current.focus({ preventScroll: true });
    }
  }, [page, batch?.batchId]);
  const params = new URLSearchParams(filters);
  if (review) params.set('calculationStatus', 'NEEDS_REVIEW');
  if (batch) params.set('batchId', batch.batchId);
  const { data, feedback, refresh, total, pages, warning } = useLedger<(Transaction | HistoryItem)[]>(
    (history ? 'batches?' : 'transactions?') + params);
  const status = history ? 'status' : 'calculationStatus';
  const choices = history ? ['COMPLETED', 'PARTIAL_REVIEW', 'PROCESSING', 'UPLOADED', 'FAILED']
    : ['CALCULATED', 'EXCLUDED', 'NEEDS_REVIEW', 'ERROR'];
  return <section className="panel ledgerList">
    <h2 ref={title} tabIndex={-1}>{review ? 'Review queue' : history ? 'Batch history' : 'Transactions'}</h2>
    {review && warning && <QueueSummary warning={warning} filters={filters} total={total}/>}
    {recalculate && <Recalculate batch={recalculate} close={() => setRecalculate(undefined)}
      saved={onRecalculated && (text => {
        setRecalculate(undefined);
        setNotice(text);
        refresh();
        onRecalculated();
      })}/>}
    {notice && <p role="status" className="basis">{notice}</p>}
    {review && <p>Open a transaction to see why it needs review. Queue age starts at import.</p>}
    {batch && <div className="record">
      <div><b>{batch.fileName} · {batch.reportingPeriod}</b><small>{batch.batchCode}</small></div>
      <button onClick={clearBatch}>All batches</button>
    </div>}
    {!source && <form className="ledgerFilters" key={JSON.stringify(filters)} onSubmit={e => {
      e.preventDefault();
      const next: Filters = {};
      new FormData(e.currentTarget).forEach((value, key) => {
        if (String(value).trim()) next[key] = String(value).trim();
      });
      setSelection([]);
      update(next);
    }}>
      {!batch && <label>Reporting period<input name="reportingPeriod" placeholder="2026-Q3 or 2026-09"
        pattern="[0-9]{4}-(Q[1-4]|0[1-9]|1[0-2])" title="Use YYYY-Q1 to YYYY-Q4 or YYYY-MM" defaultValue={filters.reportingPeriod}/></label>}
      {review ? <label>Batch code<input name="batchCode" placeholder="BATCH-…" maxLength={120} defaultValue={filters.batchCode}/></label> :
      <label>Status<select name={status} defaultValue={filters[status]}>
        <option value="">All statuses</option>
        {choices.map(s => <option key={s} value={s}>{label(s)}</option>)}
      </select></label>}
      {!history && <>
        <label>Category<select name="mappedCategory" defaultValue={filters.mappedCategory}>
          <option value="">All categories</option>
          {categories.map(c => <option key={c} value={c}>{label(c)}</option>)}
        </select></label>
        <label>Currency<select name="currency" defaultValue={filters.currency}>
          <option value="">All currencies</option><option>INR</option><option>USD</option><option>EUR</option>
        </select></label>
        <label>Vendor<input name="vendor" maxLength={120} defaultValue={filters.vendor}/></label>
        <label>Search<input name="search" maxLength={120} placeholder="Invoice, text or code" defaultValue={filters.search}/></label>
      </>}
      <div><button className="primary">Apply filters</button>
        <button type="reset" onClick={e => { e.currentTarget.form?.reset(); setSelection([]); update({}); }}>Reset</button></div>
    </form>}
    {canSelect && <div className="bulkBar">
      <div><b>{selection.length} of 100 selected</b>
        <small>{selection.length ? selection[0].batch?.batchCode : 'Select pending rows from one batch.'}</small>
        <small>Selections carry across pages. Applying filters clears them.</small>
      </div>
      {selection.length > 0 && <>
        <button onClick={() => { setSelection([]); refresh(); }}>Clear selection</button>
        <button className="primary" onClick={() => setBulkOpen(true)}>Review selected</button>
      </>}
    </div>}
    {bulkOpen && selection.length > 0 && onSaved && <BulkDialog selection={selection}
      close={() => setBulkOpen(false)} saved={text => {
        setBulkOpen(false);
        setSelection([]);
        setNotice(text);
        if (page > 1) update({ ...filters, page: '1' });
        else refresh();
        onSaved();
      }}/>}
    {!data ? feedback : <>
      <p role="status">{total} {history ? (total === 1 ? 'batch' : 'batches') : (total === 1 ? 'transaction' : 'transactions')} · {history ? 'Newest upload first' :
        batch ? 'File order' : 'Latest transaction date first'}</p>
      {!data.length && <p>{Object.keys(filters).some(key => key !== 'page') ? 'No matches. Try resetting the filters.' : review ? 'No transactions need review.' : 'No records yet.'}</p>}
      {data.map(item => 'batchCode' in item ?
        <article className="batchCard" key={item._id}>
          <div className="record"><b>{item.uploaderName ?? 'Unknown user'} · {new Date(item.createdAt).toLocaleString()}</b>
            <span>{label(item.status)}</span></div>
          {['COMPLETED', 'PARTIAL_REVIEW'].includes(item.status) && openRows ?
            <>
              <BatchResult batch={{ ...item, batchId: item._id }} openRows={openRows}/>
              <div className="record">
                <button onClick={() => setRecalculate({ ...item, batchId: item._id })}>
                  {onRecalculated ? 'Recalculate batch' : 'Recalculation history'}
                </button>
              </div>
            </> :
            <p>{item.fileName} · {item.batchCode} · {item.reportingPeriod} · {item.errorLog.join(' ')}</p>}
        </article> :
        <div key={item._id} className={canSelect ? 'selectableRow' : undefined}>
        {canSelect && <input type="checkbox" aria-label={'Select ' + (item.externalTxnId || 'row ' + item.rowNumber)}
          checked={selection.some(row => row._id === item._id)}
          disabled={selection.length > 0 && (selection[0].batchId !== item.batchId ||
            (selection.length >= 100 && !selection.some(row => row._id === item._id)))}
          onChange={() => toggle(item)}/>}
        <button className="ledgerRow" onClick={() => setSelected(item._id)}>
          <span><b>{item.externalTxnId || 'Row ' + item.rowNumber} · {item.vendorName}</b>
            <small>{item.txnDate.slice(0, 10)} · {item.reportingPeriod}</small>
            {!batch && <small>{item.batch?.batchCode}</small>}</span>
          <span><b className={item.calculationStatus}>{label(item.calculationStatus)}</b><small>{reason(item)}</small>
            {review && <small>{warning && item.createdAt < warning.cutoff && <strong>Overdue · </strong>}{queueAge(item.createdAt, warning?.asOf)}</small>}</span>
          <span>{money(item.cleanedAmount, item.currency)}<small>Cleaned spend</small></span>
          <span>{formatTonnes(item.estimatedEmissionsTonnesCo2e, 4, 4)} tCO₂e <b aria-hidden="true">›</b></span>
        </button></div>)}
      {!!pages && pages > 1 && <div className="record">
        <button disabled={page <= 1} onClick={() => update({ ...filters, page: String(page - 1) })}>Previous</button>
        Page {page} of {pages}
        <button disabled={page >= pages} onClick={() => update({ ...filters, page: String(page + 1) })}>Next</button>
      </div>}
    </>}
    {selected && <Detail review={review} asOf={warning?.asOf} saved={onSaved && (text => {
      setSelected(undefined);
      setSelection([]);
      setNotice(text);
      if (page > 1 && data?.length === 1) update({ ...filters, page: String(page - 1) });
      else refresh();
      onSaved();
    })} id={selected} close={() => setSelected(undefined)}/>}
  </section>;
}

function BulkDialog({ selection, close, saved }: {
  selection: Transaction[]; close: () => void; saved: (text: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog className="invoice" ref={dialog} aria-labelledby="bulk-title"
    onCancel={e => busy ? e.preventDefault() : close()}>
    <div className="record"><h2 id="bulk-title">Bulk review</h2>
      <button disabled={busy} onClick={close}>Close</button></div>
    <p>{selection[0].batch?.batchCode} · {selection[0].reportingPeriod}</p>
    <details><summary>Selected transactions ({selection.length})</summary>
      {selection.map(row => <p key={row._id}>{row.externalTxnId || 'Row ' + row.rowNumber} · {row.vendorName} · {money(row.rawAmount, row.currency)}</p>)}
    </details>
    <p>All selected rows receive the same decision and reason. If one fails, none will change.</p>
    <ReviewActions row={selection[0]} selection={selection} categories={categories} label={label}
      saved={saved} busy={busy} setBusy={setBusy}/>
  </dialog>;
}

function Detail({ id, close, review, asOf, saved }: { review?: boolean; asOf?: string; saved?: (text: string) => void; id: string; close: () => void }) {
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const { data: row, feedback } = useLedger<Transaction>('transactions/' + id);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const rule = row?.classification;
  const factor = row?.emissionFactorSnapshot;
  return <dialog className="invoice" ref={dialog} aria-labelledby="invoice-title" onCancel={e => busy ? e.preventDefault() : close()}>
    <div className="record"><h2 id="invoice-title">Transaction details</h2><button disabled={busy} onClick={close}>Close</button></div>
    {!row ? feedback : <>
      <h3>{row.externalTxnId || 'Row ' + row.rowNumber} · {row.vendorName}</h3>
      <p>{row.txnDate.slice(0, 10)} · {row.reportingPeriod} · {row.batch?.fileName}</p>
      <small>{row.batch?.batchCode} · Row {row.rowNumber} · Illustrative data</small>
      <p>{row.description || 'No description'} · Account {row.accountCode || 'unspecified'}</p>
      <div className="basis"><b>{label(row.calculationStatus)}</b> · {reason(row)}
        {row.calculationStatus !== 'CALCULATED' && <p>Zero contribution to estimated emissions.</p>}
      </div>
      {review && <p>{queueAge(row.createdAt, asOf)} · Imported {new Date(row.createdAt).toUTCString()}</p>}
      {row.decisionReason && <p>Last decision reason · {label(row.decisionReason)}</p>}
      <dl>
        <dt>Original spend</dt><dd>{money(row.rawAmount, row.currency)}</dd>
        <dt>Tax reported</dt><dd>{money(row.taxAmount, row.currency)}</dd>
        <dt>Batch tax setting</dt><dd>{!row.batch ? 'Unavailable' : row.batch.excludeTax ? 'Exclude tax' : 'Include tax'}</dd>
        {row.batch && row.calculationStatus !== 'EXCLUDED' && row.rawAmount > 0 && <>
          <dt>Tax deducted</dt><dd>{money(row.batch.excludeTax ? Math.min(row.rawAmount, row.taxAmount) : 0, row.currency)}</dd>
        </>}
        <dt>Cleaned spend</dt><dd>{money(row.cleanedAmount, row.currency)}</dd>
        <dt>Category</dt><dd>{label(row.mappedCategory)}</dd>
        {rule?.ruleName && <>
          <dt>{rule.outcome === 'EXCLUDED' ? 'Exclusion rule' : 'Matched rule'}</dt><dd><RuleBasis rule={rule}/></dd>
          {rule.score !== undefined && <><dt>Rule confidence</dt><dd>{Number((rule.score * 100).toFixed(2))}%</dd></>}
        </>}
        {!rule && ['TAX_OR_DUTY', 'NON_EMISSION_TRANSFER'].includes(row.exclusionReason) && <>
          <dt>Exclusion rule</dt><dd>Rule details not recorded</dd>
        </>}
        {factor && <>
          <dt>Factor</dt><dd>{factor.factorCode} · {factor.version}</dd>
          <dt>Source</dt><dd>{factor.sourceName}</dd>
          <dt>Effective at calculation</dt><dd>{factor.effectiveFrom
            ? factor.effectiveFrom.slice(0, 10) + ' to ' + (factor.effectiveTo?.slice(0, 10) ?? 'open end')
            : 'Dates not recorded'}</dd>
        </>}
      </dl>
      {factor && <div className="basis">
        <b>Estimated emissions</b>
        <p>{money(row.cleanedAmount, row.currency)} × {factor.valueKgCo2ePerUnit} kg CO₂e/{row.currency}</p>
        <p>= {row.estimatedEmissionsKgCo2e} kg CO₂e · {formatTonnes(row.estimatedEmissionsTonnesCo2e, 4, 4)} tCO₂e</p>
      </div>}
      {saved && ['NEEDS_REVIEW', 'CALCULATED'].includes(row.calculationStatus) &&
        <ReviewActions row={row} saved={saved} busy={busy} setBusy={setBusy} categories={categories} label={label}/>}
    </>}
  </dialog>;
}
