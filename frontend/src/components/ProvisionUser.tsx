import { useEffect, useRef, useState } from 'react';
import { api, ApiError, message } from '../lib/api';
import { roleNames, type Member } from './AccessEditor';
import styles from './AccessEditor.module.css';

type Props = {
  tenant: string;
  organization: string;
  member?: Member;
  refresh: () => void;
};
type Issued = { user: Member; temporaryPassword: string };

export default function ProvisionUser(props: Props) {
  const [open, setOpen] = useState(false);
  return <>
    <button className={styles.edit} aria-label={props.member ? 'Reissue password for ' + props.member.email : undefined}
      onClick={() => setOpen(true)}>{props.member ? 'Reissue password' : 'Create user'}</button>
    {open && <Handoff {...props} close={() => setOpen(false)}/>}
  </>;
}

function Handoff({ member, organization, tenant, refresh, close }: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(member?.fullName ?? '');
  const [email, setEmail] = useState(member?.email ?? '');
  const [role, setRole] = useState(member?.role ?? 'SUSTAINABILITY_ANALYST');
  const [reason, setReason] = useState('');
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [issued, setIssued] = useState<Issued>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { if (review || issued) heading.current?.focus(); }, [review, issued]);

  async function issue() {
    if (busy || issued || !review) return;
    setBusy(true);
    setError('');
    try {
      const path = 'admin/users' + (member ? '/' + member.id + '/reset-password' : '') +
        (tenant ? '?organizationId=' + tenant : '');
      const { data } = await api<Issued>(path, member
        ? { reason: reason.trim(), confirmed: true, accessVersion: member.accessVersion }
        : { fullName: name.trim(), email: email.trim(), role });
      setIssued(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return window.location.reload();
      setError(err instanceof ApiError ? message(err) :
        'The result is uncertain. Close and refresh users. If the password was lost, reissue it.');
    } finally {
      setBusy(false);
    }
  }

  return <dialog className={styles.dialog} ref={dialog} aria-labelledby="handoff-title"
    onCancel={event => { if (busy) event.preventDefault(); }}
    onClose={() => { close(); if (issued) refresh(); }}>
    <h2 ref={heading} tabIndex={-1} id="handoff-title">{issued ? 'Temporary password' :
      review ? 'Review account details' : member ? 'Reissue password' : 'Create user'}</h2>
    <p>{organization}</p>
    {issued ? <>
      <b>{issued.user.fullName} · {issued.user.email}</b>
      <p>Share this password privately. It appears only here and must be replaced at first sign-in.</p>
      <label>Temporary password<input readOnly autoComplete="off" value={issued.temporaryPassword}
        onFocus={event => event.target.select()}/></label>
      <p>Closing this window removes the password from view. No email was sent.</p>
      <button className="primary" onClick={() => dialog.current?.close()}>Done</button>
    </> : <>
      {member || review ? <div className={styles.summary}>
        <b>{name.trim()}</b>{email.trim()}<span>{roleNames[role]}</span>
        {member && review && <span>Reason · {reason.trim()}</span>}
      </div> : null}
      {member ? <>
        <p>The current password and existing sessions will stop working. The user must sign in again and choose a new password.</p>
        {!review && <label>Reason for reissue<textarea maxLength={500} rows={3} required value={reason}
          onChange={event => setReason(event.target.value)}/><small>Recorded in audit history. Omit passwords and private information.</small></label>}
      </> : !review ? <>
        <label>Full name<input required minLength={2} maxLength={120} value={name} onChange={event => setName(event.target.value)}/></label>
        <label>Employee email<input required type="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)}/></label>
        <label>Employee role<select value={role} onChange={event => setRole(event.target.value)}>
          {Object.entries(roleNames).filter(([key]) => key !== 'SYSTEM_ADMIN')
            .map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
      </> : <p>This creates an active account. Share the generated password privately with the employee.</p>}
      {error && <p className="alert" role="alert">{error}</p>}
      <div className={styles.actions}>
        <button disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
        {review && <button disabled={busy} onClick={() => { setReview(false); setError(''); }}>Back</button>}
        {review ? <button key="confirm" className="primary" disabled={busy || !!error} onClick={issue}>
          {busy ? 'Saving…' : member ? 'Confirm reissue' : 'Confirm creation'}</button> :
          <button key="review" className="primary" disabled={member ? !reason.trim() : name.trim().length < 2 || !email.trim()}
            onClick={() => {
              const invalid = dialog.current?.querySelector<HTMLInputElement>('input:invalid');
              if (invalid) invalid.reportValidity();
              else setReview(true);
            }}>Review details</button>}
      </div>
    </>}
  </dialog>;
}
