import { provenance } from './AuditInspector';
import { formatTonnes } from './emissions';
import styles from './TreasuryAudit.module.css';

type Balance = {
  spentAmount?: number; remainingAmount?: number; allocatedAmount?: number;
  availableTonnes?: number; remainingFootprint?: number; currency?: string; fiscalYear?: string;
};
export type TreasuryChange = {
  kind: 'retirement' | 'budget'; before: Balance; after: Balance;
  projectCode?: string; retirementCode?: string; certificateSerial?: string; reportingPeriod?: string;
  tonnesRetired?: number; totalCost?: number; currency?: string; pricePerTonneSnapshot?: number; fiscalYear?: string;
};

const missing = 'Not recorded';
const tonnes = (n?: number) => n == null ? missing : formatTonnes(n, 9) + ' tCO₂e';
const money = (n?: number, currency?: string) => n == null ? missing :
  [currency, n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })].filter(Boolean).join(' ');

export default function TreasuryAudit({ change, id, actor, role, date, target }: {
  target: string;
  change: TreasuryChange; id: string; actor: string; role: string; date: string;
}) {
  const retired = change.kind === 'retirement';
  const { before, after, currency } = change;
  const rows: [string, (balance: Balance) => string][] = [
    ['Simulated spend', b => money(b.spentAmount, b.currency ?? currency)],
    ['Available budget', b => money(b.remainingAmount, b.currency ?? currency)],
  ];
  if (retired) {
    rows.push(['Inventory', b => tonnes(b.availableTonnes)], ['Remaining footprint', b => tonnes(b.remainingFootprint)]);
  } else {
    rows.unshift(['Fiscal year', b => b.fiscalYear ?? missing], ['Allocation', b => money(b.allocatedAmount, b.currency)]);
  }

  return <details className={styles.event}>
    <summary>
      <strong>{retired ? 'Simulated retirement' : 'Simulated budget update'}</strong>
      <small>{retired ? change.retirementCode : after.fiscalYear} · {role}</small>
      <time dateTime={date}>{new Date(date).toLocaleString()}</time>
    </summary>
    <div className={styles.body}>
      <p>Simulation only. No real payment or registry retirement.</p>
      <dl>
        <dt>Origin</dt><dd>{provenance(retired ? 'OFFSET_RETIRED' : 'BUDGET_UPDATED')}</dd>
        <dt>Target</dt><dd>{target}</dd>
        <dt>Actor</dt><dd>{role} · {actor}</dd>
        <dt>Audit reference</dt><dd>{id}</dd>
        {retired && <>
          <dt>Project</dt><dd>{change.projectCode ?? missing}</dd>
          <dt>Retirement reference</dt><dd>{change.retirementCode ?? missing}</dd>
          <dt>Simulated certificate</dt><dd>{change.certificateSerial ?? missing}</dd>
          <dt>Reporting period</dt><dd>{change.reportingPeriod ?? missing}</dd>
          <dt>Fiscal year</dt><dd>{change.fiscalYear ?? missing}</dd>
          <dt>Quantity</dt><dd>{tonnes(change.tonnesRetired)}</dd>
          <dt>Price per tonne</dt><dd>{money(change.pricePerTonneSnapshot, currency)}</dd>
          <dt>Simulated cost</dt><dd>{money(change.totalCost, currency)}</dd>
        </>}
      </dl>
      <table aria-label="Recorded balances">
        <thead><tr><th scope="col">Balance</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>
        <tbody>{rows.map(([label, format]) => <tr key={label}>
          <th scope="row">{label}</th><td>{format(before)}</td><td>{format(after)}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </details>;
}
