import { formatTonnes } from './emissions';
import { useEffect, useState } from 'react';
import { api, ApiError, message } from '../lib/api';

type Defaults = { baseCurrency: string; excludeTaxByDefault: boolean };
const months = 'January February March April May June July August September October November December'.split(' ');
const quarters = ['Q1', 'Q2', 'Q3', 'Q4'];

function periodCode(year: string, period: string) {
  const code = period.startsWith('Q') ? period : String(months.indexOf(period) + 1).padStart(2, '0');
  return year + '-' + code;
}

function periodRange(year: string, period: string) {
  if (!/^\d{4}$/.test(year) || Number(year) === 0) return '';
  const quarter = period.startsWith('Q');
  const start = quarter ? quarters.indexOf(period) * 3 : months.indexOf(period);
  const end = start + (quarter ? 2 : 0);
  const date = new Date(0);
  date.setUTCFullYear(Number(year), end + 1, 0);

  return periodCode(year, period) + ' · 1 ' + months[start] + ' – ' + date.getUTCDate() + ' ' + months[end] + ' ' + year;
}

export type OpenRows = (batch: Batch, status?: string) => void;

type UploadProps = { initialSample: boolean; openRows: OpenRows; onUploaded: () => void };

export default function LedgerUpload({ initialSample, openRows, onUploaded }: UploadProps) {
  const [defaults, setDefaults] = useState<Defaults>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api<Defaults>('org/current', undefined, controller.signal)
      .then(({ data }) => {
        if (!controller.signal.aborted) setDefaults(data);
      }).catch(err => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && [401, 403].includes(err.status)) window.location.reload();
        else setError(message(err));
      });
    return () => controller.abort();
  }, [attempt]);

  if (error) return <div role="alert">{error}
    <button onClick={() => { setError(''); setAttempt(attempt + 1); }}>Retry</button>
  </div>;
  return defaults ? <UploadSettings {...defaults} initialSample={initialSample} onUploaded={onUploaded} openRows={openRows}/> : <p role="status">Loading organization settings…</p>;
}

function UploadSettings({ initialSample, baseCurrency, excludeTaxByDefault, openRows, onUploaded }: Defaults & UploadProps) {
  const [sample, setSample] = useState(initialSample);
  const [file, setFile] = useState<File>();
  const [error, setError] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [period, setPeriod] = useState('Q3');
  const [currency, setCurrency] = useState(baseCurrency);
  const [excludeTax, setExcludeTax] = useState(excludeTaxByDefault);
  const range = periodRange(year, period);

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Batch>();
  const [failure, setFailure] = useState<ApiError>();
  const [page, setPage] = useState(0);
  const ready = sample || (!!range && !!file && !error);

  async function submit() {
    if (!ready || saving) return;
    setSaving(true);
    setFailure(undefined);
    setPage(0);
    try {
      let body: FormData | Record<string, string>;
      if (sample) body = { reportingPeriod: '2026-Q3', currency: 'INR', excludeTax: 'true' };
      else {
        if (!file) return;
        body = new FormData();
        body.set('file', file);
        body.set('reportingPeriod', periodCode(year, period));
        body.set('currency', currency);
        body.set('excludeTax', String(excludeTax));
      }
      const result = await api<Batch>('ledger/batches/' + (sample ? 'sample' : 'upload'), body);
      setSaved(result.data);
      onUploaded();
      setFile(undefined);
    } catch (err) {
      if (err instanceof ApiError && [401, 403].includes(err.status)) window.location.reload();
      else setFailure(err instanceof ApiError ? err :
        new ApiError(0, 'Could not confirm the upload. Check your connection and audit history before retrying.'));
    } finally {
      setSaving(false);
    }
  }

  function choose(files?: FileList) {
    setFailure(undefined);
    const next = files?.[0];
    setFile(next);
    setError(!next ? '' : files.length !== 1 ? 'Choose one file at a time.'
      : !/\.(csv|json)$/i.test(next.name) ? 'Choose a CSV or JSON file.'
      : !next.size ? 'This file is empty. Choose a file with transactions.'
      : next.size > 10 * 1024 * 1024 ? 'Choose a file up to 10 MB.' : '');
  }

  if (saved) return <BatchResult batch={saved} openRows={openRows} reset={() => { setSaved(undefined); setSample(false); }}/>;

  return <section className="panel upload">
    <h2>Prepare ledger upload</h2>
    <p>Use illustrative data only. Choose the sample ledger or a CSV or JSON file. Review the settings before uploading. Uploading saves the batch and its transactions in this workspace.</p>
    <fieldset disabled={saving} onChange={() => setFailure(undefined)}>
    <label>Source<select value={sample ? 'sample' : 'file'} onChange={e => {
      choose();
      setSample(e.target.value === 'sample');
    }}>
      <option value="file">Upload file (CSV or JSON)</option>
      <option value="sample">Sample ledger</option>
    </select></label>
    {sample ? <div className="selection" role="status">
      <b>sample_ledger_2026_q3.csv</b> · 7 illustrative invoices
      <p>{periodRange('2026', 'Q3')} · INR · Exclude tax</p>
      <button onClick={() => setSample(false)}>Clear sample</button>
    </div> : <>
      <div className="selection" onDragOver={e => e.preventDefault()}
        onDrop={e => { e.preventDefault(); if (!saving) choose(e.dataTransfer.files); }}>
        <label>Choose or drop a file
          <input className={file ? 'replaceFile' : ''} type="file" accept=".csv,.json" aria-describedby="rules" onChange={e => {
            if (e.target.files?.length) choose(e.target.files);
            e.target.value = '';
          }}/>
        </label>
        <div role="status">{file && <p><b>{file.name}</b> · {file.size.toLocaleString('en-US')} bytes
          <button onClick={() => choose()}>Clear file</button></p>}</div>
        {error && <p className="alert" role="alert">{error}</p>}
      </div>
      <div className="pair">
        <label>Reporting period<select value={period} onChange={e => setPeriod(e.target.value)}>
          <optgroup label="Calendar quarter">{quarters.map(q => <option key={q}>{q}</option>)}</optgroup>
          <optgroup label="Month">{months.map(m => <option key={m}>{m}</option>)}</optgroup>
        </select></label>
        <label>Year<input inputMode="numeric" maxLength={4} value={year}
          onChange={e => setYear(e.target.value)} aria-invalid={!range}/></label>
      </div>
      <strong role="status">{range || 'Enter a four-digit year from 0001 to 9999.'}</strong>
      <div className="pair">
        <label>Batch currency<select value={currency} onChange={e => setCurrency(e.target.value)}>
          {['INR', 'USD', 'EUR'].map(code => <option key={code}>{code}</option>)}
        </select></label>
        <label>Tax treatment<select value={String(excludeTax)} onChange={e => setExcludeTax(e.target.value === 'true')}>
          <option value="true">Exclude tax</option><option value="false">Include tax</option>
        </select></label>
      </div>
    </>}
    <div id="rules">
      <b>CSV or JSON · Up to 10 MB and 25,000 rows</b>
      <p>Each row needs txnDate (YYYY-MM-DD), vendorName and a numeric rawAmount.
        One date outside the selected period will reject the whole batch.</p>
      <p>Row currencies override the batch currency. No currency conversion.
        Excluding tax subtracts taxAmount when supplied.</p>
    </div>
    </fieldset>
    {failure && <div className="alert" role="alert">
      {failure.details.length ? <>
        <b>Correct the following issues and upload again.</b>
        {failure.details.slice(page * 10, page * 10 + 10).map((issue, i) =>
          <div key={i}>{issue.row ? 'Row ' + issue.row + ' · ' : ''}{issue.path.split('.').pop()} — {issue.message}</div>)}
        {failure.details.length > 10 && <div>
          <button disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
          {page + 1} / {Math.ceil(failure.details.length / 10)}
          <button disabled={(page + 1) * 10 >= failure.details.length} onClick={() => setPage(page + 1)}>Next</button>
        </div>}
      </> : failure.message}
    </div>}
    <div><button disabled={!ready || saving} className="primary" onClick={submit}>
      {saving ? 'Processing ledger…' : 'Upload ledger'}</button>
    </div>
  </section>;
}

