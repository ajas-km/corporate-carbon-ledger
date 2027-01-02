import { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip } from 'recharts';
import { api, message } from '../lib/api';
import { navigate } from '../lib/workspaceNavigation';
import { Drilldown, names } from './Hotspots';
import styles from './Hotspots.module.css';

type Value = number | null;
type Summary = {
  period: string; kg: Value; total: number; calculated: number; pending: number; excluded: number; errors: number;
  spend: { currency: string; eligibleSpendAmount: number; coveragePercent: Value }[];
};
type Delta = { difference: Value; percent: Value };
type Item = Delta & { key: string; unresolvedBefore: number; unresolvedAfter: number; name?: string; before: Value; after: Value };
type Result = {
  baseline: Summary; comparison: Summary; enabled: boolean; warnings: string[]; status: string;
  gross: Delta; categories: Item[]; vendors: Item[];
};
const fmt = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 9 });
const signed = (n: number) => (n > 0 ? '+' : '') + fmt(n);
const tonnes = (kg: Value) => kg === null ? '—' : fmt(kg / 1000);
const delta = ({ difference, percent }: Delta) => difference === null ? '—' :
  signed(difference / 1000) + (percent === null ? ' (N/A)' : ' (' + (percent > 0 ? '+' : '') + percent.toFixed(2) + '%)');
const quarter = (p: string) => p.includes('Q');
const indexOfPeriod = (p: string) => Number(p.slice(0, 4)) * (quarter(p) ? 4 : 12) + Number(p.split(/-Q?/)[1]);

function Load<T>({ path, children }: { path: string; children: (value: T) => React.ReactNode }) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api<T>(path, undefined, controller.signal).then(r => {
      if (!controller.signal.aborted) setData(r.data);
    }).catch(e => { if (!controller.signal.aborted) setError(message(e)); });
    return () => controller.abort();
  }, [path, attempt]);
  if (error) return <div role="alert">{error} <button onClick={() => { setError(''); retry(n => n + 1); }}>Retry</button></div>;
  return data ? children(data) : <p role="status">Loading periods…</p>;
}

function SummaryTable({ result }: { result: Result }) {
  const { baseline: a, comparison: b, enabled, gross } = result;
  const currencies = new Set([...a.spend, ...b.spend].map(g => g.currency));
  function metric(label: string, x?: Value, y?: Value, kind: 'count' | 'coverage' | 'spend' = 'count') {
    const suffix = kind === 'coverage' ? '%' : '';
    const display = (v?: Value) => v == null ? '—' : fmt(v) + suffix;
    const spend = kind === 'spend';
    const percentage = spend && enabled && x != null && y != null ?
      (x === 0 ? ' (N/A)' : ' (' + (y > x ? '+' : '') + ((y - x) / x * 100).toFixed(2) + '%)') : '';
    return <tr key={label}><th scope="row">{label}</th><td>{display(x)}</td><td>{display(y)}</td>
      <td>{enabled && x != null && y != null ? signed(y - x) + (suffix ? ' pp' : percentage) : '—'}</td></tr>;
  }
  return <div className={styles.scroll} tabIndex={0} role="region" aria-label="Period totals">
    <table><caption>Change from baseline · pp = percentage points<span className={styles.hint}> · Scroll across</span></caption>
      <thead><tr><th>Metric</th><th>{a.period}</th><th>{b.period}</th><th>Change</th></tr></thead>
      <tbody>
        <tr><th scope="row">Gross tCO₂e</th><td>{tonnes(a.kg)}</td><td>{tonnes(b.kg)}</td><td>{delta(gross)}</td></tr>
        {[...currencies].flatMap(c => {
          const x = a.spend.find(s => s.currency === c), y = b.spend.find(s => s.currency === c);
          return [metric(c + ' eligible spend', x?.eligibleSpendAmount, y?.eligibleSpendAmount, 'spend'),
            metric(c + ' coverage', x?.coveragePercent, y?.coveragePercent, 'coverage')];
        })}
        {metric('Transactions', a.total, b.total)}
        {metric('Calculated', a.calculated, b.calculated)}
        {metric('Pending review', a.pending, b.pending)}
        {metric('Excluded', a.excluded, b.excluded)}
        {metric('Errors', a.errors, b.errors)}
      </tbody>
    </table>
  </div>;
}

