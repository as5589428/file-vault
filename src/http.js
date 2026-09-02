/* Small HTTP helpers shared by the route modules. */

/**
 * Content-Disposition that survives non-ASCII filenames: a plain ASCII
 * fallback plus the RFC 5987 UTF-8 form that modern browsers prefer.
 */
export function contentDisposition(type, name) {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/**
 * Express 4 does not forward a rejected promise to the error handler, so every
 * async route body gets wrapped instead of relying on that.
 */
export function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}