export type Batch = {
  batchId: string;
  batchCode: string; fileName: string; reportingPeriod: string; status: string;
  summary: {
    totalRows: number; calculatedRows: number; excludedRows: number; needsReviewRows: number;
    duplicateRows: number; estimatedEmissionsTonnesCo2e: number;
    spendByCurrency: {
      currency: string; grossSpendAmount: number; eligibleSpendAmount: number; calculatedSpendAmount: number; coveragePercent: number | null;
    }[];
  };
};

export function BatchResult({ batch, reset, openRows }: { batch: Batch; reset?: () => void; openRows: OpenRows }) {
  const s = batch.summary;
  const money = (value: number) => value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return <section className="panel upload">
    {reset && <h2 tabIndex={-1} ref={node => { node?.focus(); }}>Ledger upload complete</h2>}
    <p>{batch.fileName} · {batch.reportingPeriod} · {batch.batchCode}</p>
    <div className="estimate">
      <span className="eyebrow">Scope 3 estimate · Illustrative data</span>
      <h2>{formatTonnes(s.estimatedEmissionsTonnesCo2e, 4, 4)} tCO₂e</h2>
      <span>{s.totalRows} transactions · {batch.status === 'PARTIAL_REVIEW' ? 'Review needed' : batch.status.toLowerCase()}</span>
    </div>
    <div className="record">
      <button onClick={() => openRows(batch)}>All {s.totalRows} rows</button>
      <button onClick={() => openRows(batch, 'CALCULATED')}>{s.calculatedRows} calculated</button>
      <button onClick={() => openRows(batch, 'EXCLUDED')}>{s.excludedRows} excluded</button>
      <button onClick={() => openRows(batch, 'NEEDS_REVIEW')}>{s.needsReviewRows} {s.needsReviewRows === 1 ? 'needs' : 'need'} review</button>
    </div>
    {s.duplicateRows > 0 && <div className="alert">{s.duplicateRows} duplicate {s.duplicateRows === 1 ? 'row' : 'rows'} excluded from emissions.</div>}
    {s.spendByCurrency?.map(group => <div key={group.currency}>
      <b>{group.currency} spend coverage</b>
      <strong> · {group.coveragePercent === null ? 'N/A — No eligible spend' : group.coveragePercent.toFixed(2) + '%'}</strong>
      <p>{money(group.grossSpendAmount)} gross · {money(group.eligibleSpendAmount)} eligible · {money(group.calculatedSpendAmount)} calculated</p>
    </div>)}
    {reset && <button className="primary" onClick={reset}>Prepare another upload</button>}
  </section>;
}
