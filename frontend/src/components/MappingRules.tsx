import { useEffect, useRef, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import { decimalKey } from '../lib/decimalKey';
import { AuditTime } from './AuditInspector';
import { categories, label } from './Ledger';
import styles from './Factors.module.css';
import rules from './MappingRules.module.css';

const endpoint = 'admin/mapping-rules';
const fields = { VENDOR_AND_DESC: 'Vendor and description', VENDOR_NAME: 'Vendor name',
  DESCRIPTION: 'Description', ACCOUNT_CODE: 'Account code' };
const patterns = { KEYWORD_ANY: 'Any keyword', EXACT_CODE: 'Exact account code', REGEX: 'Regular expression (RE2)' };
const kinds = { CATEGORY: 'Category', EXCLUSION: 'Exclusion' };
const exclusions = ['TAX_OR_DUTY', 'NON_EMISSION_TRANSFER'];
const targets = categories.filter(key => key !== 'UNMAPPED');
const options = (values: Record<string, string>) => Object.entries(values).map(([key, text]) =>
  <option key={key} value={key}>{text}</option>);

type Definition = {
  ruleName: string; priority: number; ruleKind: keyof typeof kinds; patternType: keyof typeof patterns;
  matchField: keyof typeof fields; keywordsOrPattern: string[]; confidenceScore: number;
  targetCategory?: string; exclusionReason?: string; isActive: boolean;
};
type Snapshot = Definition & { scope: 'GLOBAL' | 'ORGANIZATION'; effectiveAt?: string; ruleVersion: number };
type Rule = Snapshot & { id: string; editable: boolean };
export type RuleEvidence = { before: Snapshot | null; after: Snapshot; reason: string };

function Summary({ rule }: { rule: Snapshot }) {
  return <div className={styles.summary}>
    <b>{rule.ruleName}</b>
    <small>{rule.scope === 'GLOBAL' ? 'Global' : 'Organization'} · Priority {rule.priority} · {rule.isActive ? 'Active' : 'Inactive'}</small>
    <strong>{kinds[rule.ruleKind]} · {label(rule.targetCategory ?? rule.exclusionReason ?? '')}</strong>
    <small>{fields[rule.matchField]} · {patterns[rule.patternType]}
      {rule.ruleKind === 'CATEGORY' && ' · Confidence ' + rule.confidenceScore}</small>
    <div className={rules.terms}>{rule.keywordsOrPattern.map((value, i) => <code key={i}>{value}</code>)}</div>
    {rule.effectiveAt && <small>Effective <AuditTime date={rule.effectiveAt}/> · Revision {rule.ruleVersion}</small>}
  </div>;
}

export function RuleChanges({ before, after }: Pick<RuleEvidence, 'before' | 'after'>) {
  return <div className={rules.changes}>
    {before && <div><b>Before</b><Summary rule={before}/></div>}
    <div><b>{before ? 'After' : 'New rule'}</b><Summary rule={after}/></div>
  </div>;
}

function Editor({ original, scope, platform, done }: {
  original: Rule | null; platform: boolean; scope: string; done: (saved?: Rule) => void;
}) {
  const [kind, setKind] = useState<Definition['ruleKind']>(original?.ruleKind ?? 'CATEGORY');
  const [pattern, setPattern] = useState<Definition['patternType']>(original?.patternType ?? 'KEYWORD_ANY');
  const [reason, setReason] = useState('');
  const [draft, setDraft] = useState<Definition>();
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (draft) dialog.current?.showModal(); }, [draft]);

  function review(form: HTMLFormElement) {
    const data = new FormData(form);
    const get = (key: string) => String(data.get(key) ?? '').trim();
    const terms = get('terms').split(/\r?\n/).map(term => term.trim());
    if (terms.length > 50 || terms.some(term => !term || term.length > 120)) {
      return setError('Enter 1–50 nonblank lines, each up to 120 characters.');
    }
    if (get('name').length < 2) return setError('Use at least two characters for the rule name.');
    const category = kind === 'CATEGORY';
    const score = category ? get('score') : String(original?.confidenceScore ?? 0.9);
    if (!/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(score) || Number(score) > 1 ||
        decimalKey(score) !== decimalKey(String(Number(score)))) {
      return setError('Enter a confidence between 0 and 1 without precision loss.');
    }
    const next: Definition = {
      ruleName: get('name'), ruleKind: kind, patternType: pattern, keywordsOrPattern: terms,
      matchField: pattern === 'EXACT_CODE' ? 'ACCOUNT_CODE' : get('field') as Definition['matchField'],
      priority: Number(get('priority')), isActive: get('active') === 'yes', confidenceScore: Number(score),
      ...(category ? { targetCategory: get('target') } : { exclusionReason: get('target') }),
    };
    if (original && Object.entries(next).every(([key, value]) =>
      JSON.stringify(value) === JSON.stringify(original[key as keyof Definition]))) return setError('Change a rule field before reviewing.');
    setError('');
    setDraft(next);
  }

  async function confirm() {
    if (!draft || busy || blocked || !reason.trim()) return;
    setBusy(true);
    try {
      const { data } = await api<Rule>(endpoint + (original ? '/' + original.id : ''), {
        ...draft, ...(original && { ruleVersion: original.ruleVersion }), confirmed: true, reason: reason.trim(),
      }, undefined, original ? 'PATCH' : 'POST');
      done(data);
    } catch (err) {
      if (err instanceof ApiError && [401, 403].includes(err.status)) return window.location.reload();
      const unknown = !(err instanceof ApiError) || err.status >= 500;
      setBlocked(unknown || err instanceof ApiError && [404, 409].includes(err.status));
      setError(unknown ? 'Save result unknown. Return to the list and check the latest rules.' : message(err));
      dialog.current?.close();
      setBusy(false);
    }
  }

  return <section className={'panel ' + styles.registry}>
    <button onClick={() => done()}>← Back to rules</button>
    <h2>{original ? 'Edit rule' : 'Create rule'}</h2>
    <p>{scope} · Changes take effect on save for new uploads. Existing batches require separate recalculation.</p>
    <form onSubmit={e => { e.preventDefault(); if (!blocked && reason.trim()) review(e.currentTarget); }}>
      <label>Rule name<input name="name" required minLength={2} maxLength={120} defaultValue={original?.ruleName}/></label>
      <div className={styles.grid}>
        <label>Rule kind<select value={kind} onChange={e => setKind(e.target.value as typeof kind)}>{options(kinds)}</select></label>
        <label>Priority<input name="priority" inputMode="numeric" required pattern="[1-9][0-9]{0,3}|10000" title="Use a whole number from 1 to 10000" defaultValue={original?.priority ?? 100}/></label>
        <label>Pattern type<select value={pattern} onChange={e => setPattern(e.target.value as typeof pattern)}>{options(patterns)}</select></label>
        <label>Match field<select name="field" key={pattern === 'EXACT_CODE' ? 'code' : 'text'} disabled={pattern === 'EXACT_CODE'}
          defaultValue={pattern === 'EXACT_CODE' ? 'ACCOUNT_CODE' : original?.matchField}>{options(fields)}</select></label>
      </div>
      <label>Patterns or codes<textarea name="terms" rows={3} required defaultValue={original?.keywordsOrPattern.join('\n')}
        aria-describedby="term-help"/></label>
      <small id="term-help">One entry per line, up to 50 entries of 120 characters each. Any entry can match.
        {pattern === 'REGEX' && ' RE2 checks expressions on save. Backreferences and lookarounds are unsupported.'}</small>
      <div className={styles.grid}>
        <label>{kind === 'CATEGORY' ? 'Target category' : 'Exclusion reason'}
          <select key={kind} name="target" required defaultValue={original?.ruleKind === kind ?
            original.targetCategory ?? original.exclusionReason : ''}>
            <option value="">Choose an outcome</option>
            {(kind === 'CATEGORY' ? targets : exclusions).map(key => <option key={key} value={key}>{label(key)}</option>)}
          </select>
        </label>
        {kind === 'CATEGORY' && <label>Confidence<input name="score" required inputMode="decimal"
          defaultValue={original?.confidenceScore ?? 0.9}/></label>}
        <label>Status<select name="active" defaultValue={original?.isActive === false ? 'no' : 'yes'}>
          <option value="yes">Active</option><option value="no">Inactive</option></select></label>
      </div>
      <small>Lower numbers run first within each kind. {kind === 'CATEGORY' ?
        'A first match below 0.75 goes to review.' : 'Exclusions run before categories and remove matching spend from estimates.'}</small>
      <label>Reason for change<textarea rows={2} required maxLength={500} value={reason}
        placeholder="Omit confidential information" onChange={e => setReason(e.target.value)}/></label>
      {error && <div role="alert" className="alert">{error}</div>}
      <div className={styles.actions}>
        <button type="button" onClick={() => done()}>Discard</button>
        <button className="primary" disabled={!reason.trim() || busy || blocked}>Review changes</button>
      </div>
    </form>
    <dialog ref={dialog} className={styles.dialog + ' ' + rules.dialog} aria-label="Confirm mapping rule"
      onClose={() => setDraft(undefined)} onCancel={e => { if (busy) e.preventDefault(); }}>
      <h2>{original ? 'Change this rule?' : 'Create this rule?'}</h2>
      <p>{scope}</p>
      {draft && <RuleChanges before={original} after={{ ...draft, scope: original?.scope ??
        (platform ? 'GLOBAL' : 'ORGANIZATION'), ruleVersion: (original?.ruleVersion ?? -1) + 1 }}/>}
      <p>Reason · {reason.trim()}</p><p>Existing batches stay unchanged until explicitly recalculated.</p>
      <div className={styles.actions}>
        <button disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
        <button className="primary" disabled={busy} onClick={confirm}>{busy ? 'Saving…' : 'Confirm changes'}</button>
      </div>
    </dialog>
  </section>;
}

