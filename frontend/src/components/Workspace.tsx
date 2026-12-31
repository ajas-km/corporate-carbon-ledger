import { AuditFilters, AuditEvidenceView, AuditTime, type AuditEvidence } from './AuditInspector';
import PlatformSettings, { PolicyChanges, type PolicyEvidence } from './PlatformSettings';
import ProjectAdmin, { ProjectChanges, type ProjectEvidence } from './ProjectAdmin';
import MappingRules, { RuleChanges, type RuleEvidence } from './MappingRules';
import Factors, { FactorChanges, type FactorEvidence } from './Factors';
import TreasuryAudit, { type TreasuryChange } from './TreasuryAudit';
import ProvisionUser from './ProvisionUser';
import Organizations, { type OrganizationDetail } from './Organizations';
import ReportingSettings, { SettingsChanges, type SettingsEvidence, type UpdateBasis } from './ReportingSettings';
import AccessEditor, { type Member, roleNames as roles } from './AccessEditor';
import { useEffect, useState } from 'react';
import { api, ApiError, Identity, message } from '../lib/api';
import dynamic from 'next/dynamic';
import Overview, { type Destination } from './Overview';
import Brand from './Brand';
import { demoLabel, hostedDemo } from '../lib/demo';
import { navigate, useWorkspaceNavigation, type Tab } from '../lib/workspaceNavigation';
import Ledger, { Review, PendingCount } from './Ledger';

type Event = AuditEvidence & {
  actorId: string; actorRole: string;
  targetId: string;
  access?: { before: Partial<Member>; after: Partial<Member>; reason?: string };
  provisioning?: { role: string; status: string; reason?: string };
  lifecycle?: { before: string; after: string; reason: string };
  settings?: SettingsEvidence;
  factor?: FactorEvidence;
  rule?: RuleEvidence;
  policy?: PolicyEvidence;
  project?: ProjectEvidence;
  treasury?: TreasuryChange;
  report?: { reportingPeriod: string; format: string; recordCount: number; filters?: { mappedCategory?: string; vendorKey?: string } };
  _id: string; actionType: string; targetCollection: string; createdAt: string };

const directories = [
  { label: 'Users & access', permission: 'users.manage', resource: 'users' },
  { label: 'Audit history', permission: 'audit.read', resource: 'audit-logs' },
  { label: 'Organizations', permission: 'organizations.manage', resource: 'organizations' },
  { label: 'Reporting settings', permission: 'reportingSettings.manage', resource: 'reporting-settings' },
  { label: 'Emission factors', permission: 'factors.read', resource: 'emission-factors' },
  { label: 'Mapping rules', permission: 'rules.manage', resource: 'mapping-rules' },
  { label: 'Platform settings', permission: 'platformSettings.manage', resource: 'platform-settings' },
  { label: 'Offset projects', permission: 'projects.manage', resource: 'projects' },
] as const;
type DirectoryOption = typeof directories[number];

const adminViews: Record<DirectoryOption['resource'], string> = {
  users: 'users', 'audit-logs': 'audit', organizations: 'organizations', 'reporting-settings': 'reporting',
  'emission-factors': 'factors', 'mapping-rules': 'rules', 'platform-settings': 'platform', projects: 'projects',
};

