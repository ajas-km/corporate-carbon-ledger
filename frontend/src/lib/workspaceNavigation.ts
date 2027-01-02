import { useSearchParams } from 'next/navigation';

const slugs = {
  Overview: '', Ledger: 'ledger', Review: 'review', Hotspots: 'hotspots',
  'Compare periods': 'compare', Treasury: 'treasury', Reports: 'reports',
  Administration: 'administration', 'My account': 'account',
} as const;
export type Tab = keyof typeof slugs;

export function validPeriod(value: string | null): value is string {
  return !!value && /^(?!0000)\d{4}-(Q[1-4]|0[1-9]|1[0-2])$/.test(value);
}

// Only navigation selections belong in history. Never serialize forms or API inputs.
export function navigate(tab: Tab, view = '', period = 'latest', baseline = '', drilldownKey?: string) {
  const query = new URLSearchParams();
  if (slugs[tab]) query.set('tab', slugs[tab]);
  if (view) query.set('view', view);
  if (period === '') query.set('period', 'all');
  else if (validPeriod(period)) query.set('period', period);
  if (tab === 'Compare periods' && validPeriod(baseline)) query.set('baseline', baseline);
  const search = query.size ? '?' + query.toString() : '';
  if (window.location.search !== search) {
    window.history.pushState(drilldownKey ? { drilldownKey } : null, '', window.location.pathname + search);
  }
}

export function useWorkspaceNavigation(tabs: Tab[]) {
  const params = useSearchParams();
  const requested = params.getAll('tab');
  const tab = requested.length === 1 ? tabs.find(item => slugs[item] === requested[0]) : requested.length === 0 ? 'Overview' : undefined;
  const raw = params.get('period');
  const period = raw === 'all' ? '' : validPeriod(raw) ? raw : 'latest';
  return {
    tab: tab ?? 'Overview',
    view: tab ? params.get('view') ?? '' : '',
    period: tab ? period : 'latest',
    baseline: tab === 'Compare periods' ? params.get('baseline') ?? '' : '',
  };
}
