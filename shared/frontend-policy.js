import { createHash } from 'node:crypto';

// Authorize any exact build-generated inline scripts rather than arbitrary code.
// The Vite frontend uses external modules, so its generated hash list is empty.
export function inlineScriptHashes(html) {
  return [...new Set([...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attributes, content]) => content && !/\ssrc\s*=/i.test(attributes))
    .map(([, , content]) => `sha256-${createHash('sha256').update(content).digest('base64')}`))].sort();
}

export function frontendPolicy(scriptHashes = [], frameAncestors = ["'none'"], { piAuth = false } = {}) {
  if (!Array.isArray(scriptHashes) || scriptHashes.some(value =>
    typeof value !== 'string' || !/^sha256-[A-Za-z0-9+/]{43}=$/.test(value))) {
    throw new Error('Invalid frontend script hashes. Rebuild the frontend.');
  }
  const scripts = ["'self'", ...new Set(scriptHashes.map(value => `'${value}'`))].join(' ');
  const piScript = piAuth ? ' https://sdk.minepi.com' : '';
  const piConnect = piAuth
    ? ' https://api.minepi.com https://sdk.minepi.com https://socialchain.app' : '';
  const frameSources = piAuth ? 'https://sdk.minepi.com https://sandbox.minepi.com' : "'self'";
  return `default-src 'self'; script-src ${scripts}${piScript}; style-src 'self'; img-src 'self' data:; connect-src 'self'${piConnect}; object-src 'none'; base-uri 'none'; form-action 'self'; frame-src ${frameSources} https://www.youtube-nocookie.com/embed/; frame-ancestors ${frameAncestors.join(' ')}`;
}

export function deploymentConfig(scriptHashes = [], previewPaths = [], options = {}) {
  // Pi's SDK recognizes the PiNet root as well as its subdomains as wrapper origins.
  const frameAncestors = options.piAuth
    ? ["'self'", 'https://pinet.com', 'https://*.pinet.com', 'https://*.minepi.com']
    : ["'none'"];
  return {
    version: 3,
    routes: [
      {
        src: '/.*',
        headers: {
          'Content-Security-Policy': frontendPolicy(scriptHashes, frameAncestors, options),
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
        },
        continue: true
      },
      { src: '/$', dest: '/index.html' },
      { src: '/privacy$', status: 308, headers: { Location: '/privacy/' } },
      { src: '/privacy/$', dest: '/privacy/index.html' },
      { src: '/profile$', status: 308, headers: { Location: '/profile/' } },
      { src: '/profile/$', dest: '/profile/index.html' },
      { src: '/settings$', status: 308, headers: { Location: '/settings/' } },
      { src: '/settings/$', dest: '/settings/index.html' },
      ...previewPaths.map(path => ({ src: `^${path.slice(0, -1)}/?$`, dest: `${path}index.html` })),
      // Dynamic hire records share one pre-rendered account shell.
      { src: '^/hires/[A-Za-z0-9_-]+/?$', dest: '/hires/detail/index.html' },
      // Dynamic activity events share one pre-rendered account shell.
      { src: '^/activity/(?!detail/?$)[A-Za-z0-9_-]+/?$', dest: '/activity/detail/index.html' },
      // Dynamic transaction records share one pre-rendered account shell.
      { src: '^/transactions/(?!detail/?$)[A-Za-z0-9_-]+/?$', dest: '/transactions/detail/index.html' },
      { handle: 'filesystem' },
      { src: '/.*', status: 404, dest: '/404.html' }
    ],
    cache: ['node_modules/.vite/**']
  };
}
