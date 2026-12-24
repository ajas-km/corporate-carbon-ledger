import { useEffect, useRef, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import type { Receipt } from './RetirementHistory';
import type { Project } from './ProjectCatalog';
import { formatTonnes } from './emissions';
import styles from './QuoteDialog.module.css';

type Props = {
  project: Project; periods: string[]; initialPeriod: string | null;
  organization: string; canRetire: boolean; dismiss: (refreshNeeded: boolean) => void; recorded: (receipt: Receipt) => void;
};
type Quote = {
  previewId: string;
  projectSnapshot: Pick<Project, 'projectCode' | 'name' | 'registry' | 'projectType' | 'country' | 'region' | 'vintageYear'>;
  reportingPeriod: string; tonnesToRetire: number; currency: string; totalCost: number; pricePerTonne: number;
  budgetRemaining: number; budgetRemainingAfter: number | null;
  availableTonnes: number; availableTonnesAfter: number | null;
  remainingUnoffsetTonnes: number; remainingUnoffsetTonnesAfter: number | null;
  eligible: boolean; isAffordable: boolean; hasInventory: boolean; withinFootprint: boolean;
};

function Projection({ quote: q }: { quote: Quote }) {
  const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: q.currency, currencyDisplay: 'code' });
  const tonnes = (value: number) => formatTonnes(value, 9) + ' tCO₂e';
  return <>
    <div className={styles.total}>
      <span>{tonnes(q.tonnesToRetire)} × {money.format(q.pricePerTonne)} per tonne · {q.reportingPeriod}</span>
      <strong>Simulated cost {money.format(q.totalCost)}</strong>
    </div>
    <table>
      <thead><tr><th>Balance</th><th>Current</th><th>Projected</th></tr></thead>
      <tbody>
        <tr><th scope="row">Budget</th><td>{money.format(q.budgetRemaining)}</td>
          <td>{q.budgetRemainingAfter === null ? 'Insufficient' : money.format(q.budgetRemainingAfter)}</td></tr>
        <tr><th scope="row">Inventory</th><td>{tonnes(q.availableTonnes)}</td>
          <td>{q.availableTonnesAfter === null ? 'Insufficient' : tonnes(q.availableTonnesAfter)}</td></tr>
        <tr><th scope="row">Footprint</th><td>{tonnes(q.remainingUnoffsetTonnes)}</td>
          <td>{q.remainingUnoffsetTonnesAfter === null ? 'Exceeded' : tonnes(q.remainingUnoffsetTonnesAfter)}</td></tr>
      </tbody>
    </table>
    {!q.eligible && <div className="alert" role="alert">
      {!q.isAffordable && <p>Cost exceeds the available budget.</p>}
      {!q.hasInventory && <p>Quantity exceeds project inventory.</p>}
      {!q.withinFootprint && <p>Quantity exceeds the remaining footprint for this period.</p>}
    </div>}
  </>;
}

