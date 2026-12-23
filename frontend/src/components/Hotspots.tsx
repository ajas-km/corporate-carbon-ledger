import { formatTonnes } from './emissions';
import { useEffect, useRef, useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, message } from '../lib/api';
import { SourceRows } from './Ledger';
import styles from './Hotspots.module.css';

type Group = 'categories' | 'vendors';
type Contribution = {
  category?: string; vendorKey?: string; vendorName?: string;
  totalTonnesCo2e: number; totalKgCo2e: number; transactionCount: number;
  shareOfTotalPercent: number; cumulativePercent: number;
  spendByCurrency: { currency: string; totalSpendAmount: number }[];
};
export const names: Record<string, string> = {
  FREIGHT_LOGISTICS: 'Freight & logistics', RAW_MATERIALS_METALS: 'Raw materials & metals',
  PACKAGING: 'Packaging', CLOUD_IT_SERVICES: 'Cloud & IT services', OFFICE_FACILITIES: 'Office & facilities',
  BUSINESS_TRAVEL: 'Business travel', PROFESSIONAL_SERVICES: 'Professional services',
};
type Source = Pick<Contribution, 'vendorName' | 'vendorKey' | 'category' | 'totalKgCo2e' | 'shareOfTotalPercent'>;
const nameOf = (row: Source) => row.vendorName ?? names[row.category!] ?? row.category!;
const format = (n: number) => formatTonnes(n, 6);
const pct = (n: number) => n.toFixed(2) + '%';