function Contributors({ result, vendors }: { result: Result; vendors: boolean }) {
  const { baseline: a, comparison: b, enabled } = result;
  const [source, setSource] = useState<{ item: Item; period: Summary; kg: number }>();
  const [limit, setLimit] = useState(25);
  const rows = vendors ? result.vendors : result.categories;
  const label = (i: Item) => vendors ? i.name ?? i.key : names[i.key] ?? i.key;
  const complete = vendors || !(a.pending || b.pending || a.errors || b.errors);
  const up = complete && rows.find(i => (i.difference ?? 0) > 0);
  const down = complete && rows.find(i => (i.difference ?? 0) < 0);
  function cell(item: Item, period: Summary, kg: Value) {
    return kg === null ? '—' : <button aria-label={label(item) + ' ' + period.period + ' invoices'}
      onClick={() => setSource({ item, period, kg })}>{tonnes(kg)}</button>;
  }
  if (!rows.length) return <p>No calculated contributors.</p>;
  return <>
    {up && <p>Largest increase · {label(up)} · {signed(up.difference! / 1000)} tCO₂e</p>}
    {down && <p>Largest decrease · {label(down)} · {signed(down.difference! / 1000)} tCO₂e</p>}
    <div className={styles.scroll} tabIndex={0} role="region" aria-label="Contributor changes">
      <table><caption>Select a value to inspect invoices. Values in tCO₂e.<span className={styles.hint}> Scroll across.</span></caption>
        <thead><tr><th>{vendors ? 'Vendor' : 'Category'}</th><th>{a.period}</th><th>{b.period}</th><th>Change</th></tr></thead>
        <tbody>{rows.slice(0, limit).map(i => <tr key={i.key}>
          <th scope="row">{label(i)}{i.unresolvedBefore || i.unresolvedAfter ?
            <div><small>Incomplete · unresolved invoices in {a.period}: {i.unresolvedBefore}, {b.period}: {i.unresolvedAfter}. Calculated amounts only.</small></div>
            : enabled && (i.before === null || i.after === null) &&
            <div><small>{i.before === null ? 'New in comparison' : 'Absent in comparison'}</small></div>}</th>
          <td>{cell(i, a, i.before)}</td><td>{cell(i, b, i.after)}</td><td>{delta(i)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {limit < rows.length && <button onClick={() => setLimit(limit + 25)}>Show more contributors</button>}
    {source && <Drilldown close={() => setSource(undefined)} period={source.period.period} row={{
      ...(vendors ? { vendorKey: source.item.key, vendorName: label(source.item) } : { category: source.item.key }),
      totalKgCo2e: source.kg, shareOfTotalPercent: source.period.kg ? 100 * source.kg / source.period.kg : 0,
    }}/>}
  </>;
}

function Results({ result }: { result: Result }) {
  const [vendors, setVendors] = useState(false);
  const { baseline: a, comparison: b, enabled } = result;
  return <>
    <section className={'panel ' + styles.panel}>
      <div className={styles.notice} data-level={enabled ? result.warnings.length ? 'warn' : 'ok' : 'stop'} role="status">
        <strong>{result.status}</strong>
        {result.warnings.length > 0 && <ul>{result.warnings.map(w => <li key={w}>{w}</li>)}</ul>}
      </div>
      <h2>Gross estimated emissions</h2>
      <p>Spend-based estimates · Illustrative factors. Prices and incomplete coverage can affect changes.</p>
      {enabled && <div aria-hidden="true" className={styles.chart}>
        <ResponsiveContainer width="100%" height={150}>
          <BarChart layout="vertical" data={[a,b].map(p => ({ period: p.period, tonnes: p.kg! / 1000 }))} accessibilityLayer={false}>
            <XAxis type="number" tickFormatter={n => Intl.NumberFormat('en', { notation: 'compact' }).format(n)}/>
            <YAxis type="category" dataKey="period" width={70}/>
            <Tooltip/><Bar dataKey="tonnes" name="Gross" unit=" tCO₂e" fill="#08715e" radius={5} maxBarSize={32} isAnimationActive={false}/>
          </BarChart>
        </ResponsiveContainer>
      </div>}
      <SummaryTable result={result}/>
      <small>— means unavailable or absent. Percentage change is N/A for a zero baseline. Eligible spend omits excluded transactions.</small>
    </section>
    <section className={'panel ' + styles.panel}>
      <div className={styles.head}><h2>Contributors</h2><div className={styles.switcher}>
        <button aria-pressed={!vendors} onClick={() => setVendors(false)}>Categories</button>
        <button aria-pressed={vendors} onClick={() => setVendors(true)}>Vendors</button>
      </div></div>
      <p>Only calculated rows contribute. {enabled && 'Changes treat absent contributors as zero. Vendors with unresolved invoices have no change or ranking.'}</p>
      <Contributors key={String(vendors)} result={result} vendors={vendors}/>
    </section>
  </>;
}

type Selection = { period: string; baseline: string };

function SelectPeriods({ periods, period, baseline: base }: Selection & { periods: string[] }) {
  const target = periods.includes(period) ? period : periods[0];
  if (!target) return <p className="panel">No reporting periods yet. Two populated months or quarters are needed.</p>;
  const options = periods.filter(p => p !== target && quarter(p) === quarter(target));
  const baseline = options.includes(base) ? base : options.find(p => p < target) || options[0];
  const gap = baseline ? indexOfPeriod(target) - indexOfPeriod(baseline) : 0;
  const path = 'analytics/comparison?' + new URLSearchParams({ baseline, comparison: target });
  return <div className={styles.compare}>
    <section className={'panel ' + styles.panel}>
      <div className={styles.head}>
        <label>Baseline period<select disabled={!baseline} value={baseline ?? ''} onChange={e => navigate('Compare periods', '', target, e.target.value)}>
          {!baseline && <option value="">None available</option>}
          {options.map(p => <option key={p}>{p}</option>)}</select></label>
        <button disabled={!baseline} onClick={() => navigate('Compare periods', '', baseline, target)}>⇄ Swap</button>
        <label>Comparison period<select value={target} onChange={e => navigate('Compare periods', '', e.target.value)}>
          {periods.map(p => <option key={p}>{p}</option>)}</select></label>
      </div>
      {!baseline ? <p>Choose a comparison period with another populated {quarter(target) ? 'quarter' : 'month'}. Only like periods can be compared.</p> :
        <p>{baseline} → {target} · {Math.abs(gap)} {quarter(target) ? 'quarter' : 'month'}{Math.abs(gap) === 1 ? '' : 's'} apart
          {gap < 0 && ' · Comparison is earlier than baseline.'}</p>}
    </section>
    {baseline && <Load<Result> key={path} path={path}>{result => <Results result={result}/>}</Load>}
  </div>;
}

export default function Comparison(selection: Selection) {
  return <Load<{ availablePeriods: string[] }> path="analytics/overview?reportingPeriod=latest">
    {data => <SelectPeriods periods={data.availablePeriods} {...selection}/>}
  </Load>;
}
