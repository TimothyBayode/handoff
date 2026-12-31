import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { deploymentConfig, frontendPolicy, inlineScriptHashes } from '../shared/frontend-policy.js';

test('Vercel uses the static frontend export and generated deployment configuration', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.equal(config.outputDirectory, 'frontend/out');
  assert.equal(config.framework, null);
  assert.equal(config.buildCommand, 'npm run build:vercel');
  assert.equal(config.routes, undefined);
  const output = deploymentConfig();
  assert.equal(output.version, 3);
  assert.deepEqual(output.routes.slice(-2), [{handle:'filesystem'}, {src:'/.*',status:404,dest:'/404.html'}]);
  assert.equal(output.routes[0].src, '/.*');
  assert.equal(output.routes[0].continue, true);
  const csp = output.routes[0].headers['Content-Security-Policy'];
  assert.ok(output.routes.some(route => route.src === '^/hires/[A-Za-z0-9_-]+/?$' && route.dest === '/hires/detail/index.html'));
  assert.ok(output.routes.some(route =>
    route.src === '^/activity/(?!detail/?$)[A-Za-z0-9_-]+/?$' && route.dest === '/activity/detail/index.html'));
  assert.ok(output.routes.some(route =>
    route.src === '^/transactions/(?!detail/?$)[A-Za-z0-9_-]+/?$' && route.dest === '/transactions/detail/index.html'));
  assert.ok(deploymentConfig([], ['/ask/']).routes.some(route =>
    route.src === '^/ask/?$' && route.dest === '/ask/index.html'));
  assert.ok(deploymentConfig([], ['/auth/desktop/']).routes.some(route =>
    route.src === '^/auth/desktop/?$' && route.dest === '/auth/desktop/index.html'));
  assert.ok(deploymentConfig([], ['/privacy-policy/', '/terms-of-use/']).routes.some(route =>
    route.src === '^/privacy-policy/?$' && route.dest === '/privacy-policy/index.html'));
  assert.ok(deploymentConfig([], ['/privacy-policy/', '/terms-of-use/']).routes.some(route =>
    route.src === '^/terms-of-use/?$' && route.dest === '/terms-of-use/index.html'));
  const entryServer = await readFile(new URL('../frontend/src/entry-server.tsx', import.meta.url), 'utf8');
  assert.match(entryServer, /'\/ask\/'/);
  assert.match(entryServer, /'\/auth\/desktop\/'/);
  assert.match(entryServer, /'\/privacy-policy\/'/);
  assert.match(entryServer, /'\/terms-of-use\/'/);
  assert.match(csp, /script-src 'self'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
  assert.match(csp, /frame-src 'self' https:\/\/www\.youtube-nocookie\.com\/embed\/;/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.doesNotMatch(csp, /sdk\.minepi\.com/);
  const commerceHeaders = deploymentConfig([], [], { piAuth: true }).routes[0].headers;
  const commerceCsp = commerceHeaders['Content-Security-Policy'];
  assert.match(commerceCsp, /script-src 'self' https:\/\/sdk\.minepi\.com;/);
  assert.match(commerceCsp, /connect-src 'self' https:\/\/api\.minepi\.com https:\/\/sdk\.minepi\.com https:\/\/socialchain\.app;/);
  assert.match(commerceCsp, /frame-src https:\/\/sdk\.minepi\.com https:\/\/sandbox\.minepi\.com https:\/\/www\.youtube-nocookie\.com\/embed\/;/);
  assert.match(commerceCsp, /frame-ancestors 'self' https:\/\/pinet\.com https:\/\/\*\.pinet\.com https:\/\/\*\.minepi\.com$/);
  assert.equal(commerceHeaders['X-Frame-Options'], undefined);
  assert.doesNotMatch(commerceCsp, /unsafe-inline|unsafe-eval|http:\/\//);
  assert.equal(output.routes[0].headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(output.routes[0].headers['X-Frame-Options'], undefined);
});

test('inline scripts are authorized by their exact hashes only', () => {
  const code = 'window.handoffReady=true;';
  const hash = `sha256-${createHash('sha256').update(code).digest('base64')}`;
  const html = `<script src="/external.js"></script><script>${code}</script><script>${code}</script>`;
  assert.deepEqual(inlineScriptHashes(html), [hash]);
  const policy = frontendPolicy([hash]);
  assert.ok(policy.includes(`'${hash}'`));
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);
  assert.notDeepEqual(inlineScriptHashes(`<script>${code} </script>`), [hash]);
  assert.throws(() => frontendPolicy(["'unsafe-inline' ; connect-src *"]));
});

test('frontend uses Vite, React, TypeScript, and Tailwind without a global reset', async () => {
  const config = await readFile(new URL('../frontend/vite.config.ts', import.meta.url), 'utf8');
  assert.match(config, /@vitejs\/plugin-react/);
  assert.match(config, /@tailwindcss\/vite/);
  assert.match(config, /outDir: 'out'/);
  assert.match(config, /appType: 'custom'/);
  const css = await readFile(new URL('../frontend/src/tailwind.css', import.meta.url), 'utf8');
  assert.match(css, /tailwindcss\/utilities\.css/);
  assert.doesNotMatch(css, /@import\s+['"]tailwindcss(?:\/preflight\.css)?['"]/);
  const html = await readFile(new URL('../frontend/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /Analytics|@vercel\/analytics/);
  const marketplace = await readFile(new URL('../frontend/src/components/marketplace.tsx', import.meta.url), 'utf8');
  const profileMenu = await readFile(new URL('../frontend/src/components/profile-menu.tsx', import.meta.url), 'utf8');
  const personAvatar = await readFile(new URL('../frontend/src/person-avatar.ts', import.meta.url), 'utf8');
  const accountPage = await readFile(new URL('../frontend/src/pages/account.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(profileMenu, /https?:\/\/|\/placeholder-user\.jpg/);
  assert.doesNotMatch(profileMenu, /guestAvatarUrl|Connect wallet/);
  assert.doesNotMatch(personAvatar, /preview-guest|guestAvatarUrl/);
  assert.doesNotMatch(accountPage, /Guest profile|guestAvatarUrl|You’re browsing Handoff as a guest/);
  assert.doesNotMatch(marketplace, /https?:\/\//);
});

test('privacy policy and terms of use pages cover hosted data practices and footer links', async () => {
  const footer = await readFile(new URL('../frontend/src/components/site-footer.tsx', import.meta.url), 'utf8');
  assert.match(footer, /<strong>Help<\/strong>.*href="\/privacy-policy\/">Privacy Policy<\/a>.*href="\/terms-of-use\/">Terms of Use<\/a>/);
  const header = await readFile(new URL('../frontend/src/components/landing-header.tsx', import.meta.url), 'utf8');
  const landing = await readFile(new URL('../frontend/src/pages/landing.tsx', import.meta.url), 'utf8');
  const layout = await readFile(new URL('../frontend/src/components/policy-layout.tsx', import.meta.url), 'utf8');
  assert.match(header, /export default function LandingHeader/);
  assert.match(landing, /<LandingHeader \/>/);
  assert.match(layout, /<LandingHeader \/>/);
  assert.doesNotMatch(layout, /SiteHeader|topbar/);
  const privacy = await readFile(new URL('../frontend/src/pages/privacy-policy.tsx', import.meta.url), 'utf8');
  const terms = await readFile(new URL('../frontend/src/pages/terms-of-use.tsx', import.meta.url), 'utf8');
  assert.match(privacy, /HANDOFF_JOB_RETENTION_DAYS/);
  assert.match(privacy, /hosted AI provider/);
  assert.match(privacy, /Pi wallet passphrase/);
  assert.match(privacy, /never reads or receives your uploaded inputs or drafts/);
  assert.match(privacy, /href="\/terms-of-use\/"/);
  assert.match(terms, /one hosted job per credit/);
  assert.match(terms, /href="\/privacy-policy\/"/);
});

test('frontend source, assets and runtime versions match their recorded baseline', async () => {
  const reference = JSON.parse(await readFile(new URL('./fixtures/frontend-ui.json', import.meta.url), 'utf8'));
  const files = {
    marketplace: 'src/components/marketplace.tsx',
    styles: 'src/styles.css',
    landing: 'src/pages/landing.tsx',
    landingStyles: 'src/pages/landing/styles.css',
    privacy: 'src/pages/privacy.tsx',
    privacyPolicy: 'src/pages/privacy-policy.tsx',
    termsOfUse: 'src/pages/terms-of-use.tsx',
    notFound: 'src/pages/not-found.tsx',
    auth: 'src/pages/auth/index.tsx',
    authStyles: 'src/pages/auth/styles.css',
    piAuth: 'src/pi-auth.ts'
  };
  for (const [name, path] of Object.entries(files)) {
    const content = (await readFile(new URL(`../frontend/${path}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
    assert.equal(createHash('sha256').update(content).digest('hex'), reference.fingerprints[name], `${name} changed from the recorded frontend baseline`);
  }
  for (const [name, digest] of Object.entries(reference.assets)) {
    const content = await readFile(new URL(`../frontend/public/${name}`, import.meta.url));
    assert.equal(createHash('sha256').update(content).digest('hex'), digest, `${name} changed`);
  }
  const lock = JSON.parse(await readFile(new URL('../package-lock.json', import.meta.url), 'utf8'));
  for (const [name, version] of Object.entries(reference.versions)) assert.equal(lock.packages[`node_modules/${name}`].version, version);
  assert.equal(lock.packages['node_modules/next'], undefined);
});

test('Docker builds the frontend before copying only the export into the runtime image', async () => {
  const docker = (await readFile(new URL('../Dockerfile', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  const [build, runtime] = docker.split('FROM node:24-bookworm-slim\n');
  assert.match(build, /COPY frontend \.\/frontend/);
  assert.match(build, /COPY scripts\/build\.mjs \.\/scripts\/build\.mjs/);
  assert.match(build, /COPY shared\/frontend-policy\.js \.\/shared\/frontend-policy\.js/);
  assert.match(build, /RUN npm run build/);
  assert.match(runtime, /npm ci --omit=dev/);
  assert.match(runtime, /COPY --from=build \/app\/frontend\/out \.\/frontend\/out/);
  assert.doesNotMatch(runtime, /COPY public/);
});
