import { useEffect, useRef, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import styles from './AccessEditor.module.css';

export const roleNames: Record<string, string> = {
  SYSTEM_ADMIN: 'System administrator', ORG_ADMIN: 'Organization administrator',
  SUSTAINABILITY_ANALYST: 'Sustainability analyst', TREASURY_MANAGER: 'Treasury manager',
  AUDITOR_VIEWER: 'Auditor',
};

export type Member = {
  id: string; fullName: string; email: string; role: string; status: string;
  lastLoginAt: string | null; mustChangePassword: boolean; accessVersion: number;
};

type Props = {
  member: Member; tenant: string; organization: string; self: boolean; saved: (member: Member) => void;
};

export default function AccessEditor({ member, tenant, organization, self, saved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState(member.role);
  const [status, setStatus] = useState(member.status);
  const [reason, setReason] = useState('');
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = role !== member.role || status !== member.status;
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  async function confirm() {
    if (busy || !changed || !reason.trim()) return;
    setBusy(true);
    setError('');
    try {
      const scope = tenant ? '?organizationId=' + tenant : '';
      const { data } = await api<Member>('admin/users/' + member.id + scope, {
        ...(role !== member.role && { role }), ...(status !== member.status && { status }),
        accessVersion: member.accessVersion, reason: reason.trim(), confirmed: true,
      }, undefined, 'PATCH');
      dialog.current?.close();
      saved(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return window.location.reload();
      setError(err instanceof ApiError ? message(err) : 'Could not confirm the result. Close and refresh users before trying again.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button className={styles.edit} aria-label={'Edit access for ' + member.email} onClick={() => {
      setRole(member.role);
      setStatus(member.status);
      setReason('');
      setReview(false);
      setError('');
      setOpen(true);
    }}>Edit access</button>
    <dialog ref={dialog} className={styles.dialog} aria-label="Edit user access"
      onClose={() => setOpen(false)} onCancel={event => { if (busy) event.preventDefault(); }}>
      {open && <>
      <h2>{review ? 'Confirm access change' : 'Edit access'}</h2>
      <p>{organization} · {member.fullName}<br/>{member.email}</p>
      {review ? <>
        <div className={styles.summary}>
          <b>Current</b> {roleNames[member.role]} · {member.status}
          <b>Proposed</b> {roleNames[role]} · {status}
          <b>Reason</b> {reason.trim()}
        </div>
        {status !== member.status && <p>{status === 'SUSPENDED'
          ? 'Suspension blocks sign-in and invalidates existing sessions.'
          : 'The user must sign in again to regain access.'}</p>}
        {role !== member.role && <p>Permissions change on the next request.</p>}
        {member.role === 'SYSTEM_ADMIN' && role !== member.role &&
          <p>System administrator access cannot be granted again here.</p>}
        {self && <p>You are changing your own access. Your workspace will reload.</p>}
      </> : <>
        <label>Role<select value={role} onChange={event => setRole(event.target.value)}>
          {Object.entries(roleNames).filter(([key]) => key !== 'SYSTEM_ADMIN' || member.role === key)
            .map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
        <label>Account status<select value={status} onChange={event => setStatus(event.target.value)}>
          <option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option>
        </select></label>
        <label>Reason for change<textarea required maxLength={500} rows={3} value={reason}
          onChange={event => setReason(event.target.value)}/></label>
        <small>Recorded in audit history. Leave out passwords and sensitive information.</small>
      </>}
      {error && <p role="alert" className="alert">{error}</p>}
      <div className={styles.actions}>
        <button disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
        {review && <button disabled={busy} onClick={() => { setReview(false); setError(''); }}>Back</button>}
        {review ? <button key="confirm" className="primary" disabled={busy || !!error} onClick={confirm}>
          {busy ? 'Saving…' : 'Confirm change'}</button> :
          <button key="review" className="primary" disabled={!changed || !reason.trim()}
            onClick={() => setReview(true)}>Review change</button>}
      </div>
      </>}
    </dialog>
  </>;
}
