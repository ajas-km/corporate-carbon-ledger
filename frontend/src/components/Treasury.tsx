import { useEffect, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import type { OverviewData } from './Overview';
import { formatTonnes } from './emissions';
import RetirementWarning from './RetirementWarning';
import RetirementHistory, { ReceiptDialog, type Receipt } from './RetirementHistory';
import QuoteDialog from './QuoteDialog';
import ProjectCatalog, { type Project } from './ProjectCatalog';
import styles from './Treasury.module.css';

type Budget = {
  currency: string; fiscalYear?: string; allocatedAmount: number; spentAmount: number; remainingAmount: number;
};
type Props = { period: string; selectPeriod: (value: string) => void; canEdit: boolean;
  canQuote: boolean; canRetire: boolean; organization: string };

function failure(error: unknown) {
  if (error instanceof ApiError && [401, 403].includes(error.status)) window.location.reload();
  return message(error);
}

function Editor({ budget, close }: { budget: Budget; close: (next?: Budget) => void }) {
  const [amount, setAmount] = useState(budget.fiscalYear || budget.allocatedAmount ? String(budget.allocatedAmount) : '');
  const [year, setYear] = useState(budget.fiscalYear ?? '');
  const [currency, setCurrency] = useState(budget.currency);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const locked = budget.spentAmount > 0;
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const value = amount.trim();
    const allocatedAmount = Number(value);
    if (!/^\d+(\.\d{1,2})?$/.test(value) || allocatedAmount >= 2 ** 46) {
      return setError('Enter a nonnegative amount below 70,368,744,177,664 with up to two decimals and no commas.');
    }
    if (allocatedAmount < budget.spentAmount) return setError('Allocation cannot be less than spending.');
    const fiscalYear = year.trim().toUpperCase();
    if (!/^FY[1-9]\d{3}-\d{2}$/.test(fiscalYear) ||
        (Number(fiscalYear.slice(2, 6)) + 1) % 100 !== Number(fiscalYear.slice(-2))) {
      return setError('Use consecutive fiscal years, for example FY2026-27.');
    }
    setError('');
    setSaving(true);
    try {
      const result = await api<Budget>('org/treasury-budget', { allocatedAmount, currency, fiscalYear }, undefined, 'PATCH');
      close(result.data);
    } catch (err) {
      setError(failure(err));
      setSaving(false);
    }
  }
  return <form onSubmit={save}>
    <div className={styles.grid}>
      <label>Allocation<input autoFocus inputMode="decimal" value={amount} disabled={saving}
        onChange={e => setAmount(e.target.value)} placeholder="500000.00"/></label>
      <label>Currency<select value={currency} disabled={saving || locked} onChange={e => setCurrency(e.target.value)}>
        {['INR', 'USD', 'EUR'].map(code => <option key={code}>{code}</option>)}</select></label>
      <label>Fiscal year<input value={year} disabled={saving || locked} placeholder="FY2026-27"
        onChange={e => setYear(e.target.value)}/></label>
    </div>
    <p>{locked ? 'Spending has started. Currency and fiscal year are locked.' :
      'Currency and fiscal year lock after the first simulated spend.'}</p>
    {error && <p role="alert" className="alert">{error}</p>}
    <button className="prepare" disabled={saving}>{saving ? 'Saving…' : 'Save budget'}</button>
    <button type="button" disabled={saving} onClick={() => close()}>Cancel</button>
  </form>;
}

export default function Treasury(props: Props) {
  const [receipt, show] = useState<Receipt>();
  const [version, refresh] = useState(0);
  return <>
    <TreasuryContent key={version} {...props} reload={() => refresh(n => n + 1)} recorded={record => {
      props.selectPeriod(record.reportingPeriod);
      show(record);
      refresh(n => n + 1);
    }}/>
    {receipt && <ReceiptDialog created receipt={receipt} dismiss={() => show(undefined)}/>}
  </>;
}

