import { useEffect, useState } from 'react';
import { api, ApiError, message } from '../lib/api';

type Defaults = { baseCurrency: string; excludeTaxByDefault: boolean };
const months = 'January February March April May June July August September October November December'.split(' ');
const quarters = ['Q1', 'Q2', 'Q3', 'Q4'];

function periodRange(year: string, period: string) {
  if (!/^\d{4}$/.test(year) || Number(year) === 0) return '';
  const quarter = period.startsWith('Q');
  const start = quarter ? quarters.indexOf(period) * 3 : months.indexOf(period);
  const end = start + (quarter ? 2 : 0);
  const date = new Date(0);
  date.setUTCFullYear(Number(year), end + 1, 0);
  const code = quarter ? period : String(start + 1).padStart(2, '0');
  return year + '-' + code + ' · 1 ' + months[start] + ' – ' + date.getUTCDate() + ' ' + months[end] + ' ' + year;
}

export default function LedgerUpload() {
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
  return defaults ? <UploadSettings {...defaults}/> : <p role="status">Loading organization settings…</p>;
}

function UploadSettings({ baseCurrency, excludeTaxByDefault }: Defaults) {
  const [sample, setSample] = useState(false);
  const [file, setFile] = useState<File>();
  const [error, setError] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [period, setPeriod] = useState('Q3');
  const [currency, setCurrency] = useState(baseCurrency);
  const [excludeTax, setExcludeTax] = useState(excludeTaxByDefault);
  const range = periodRange(year, period);

  function choose(files?: FileList) {
    const next = files?.[0];
    setFile(next);
    setError(!next ? '' : files.length !== 1 ? 'Choose one file at a time.'
      : !/\.(csv|json)$/i.test(next.name) ? 'Choose a CSV or JSON file.'
      : !next.size ? 'This file is empty. Choose a file with transactions.'
      : next.size > 10 * 1024 * 1024 ? 'Choose a file up to 10 MB.' : '');
  }

  return <section className="panel upload">
    <h2>Prepare ledger upload</h2>
    <p>Use illustrative data only. Nothing is sent or saved.</p>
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
        onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files); }}>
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
    <div><button disabled className="primary">Upload ledger</button>
      <p>Submission is disabled until ledger processing is available.</p></div>
  </section>;
}