export default function MappingRules({ platform, organization, batches }: {
  platform: boolean; organization: string; batches?: () => void;
}) {
  const [editor, setEditor] = useState<Rule | null>();
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ scope: '', ruleKind: '', isActive: '' });
  const [revision, reload] = useState(0);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<{ rows: Rule[]; count: number; pages: number }>();
  const [error, setError] = useState('');
  const scope = platform ? 'Global · All organizations' : 'Organization · ' + organization;
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ page: String(page), limit: '15' });
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
    setResult(undefined);
    setError('');
    api<Rule[]>(endpoint + '?' + query, undefined, controller.signal).then(({ data, meta }) => {
      if (!controller.signal.aborted) setResult({ rows: data, count: meta.pagination!.total, pages: meta.pagination!.totalPages });
    }).catch(err => {
      if (controller.signal.aborted) return;
      if (err instanceof ApiError && [401, 403].includes(err.status)) window.location.reload();
      else setError(message(err));
    });
    return () => controller.abort();
  }, [filters, revision, page]);

  function filter(values: Partial<typeof filters>) {
    setFilters({ ...filters, ...values });
    setPage(1);
    setNotice('');
  }
  function open(rule: Rule | null) {
    setEditor(rule);
    setNotice('');
    window.scrollTo(0, 0);
  }
  if (editor !== undefined) return <Editor original={editor} platform={platform} scope={scope} done={saved => {
    setEditor(undefined);
    window.scrollTo(0, 0);
    if (saved) {
      filter({ scope: '', ruleKind: '', isActive: '' });
      setNotice(saved.ruleName + ' saved. Existing batches are unchanged.');
    } else reload(n => n + 1);
  }}/>;
  return <section aria-label="Mapping rule directory" className={'panel ' + styles.registry}>
    <div className="record"><div><h2>Mapping rules</h2><small>{scope}</small></div>
      <button className="primary" onClick={() => open(null)}>Create rule</button></div>
    <p>Exclusions run before categories. Within each kind, the lowest priority number runs first.
      Organization rules win equal priorities, then the lowest rule ID wins. The first active match decides the outcome.</p>
    {notice && <p role="status" className={rules.notice}>{notice}</p>}
    {batches && <div className={rules.handoff}>
      <small>Apply current rules and factors to a saved batch in {organization}. Preview and confirm separately.
        {platform && ' Other organizations manage their own batches.'}</small>
      <button onClick={batches}>Open ledger batches →</button>
    </div>}
    <div className={styles.grid}>
      {!platform && <label>Filter by scope<select value={filters.scope} onChange={e => filter({ scope: e.target.value })}>
        <option value="">All visible rules</option><option value="ORGANIZATION">Organization</option><option value="GLOBAL">Global</option>
      </select></label>}
      <label>Filter by kind<select value={filters.ruleKind} onChange={e => filter({ ruleKind: e.target.value })}>
        <option value="">All kinds</option>{options(kinds)}</select></label>
      <label>Filter by status<select value={filters.isActive} onChange={e => filter({ isActive: e.target.value })}>
        <option value="">All statuses</option><option value="true">Active</option><option value="false">Inactive</option></select></label>
    </div>
    {error ? <div role="alert">{error} <button onClick={() => reload(n => n + 1)}>Retry</button></div> :
      !result ? <p role="status">Loading rules…</p> : <>
        <p role="status">{result.count ? result.count + (result.count === 1 ? ' rule' : ' rules') : 'No matching rules.'}</p>
        {result.rows.map(row => <article key={row.id} className="record" aria-label={row.ruleName}>
          <div className={rules.body}><Summary rule={row}/><small>Rule ID · {row.id}</small></div>
          {row.editable ? <button onClick={() => open(row)}>Edit rule</button> : <small>Read only</small>}
        </article>)}
        {result.pages > 1 && <div className="record">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          {page} / {result.pages}
          <button disabled={page === result.pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>}
      </>}
  </section>;
}
