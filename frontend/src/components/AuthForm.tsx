import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { api, Identity, message } from '../lib/api';
import Brand from './Brand';
import { demoLabel, hostedDemo } from '../lib/demo';

function Password({ name, label, fresh = false }: { name: string; label: string; fresh?: boolean }) {
  const [visible, setVisible] = useState(false);
  return <div>
    <label htmlFor={name}>{label}</label>
    <div className="secret">
      <input name={name} id={name} type={visible ? 'text' : 'password'}
        autoComplete={fresh ? 'new-password' : 'current-password'} required minLength={8} maxLength={128}
        placeholder={fresh ? 'Choose a password' : 'Enter your password'} />
      <button type="button" aria-label={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()}
        aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? 'Hide' : 'Show'}</button>
    </div>
  </div>;
}

type Props = {
  mode: 'login' | 'register' | 'change-password';
  identity: Identity | null;
  signOut: () => Promise<void>;
  notice: string;
  signedOut: boolean;
  checking: boolean;
  connection: React.ReactNode;
};

export default function AuthForm({ mode, identity, signOut, notice, signedOut, checking, connection }: Props) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const joining = mode === 'register';
  const changing = mode === 'change-password';
  const forced = identity?.user.mustChangePassword;
  const title = joining ? 'Create a workspace' : changing ? 'Change your password' : 'Welcome back';
  const action = joining ? 'Create workspace' : changing ? 'Update password' : 'Sign in';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || checking) return;
    const body = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    if (changing && body.newPassword !== body.confirm) return setError('The new passwords do not match.');
    delete body.confirm;
    setError('');
    setBusy(true);
    try {
      const { data } = await api<Identity>('auth/' + mode, body);
      window.location.replace(data.user.mustChangePassword ? '/change-password' : '/dashboard');
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  return <main className="auth">
    <aside className="scene">
      <Brand />
      <div className="story">
        <span className="eyebrow">Scope 3 · Spend-based estimates</span>
        <h2>Trace emissions<br/>back to spend.</h2>
        <p>Follow each estimate from the original invoice to the emission factor behind it.</p>
      </div>
    </aside>
    <div className="pane">
      <div className="formWrap">
        <h1>{title}</h1>
        {signedOut && mode === 'login' && !error && !notice && <p role="status">You have signed out.</p>}
        <p className="intro">{joining ? 'Register your organization as its first administrator.'
          : changing ? (forced ? 'Replace your temporary password to continue.' : 'Choose a new password for your account.')
          : 'Sign in to your organization’s workspace.'}</p>
        <form onSubmit={submit}>
          {joining && <>
            <label>Full name<input name="fullName" autoComplete="name" required minLength={2} maxLength={120}/></label>
            <label>Organization name<input name="organizationName" autoComplete="organization" required minLength={2} maxLength={160}/></label>
            <div className="pair">
              <label>Country code<input name="country" autoComplete="country" defaultValue="IN" required minLength={2} maxLength={4}/></label>
              <label>Base currency<select name="baseCurrency" defaultValue="INR">
                {['INR', 'USD', 'EUR'].map(code => <option key={code}>{code}</option>)}
              </select></label>
            </div>
          </>}
          {changing ? <>
            <span className="account">{identity?.user.email}</span>
            <Password name="currentPassword" label={forced ? 'Temporary password' : 'Current password'}/>
            <Password name="newPassword" label="New password" fresh/>
            <Password name="confirm" label="Confirm new password" fresh/>
          </> : <>
            <label>Email address<input type="email" name="email" autoComplete="username" placeholder="you@company.com" required maxLength={254}/></label>
            <Password name="password" label="Password" fresh={joining}/>
          </>}
          {(joining || changing) && <small>Use at least 8 characters, including an uppercase letter and a number.</small>}
          {(error || notice) && <div className="alert" role="alert">{error || notice}</div>}
          {connection}
          <button className="primary" disabled={busy || checking} aria-busy={busy || checking}>
            {busy ? (mode === 'login' ? 'Signing in…' : 'Please wait…') : action}
            {busy || checking ? <span className="authSpinner" aria-hidden="true"/> : <span aria-hidden="true">→</span>}
          </button>
        </form>
        <div className="switch">{changing
          ? <>{!forced && <Link href="/dashboard">Back to workspace</Link>} <button disabled={busy} onClick={signOut}>Sign out</button></>
          : joining ? <>Already registered? <Link href="/login">Sign in</Link></>
          : hostedDemo ? 'Need access? Contact your administrator.'
          : <>New organization? <Link href="/register">Create a workspace</Link></>}</div>
      </div>
      <footer>{demoLabel} <span>·</span> <a href="/status">System status</a></footer>
    </div>
  </main>;
}