function Administration({ view, sections, identity, updateBasis, batches }: { view: string; batches: () => void; sections: DirectoryOption[]; identity: Identity; updateBasis: UpdateBasis }) {
  const [tenant, setTenant] = useState('');
  const active = sections.find(section => adminViews[section.resource] === view) ?? sections[0];
  function select(resource: DirectoryOption['resource']) {
    if (active.resource !== resource) navigate('Administration', adminViews[resource]);
  }
  return <>
    {sections.length > 1 ? <div className="ledgerNav" role="group" aria-label="Administration sections">
      {sections.map(({ resource, label }) => <button key={resource} aria-pressed={active.resource === resource}
        onClick={() => select(resource)}>{label}</button>)}
    </div> : <h2>{active.label}</h2>}
    {active.resource === 'platform-settings' ? <PlatformSettings/> :
      active.resource === 'projects' ? <ProjectAdmin/> :
      active.resource === 'mapping-rules' ? <MappingRules platform={identity.user.role === 'SYSTEM_ADMIN'}
      organization={identity.organization.name} batches={identity.permissions.includes('ledger.recalculate') ? batches : undefined}/> :
      active.resource === 'emission-factors' ? <Factors manage={identity.permissions.includes('factors.manage')}/> :
      active.resource === 'reporting-settings' ? <ReportingSettings updateBasis={updateBasis}/> :
      active.resource === 'organizations' ? <Organizations open={(id, section) => {
      setTenant(id);
      select(section);
    }}/> : <>
    {identity.user.role === 'SYSTEM_ADMIN' && <details className="ledgerNav">
      <summary>Organization scope · {tenant || identity.organization.name}</summary>
      <form onSubmit={event => {
        event.preventDefault();
        setTenant(String(new FormData(event.currentTarget).get('organization')).toLowerCase());
      }}>
        <label>Organization ID<input name="organization" pattern="[a-fA-F0-9]{24}" required
          title="Enter the 24-character organization ID"/></label>
        <button>Apply scope</button>
        <button type="reset" onClick={() => setTenant('')}>Return to platform</button>
      </form>
      <small>Only Users &amp; access and Audit history use this selection.</small>
    </details>}
    <Directory key={active.resource + tenant} section={active} identity={identity} tenant={tenant}/>
    </>}
  </>;
}

