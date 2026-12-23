import { useEffect, useRef, useState } from 'react';
import { api, message } from '../lib/api';
import type { Batch } from './LedgerUpload';

type Run = {
  previous: Batch['summary']; summary: Batch['summary']; changedRows: number; manualRows: number;
  forceReclassify: boolean; reason?: string;
};
type Preview = Run & { previewId: string };
type Past = Run & { actorName?: string; createdAt: string };

function Impact({ run }: { run: Run }) {
  const { previous, summary } = run;
  return <>
    <p><b>{previous.estimatedEmissionsTonnesCo2e} → {summary.estimatedEmissionsTonnesCo2e} tCO₂e</b></p>
    <p>{run.changedRows} rows changed · {run.manualRows} manual categories {run.forceReclassify ? 'reprocessed' : 'preserved'}</p>
    <p>Calculated {previous.calculatedRows} → {summary.calculatedRows} · Pending {previous.needsReviewRows} → {summary.needsReviewRows} · Excluded {previous.excludedRows} → {summary.excludedRows}</p>
    {summary.spendByCurrency?.map(group => <p key={group.currency}>{group.currency} coverage · {
      group.coveragePercent === null ? 'N/A' : group.coveragePercent + '%'}</p>)}
  </>;
}

type Props = { batch: Batch; saved?: (notice: string) => void; close: () => void };

export default function Recalculate({ batch, saved, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [past, setPast] = useState<Past[]>();
  const [historyError, setHistoryError] = useState('');
  const [force, setForce] = useState(false);
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const base = 'ledger/batches/' + batch.batchId;
  useEffect(() => {
    const node = dialog.current!;
    const controller = new AbortController();
    node.showModal();
    api<Past[]>(base + '/recalculations', undefined, controller.signal)
      .then(result => setPast(result.data))
      .catch(err => { if (!controller.signal.aborted) setHistoryError(message(err)); });
    return () => { controller.abort(); node.close(); };
  }, [base]);

  async function submit() {
    if (!saved || busy) return;
    setError('');
    if (force && !reason.trim()) return setError('Enter a reason for replacing manual categories.');
    setBusy(true);
    const body = { forceReclassify: force, reason: force ? reason.trim() : '' };
    try {
      if (!preview) {
        const result = await api<Preview>(base + '/recalculate/preview', body);
        setPreview(result.data);
      } else {
        const { data } = await api<Run>(base + '/recalculate', { ...body, confirmed: true, previewId: preview.previewId });
        saved('Recalculated ' + batch.batchCode + ' · ' + data.changedRows + ' rows changed · ' +
          data.summary.estimatedEmissionsTonnesCo2e + ' tCO₂e · ' + data.summary.needsReviewRows + ' pending');
      }
    } catch (err) {
      setPreview(undefined);
      setError(message(err));
    } finally { setBusy(false); }
  }

  return <dialog className="invoice" ref={dialog} aria-labelledby="recalc-title"
    onCancel={event => busy ? event.preventDefault() : close()}>
    <div className="record"><h2 id="recalc-title">{saved ? 'Recalculate batch' : 'Recalculation history'}</h2>
      <button disabled={busy} onClick={close}>Close</button></div>
    <b>{batch.fileName} · {batch.reportingPeriod}</b>
    <p>{batch.batchCode}</p>
    {saved && <section className="basis decision">
      <p>Refresh automatic classifications and period-end factors using the original tax setting. Manual categories and excluded rows stay in place by default.</p>
      <label>Recalculation mode<select disabled={busy} value={force ? 'force' : 'standard'} onChange={e => {
        setForce(e.target.value === 'force'); setPreview(undefined); setError('');
      }}>
        <option value="standard">Preserve manual categories</option>
        <option value="force">Advanced · Replace manual categories</option>
      </select></label>
      {force && <>
        <p className="alert">Rules will replace manual categories. Unmatched invoices may return to review. Excluded rows stay excluded.</p>
        <label>Reason for reclassification<input value={reason} disabled={busy} maxLength={400} required
          onChange={e => { setReason(e.target.value); setPreview(undefined); setError(''); }}/></label>
      </>}
      {preview && <div role="status"><b>Projected result</b><Impact run={preview}/>
        {force && <p>Confirming replaces {preview.manualRows} manual categories.</p>}</div>}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} onClick={submit}>{busy ? 'Working…' : !preview ? 'Preview recalculation' :
        force ? 'Confirm forced reclassification' : 'Confirm recalculation'}</button>
    </section>}
    <h3>Latest five recalculations</h3>
    {historyError ? <p role="alert">{historyError}</p> : !past ? <p>Loading…</p> :
      !past.length ? <p>No recalculations yet.</p> : past.map((run, i) => <article className="basis" key={i}>
        <b>{run.actorName ?? 'Reviewer restricted'} · {new Date(run.createdAt).toLocaleString()}</b>
        {run.forceReclassify && <p>Forced reclassification{run.reason && ' · ' + run.reason}</p>}
        <Impact run={run}/>
      </article>)}
    <p>Review History shows before and after evidence for changed transactions.</p>
  </dialog>;
}
