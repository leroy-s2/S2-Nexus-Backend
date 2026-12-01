export function validateApiOrigin(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('Set dominio to the full HTTPS API origin, e.g. https://api.your-domain.com'); }
  if (url.protocol !== 'https:' || url.origin !== value || url.username || url.password
    || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('dominio must be a public HTTPS origin without credentials, path or trailing slash');
  }
  return url.origin;
}
