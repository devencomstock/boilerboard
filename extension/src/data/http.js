// The only place BoilerBoard makes network requests. Enforces:
//   - requests go to purdue.brightspace.com and www.gradescope.com, nowhere else
//   - the logged-in browser session is used (credentials: 'include'); no tokens, no keys
//   - politeness: requests run one after another with a pause between them
const ALLOWED_HOSTS = new Set(['purdue.brightspace.com', 'www.gradescope.com']);

/** The session has expired (or was never logged in). Not an error to shout about. */
export class AuthError extends Error { constructor(msg = 'Not logged in') { super(msg); this.name = 'AuthError'; } }
export class HttpError extends Error { constructor(status, url) { super(`HTTP ${status}`); this.name = 'HttpError'; this.status = status; this.url = url; } }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {object} o
 * @param {number} [o.delayMs]   pause between requests
 * @param {Function} [o.fetchImpl] injectable for tests
 * @param {(entry: object) => void} [o.onDebug] receives { path, status, ms, sample } per request
 */
export function makeClient({ delayMs = 150, fetchImpl = (...a) => fetch(...a), onDebug = null } = {}) {
  let chain = Promise.resolve(); let count = 0;

  async function raw(url, { accept, method = 'GET', body = null, headers = {} }) {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !ALLOWED_HOSTS.has(u.hostname)) throw new Error('Blocked request to ' + u.hostname);
    const started = Date.now();
    let res;
    try {
      res = await fetchImpl(u.href, { method, body, credentials: 'include', redirect: 'follow', cache: 'no-store', headers: { Accept: accept, ...headers } });
    } catch (e) {
      onDebug?.({ path: u.pathname, status: 'network error', ms: Date.now() - started });
      throw new HttpError(0, u.pathname);
    }
    count++;
    const finalUrl = res.url ? new URL(res.url) : u;
    const text = await res.text();
    onDebug?.({ path: u.pathname, status: res.status, ms: Date.now() - started, sample: text.slice(0, 1500) });
    // Session expired: 401, or we were bounced to a login page / single sign-on on another host.
    const bounced = finalUrl.hostname !== u.hostname || /^\/(d2l\/login|login)\b/i.test(finalUrl.pathname) || /\/(saml|shibboleth|adfs|oauth2?)\b/i.test(finalUrl.pathname);
    if (res.status === 401 || bounced) throw new AuthError();
    if (!res.ok) throw new HttpError(res.status, u.pathname);
    return { text, contentType: res.headers.get('content-type') || '' };
  }

  // Serialize requests and pause between them.
  function queued(fn) {
    const run = chain.then(async () => { if (count) await sleep(delayMs); return fn(); });
    chain = run.catch(() => {});
    return run;
  }

  return {
    get requestCount() { return count; },
    /** GET JSON. An HTML reply where JSON was expected means we got a login page. */
    json(url) {
      return queued(async () => {
        const { text, contentType } = await raw(url, { accept: 'application/json' });
        if (/text\/html/i.test(contentType)) throw new AuthError();
        try { return JSON.parse(text); } catch { throw new HttpError(200, new URL(url).pathname); }
      });
    },
    html(url) { return queued(async () => (await raw(url, { accept: 'text/html' })).text); },
    post(url, body, headers = {}) { return queued(async () => (await raw(url, { accept: '*/*', method: 'POST', body, headers })).text); },
  };
}

/** Run `fn`; turn 403/404/other HTTP errors into `fallback` (auth errors still propagate). */
export async function soft(fn, fallback = null, onError = null) {
  try { return await fn(); } catch (e) {
    if (e instanceof AuthError) throw e;
    onError?.(e);
    return fallback;
  }
}