function Directory({ section, identity, tenant }: { section: DirectoryOption; identity: Identity; tenant: string }) {
  const { resource, label } = section;
  const [filters, setFilters] = useState('');
  const [total, setTotal] = useState(0);
  const scope = tenant ? '&organizationId=' + tenant : '';
  const [revision, refresh] = useState(0);
  const [notice, setNotice] = useState('');
  const [target, setTarget] = useState<OrganizationDetail>();
  const editable = !tenant || target?.status === 'ACTIVE';
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [rows, setRows] = useState<(Member | Event)[]>();
  const [error, setError] = useState('');
  function refreshMembers() {
    setNotice('');
    refresh(v => v + 1);
  }
  useEffect(() => {
    const controller = new AbortController();
    setRows(undefined);
    setError('');
    Promise.all([
      api<(Member | Event)[]>('admin/' + resource + '?page=' + page + scope + (filters ? '&' + filters : ''), undefined, controller.signal),
      tenant ? api<OrganizationDetail>('admin/organizations/' + tenant, undefined, controller.signal) : undefined,
    ]).then(([result, details]) => {
        if (controller.signal.aborted) return;
        setTarget(details?.data);
        setRows(result.data);
        setTotal(result.meta.pagination?.total ?? 0);
        setPages(result.meta.pagination?.totalPages || 0);
      }).catch(err => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && [401, 403].includes(err.status)) window.location.reload();
        else setError(message(err));
      });
    return () => controller.abort();
  }, [resource, page, scope, revision, filters]);
  return <section className="panel" aria-label={label}>
    {resource === 'audit-logs' && <>
      <AuditFilters scope={tenant ? (target?.name ?? 'Selected organization') + ' · ' + tenant :
        (identity.user.role === 'SYSTEM_ADMIN' ? 'Platform · ' : '') + identity.organization.name}
        apply={query => { setFilters(query); setPage(1); refresh(v => v + 1); }}/>
      {rows && <p role="status">{total} matching {total === 1 ? 'event' : 'events'}</p>}
    </>}
    {target && <p>{target.name} · {target.status}{!editable && ' · Read-only'}</p>}
    {resource === 'users' && <div className="record">
      <b>{tenant ? 'Organization ' + tenant : identity.organization.name}</b>
      <button onClick={refreshMembers}>Refresh users</button>
      {editable && <ProvisionUser tenant={tenant} organization={tenant || identity.organization.name}
        refresh={() => { setPage(1); refreshMembers(); }}/>}
    </div>}
    {notice && <p role="status">{notice}</p>}
    {error ? <p role="alert">{error}</p> : !rows ? <p role="status">Loading {label.toLowerCase()}…</p> : !rows.length ? (filters ? 'No matching events.' : 'No records yet.') :
      rows.map(row => 'email' in row ? <div key={row.id} className="record">
        <div><b>{row.fullName}{row.id === identity.user.id && ' (you)'}</b><small>{row.email}</small>
          <small>Last login · {row.lastLoginAt ? new Date(row.lastLoginAt).toLocaleString() : 'Never'}</small>
          {row.mustChangePassword && <small>Password change required</small>}</div>
        <div>{roles[row.role]}<small>{row.status}</small></div>
        {editable && row.status === 'ACTIVE' && row.role !== 'SYSTEM_ADMIN' && row.id !== identity.user.id &&
          <ProvisionUser tenant={tenant} organization={tenant || identity.organization.name}
            member={row} refresh={refreshMembers}/>}
        {editable && row.status !== 'INVITED' && (row.role !== 'SYSTEM_ADMIN' || identity.user.role === 'SYSTEM_ADMIN') &&
          <AccessEditor member={row} tenant={tenant} organization={tenant || identity.organization.name}
            self={row.id === identity.user.id} saved={updated => {
              if (updated.id === identity.user.id) return window.location.reload();
              setRows(current => current?.map(item => item === row ? updated : item));
              setNotice('Access updated for ' + updated.fullName + '.');
            }}/>}
      </div> : row.treasury ? <TreasuryAudit target={row.targetId} key={row._id} change={row.treasury} id={row._id}
        actor={row.actorId} role={roles[row.actorRole] ?? row.actorRole} date={row.createdAt}/> : <div key={row._id} className="record">
        <div><b>{row.actionType.replaceAll('_', ' ')}</b><AuditEvidenceView event={row} tenant={tenant} role={roles[row.actorRole] ?? row.actorRole}/>
          {row.provisioning && <>
            <small>Account {row.targetId} · Issued by {roles[row.actorRole]} ({row.actorId})</small>
            <small>{roles[row.provisioning.role]} · Password change required at issuance</small>
            {row.provisioning.reason && <small>Reason · {row.provisioning.reason}</small>}
          </>}
          {row.policy && <>
            <small>{roles[row.actorRole]} · {row.actorId}</small>
            <PolicyChanges {...row.policy}/>
          </>}
          {row.project && <>
            <small>Simulated project · {roles[row.actorRole]} · {row.actorId}</small>
            <ProjectChanges before={row.project.before} after={row.project.after}/>
            <small>Reason · {row.project.reason}</small>
          </>}
          {row.rule && <>
            <small>{roles[row.actorRole]} · {row.actorId}</small>
            <RuleChanges before={row.rule.before} after={row.rule.after}/>
            <small>Reason · {row.rule.reason}</small>
          </>}
          {row.factor && <>
            <small>{roles[row.actorRole]} · {row.actorId}</small>
            <FactorChanges before={row.factor.before} after={row.factor.after}/>
            <small>Reason · {row.factor.reason}</small>
          </>}
          {row.settings && <>
            <small>Organization {row.targetId} · Changed by {roles[row.actorRole]} ({row.actorId})</small>
            <SettingsChanges before={row.settings.before} after={row.settings.after}/>
            <small>Reason · {row.settings.reason}</small>
          </>}
          {row.lifecycle && <>
            <small>Organization {row.targetId} · Changed by {roles[row.actorRole]} ({row.actorId})</small>
            <small>{row.lifecycle.before} → {row.lifecycle.after}</small>
            <small>Reason · {row.lifecycle.reason}</small>
          </>}
          {row.access && <>
            <small>Account {row.targetId} · Changed by {roles[row.actorRole]} ({row.actorId})</small>
            <small>{[row.access.before, row.access.after].map(state =>
              [roles[state.role ?? ''], state.status].filter(Boolean).join(' · ') || 'Unavailable').join(' → ')}</small>
            <small>Reason · {row.access.reason || 'Not recorded'}</small>
          </>}
          {row.report && <>
            <small>{[row.report.reportingPeriod, row.report.filters?.mappedCategory, row.report.filters?.vendorKey,
              row.report.format.toUpperCase(), row.report.recordCount + ' transactions'].filter(Boolean).join(' · ')}</small>
            <small>{row.actorRole} · {row.actorId}</small>
          </>}</div>
        <AuditTime date={row.createdAt}/>
      </div>)}
    {rows && pages > 1 && <div className="record">
      <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
      {page} / {pages}
      <button disabled={page === pages} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </section>;
}

type Props = { identity: Identity; signOut: () => Promise<void>; error: string; updateBasis: UpdateBasis };

