import { useEffect, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import styles from './Factors.module.css';

const areas: Record<string, string> = {
  users: 'User accounts', organizations: 'Organizations and budgets', ledger_batches: 'Ledger batches',
  ledger_transactions: 'Transactions', reports: 'Reports', emission_factors: 'Emission factors',
  category_mapping_rules: 'Mapping rules', offset_projects: 'Offset projects', offset_retirements: 'Simulated retirements',
};
const groups: Record<string, string[]> = {
  'Governed configuration': ['FACTOR_CREATED', 'FACTOR_UPDATED', 'PROJECT_CREATED', 'PROJECT_UPDATED',
    'RULE_CREATED', 'RULE_UPDATED', 'REPORTING_SETTINGS_UPDATED', 'PLATFORM_SETTINGS_UPDATED', 'BUDGET_UPDATED',
    'USER_ACCESS_UPDATED', 'USER_PROVISIONED', 'TEMPORARY_PASSWORD_REISSUED', 'ORGANIZATION_SUSPENDED', 'ORGANIZATION_REACTIVATED'],
  'Manual decision': ['TRANSACTION_RECLASSIFIED', 'TRANSACTION_EXCLUDED', 'TRANSACTION_DEFERRED',
    'BULK_CATEGORIZE', 'BULK_EXCLUDE', 'OFFSET_RETIRED'],
  'Product processing': ['BATCH_UPLOADED', 'BATCH_RECALCULATED', 'SEED_CREATED', 'REPORT_GENERATED', 'AUDIT_REPORT_GENERATED'],
  'Account activity': ['ORGANIZATION_CREATED', 'USER_REGISTERED', 'LOGIN', 'LOGOUT', 'PASSWORD_CHANGED'],
};
function label(value?: string) {
  return value ? value[0] + value.slice(1).toLowerCase().replaceAll('_', ' ') : 'Not recorded';
}
export function provenance(action: string) {
  return Object.keys(groups).find(key => groups[key].includes(action)) ?? 'Unclassified event';
}

export function AuditTime({ date }: { date: string }) {
  return <time dateTime={date}>{new Date(date).toISOString().slice(0, 19).replace('T', ' ')} UTC</time>;
}

function DecisionNote({ path }: { path: string }) {
  const [visible, setVisible] = useState(false);
  const [note, setNote] = useState<string>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    api<{ reviewNote: string | null }>(path, undefined, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setNote(data.reviewNote ?? 'No explanation recorded.');
    }).catch(err => {
      if (controller.signal.aborted) return;
      if (err instanceof ApiError && [401, 403].includes(err.status)) window.location.reload();
      else setError(message(err));
    });
    return () => controller.abort();
  }, [visible, path]);
  return <>
    <div className={styles.actions}>
      <button aria-expanded={visible} onClick={() => { setError(''); setNote(undefined); setVisible(!visible); }}>
        {visible ? 'Hide explanation' : 'View private explanation'}
      </button>
    </div>
    {visible && (error ? <small role="alert">{error}</small> :
      <small role="status" style={{ whiteSpace: 'pre-wrap' }}>{note ?? 'Loading explanation…'}</small>)}
  </>;
}

export function AuditFilters({ scope, apply }: { scope: string; apply: (query: string) => void }) {
  const [error, setError] = useState('');
  const [summary, setSummary] = useState('All events');
  return <div className={styles.registry}>
    <h3>Investigate audit events</h3>
    <p>Scope · {scope}</p>
    <form onReset={() => { setError(''); setSummary('All events'); apply(''); }} onSubmit={event => {
      event.preventDefault();
      const query = new URLSearchParams();
      for (const [key, value] of new FormData(event.currentTarget)) {
        if (String(value).trim()) query.set(key, String(value).trim());
      }
      const from = query.get('from'), to = query.get('to');
      if (from && to && from > to) return setError('Start date must not follow end date.');
      setError('');
      setSummary([from && 'From ' + from + ' UTC', to && 'Through ' + to + ' UTC', query.get('actorId'),
        query.has('actionType') && label(query.get('actionType')!), areas[query.get('targetCollection') ?? '']]
        .filter(Boolean).join(' · ') || 'All events');
      apply(query.toString());
    }}>
      <div className={styles.grid}>
        <label>From (UTC)<input name="from" type="date"/></label>
        <label>Through (UTC)<input name="to" type="date"/></label>
        <label>Actor ID<input name="actorId" pattern="[a-fA-F0-9]{24}" title="Enter the 24-character actor ID"/></label>
        <label>Action type<select name="actionType"><option value="">All actions</option>
          {Object.entries(groups).map(([name, actions]) => <optgroup key={name} label={name}>
            {actions.map(action => <option key={action} value={action}>{label(action)}</option>)}
          </optgroup>)}</select></label>
        <label>Affected area<select name="targetCollection"><option value="">All areas</option>
          {Object.entries(areas).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
      </div>
      {error && <div role="alert">{error}</div>}
      <div className={styles.actions}>
        <button type="reset">Clear filters</button><button className="primary">Apply filters</button>
      </div>
    </form>
    <small>Applied · {summary}</small>
  </div>;
}

type Decision = { transactionId?: string; mappedCategory?: string; calculationStatus?: string; decisionReason?: string };
type Batch = { batchCode?: string; reportingPeriod?: string; totalRows?: number; needsReviewRows?: number;
  changedRows?: number; forceReclassify?: boolean; reason?: string; status?: string };
export type AuditEvidence = {
  actorId: string; targetId: string; targetCollection: string; actionType: string; _id: string;
  batch?: { before: Batch | null; after: Batch };
  decisions?: { before: Decision; after: Decision }[];
};
export function AuditEvidenceView({ event, role, tenant }: { event: AuditEvidence; role: string; tenant: string }) {
  const [expanded, setExpanded] = useState(false);
  const { batch, decisions, actorId, actionType, targetId, targetCollection } = event;
  const state = (item: Decision) => label(item.mappedCategory) + ' · ' + label(item.calculationStatus);
  return <div className={styles.summary}>
    <strong>{provenance(actionType)} · {areas[targetCollection] ?? label(targetCollection)}</strong>
    {batch && <>
      <small>{batch.after.batchCode} · {batch.after.reportingPeriod} · {label(batch.after.status)}</small>
      <small>{batch.after.totalRows ?? 'Unknown'} rows · Pending {batch.before && (batch.before.needsReviewRows ?? 'Unknown') + ' → '}{batch.after.needsReviewRows ?? 'Unknown'}</small>
      {batch.after.changedRows != null && <small>{batch.after.changedRows} changed · {batch.after.forceReclassify ? 'Forced reclassification' : 'Standard recalculation'}</small>}
      {batch.after.reason && <small>Reason · {batch.after.reason}</small>}
    </>}
    <details onToggle={e => setExpanded(e.currentTarget.open)}>
      <summary>Inspect event{decisions && ' · ' + decisions.length + ' affected'}</summary>
      <small>Actor · {role} · {actorId}</small>
      <small>Target · {targetId}</small>
      <small>Audit reference · {event._id}</small>
      {decisions?.map(({ before, after }, index) => <div key={index}>
        <small>{after.transactionId ?? targetId} · {state(before)} → {state(after)}</small>
        <small>Decision reason · {label(after.decisionReason)}</small>
        {expanded && (after.transactionId || targetCollection === 'ledger_transactions') &&
          <DecisionNote path={'admin/audit-logs/' + event._id + '/decisions/' + (after.transactionId ?? targetId)
            + (tenant ? '?organizationId=' + tenant : '')}/>}
      </div>)}
    </details>
  </div>;
}
