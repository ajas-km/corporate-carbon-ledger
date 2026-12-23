import { formatTonnes } from './emissions';

export type ExcessPeriod = { reportingPeriod: string; excessTonnes: number };

export default function RetirementWarning({ periods }: { periods: ExcessPeriod[] }) {
  if (!periods.length) return null;
  return <aside className="alert" role="status">
    <strong>Simulated retirements exceed current gross emissions</strong>
    <ul>{periods.map(p => <li key={p.reportingPeriod}>
      {p.reportingPeriod} · {formatTonnes(p.excessTonnes, 9)} tCO₂e above gross
    </li>)}</ul>
    Historical receipts are preserved. Each listed period has zero remaining footprint and cannot accept further retirement.
  </aside>;
}
