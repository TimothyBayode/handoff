import { createCommerceApp } from './app.js';
import { HandoffError } from '../errors.js';

const prefix = '/api/commerce';
const segment = '[A-Za-z0-9_-]{1,120}';
const pathPattern = `${segment}(?:/${segment})*`;
const routePattern = new RegExp(`^${pathPattern}$`);
export const commerceRoute = {
  src: `^${prefix}/(${pathPattern})$`,
  dest: `${prefix}?relay_route=$1`
};

function reply(res, status, code, error) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify({code,error}));
}

let app;
export default function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const rewrite = url.searchParams.getAll('relay_route');
    const path = url.pathname.startsWith(`${prefix}/`) ? url.pathname.slice(prefix.length + 1)
      : url.pathname === prefix && rewrite.length === 1 ? rewrite[0] : null;
    if (!path || !routePattern.test(path)) return reply(res,404,'NOT_FOUND','This account endpoint was not found.');
    req.url = `/${path}`;
    app ||= createCommerceApp();
    return app(req, res);
  } catch (error) {
    // Configuration messages are operator guidance such as "Set HANDOFF_PI_NETWORK to ...".
    // They never contain secret values, and hiding them makes a bad deployment undebuggable.
    const detail = error instanceof HandoffError && error.code === 'BAD_CONFIG'
      ? error.message : 'Handoff accounts need a valid operator configuration.';
    if (detail !== error?.message) console.error('Commerce configuration failed:', error);
    return reply(res,503,'CONFIGURATION_REQUIRED',detail);
  }
}
