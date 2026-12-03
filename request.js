// Gemini 호출 간격과 재시도 정책. 같은 출처의 탭에서는 Web Locks로 요청을 직렬화합니다.
(function (root) {
  function retryDelay(response, details, now = Date.now()) {
    const header = response.headers.get('Retry-After');
    const headerMs = header && (/^\d+(?:\.\d+)?$/.test(header)
      ? Number(header) * 1000 : Date.parse(header) - now);
    const delays = details.map(({ retryDelay }) =>
      Number(/^([0-9]+(?:\.[0-9]+)?)s$/.exec(retryDelay)?.[1]) * 1000 || 0);
    return Math.max(0, headerMs || 0, ...delays);
  }

  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', cancel);
        resolve();
      }, ms);
      function cancel() {
        clearTimeout(timer);
        reject(signal.reason);
      }
      signal?.addEventListener('abort', cancel, { once: true });
    });
  }

  function create({ fetch, storage, locks, report, now = Date.now, pause = sleep, random = Math.random }) {
    const deadlines = new Map();

    async function request(url, { body, signal, key, step = '', kind = 'models' }) {
      const bucket = 'gemini-next:' + kind;
      const interval = { video: 31000, audio: 31000, models: 1000 }[kind];
      async function execute() {
        for (let attempt = 0; attempt < 5; attempt++) {
          let left;
          while ((left = Math.max(deadlines.get(bucket) || 0, Number(storage.get(bucket)) || 0) - now()) > 0) {
            report({ step, wait: Math.ceil(left / 1000), attempt });
            await pause(Math.min(left, 1000), signal);
          }
          signal?.throwIfAborted();
          const defer = delay => {
            const next = now() + delay;
            deadlines.set(bucket, next);
            storage.set(bucket, String(next));
          };
          defer(interval);
          report({ step, wait: 0, attempt });
          const timeout = new AbortController();
          const cancel = () => timeout.abort(signal.reason);
          signal?.addEventListener('abort', cancel, { once: true });
          const timer = setTimeout(() => timeout.abort(), 180000);
          let error, delay = 0;
          try {
            const response = await fetch(url, {
              method: body ? 'POST' : 'GET', signal: timeout.signal,
              headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
              body: body ? JSON.stringify(body) : undefined
            });
            if (response.ok) return await response.json();
            const data = await response.json().catch(() => ({}));
            const details = data.error?.details || [];
            const violations = details.flatMap(detail => detail.violations || []);
            const quota = violations.map(v => v.quotaId || v.quotaMetric || '').join(' ');
            const message = data.error?.message || response.statusText || ('HTTP ' + response.status);
            error = Object.assign(new Error(message), {
              status: response.status, quota, step,
              daily: response.status === 429 && /per.?day|daily/i.test(quota + ' ' + message)
            });
            delay = retryDelay(response, details, now());
          } catch (cause) {
            signal?.throwIfAborted();
            error = Object.assign(new Error(timeout.signal.aborted ? 'API 응답 시간이 초과됐어요.' : 'API 연결이 끊겼어요.', { cause }), { step });
          } finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', cancel);
          }
          signal?.throwIfAborted();
          const status = error.status;
          if (error.daily || (status && status !== 408 && status !== 429 && status < 500)) throw error;
          const backoff = (status === 429 ? Math.min(120000, 61000 * 2 ** attempt) : 2000 * 2 ** attempt);
          const remaining = (deadlines.get(bucket) || 0) - now();
          defer(Math.max(delay, remaining, backoff + random() * 1000));
          if (attempt === 4 || delay > 300000) throw error;
        }
      }
      if (!locks) return execute();
      report({ step, queued: true });
      return locks.request(bucket, signal ? { signal } : {}, execute);
    }
    return request;
  }

  const api = { create, retryDelay };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GeminiRequest = api;
})(this);
