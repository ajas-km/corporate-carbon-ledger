import { useState } from 'react';
import { api, message } from '../lib/api';

type Evidence = {
  mappedCategory: string; calculationStatus: string; estimatedEmissionsTonnesCo2e: number;
  decisionReason: string; reviewNote: string;
  emissionFactorSnapshot?: { factorCode: string; version: string; valueKgCo2ePerUnit: number };
};
type Impact = {
  previewId: string; before: Evidence; after: Evidence; previousTonnes: number; status: string;
  summary: { estimatedEmissionsTonnesCo2e: number; needsReviewRows: number };
};
export type Decision = {
  _id: string; invoice: string; vendor: string; actorName: string; action: string; createdAt: string;
  before: Evidence; after: Evidence;
};
const reasons = ['INVOICE_VERIFIED', 'FINANCE_CONFIRMED', 'INCORRECT_CLASSIFICATION',
  'VENDOR_SERVICE_VERIFIED', 'ACCOUNTING_CORRECTION', 'OTHER'];
const title = (s: string) => s[0] + s.slice(1).toLowerCase().replaceAll('_', ' ');

function Outcome({ value }: { value: Evidence }) {
  const factor = value.emissionFactorSnapshot;
  return <span>{title(value.calculationStatus)} · {title(value.mappedCategory)} · {value.estimatedEmissionsTonnesCo2e} tCO₂e
    {factor && <small> {factor.factorCode} · {factor.version} · {factor.valueKgCo2ePerUnit} kg CO₂e per currency unit</small>}
  </span>;
}

export function HistoryEntry({ entry }: { entry: Decision }) {
  return <article className="batchCard">
    <b>{entry.invoice} · {entry.vendor}</b>
    <p>{title(entry.action)} · {entry.actorName} · {new Date(entry.createdAt).toLocaleString()}</p>
    <p>{title(entry.after.decisionReason)} {entry.after.reviewNote && '· ' + entry.after.reviewNote}</p>
    <p>Before · <Outcome value={entry.before}/></p>
    <p>After · <Outcome value={entry.after}/></p>
  </article>;
}

type Props = {
  row: { _id: string; updatedAt: string; rawAmount: number; calculationStatus: string; mappedCategory: string };
  categories: string[]; label: (value: string) => string;
  saved: (notice: string) => void; busy: boolean; setBusy: (value: boolean) => void;
};

export function ReviewActions({ row, categories, label, saved, busy, setBusy }: Props) {
  const [action, choose] = useState('');
  const [reason, explain] = useState('');
  const [error, setError] = useState('');
  const [impact, setImpact] = useState<Impact>();
  const pending = row.calculationStatus === 'NEEDS_REVIEW';
  const required = reason === 'OTHER' || action === 'DEFER';
  return <form className="basis decision" onChange={() => { setImpact(undefined); setError(''); }}
    onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      const body: Record<string, string> = { updatedAt: row.updatedAt };
      new FormData(event.currentTarget).forEach((value, key) => { body[key] = String(value).trim(); });
      if (required && !body.reviewNote) return setError('Enter an explanation.');
      if (impact) body.previewId = impact.previewId;
      setBusy(true);
      try {
        const path = 'ledger/transactions/' + row._id + '/review';
        const { data } = await api<Impact>(impact ? path : path + '/preview', body, undefined, impact ? 'PATCH' : 'POST');
        if (!impact) setImpact(data);
        else saved('Decision saved. Batch ' + label(data.status).toLowerCase() + ' · ' +
          data.summary.estimatedEmissionsTonnesCo2e + ' tCO₂e · ' + data.summary.needsReviewRows + ' pending');
      } catch (err) {
        setImpact(undefined);
        setError(message(err));
      } finally { setBusy(false); }
    }}>
    <b>Review actions</b>
    {row.rawAmount <= 0 && <small>Zero or negative spend can only be resolved by exclusion.</small>}
    <label>Decision<select name="action" required disabled={busy} value={action} onChange={e => choose(e.target.value)}>
      <option value="">Choose a decision</option>
      {row.rawAmount > 0 && <option value="CATEGORIZE">{pending ? 'Categorize' : 'Reclassify'}</option>}
      <option value="EXCLUDE">Exclude</option>
      {pending && <option value="DEFER">Defer</option>}
    </select></label>
    {action === 'CATEGORIZE' && <label>New category<select name="mappedCategory" required disabled={busy}>
      <option value="">Choose a category</option>
      {categories.filter(c => c !== 'UNMAPPED').map(c => <option key={c} value={c}>{label(c)}</option>)}
    </select></label>}
    {action === 'EXCLUDE' && <small>Excluded rows cannot be reopened in this version.</small>}
    {action === 'DEFER' && <small>This keeps the invoice pending with its original queue age.</small>}
    <label>Decision reason<select name="decisionReason" required disabled={busy} value={reason} onChange={e => explain(e.target.value)}>
      <option value="">Choose a reason</option>
      {reasons.map(r => <option key={r} value={r}>{title(r)}</option>)}
    </select></label>
    <label>Explanation {required ? '(required)' : '(optional)'}<input name="reviewNote" disabled={busy} required={required} maxLength={400}/></label>
    {impact && <div role="status">
      <b>Review impact</b>
      <p>Before · <Outcome value={impact.before}/></p>
      <p>After · <Outcome value={impact.after}/></p>
      <p>Batch · {impact.previousTonnes} → {impact.summary.estimatedEmissionsTonnesCo2e} tCO₂e</p>
      <p>{label(impact.status)} · {impact.summary.needsReviewRows} pending</p>
    </div>}
    {error && <p role="alert">{error}</p>}
    <button disabled={busy}>{busy ? 'Working…' : impact ? 'Confirm decision' : 'Preview impact'}</button>
  </form>;
}