function TreasuryContent({ period, selectPeriod, canEdit, canQuote, canRetire, organization, recorded, reload }:
  Props & { reload: () => void; recorded: (receipt: Receipt) => void }) {
  const [project, choose] = useState<Project>();
  const [result, setResult] = useState<{ period: string; data: OverviewData }>();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const query = period ? '?reportingPeriod=' + encodeURIComponent(period) : '';
    setError('');
    api<OverviewData>('analytics/overview' + query, undefined, signal).then(({ data }) => {
      if (!signal.aborted) setResult({ period, data });
    }).catch(err => { if (!signal.aborted) setError(failure(err)); });
    return () => controller.abort();
  }, [period, attempt]);

  const data = result?.period === period ? result.data : undefined;
  if (error) return <section className="panel"><p role="alert">{error}</p>
    <button onClick={() => retry(n => n + 1)}>Try again</button></section>;
  if (!data) return <p role="status">Loading treasury…</p>;
  const snapshot = data.greenTreasury;
  const budget: Budget = {
    currency: snapshot?.currency ?? data.budgetCurrency,
    fiscalYear: snapshot?.fiscalYear ?? undefined,
    allocatedAmount: snapshot?.allocatedBudget ?? 0,
    spentAmount: snapshot?.spentBudget ?? 0,
    remainingAmount: snapshot?.remainingBudget ?? 0,
  };
  const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: budget.currency });
  const tonnes = (v: number | null) => v === null ? 'Unavailable' : formatTonnes(v) + ' tCO₂e';
  const { emissions, availablePeriods } = data;
  return <div className={styles.root}>
    <div className={styles.notice}><strong>Simulation only</strong> · No payments or real carbon credits.
      Budget changes leave gross emissions unchanged.</div>
    <section className="panel">
      <div className={styles.row}>
        <h2>Green treasury budget</h2>
        {canEdit && !editing && <button onClick={() => { setEditing(true); setSaved(false); }}>
          {budget.fiscalYear ? 'Edit budget' : 'Set budget'}</button>}
      </div>
      <p>{budget.fiscalYear ?? 'No fiscal year configured'} · {budget.currency} · Organization-wide, independent of the reporting period</p>
      <dl className={styles.grid}>
        <div><dt>Allocated</dt><dd>{money.format(budget.allocatedAmount)}</dd></div>
        <div><dt>Simulated spend</dt><dd>{money.format(budget.spentAmount)}</dd></div>
        <div className={styles.balance}><dt>Available budget</dt><dd>{money.format(budget.remainingAmount)}</dd></div>
      </dl>
      {!canEdit && <p>You have read-only access to this budget.</p>}
      {saved && <p role="status">Budget saved.</p>}
      {editing && canEdit && <Editor budget={budget} close={next => {
        setEditing(false);
        if (next) { setResult(undefined); retry(n => n + 1); setSaved(true); }
      }}/>}
    </section>
    <section className="panel">
      <div className={styles.row}>
        <h2>Emissions estimate</h2>
        <label>Reporting period<select disabled={editing} value={period}
          onChange={e => { setSaved(false); selectPeriod(e.target.value); }}>
          <option value="latest">Latest{availablePeriods.length ? ' · ' + availablePeriods[0] : ''}</option>
          <option value="">All time</option>
          {period && period !== 'latest' && !availablePeriods.includes(period) && <option value={period}>{period} (empty)</option>}
          {availablePeriods.map(p => <option key={p}>{p}</option>)}
        </select></label>
      </div>
      <RetirementWarning periods={data.excessPeriods}/>
      {data.hasLedgerData ? <dl className={styles.grid}>
        <div><dt>Gross estimate</dt><dd>{tonnes(emissions.grossEstimatedTonnesCo2e)}</dd></div>
        <div><dt>Simulated retirement</dt><dd>{tonnes(emissions.retiredOffsetsTonnesCo2e)}</dd></div>
        <div><dt>Remaining footprint</dt><dd>{tonnes(emissions.remainingUnoffsetTonnesCo2e)}</dd></div>
      </dl> : <p>No ledger transactions for this period. You can still view the organization budget.</p>}
      {data.ledgerHealth.needsReviewTransactions > 0 && <p>Transactions awaiting review may change this estimate.</p>}
    </section>
    <ProjectCatalog preview={canQuote && !editing && availablePeriods.length ? choose : undefined}
      hint={!canQuote ? '' : editing ? 'Save or cancel the budget edit before previewing a quote.' :
        !availablePeriods.length ? 'Load ledger transactions to preview quotes for a reporting period.' : ''}/>
    <RetirementHistory/>
    {project && canQuote && <QuoteDialog project={project} recorded={recorded} periods={availablePeriods}
      initialPeriod={data.reportingPeriod} canRetire={canRetire} organization={organization}
      dismiss={refreshNeeded => refreshNeeded ? reload() : choose(undefined)}/>}
  </div>;
}