export default function QuoteDialog({ project, periods, initialPeriod, organization, canRetire, dismiss, recorded }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [period, setPeriod] = useState(initialPeriod && periods.includes(initialPeriod) ? initialPeriod : periods[0] ?? '');
  const [amount, setAmount] = useState('');
  const [quote, setQuote] = useState<Quote>();
  const details = quote?.projectSnapshot ?? project;
  const changed = quote && (details.name !== project.name || details.projectCode !== project.projectCode ||
    details.registry !== project.registry || details.projectType !== project.projectType ||
    details.country !== project.country || details.region !== project.region || details.vintageYear !== project.vintageYear ||
    quote.pricePerTonne !== project.pricePerTonne || quote.currency !== project.currency ||
    quote.availableTonnes !== project.availableTonnes);
  const [review, setReview] = useState(false);
  const [beneficiary, setBeneficiary] = useState(organization);
  const invalidBeneficiary = beneficiary.trim().length === 1 || beneficiary.trim().length > 160;
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  // Keep the parent snapshot marked stale even if the user recalculates before closing.
  const rejected = useRef(false);
  const [retryId, setRetryId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);
  function changeView(next: boolean) {
    setReview(next);
    heading.current?.focus();
    dialog.current?.scrollTo(0, 0);
  }
  async function confirmRetirement() {
    if (!review || !canRetire || !quote?.eligible || invalidBeneficiary || busy || sending.current) return;
    sending.current = true;
    const requestId = retryId || crypto.randomUUID();
    setBusy(true);
    setError('');
    try {
      const { data } = await api<Receipt>('treasury/retirements', {
        projectId: project.projectId, reportingPeriod: quote.reportingPeriod,
        tonnesToRetire: quote.tonnesToRetire, previewId: quote.previewId, requestId, confirmed: true,
        beneficiaryName: beneficiary.trim() || organization, retirementReason: reason.trim(),
      });
      recorded(data);
    } catch (err) {
      if (err instanceof ApiError && [401, 403].includes(err.status)) {
        window.location.reload();
      } else if (err instanceof ApiError && err.status < 500) {
        rejected.current = true;
        setRetryId('');
        setQuote(undefined);
        changeView(false);
        setError(message(err) + ' Calculate a fresh quote before confirming.');
      } else {
        setRetryId(requestId);
        setError('The result is unknown. Retry this same confirmation or close and check retirement history before starting another.');
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  async function preview(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const text = amount.trim();
    const tonnesToRetire = Number(text);
    if (!/^\d{1,14}(\.\d{1,2})?$/.test(text) || tonnesToRetire < 0.01 || tonnesToRetire > 1_000_000) {
      return setError('Enter at least 0.01 tonnes and at most 1,000,000, with up to two decimals and no commas.');
    }
    setBusy(true);
    setError('');
    setQuote(undefined);
    try {
      const result = await api<Quote>('treasury/quotes', { projectId: project.projectId, reportingPeriod: period, tonnesToRetire });
      setQuote(result.data);
    } catch (err) {
      if (err instanceof ApiError && [401, 403].includes(err.status)) window.location.reload();
      else setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return <dialog ref={dialog} aria-labelledby="quote-heading" className={styles.modal}
    onCancel={event => { if (sending.current) event.preventDefault(); }}
    onClose={event => { if (!event.currentTarget.open) dismiss(rejected.current || Boolean(retryId)); }}>
    <h2 ref={heading} id="quote-heading" tabIndex={-1}>{review ? 'Confirm simulated retirement' : 'Preview quote'}</h2>
    <p>{details.name} · {details.projectCode}</p>
    {quote && <p>{details.registry} · {details.projectType.replaceAll('_', ' ')} ·
      {' '}{[details.region, details.country].filter(Boolean).join(', ')} · Vintage {details.vintageYear}</p>}
    {changed && <p role="status" className="alert">Project details changed since the catalog loaded. Review the updated quote before confirming.</p>}
    <p className={styles.notice}>Simulation only. No funds or credits are reserved. No real purchase or registry retirement takes place.</p>
    {!review && <form onSubmit={preview}>
      <div className={styles.fields}>
        <label>Reporting period<select required value={period} disabled={busy}
          onChange={e => { setPeriod(e.target.value); setQuote(undefined); setError(''); }}>
          <option value="">Choose a period</option>
          {periods.map(p => <option key={p}>{p}</option>)}
        </select></label>
        <label>Quantity (tCO₂e)<input required inputMode="decimal" placeholder="e.g. 50" value={amount}
          disabled={busy} onChange={e => { setAmount(e.target.value); setQuote(undefined); setError(''); }}/></label>
      </div>
      <button className="prepare" disabled={busy}>{busy ? 'Calculating…' : 'Calculate quote'}</button>
    </form>}
    {error && <p className="alert" role="alert">{error}</p>}
    <div aria-live="polite">{quote && <Projection quote={quote}/>}</div>
    {quote?.eligible && !canRetire && <p>Your role allows quote previews only.</p>}
    {review && <div className={styles.fields}>
      <label>Beneficiary<input disabled={busy || !!retryId} value={beneficiary} maxLength={160} placeholder={organization}
        aria-invalid={invalidBeneficiary} aria-describedby={invalidBeneficiary ? 'beneficiary-error' : undefined}
        onChange={e => setBeneficiary(e.target.value)}/>
        {invalidBeneficiary && <span id="beneficiary-error" role="alert">Use 2–160 characters or leave blank for the organization.</span>}
      </label>
      <label>Reason (optional)<input disabled={busy || !!retryId} value={reason} maxLength={300} onChange={e => setReason(e.target.value)}/></label>
    </div>}
    {review && <p>Confirmation permanently records this simulation and deducts the displayed cost and quantity from the simulated budget and shared inventory.</p>}
    <div className={styles.actions}>
      <button disabled={busy && review} onClick={() => { if (!sending.current) dialog.current?.close(); }}>
        {retryId ? 'Close and check history' : 'Cancel'}</button>
      {review && !retryId && <button disabled={busy} onClick={() => changeView(false)}>Back to quote</button>}
      {canRetire && quote?.eligible && (review ? <button className="prepare" disabled={busy || invalidBeneficiary} onClick={confirmRetirement}>
        {busy ? 'Recording…' : retryId ? 'Retry same confirmation' : 'Confirm simulated retirement'}</button> :
        <button className="prepare" onClick={() => changeView(true)}>Review simulation</button>)}
    </div>
  </dialog>;
}
