import { useState } from 'react';
import { api, ApiError, message } from '../lib/api';

export type RuleMatch = {
  outcome: string; ruleId?: string; ruleName?: string; priority?: number; score?: number;
  ruleVersion?: number; scope?: string; field?: string; patternType?: string; targetCategory?: string;
};
type Evidence = {
  classification?: RuleMatch;
  mappedCategory: string; calculationStatus: string; estimatedEmissionsTonnesCo2e: number;
  decisionReason?: string; reviewNote?: string; mappingSource: string;
  emissionFactorSnapshot?: { factorCode: string; version: string; valueKgCo2ePerUnit: number };
};
type Impact = {
  changes?: { transactionId: string; invoice: string; before: Evidence; after: Evidence }[];
  previewId: string; before: Evidence; after: Evidence; previousTonnes: number; status: string;
  summary: { estimatedEmissionsTonnesCo2e: number; needsReviewRows: number };
};
export type Decision = {
  _id: string; invoice: string; vendor: string; actorName?: string; action: string; createdAt: string;
  before: Evidence; after: Evidence; recalculationReason?: string;
};
const reasons = ['INVOICE_VERIFIED', 'FINANCE_CONFIRMED', 'INCORRECT_CLASSIFICATION',
  'VENDOR_SERVICE_VERIFIED', 'ACCOUNTING_CORRECTION', 'OTHER'];
const title = (s: string) => s[0] + s.slice(1).toLowerCase().replaceAll('_', ' ');

export function RuleBasis({ rule }: { rule: RuleMatch }) {
  return <>
    {rule.ruleName} · Priority {rule.priority}
    <small>{rule.scope ? title(rule.scope) : 'Scope not recorded'} · {rule.ruleVersion === undefined
      ? 'Revision not recorded' : 'Revision ' + rule.ruleVersion}</small>
    {rule.field && rule.patternType && <small>{title(rule.field)} · {title(rule.patternType)}</small>}
    {rule.targetCategory && <small>Rule target · {title(rule.targetCategory)}</small>}
    {rule.ruleId && <small>Rule ID · {rule.ruleId}</small>}
  </>;
}

function Outcome({ value }: { value: Evidence }) {
  const factor = value.emissionFactorSnapshot;
  return <span>{title(value.calculationStatus)} · {title(value.mappedCategory)} · {value.estimatedEmissionsTonnesCo2e} tCO₂e
    <small>{title(value.mappingSource)} · {value.mappingSource === 'NONE' ? 'No category assigned' : 'Classification source'}</small>
    {value.classification?.ruleName && <small>{value.classification.outcome === 'EXCLUDED' ? 'Exclusion' : 'Category'} rule · <RuleBasis rule={value.classification}/></small>}
    {factor && <small> {factor.factorCode} · {factor.version} · {factor.valueKgCo2ePerUnit} kg CO₂e per currency unit</small>}
  </span>;
}

export function HistoryEntry({ entry }: { entry: Decision }) {
  return <article className="batchCard">
    <b>{entry.invoice} · {entry.vendor}</b>
    <p>{title(entry.action)} · {entry.actorName ?? 'Reviewer restricted'} · {new Date(entry.createdAt).toLocaleString()}</p>
    {entry.recalculationReason && <p>{entry.recalculationReason}</p>}
    {entry.after.decisionReason && <p>{title(entry.after.decisionReason)} {entry.after.reviewNote && '· ' + entry.after.reviewNote}</p>}
    <p>Before · <Outcome value={entry.before}/></p>
    <p>After · <Outcome value={entry.after}/></p>
  </article>;
}

type Props = {
  selection?: { _id: string; updatedAt: string; rawAmount: number }[];
  row: { _id: string; updatedAt: string; rawAmount: number; calculationStatus: string; mappedCategory: string };
  categories: string[]; label: (value: string) => string;
  saved: (notice: string) => void; busy: boolean; setBusy: (value: boolean) => void;
};

export function ReviewActions({ row, selection, categories, label, saved, busy, setBusy }: Props) {
  const [action, choose] = useState('');
  const [reason, explain] = useState('');
  const [error, setError] = useState('');
  const [impact, setImpact] = useState<Impact>();
  const credit = selection ? selection.some(item => item.rawAmount <= 0) : row.rawAmount <= 0;
  const pending = row.calculationStatus === 'NEEDS_REVIEW';
  const required = reason === 'OTHER' || action === 'DEFER';
  return <form className="basis decision" onChange={() => { setImpact(undefined); setError(''); }}
    onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      const body: Record<string, string | string[]> = selection ? {
        txnIds: selection.map(item => item._id), versions: selection.map(item => item.updatedAt),
      } : { updatedAt: row.updatedAt };
      new FormData(event.currentTarget).forEach((value, key) => { body[key] = String(value).trim(); });
      if (required && !body.reviewNote) return setError('Enter an explanation.');
      if (impact) body.previewId = impact.previewId;
      setBusy(true);
      try {
        const path = selection ? 'ledger/transactions/bulk-review' : 'ledger/transactions/' + row._id + '/review';
        const { data } = await api<Impact>(impact ? path : path + '/preview', body, undefined, impact && !selection ? 'PATCH' : 'POST');
        if (!impact) setImpact(data);
        else saved((selection ? selection.length + ' decisions saved. Batch ' : 'Decision saved. Batch ') + label(data.status).toLowerCase() + ' · ' +
          data.summary.estimatedEmissionsTonnesCo2e + ' tCO₂e · ' + data.summary.needsReviewRows + ' pending');
      } catch (err) {
        setImpact(undefined);
        setError(selection && err instanceof ApiError && err.status === 409
          ? 'The data changed. Close this window, clear the selection and select the rows again.' : message(err));
      } finally { setBusy(false); }
    }}>
    <b>{selection ? 'Shared decision for ' + selection.length + ' transactions' : 'Review actions'}</b>
    {credit && <small>Zero or negative spend cannot be categorized. Remove those rows to categorize the others.</small>}
    <label>Decision<select name="action" required disabled={busy} value={action} onChange={e => choose(e.target.value)}>
      <option value="">Choose a decision</option>
      {!credit && <option value="CATEGORIZE">{pending ? 'Categorize' : 'Reclassify'}</option>}
      <option value="EXCLUDE">Exclude</option>
      {pending && !selection && <option value="DEFER">Defer</option>}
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
      {impact.changes ? <details><summary>Inspect {impact.changes.length} changes</summary>
        {impact.changes.map(change => <div key={change.transactionId}>
          <b>{change.invoice}</b>
          <p>Before · <Outcome value={change.before}/></p>
          <p>After · <Outcome value={change.after}/></p>
        </div>)}
      </details> : <>
        <p>Before · <Outcome value={impact.before}/></p>
        <p>After · <Outcome value={impact.after}/></p>
      </>}
      <p>Batch · {impact.previousTonnes} → {impact.summary.estimatedEmissionsTonnesCo2e} tCO₂e</p>
      <p>{label(impact.status)} · {impact.summary.needsReviewRows} pending</p>
    </div>}
    {error && <p role="alert">{error}</p>}
    <button disabled={busy}>{busy ? 'Working…' : impact ? (selection ? 'Confirm ' + selection.length + ' decisions' : 'Confirm decision') : 'Preview impact'}</button>
  </form>;
}
