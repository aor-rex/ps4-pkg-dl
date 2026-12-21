/**
 * Cheap reachability probe for catalog PKG URLs.
 *
 * Sends a GET with `Range: bytes=0-0` (HEAD is unreliable on archive.org),
 * follows redirects, and tears the response down as soon as the status is
 * known. Only definitive answers block a download: 401 (needs login) and
 * 403/404/410 (gone). Timeouts, rate limits and 5xx are left to the
 * downloader, which has retries and reports the real error.
 */
const http = require('http');
const https = require('https');

const DEFAULT_TIMEOUT_MS = 15000;
const MAX_REDIRECTS = 5;
const CACHE_TTL_MS = 10 * 60 * 1000;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const cache = new Map(); // pkgUrl -> {at, result}

function isDirectUrl(url) {
  return /^https?:\/\//i.test(String(url || '').trim());
}

function classifyStatus(status) {
  if (status === 200 || status === 206) return { blocked: false, status };
  if (status === 401) {
    return {
      blocked: true,
      status,
      reason: 'archive.org requires login (HTTP 401) — sign in or paste a valid cookie in Settings → Library',
    };
  }
  if (status === 403 || status === 404 || status === 410) {
    return { blocked: true, status, reason: `PKG is no longer available (HTTP ${status})` };
  }
  // Rate limits / server errors are not proof the file is gone.
  return { blocked: false, status };
}

function requestOnce(url, { headers, timeoutMs }) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      done({ status: 0, error: 'invalid URL' });
      return;
    }
    const mod = parsed.protocol === 'https:' ? https : http;
    const req = mod.request(parsed, { method: 'GET', headers: { ...headers, Range: 'bytes=0-0' } }, (res) => {
      const status = res.statusCode;
      const location = res.headers.location || null;
      res.destroy();
      done({ status, location });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('timeout')));
    req.on('error', (error) => done({ status: 0, error: error.message }));
    req.end();
  });
}

async function probePkgUrl(url, { headers = {}, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  if (!isDirectUrl(url)) {
    return { blocked: true, status: null, reason: 'This catalog entry has no direct download URL' };
  }
  let current = String(url).trim();
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await requestOnce(current, { headers, timeoutMs });
    // Unreachable is not proof of anything: let the downloader retry it.
    if (!res.status) return { blocked: false, status: null };
    if (REDIRECTS.has(res.status) && res.location) {
      try {
        current = new URL(res.location, current).href;
      } catch {
        return { blocked: false, status: res.status };
      }
      continue;
    }
    return classifyStatus(res.status);
  }
  return { blocked: false, status: null };
}

/** Cached probe (10 min). Clear it when the login cookie changes. */
async function checkPkgUrl(url, options) {
  const key = String(url || '').trim();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.result;
  const result = await probePkgUrl(key, options);
  cache.set(key, { at: Date.now(), result });
  return result;
}

function clearAvailabilityCache() {
  cache.clear();
}

module.exports = {
  checkPkgUrl,
  probePkgUrl,
  classifyStatus,
  isDirectUrl,
  clearAvailabilityCache,
  DEFAULT_TIMEOUT_MS,
};