export function Drilldown({ row, period, close }: { row: Source; period: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={ref} className={styles.dialog} onCancel={close} aria-labelledby="contributor">
    <div className="record"><h2 id="contributor">{nameOf(row)}</h2><button onClick={close}>Close breakdown</button></div>
    <p>{period || 'All time'} · {format(row.totalKgCo2e)} kg CO₂e · {pct(row.shareOfTotalPercent)} of gross</p>
    <small>Only calculated transactions contribute. Open a row to inspect its factor and calculation.</small>
    <SourceRows period={period} category={row.category} vendorKey={row.vendorKey}/>
  </dialog>;
}

function Ranking({ group, rows, select }: {
  group: Group; rows: Contribution[]; select: (row: Contribution) => void;
}) {
  const categories = group === 'categories';
  const data = rows.map((row, i) => ({ ...row, name: nameOf(row), rank: i + 1 }));
  const chartRows = data.slice(0, 10);
  const tick = (value: string) => value.length > 16 ? value.slice(0, 15) + '…' : value;
  return <>
    <p>{categories ? 'Bars show estimated tCO₂e by rank. The line shows the cumulative share of gross emissions.' :
      'Bars show estimated tCO₂e for up to ten leading vendors. Names are grouped by normalized spelling and case.'}</p>
    <div className={styles.chart} aria-hidden="true">
      <ResponsiveContainer width="100%" height={categories ? 260 : 60 + chartRows.length * 42}>
        <ComposedChart data={chartRows} layout={categories ? 'horizontal' : 'vertical'} accessibilityLayer={false}
          margin={{ top: 12, right: 12, bottom: 4, left: 0 }}>
          <CartesianGrid stroke="#dce7df" strokeDasharray="3 4" vertical={!categories} horizontal={categories}/>
          {categories ? <>
            <XAxis dataKey="rank" type="category" tickFormatter={n => '#' + n}/>
            <YAxis width={48} tickFormatter={n => Intl.NumberFormat('en', { notation: 'compact' }).format(n)}/>
            <YAxis yAxisId="percent" orientation="right" domain={[0, 100]} tickFormatter={n => n + '%'} width={45}/>
          </> : <>
            <XAxis type="number" tickFormatter={n => Intl.NumberFormat('en', { notation: 'compact' }).format(n)}/>
            <YAxis dataKey="name" type="category" width={114} interval={0} tickFormatter={tick}/>
          </>}
          <Tooltip labelFormatter={(_, items) => items[0]?.payload?.name} />
          <Bar dataKey="totalTonnesCo2e" name="Estimate" unit=" tCO₂e" fill="#08715e" radius={4}
            maxBarSize={56} onClick={(_, index) => select(rows[index])} cursor="pointer" isAnimationActive={false}/>
          {categories && <Line dataKey="cumulativePercent" name="Cumulative" unit="%" yAxisId="percent"
            stroke="#b65b09" strokeWidth={3} dot={{ r: 4 }} isAnimationActive={false}/>}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
    <div className={styles.scroll} tabIndex={0} role="region" aria-label="Ranked contributors">
      <table>
        <caption>Choose a {categories ? 'category' : 'vendor'} to inspect its transactions.<span className={styles.hint}> Scroll across for more columns.</span></caption>
        <thead><tr><th scope="col">{categories ? 'Category' : 'Vendor'}</th><th scope="col">tCO₂e</th><th scope="col">Share</th>
          {categories && <th scope="col">Cumulative</th>}<th scope="col">Rows</th>
          <th scope="col">Calculated spend</th></tr></thead>
        <tbody>{data.map((row, i) => <tr key={row.vendorKey ?? row.category}>
          <th scope="row"><button onClick={() => select(rows[i])}>#{row.rank} · {row.name}</button></th>
          <td>{format(row.totalTonnesCo2e)}</td><td>{pct(row.shareOfTotalPercent)}</td>
          {categories && <td>{pct(row.cumulativePercent)}</td>}
          <td>{row.transactionCount}</td>
          <td>{row.spendByCurrency.map(g => <div key={g.currency}>{g.currency} {g.totalSpendAmount.toLocaleString(
            g.currency === 'INR' ? 'en-IN' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>)}</td>

        </tr>)}</tbody>
      </table>
    </div>
  </>;
}

export default function Hotspots({ period, gross, pending }: { period: string; gross: number; pending: number }) {
  const [group, setGroup] = useState<Group>('categories');
  const [limit, setLimit] = useState('10');
  const [selected, select] = useState<Contribution>();
  const [attempt, retry] = useState(0);
  const params = new URLSearchParams();
  if (period) params.set('reportingPeriod', period);
  if (group === 'vendors') params.set('limit', limit);
  const path = 'analytics/hotspots/' + group + '?' + params;
  const [result, setResult] = useState<{ path: string; rows?: Contribution[]; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    api<Contribution[]>(path, undefined, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ path, rows: data });
    }).catch(err => {
      if (!controller.signal.aborted) setResult({ path, error: message(err) });
    });
    return () => controller.abort();
  }, [path, attempt]);
  const current = result?.path === path ? result : undefined;
  return <section className={'panel ' + styles.panel}>
    <div className={styles.head}>
      <h2>Largest contributors</h2>
      <div className={styles.switcher} role="group" aria-label="Group emissions by">
        <button aria-pressed={group === 'categories'} onClick={() => setGroup('categories')}>Categories</button>
        <button aria-pressed={group === 'vendors'} onClick={() => setGroup('vendors')}>Vendors</button>
      </div>
    </div>
    <p>{period || 'All time'} · {format(gross)} tCO₂e gross · {pending} pending</p>
    {group === 'vendors' && <label className={styles.limit}>Show vendors
      <select value={limit} onChange={e => setLimit(e.target.value)}>
        {[10, 25, 50, 100].map(n => <option key={n} value={n}>Top {n}</option>)}
      </select>
    </label>}
    {current?.error ? <div role="alert">{current.error}
      <button onClick={() => { setResult(undefined); retry(n => n + 1); }}>Retry</button></div> :
      !current?.rows ? <p role="status">Loading contributors…</p> :
        !current.rows.length ? <p>No calculated transactions in this period.</p> :
          <Ranking group={group} rows={current.rows} select={select}/>}
    <small>Shares use all calculated emissions in scope, even when the list is limited. Spend-based estimates reflect prices and activity. They do not establish supplier efficiency.</small>
    {selected && <Drilldown row={selected} period={period} close={() => select(undefined)}/>}
  </section>;
}
