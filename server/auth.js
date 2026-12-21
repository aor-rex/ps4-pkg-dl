/**
 * archive.org sign-in: exchange an email + password for the logged-in cookie.
 *
 * The official `ia` CLI does the same against the xauthn service (an internal
 * endpoint, not a documented public API). The password is used once, in
 * memory, and never persisted or logged.
 */
const axios = require('axios');
const { normalizeCookieHeader } = require('./cookies');

const XAUTHN_URL = 'https://archive.org/services/xauthn/?op=login';
const LOGIN_TIMEOUT_MS = 30000;

/** {cookies: {'logged-in-user', 'logged-in-sig'}} -> "logged-in-user=…; logged-in-sig=…" */
function cookieFromAuthValues(values) {
  const cookies = (values && values.cookies) || {};
  const user = cookies['logged-in-user'];
  const sig = cookies['logged-in-sig'];
  if (!user || !sig) return '';
  return normalizeCookieHeader(`logged-in-user=${user}; logged-in-sig=${sig}`);
}

async function defaultPost({ email, password }) {
  const body = new URLSearchParams({ email, password }).toString();
  const res = await axios.post(XAUTHN_URL, body, {
    timeout: LOGIN_TIMEOUT_MS,
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      'User-Agent': 'ps4-pkg-dl/0.1.0',
    },
  });
  return res.data;
}

/**
 * @returns {Promise<{cookie: string, screenname: string|null}>}
 * @throws {Error} readable reason on bad credentials / network failure
 */
async function signInToArchive({ email, password, post = defaultPost }) {
  const clean = String(email || '').trim();
  if (!clean || !password) throw new Error('Email and password are required');

  let data;
  try {
    data = await post({ email: clean, password: String(password) });
  } catch (error) {
    const payload = error && error.response && error.response.data;
    const reason = payload && ((payload.values && payload.values.reason) || payload.error);
    if (reason) throw new Error(String(reason));
    const status = error && error.response && error.response.status;
    throw new Error(status ? `archive.org login failed (HTTP ${status})` : `archive.org unreachable: ${error.message}`);
  }

  if (!data || data.success !== true) {
    const reason = (data && data.values && data.values.reason) || (data && data.error) || 'invalid email or password';
    throw new Error(String(reason));
  }

  const values = data.values || {};
  const cookie = cookieFromAuthValues(values);
  if (!cookie) throw new Error('archive.org accepted the login but returned no session cookie');

  return {
    cookie,
    screenname: (values.general && values.general.screenname) || null,
  };
}

module.exports = { signInToArchive, cookieFromAuthValues, XAUTHN_URL };
