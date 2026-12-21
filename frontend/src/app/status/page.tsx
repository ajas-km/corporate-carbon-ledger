'use client';

import styles from './status.module.css';
import { useEffect, useState } from 'react';

type Status = 'Checking' | 'Connected' | 'Unavailable';

export default function Home() {
  const [api, setApi] = useState<Status>('Checking');
  const [db, setDb] = useState<Status>('Checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      try {
        const res = await fetch('/api/v1/health', {
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        const result = await res.json();
        if (!result.meta?.requestId) throw new Error('Missing API response');
        if (controller.signal.aborted) return;
        setApi('Connected');
        setDb(res.ok && result.data?.database === 'connected' ? 'Connected' : 'Unavailable');
      } catch {
        if (controller.signal.aborted) return;
        setApi('Unavailable');
        setDb('Unavailable');
      }
    }
    void check();
    return () => controller.abort();
  }, [attempt]);

  return (
    <main className={styles.status}>
      <header><span aria-hidden="true">◒</span> Carbon Ledger</header>
      <section>
        <small>LOCAL WORKSPACE</small>
        <h1>System status</h1>
        <div role="status">
          <p>Ledger API <b>{api}</b></p>
          <p>MongoDB replica set <b>{api === 'Unavailable' ? 'Unknown' : db}</b></p>
        </div>
        {api === 'Unavailable' ? <aside>Start the backend and check again.</aside>
          : db === 'Unavailable' && <aside>Check Docker and wait for the database to start.</aside>}
        <button disabled={api === 'Checking'} onClick={() => {
          setApi('Checking');
          setDb('Checking');
          setAttempt(n => n + 1);
        }}>Check again</button>
      </section><a href="/">Return to Carbon Ledger</a>
    </main>
  );
}