const Treasury = dynamic(() => import('./Treasury'), { loading: () => <p role="status">Loading treasury…</p> });
const Reports = dynamic(() => import('./Reports'), { loading: () => <p role="status">Loading reports…</p> });
const Comparison = dynamic(() => import('./Comparison'), { loading: () => <p role="status">Loading comparison…</p> });

export default function Workspace({ identity, signOut, error, updateBasis }: Props) {
  const { organization, user, permissions } = identity;
  const allowed = (key: string) => permissions.includes(key);
  const canUpload = allowed('ledger.upload');
  const sections = directories.filter(section => allowed(section.permission));
  const tabs: Tab[] = ['Overview'];
  if (allowed('ledger.read')) tabs.push('Ledger', 'Review');
  if (allowed('analytics.read')) tabs.push('Hotspots', 'Compare periods');
  if (allowed('treasury.read')) tabs.push('Treasury');
  if (allowed('reports.export')) tabs.push('Reports');
  if (sections.length) tabs.push('Administration');
  tabs.push('My account');
  const { tab, view, period, baseline } = useWorkspaceNavigation(tabs);
  const [uploadVersion, setUploadVersion] = useState(0);
  const selectPeriod = (value: string) => navigate(tab, '', value);
  const ledgerView = view === 'transactions' ? 'Transactions' :
    view === 'batches' || !canUpload ? 'Batches' : 'Upload';
  function switchTab(next: Tab) {
    if (tab === next) return;
    const shared = ['Overview', 'Hotspots', 'Treasury', 'Reports'];
    navigate(next, '', shared.includes(tab) && shared.includes(next) ? period : 'latest');
  }
  function open(destination: Destination, scope: string) {
    if (destination === 'review') navigate('Review', '', scope || 'latest');
    else navigate('Ledger', destination === 'file' ? 'upload' : destination, scope || 'latest');
  }

  return <main className="workspace">
    <aside className="rail">
      <Brand/>
      <nav aria-label="Workspace">{tabs.map(label => <button key={label}
        aria-current={tab === label ? 'page' : undefined} onClick={() => switchTab(label)}>{label}{label === 'Review' && <PendingCount key={tab + uploadVersion}/>}</button>)}</nav>
      <button className="exit" onClick={signOut}>Sign out</button>
    </aside>
    <div className="content">
      <div className="top"><b>{organization.name}</b><span>{roles[user.role]}</span></div>
      {error && <p className="alert" role="alert">{error}</p>}
      <h1>{tab}</h1>
      {tab === 'Treasury' && allowed('treasury.read') ? <Treasury period={period} selectPeriod={selectPeriod}
        canEdit={allowed('treasury.budget')} canQuote={allowed('treasury.quote')}
        canRetire={allowed('treasury.retire')} organization={organization.name}/> : tab === 'Reports' && allowed('reports.export') ? <Reports key={period} period={period} setPeriod={selectPeriod} audit={allowed('audit.export')}/> :
        tab === 'Compare periods' && allowed('analytics.read') ? <Comparison period={period} baseline={baseline}/> : tab === 'Overview' || tab === 'Hotspots' ? <Overview reports={scope => navigate('Reports', '', scope)} hotspotsOnly={tab === 'Hotspots'} period={period} selectPeriod={selectPeriod} open={open}
        canUpload={canUpload} canReview={allowed('ledger.review')}/> :
        tab === 'Ledger' && allowed('ledger.read') ? <Ledger
          initialSample={!hostedDemo && view === 'sample'} period={period} view={ledgerView}
          canRecalculate={allowed('ledger.recalculate')} canReview={allowed('ledger.review')}
          canUpload={canUpload} onUploaded={() => setUploadVersion(v => v + 1)}/> :
        tab === 'Review' && allowed('ledger.read') ? <Review period={period} past={view === 'history'}
          onChanged={() => setUploadVersion(v => v + 1)} canReview={allowed('ledger.review')}/> : tab === 'My account' ? <section className="panel">
        <h2>{user.fullName}</h2><p>{user.email}</p><p>{organization.name} · {organization.country} · {organization.baseCurrency}</p>
        <a href="/change-password">Change password</a>
      </section> : tab === 'Administration' && sections.length > 0 ? <Administration view={view} batches={() => open('batches', '')} sections={sections} identity={identity} updateBasis={updateBasis}/> : null}
      <footer>{demoLabel} <span>·</span> <a href="/status">System status</a></footer>
    </div>
  </main>;
}
