import RetirementWarning, { type ExcessPeriod } from './RetirementWarning';
import { formatTonnes } from './emissions';
import { useEffect, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import dynamic from 'next/dynamic';
import styles from './Overview.module.css';
import { hostedDemo } from '../lib/demo';

const Hotspots = dynamic(() => import('./Hotspots'), { loading: () => <p role="status">Loading contributors…</p> });

type Spend = {
  currency: string; eligibleSpendAmount: number; calculatedSpendAmount: number; coveragePercent: number | null;
};
export type OverviewData = {
  excessPeriods: ExcessPeriod[];
  reportingPeriod: string | null; availablePeriods: string[]; hasLedgerData: boolean;
  emissions: {
    grossEstimatedTonnesCo2e: number | null; retiredOffsetsTonnesCo2e: number;
    remainingUnoffsetTonnesCo2e: number | null; offsetCoveragePercent: number | null;
  };
  ledgerHealth: {
    totalTransactions: number; calculatedTransactions: number; needsReviewTransactions: number;
    excludedTransactions: number; errorTransactions: number; spendByCurrency: Spend[];
  };
  budgetCurrency: string;
  greenTreasury: null | {
    currency: string; fiscalYear: string | null; allocatedBudget: number; spentBudget: number; remainingBudget: number;
  };
  methodology: { limitation: string; disclosureVersion: string; approval: string };
};
export type Destination = 'sample' | 'file' | 'transactions' | 'review' | 'batches';
type Props = {
  reports: (scope: string) => void;
  hotspotsOnly: boolean;
  period: string; selectPeriod: (period: string) => void;
  open: (destination: Destination, period: string) => void;
  canUpload: boolean; canReview: boolean;
};

const months = 'January February March April May June July August September October November December'.split(' ');
const tonnes = (value: number | null) => value === null ? 'Unavailable' :
  formatTonnes(value);
const money = (amount: number, currency: string) => amount.toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US',
  { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Coverage({ group }: { group: Spend }) {
  const { currency, coveragePercent, calculatedSpendAmount, eligibleSpendAmount } = group;
  return <div className={styles.currency}>
    <div><b>{currency}</b><strong>{coveragePercent === null ? 'N/A' : coveragePercent.toFixed(2) + '%'}</strong></div>
    {coveragePercent === null ? <p>No eligible spend</p> : <>
      <progress aria-label={currency + ' spend coverage'} max={100} value={coveragePercent}/>
      <p>{money(calculatedSpendAmount, currency)} of {money(eligibleSpendAmount, currency)} eligible spend</p>
      {eligibleSpendAmount > calculatedSpendAmount &&
        <small>{money(eligibleSpendAmount - calculatedSpendAmount, currency)} unresolved</small>}
    </>}
  </div>;
}

function Metrics({ data, open, canReview }: Pick<Props, 'open' | 'canReview'> & { data: OverviewData }) {
  const { emissions, ledgerHealth: health } = data;
  const pending = health.needsReviewTransactions;
  const scope = data.reportingPeriod ?? '';
  return <>
    <section className={styles.metrics} aria-label="Emissions balance">
      <article><h2>Gross estimate</h2><strong>{tonnes(emissions.grossEstimatedTonnesCo2e)}</strong>
        <span>tCO₂e · Scope 3</span></article>
      <article><h2>Simulated retirement</h2><strong>{tonnes(emissions.retiredOffsetsTonnesCo2e)}</strong>
        <span>tCO₂e · {emissions.offsetCoveragePercent === null ? 'Coverage unavailable' : emissions.offsetCoveragePercent + '% of gross'}</span></article>
      <article><h2>Remaining footprint</h2><strong>{tonnes(emissions.remainingUnoffsetTonnesCo2e)}</strong>
        <span>tCO₂e · after simulation</span></article>
    </section>
    <div className={styles.notice} data-pending={pending > 0 || health.errorTransactions > 0}>
      <div><b>{pending ? pending + (pending === 1 ? ' transaction needs review' : ' transactions need review') :
        health.errorTransactions ? 'Calculation errors need attention' : 'No pending reviews'}</b>
        <div>{pending || health.errorTransactions ? 'Unresolved rows contribute no emissions to this estimate.' :
          'Excluded transactions do not contribute to gross emissions.'}</div></div>
      {pending > 0 ? <button onClick={() => open('review', scope)}>{canReview ? 'Review transactions' : 'View review queue'} →</button> :
        <button onClick={() => open('batches', scope)}>View batches →</button>}
    </div>
    <div className={styles.details}>
      <section className="panel"><h2>Spend coverage</h2>
        {health.spendByCurrency.map(group => <Coverage key={group.currency} group={group}/>)}
        {health.spendByCurrency.length > 1 && <small>Each currency is reported separately without conversion.</small>}
      </section>
      <section className="panel"><h2>Transactions</h2>
        <dl>
          <div><dt>Calculated</dt><dd>{health.calculatedTransactions}</dd></div>
          <div><dt>Needs review</dt><dd>{pending}</dd></div>
          <div><dt>Excluded</dt><dd>{health.excludedTransactions}</dd></div>
          {health.errorTransactions > 0 && <div><dt>Errors</dt><dd>{health.errorTransactions}</dd></div>}
          <div><dt>Total</dt><dd>{health.totalTransactions}</dd></div>
        </dl>
        <button onClick={() => open('transactions', scope)}>Inspect transactions →</button>
      </section>
    </div>
  </>;
}

export default function Overview({ reports, hotspotsOnly, period, selectPeriod, open, canUpload, canReview }: Props) {
  const [result, setResult] = useState<{ period: string; data?: OverviewData; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const query = period ? '?reportingPeriod=' + encodeURIComponent(period) : '';
    api<OverviewData>('analytics/overview' + query, undefined, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ period, data });
    }).catch(err => {
      if (controller.signal.aborted) return;
      if (err instanceof ApiError && err.status === 401) window.location.reload();
      else setResult({ period, error: message(err) });
    });
    return () => controller.abort();
  }, [period, attempt]);
  const current = result?.period === period ? result : undefined;
  const data = current?.data;
  const periods = result?.data?.availablePeriods ?? [];
  const years = Array.from(new Set(periods.map(p => p.slice(0, 4))));
  const budget = data?.greenTreasury;
  return <div className={styles.overview}>
    <div className={styles.toolbar}>
      <span>Spend-based estimates</span>
      <button disabled={!data || (period === 'latest' && !data.reportingPeriod)} onClick={() => reports(data?.reportingPeriod ?? '')}>Export reports →</button>
      <label>Reporting period
        <select value={period} onChange={event => selectPeriod(event.target.value)}>
          <option value="latest">Latest{periods.length ? ' · ' + periods[0] : ''}</option>
          <option value="">All time</option>
          {years.map(year => <optgroup key={year} label={year}>
            {['Q1', 'Q2', 'Q3', 'Q4', ...months].map((name, i) => {
              const code = year + '-' + (i < 4 ? name : String(i - 3).padStart(2, '0'));
              return <option key={code} value={code}>{year} · {name}{periods.includes(code) ? '' : ' (empty)'}</option>;
            })}
          </optgroup>)}
        </select>
      </label>
    </div>
    {current?.error ? <div className="alert" role="alert">{current.error}
      <button onClick={() => { setResult(undefined); setAttempt(n => n + 1); }}>Retry</button></div> :
      !data ? <div className="pendingCards" role="status" aria-label="Loading overview"><i/><i/><i/></div> : <>
        {!hotspotsOnly && <RetirementWarning periods={data.excessPeriods}/>}
        {data.hasLedgerData ? <>
          {!hotspotsOnly && <Metrics data={data} open={open} canReview={canReview}/>}
          <Hotspots key={data.reportingPeriod ?? 'all'} period={data.reportingPeriod ?? ''}
            gross={data.emissions.grossEstimatedTonnesCo2e ?? 0} pending={data.ledgerHealth.needsReviewTransactions}/>
        </> :
          <section className="welcome">
            <span className="eyebrow">Scope 3 emissions</span>
            <h2>{periods.length ? 'No transactions in this period' : 'Start your emissions estimate'}</h2>
            <p>{periods.length ? 'Monthly and quarterly uploads are reported separately.' :
              canUpload ? (hostedDemo ? 'Upload a CSV or JSON ledger and review the settings before saving.' :
                'Choose the seven-invoice sample or upload an illustrative ledger. You can check the settings before saving.') :
                'Estimates will appear once your team uploads a ledger.'}</p>
            {periods.length ? <button className="prepare" onClick={() => selectPeriod('latest')}>Show latest period</button> :
              canUpload && <div className={styles.start}>
                {!hostedDemo && <button className="prepare" onClick={() => open('sample', '')}>Load sample ledger</button>}
                <button className="prepare" onClick={() => open('file', '')}>{hostedDemo ? 'Upload ledger' : 'Upload file'}</button>
              </div>}
          </section>}
        {!hotspotsOnly && <section className={'panel ' + styles.budget}><h2>Organization budget</h2>
          {budget ? <>
            <p>{budget.fiscalYear ?? 'Fiscal year unspecified'} · Independent of the ledger period</p>
            <dl>{Object.entries({ Allocated: budget.allocatedBudget, Spent: budget.spentBudget, Remaining: budget.remainingBudget })
              .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{money(value, budget.currency)}</dd></div>)}</dl>
          </> : <p>No treasury budget configured.</p>}
        </section>}
        <aside className={styles.method}><b>How to read these estimates</b>
          <p>tCO₂e means tonnes of carbon dioxide equivalent. Spend coverage is the percentage of eligible spend
            included in the estimate, measured separately for each currency.</p>
          <p>Cleaned spend × illustrative emission factors. {data.methodology.limitation} Simulated retirements leave gross emissions unchanged.</p>
          {data.methodology.approval && <p>Disclosure v{data.methodology.disclosureVersion} · {data.methodology.approval}</p>}
        </aside>
      </>}
  </div>;
}
