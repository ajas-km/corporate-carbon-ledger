function pause(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', cancel, { once: true });
  });
}

// Render can return a temporary HTML page while waking up. Never replay writes.
export async function startupRead(path: 'auth/me' | 'health', caller?: AbortSignal) {
  const deadline = AbortSignal.timeout(90_000);
  const signal = caller ? AbortSignal.any([caller, deadline]) : deadline;
  const delays = [2000, 4000, 8000, 12000, 12000, 12000, 12000, 12000];
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try {
      const response = await fetch('/api/v1/' + path, { signal, cache: 'no-store', credentials: 'same-origin' });
      const waking = [502, 503, 504].includes(response.status) ||
        (response.ok && response.headers.get('content-type')?.includes('text/html'));
      if (!waking || attempt === delays.length) return response;
      await response.body?.cancel();
    } catch (error) {
      if (signal.aborted || attempt === delays.length) throw error;
    }
    await pause(delays[attempt], signal);
  }
}
