/**
 * Normalize an archive.org cookie header pasted from DevTools.
 *
 * DevTools' cookie table copies as `name:"value"` (colon separator, quoted
 * values); the HTTP header needs `name=value`. Well-formed input passes
 * through untouched, and values may contain `=` (base64 padding).
 */
function normalizeCookieHeader(cookie) {
  const raw = String(cookie || '').trim();
  if (!raw) return '';
  return raw
    .split(';')
    .map((part) => {
      const p = part.trim();
      if (!p) return '';
      const colon = p.indexOf(':');
      const equals = p.indexOf('=');
      const sep = colon !== -1 && (equals === -1 || colon < equals) ? colon : equals;
      if (sep === -1) return '';
      const name = p.slice(0, sep).trim();
      const value = p
        .slice(sep + 1)
        .trim()
        .replace(/^"|"$/g, '');
      return name ? `${name}=${value}` : '';
    })
    .filter(Boolean)
    .join('; ');
}

module.exports = { normalizeCookieHeader };
