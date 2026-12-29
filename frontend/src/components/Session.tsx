'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError, Identity, message } from '../lib/api';
import AuthForm from './AuthForm';
import Workspace from './Workspace';
import { hostedDemo, startupNotice } from '../lib/demo';

type Page = 'login' | 'register' | 'change-password' | 'dashboard';

export default function Session({ page }: { page: Page }) {
  const router = useRouter();
  const [identity, setIdentity] = useState<Identity | null>();
  const [error, setError] = useState('');
  const [signedOut, setSignedOut] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let pending: AbortController;
    async function restore() {
      pending?.abort();
      pending = new AbortController();
      const { signal } = pending;
      try {
        const { data } = await api<Identity>('auth/me', undefined, signal);
        if (signal.aborted) return;
        if (data.user.mustChangePassword && page !== 'change-password') {
          setIdentity(undefined);
          return router.replace('/change-password');
        }
        if (page === 'login' || page === 'register') return router.replace('/dashboard');
        setIdentity(data);
        setError('');
      } catch (err) {
        if (signal.aborted) return;
        setIdentity(undefined);
        if (err instanceof ApiError && [401, 403].includes(err.status)) {
          if (page === 'dashboard' || page === 'change-password') return router.replace('/login');
          if (page === 'login' && err.status === 401 && window.location.hash === '#signed-out') {
            setSignedOut(true);
            window.history.replaceState(window.history.state, '', '/login');
          }
          setIdentity(null);
          setError(err.status === 403 ? message(err) : '');
        } else setError(message(err));
      }
    }
    void restore();
    const refresh = () => { if (document.visibilityState === 'visible') void restore(); };
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) void restore(); };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', onShow);
    return () => {
      pending.abort();
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', onShow);
    };
  }, [attempt, page, router]);

  async function signOut() {
    try {
      await api('auth/logout', {});
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        setError(message(err));
        return;
      }
    }
    setIdentity(undefined);
    window.location.replace('/login#signed-out');
  }

  if (identity === undefined) return <main className="loading" role="status">
    {error || (hostedDemo
      ? <><strong>Preparing your workspace…</strong><span>{startupNotice}</span></>
      : 'Checking your session…')}
    {error && <><button onClick={() => { setError(''); setAttempt(attempt + 1); }}>Retry</button>
      <a href="/status">System status</a></>}
  </main>;
  if (page === 'dashboard') return identity && <Workspace key={identity.user.id + identity.user.role}
    updateBasis={(country, baseCurrency) => setIdentity(current => current?.user.id === identity.user.id
      ? { ...current, organization: { ...current.organization, country, baseCurrency } } : current)}
    identity={identity} signOut={signOut} error={error} />;
  return <AuthForm mode={page} identity={identity} signOut={signOut} notice={error} signedOut={signedOut} />;
}
