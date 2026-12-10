import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import express from 'express';
import { createApp } from '../server/app.js';
import { openStore } from '../server/store.js';

await readFile('frontend/out/index.html');
const scriptHashes = JSON.parse(await readFile('frontend/out/.handoff-csp.json', 'utf8'));
const deployment = JSON.parse(await readFile('.vercel/output/config.json', 'utf8'));
let puppeteer;
try { puppeteer = (await import(process.env.HANDOFF_PUPPETEER_PATH || 'puppeteer')).default; }
catch {
  const root = execFileSync('npm',['root','-g'],{encoding:'utf8'}).trim();
  puppeteer = (await import(pathToFileURL(`${root}/puppeteer/lib/puppeteer/puppeteer.js`).href)).default;
}
const browser = await puppeteer.launch({headless:true, pipe:true, timeout:30_000, protocolTimeout:30_000,
  executablePath:process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
  args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
await mkdir('probe-shots',{recursive:true});
const store = openStore();
const { app, service } = createApp({store});
const server = await new Promise(resolve => { const server = app.listen(0,'127.0.0.1',() => resolve(server)); });
const base = `http://127.0.0.1:${server.address().port}`;
let checks = 0;
function verify(value,message) { assert.ok(value,message); checks++; console.log(`ok ${checks} - ${message}`); }
const errors = [];

function trackErrors(page, url) {
  const optionalResources = ['/favicon.ico', '/api/commerce/session'].map(path => new URL(path, url).href);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const source = message.location().url;
    const text = message.text();
    // A standalone catalogue may have neither the optional icon nor a commerce service.
    if (optionalResources.includes(source) && /^Failed to load resource:.*\b404\b/.test(text)) return;
    errors.push(`${source || url}: ${text}`);
  });
}

async function checkLanding(url, label) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    trackErrors(page, url);
    const videoUrl = 'https://www.youtube-nocookie.com/embed/H63Xy5sCnKU';
    // Exercise the iframe and CSP without depending on YouTube's availability.
    await page.setRequestInterception(true);
    page.on('request', request => request.url() === videoUrl
      ? request.respond({ contentType: 'text/html', body: '<!doctype html><title>Video preview</title>' })
      : request.continue());
    await page.setViewport({width:390,height:844});
    await page.setJavaScriptEnabled(false);
    await page.goto(url,{waitUntil:'networkidle0'});
    verify(await page.title() === 'Handoff — AI Agents Marketplace' &&
      await page.$eval('.landing-hero h1', node => node.innerText.replace(/\s+/g, ' ').trim() === 'Hand off busywork to the right AI agent') &&
      (await page.$$('.agent-card')).length === 0,
    `${label}: the root URL renders the landing page without JavaScript`);
    verify(await page.$eval('.landing-hero .landing-cta', link => link.getAttribute('href') === '/agents/') &&
      await page.$eval('.landing-bar .landing-button--amber', link => link.getAttribute('href') === '/auth/') &&
      await page.$eval('.landing-comparison .landing-button--amber', link => link.getAttribute('href') === '/auth/') &&
      await page.$eval('.landing-benefit-callout .landing-cta', link => link.hash === '#how-it-works') &&
      await page.$$eval('.landing-nav a', ([howItWorks, ...otherLinks]) =>
        howItWorks?.getAttribute('href') === '#how-it-works' &&
        document.getElementById('how-it-works') !== null &&
        otherLinks.every(link => link.getAttribute('href') === '#')),
    `${label}: the landing page links to How it works, the agent catalogue and sign-in`);
    await page.$eval('.landing-video-frame', frame => frame.scrollIntoView());
    verify(await page.waitForFrame(frame => frame.url() === videoUrl),
      `${label}: the How Handoff Works video loads in its frame with the frontend security policy`);
    await Promise.all([
      page.waitForNavigation({waitUntil:'networkidle0'}),
      page.click('.landing-hero .landing-cta'),
    ]);
    verify(new URL(page.url()).pathname === '/agents/' && (await page.$$('.agent-card')).length === 12,
      `${label}: Browse agents opens the marketplace at /agents/`);

    await page.setJavaScriptEnabled(true);
    await Promise.all([
      page.waitForNavigation({waitUntil:'networkidle0'}),
      page.click('.topbar a[aria-label="Handoff home"]'),
    ]);
    verify(new URL(page.url()).pathname === '/' && await page.$('.landing-hero'),
      `${label}: the Handoff wordmark opens the landing page`);
    verify(await page.$('.landing [aria-label="Toggle color theme"]') === null &&
      await page.$eval('.landing', node => getComputedStyle(node).backgroundColor === 'rgb(239, 239, 239)'),
    `${label}: the landing page keeps its fixed styling regardless of the colour theme`);
  } finally { await context.close(); }
}

async function checkMarketplace(base, label) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const url = new URL('/agents/', base).href;
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  trackErrors(page, url);
  try {
    await page.setViewport({width:1280,height:1000});
    await page.goto(url,{waitUntil:'networkidle0'});
    verify(await page.$eval('.brand-wordmark', node => node.textContent === 'Handoff'), `${label}: the header shows the Handoff text wordmark`);
    verify(await page.$eval('link[rel~="icon"]', link => new URL(link.href).pathname === '/favicon.jpg'),
      `${label}: the page uses the shared Handoff favicon`);
    verify((await page.$$('.agent-card')).length === 12, `${label}: sample marketplace renders`);
    verify(await page.$eval('.results-count strong', node => node.textContent === '12'), `${label}: count reflects the displayed listings`);
    const guestAvatar = await page.$eval('.profile img', image => image.currentSrc);
    const authorAvatars = await page.$$eval('.agent-card .author img', images => images.map(image => image.currentSrc));
    verify(guestAvatar.startsWith('data:image/svg+xml'), `${label}: the profile displays a locally generated avatar`);
    verify(authorAvatars.length === 12 && authorAvatars.every(src => src.startsWith('data:image/svg+xml')) &&
      new Set(authorAvatars).size === authorAvatars.length, `${label}: sample authors have distinct locally generated avatars`);

    const searchInput = 'input[aria-label="Search agents"]';
    verify(await page.$eval(searchInput, node => node.closest('.search-box').nextElementSibling.matches('.filter-toggle')), `${label}: search and Filters sit together above the results`);
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyK');
    await page.keyboard.up('Control');
    await page.waitForSelector(`${searchInput}[aria-expanded="true"]`);
    verify(await page.$eval(searchInput, node => node === document.activeElement), `${label}: the keyboard shortcut opens and focuses search`);
    await page.type(searchInput, 'Domain');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 1);
    verify(await page.$eval('.agent-card h2', node => node.textContent === 'Domain Idea Generator'), `${label}: the search field updates the agent grid as you type`);
    verify(await page.$eval('.search-suggestion-list [role="option"] strong', node => node.textContent === 'Domain Idea Generator'), `${label}: live agent suggestions appear below the search field`);
    await page.type(searchInput, ' no-such-agent');
    await page.waitForSelector('.empty-state');
    verify(await page.$eval('.empty-state', node => node.textContent.includes('No agents found')), `${label}: empty search results are handled`);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.search-suggestions', {hidden:true});
    await page.click('.empty-state button');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 12);

    await page.click('[aria-label="Show filters"]');
    await page.waitForSelector('.filters-popover:not([hidden])', {visible:true});
    await page.click('.filter-option input[aria-label="Marketing"]');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 4);
    await page.click('.filter-option input[aria-label="Premium"]');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 2);
    verify(await page.$$eval('.pricing-badge', nodes => nodes.every(node => node.textContent === 'Premium')), `${label}: category and pricing filters combine`);
    await page.click('.clear-button');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 12);
    await page.click('.filter-actions button:nth-child(2)');
    await page.waitForSelector('.filters-popover', {hidden:true});
    verify(await page.$eval('.sort-value span', node => node.textContent === 'Top rated'), `${label}: Filters offers the Top rated shortcut`);

    async function selectSort(value) {
      await page.click('.sort-value');
      const option = await page.waitForSelector(`.sort-menu button[aria-label="${value}"]`, {visible:true});
      await option.click();
      await page.waitForSelector('.sort-menu', {hidden:true});
    }
    for (const sort of ['Top rated', 'Most popular']) {
      await selectSort(sort);
      await page.waitForFunction(() => document.querySelector('.agent-card h2').textContent === 'Domain Idea Generator');
      verify(await page.$eval('.agent-card h2', node => node.textContent === 'Domain Idea Generator'), `${label}: ${sort} sorting works`);
    }
    await selectSort('Relevance');
    await page.waitForFunction(() => document.querySelector('.agent-card h2').textContent === 'Buyer Persona Builder');
    await page.click('.save-button');
    await page.waitForSelector('.save-button[aria-pressed="true"]');
    await page.click('[aria-label="Show filters"]');
    await page.waitForSelector('.filters-popover:not([hidden])', {visible:true});
    await page.click('.filter-actions button');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 1);
    verify(await page.$eval('.agent-card h2', node => node.textContent === 'Buyer Persona Builder'), `${label}: saved view shows only saved agents`);
    await page.click('.save-button');
    await page.waitForSelector('.empty-state');
    await page.click('.clear-saved');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 12);

    await page.click('[aria-label="List view"]');
    await page.waitForSelector('.agent-view-viewport:not([data-sliding]) .agent-grid.list-view');
    verify(await page.$eval('[aria-label="List view"]', node => node.getAttribute('aria-pressed') === 'true'), `${label}: list view is interactive`);
    verify(await page.$$eval('.agent-card .author img', (images, avatars) =>
      images.length === avatars.length && images.every((image, index) => image.src === avatars[index]), authorAvatars), `${label}: authors keep their avatars across Grid and List`);
    await page.click('[aria-label="Grid view"]');
    await page.waitForSelector('.agent-view-viewport:not([data-sliding]) .agent-grid:not(.list-view)');

    await page.click('.agent-card .go-button');
    await page.waitForSelector('.agent-dialog[open]');
    for (const action of ['Like agent', 'Star agent']) {
      const button = `.dialog-actions button[aria-label="${action}"]`;
      const readCount = () => page.$eval(`${button} .dialog-action-count`, node =>
        Number(node.firstChild.textContent.replaceAll(',', '')));
      const initialCount = await readCount();
      await page.click(button);
      await page.waitForSelector(`${button}[aria-pressed="true"]`);
      verify(await readCount() === initialCount + 1, `${label}: ${action} increases its count`);
      await page.click(button);
      await page.waitForSelector(`${button}[aria-pressed="false"]`);
      verify(await readCount() === initialCount, `${label}: toggling ${action} off restores its count`);
    }
    await page.keyboard.press('Escape');
    await page.waitForSelector('.agent-dialog', {hidden:true});

    for (const width of [320,390,900,1280,1600]) {
      await page.setViewport({width,height:width < 600 ? 844 : 1000});
      await page.evaluate(() => scrollTo(0, 0));
      verify(await page.$eval('.topbar', node => {
        const { top, left, right } = node.getBoundingClientRect();
        return top === 0 && left === 0 && right === document.documentElement.clientWidth;
      }), `${label}: header reaches the top and both sides at ${width}px`);
      verify(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label}: no horizontal overflow at ${width}px`);
      await page.screenshot({path:`probe-shots/${label}-${width}.png`,fullPage:true});
      await page.click('.agent-card .go-button');
      await page.waitForSelector('.agent-dialog[open]');
      verify(await page.$eval('.agent-dialog', node => node.scrollWidth <= node.clientWidth), `${label}: details fit at ${width}px`);
      verify(await page.$eval('.dialog-launch', node => !node.disabled), `${label}: launch placeholder is clickable`);
      await page.click('.dialog-launch');
      verify(await page.$('.agent-dialog[open]') !== null, `${label}: clicking the launch placeholder keeps the preview open`);
      await page.keyboard.press('Escape');
      await page.waitForSelector('.agent-dialog', {hidden:true});
    }

    await page.setViewport({width:390,height:844});
    await page.goto(url, {waitUntil:'networkidle0'});
    verify(await page.$eval('.main-nav', node => {
      const style = getComputedStyle(node);
      const bounds = node.getBoundingClientRect();
      return style.position === 'fixed' && bounds.bottom <= innerHeight && bounds.bottom > innerHeight - 100 &&
        [...node.querySelectorAll('button')].every(button => button.hasAttribute('aria-label') &&
          getComputedStyle(button.querySelector('.nav-label')).display === 'none');
    }), `${label}: mobile navigation floats at the bottom and shows icons only`);
    await page.evaluate(async () => {
      scrollTo(0, 80);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    verify(await page.$eval('.main-nav', node => scrollY > 0 && !node.hasAttribute('data-scroll-hidden') &&
      getComputedStyle(node).opacity === '1'), `${label}: mobile navigation stays visible if the page restores its scroll position`);
    await page.click('.main-nav button[aria-label="Activity"]');
    await page.waitForSelector('.main-nav button[aria-label="Activity"][aria-pressed="true"]');
    await page.mouse.move(195, 450);
    await page.mouse.wheel({deltaY:240});
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.main-nav')).visibility === 'hidden');
    verify(await page.$eval('.main-nav', node => getComputedStyle(node).opacity === '0'), `${label}: mobile navigation fades out when scrolling down`);
    await page.mouse.wheel({deltaY:-60});
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.main-nav')).opacity === '1');
    verify(await page.evaluate(() => scrollY > 0), `${label}: mobile navigation returns on upward scroll before reaching the top`);
    await page.evaluate(() => scrollTo(0, 0));

    await page.click('[aria-label="Show filters"]');
    await page.waitForSelector('.filters-popover:not([hidden])', {visible:true});
    await page.click('.filter-option input[aria-label="Marketing"]');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 4);
    await page.click('[aria-label="Close filters"]');
    verify(await page.$eval('.filters-popover', node => node.hidden), `${label}: mobile filters open and close`);

    await page.click('.profile');
    const profileLink = '.profile-menu a[href="/profile/"]';
    await page.waitForSelector(profileLink, {visible:true});
    const menuAvatar = await page.$eval(`${profileLink} img`, image => image.src);
    await page.click(profileLink);
    await page.waitForSelector('.guest-profile img');
    verify(menuAvatar === guestAvatar && await page.$eval('.guest-profile img', (image, avatar) => image.src === avatar, guestAvatar), `${label}: the profile menu and page show the same guest avatar`);
    await page.goto(url, {waitUntil:'networkidle0'});
    verify(await page.$eval('.profile img', (image, avatar) => image.src === avatar, guestAvatar), `${label}: the guest avatar persists across page loads`);

    await page.click('.profile');
    const helpLink = '.profile-menu a[href="/privacy/#contact"]';
    await page.waitForSelector(helpLink, {visible:true});
    await page.click(helpLink);
    await page.waitForSelector('.privacy-page');
    verify(await page.$eval('main', node => node.textContent.includes('not encrypted')), `${label}: Help & Support opens the privacy page`);
    const sessionUrl = new URL('/api/commerce/session', url).href;
    verify(!requests.some(value => new URL(value).pathname.startsWith('/api/') && value !== sessionUrl),
      `${label}: the optional session lookup is the only preview API request`);
    // Embedded data: SVGs are assets, not third-party network requests.
    const externalRequests = requests.filter(value => {
      const request = new URL(value);
      return ['http:', 'https:'].includes(request.protocol) && request.origin !== new URL(url).origin;
    });
    verify(externalRequests.length === 0, `${label}: no third-party requests or analytics`);
  } finally { await context.close(); }
}

async function checkHires(base, label) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    const url = new URL('/agents/', base).href;
    trackErrors(page, url);
    await page.setViewport({width:1280,height:950});
    await page.goto(url, {waitUntil:'networkidle0'});
    await Promise.all([
      page.waitForNavigation({waitUntil:'networkidle0'}),
      page.click('.main-nav a[aria-label="My Hires"]'),
    ]);
    verify(await page.title() === 'My Hires — Handoff' &&
      await page.$eval('.hires-panel h1', heading => heading.textContent === 'My Hires') &&
      (await page.$$('.hire-live-card')).length === 5,
    `${label}: My Hires opens with active sample jobs`);
    await page.$$eval('.hire-filters button', buttons => buttons.find(button => button.textContent === 'Active').click());
    await page.waitForFunction(() => document.querySelectorAll('.hire-table tbody tr').length === 1);
    verify(await page.$('.hire-table [data-status="running"]') &&
      await page.$eval('.hire-summary-card > strong', node => node.textContent === '10'),
    `${label}: Active filters to Running without changing totals`);
    await page.type('[aria-label="Search hires"]', 'no matching hire');
    await page.waitForSelector('.hire-empty');
    await page.$$eval('.hire-ask > .hire-prompts button', buttons =>
      buttons.find(button => button.textContent === 'Show failed hires').click());
    await page.waitForSelector('.hire-table [data-status="failed"]');
    verify(await page.$eval('[aria-label="Search hires"]', input => input.value === ''),
      `${label}: Ask Handoff status shortcuts clear the search`);
    await page.setViewport({width:390,height:844});
    await page.waitForSelector('.hire-mobile-card', {visible:true});
    await Promise.all([
      page.waitForNavigation({waitUntil:'networkidle0'}),
      page.click('.hire-mobile-card'),
    ]);
    verify(new URL(page.url()).pathname === '/hires/outreach-review/' &&
      await page.$eval('.hire-detail-heading h1', node => node.textContent === 'Review the outbound email sequence'),
    `${label}: the mobile hire card opens its pre-rendered detail page`);
  } finally { await context.close(); }
}

async function checkAuth(url, label) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    const authUrl = new URL('/auth/', url);
    const requests = [];
    trackErrors(page, authUrl.href);
    page.on('request', request => requests.push(request.url()));
    await page.setViewport({width:1280,height:950});
    await page.goto(authUrl.href,{waitUntil:'networkidle0'});
    verify(await page.title() === 'Sign In — Handoff' &&
      await page.$eval('#auth-title', node => node.textContent === 'Sign In to Continue') &&
      await page.$eval('#auth-wallet-title', node => node.textContent === 'Choose your signin method'),
    `${label}: the auth route shows Sign In to Continue and the sign-in method hint`);
    const signInLabels = await page.$$eval('.auth-button-label', labels => labels.map(label => label.textContent.trim()));
    assert.deepEqual(signInLabels, ['Continue with Pi']);
    verify(await page.$$eval('.auth-button', buttons => buttons.length === 1 && buttons.every(button => {
      const style = getComputedStyle(button);
      const logo = button.querySelector('.auth-button-icon img');
      return logo !== null && logo.complete && logo.naturalWidth > 0 &&
        style.backgroundColor === 'rgb(255, 255, 255)' &&
        style.borderTopWidth === '0px' &&
        style.boxShadow !== 'none';
    })), `${label}: the Pi option shows the Pi logo on a white shadowed button with no border`);
    verify(await page.$eval('.auth-button-icon', icon => {
      const style = getComputedStyle(icon);
      return style.borderRadius === '50%' && style.overflow === 'hidden';
    }) && await page.$eval('.auth-button-icon img', image => new URL(image.src).pathname === '/auth/pi.png'),
    `${label}: the Pi logo sits in a circular container`);
    verify(await page.$$eval('.auth-avatar-marquee .auth-avatar-track', tracks =>
      tracks.length === 2 &&
      getComputedStyle(tracks[0]).animationDirection === 'reverse' &&
      getComputedStyle(tracks[1]).animationDirection === 'normal'),
    `${label}: the avatar strips scroll in opposite directions`);
    verify(await page.$$eval('.auth-avatar-marquee img', avatars =>
      avatars.length >= 24 && avatars.every(image => image.complete && image.naturalWidth > 0 &&
        image.src.startsWith('data:image/'))) &&
      await page.$eval('.auth-avatar-marquee .auth-avatar-track', track => {
        const style = getComputedStyle(track);
        return style.animationName === 'auth-avatar-scroll' &&
          style.animationIterationCount === 'infinite';
      }),
    `${label}: the bottom of the ad column shows the self-scrolling agent avatars`);
    verify(await page.$eval('.auth-button', button => !button.disabled) &&
      (await page.$$('.auth-soon')).length === 0,
    `${label}: only the Pi sign-in option is offered and it can be chosen`);
    verify((await page.$$('.auth-ad-art')).length === 0 &&
      await page.$$eval('.auth-ad img', images => images.length >= 24) &&
      await page.$eval('.auth-ad-copy h2', node => node.textContent === 'Find your next agent') &&
      await page.$eval('.auth-ad-view', link => {
        const style = getComputedStyle(link);
        return style.borderTopWidth === '0px' && style.boxShadow !== 'none' &&
          link.pathname === '/agents/' && !link.target;
      }) &&
      (await page.$$('.auth-ad-label')).length === 0,
    `${label}: the featured ad promotes the Handoff agent marketplace with a borderless shadowed View button`);
    verify(await page.evaluate(() => {
      const panel = document.querySelector('.auth-ad-panel').getBoundingClientRect();
      const middle = panel.left + panel.width / 2;
      return ['.auth-ad-copy h2', '.auth-ad-copy p', '.auth-ad-view'].every(selector =>
        [...document.querySelectorAll(selector)].every(node => {
          const rect = node.getBoundingClientRect();
          return Math.abs(rect.left + rect.width / 2 - middle) <= 1;
        }));
    }), `${label}: the ad copy is centred on the right column`);
    verify(await page.evaluate(() => {
      const panel = document.querySelector('.auth-ad-panel').getBoundingClientRect();
      const top = document.querySelector('.auth-ad-panel > .auth-ad').getBoundingClientRect().top;
      const marquees = document.querySelectorAll('.auth-avatar-marquee');
      const bottom = marquees[marquees.length - 1].getBoundingClientRect().bottom;
      return Math.abs((top + bottom) / 2 - (panel.top + panel.height / 2)) <= 1;
    }), `${label}: the ad column contents are centred vertically`);
    verify(await page.$eval('.auth-ad-panel', ads => {
      const wallet = ads.previousElementSibling.getBoundingClientRect();
      return ads.getBoundingClientRect().left === wallet.right;
    }), `${label}: the desktop auth page shows the ads beside the sign-in control`);
    verify(await page.$eval('.auth-agreement', node => node.textContent.startsWith('By connecting your Pi profile, you agree to our')) &&
      await page.$eval('.auth-agreement a[href="/privacy/"]', link => link.textContent === 'Privacy Policy') &&
      (await page.$$('.auth-exit')).length === 0,
    `${label}: the agreement names the Pi profile and the Exit control is gone`);
    verify(await page.evaluate(() =>
      document.documentElement.scrollHeight <= innerHeight &&
      document.documentElement.scrollWidth <= innerWidth &&
      document.querySelector('.auth-feedback').getBoundingClientRect().bottom <= innerHeight),
    `${label}: the desktop auth page fits one viewport without scrolling`);
    verify(await page.evaluate(() => {
      const panel = document.querySelector('.auth-access-panel').getBoundingClientRect();
      const middle = panel.left + panel.width / 2;
      return ['.auth-access-panel h1', '.auth-access-panel h2', '.auth-agreement', '.auth-wallets',
        '.auth-button'].every(selector => {
        const rect = document.querySelector(selector).getBoundingClientRect();
        return Math.abs(rect.left + rect.width / 2 - middle) <= 1;
      });
    }), `${label}: the left panel contents are centred on its horizontal middle`);
    verify(await page.evaluate(() => {
      const panel = document.querySelector('.auth-access-panel').getBoundingClientRect();
      const top = document.querySelector('.auth-access-panel h1').getBoundingClientRect().top;
      const bottom = document.querySelector('.auth-button').getBoundingClientRect().bottom;
      return Math.abs((top + bottom) / 2 - (panel.top + panel.height / 2)) <= 1;
    }), `${label}: the left panel contents are centred vertically`);

    await page.setViewport({width:320,height:640});
    verify(await page.$eval('.auth-ad-panel', ads => {
      const root = document.documentElement;
      return ads.getBoundingClientRect().top >= ads.previousElementSibling.getBoundingClientRect().bottom &&
        root.scrollWidth === root.clientWidth;
    }), `${label}: the auth panels stack without horizontal overflow on mobile`);

    verify(await page.$eval('.auth-feedback', node => node.textContent === '') &&
      !requests.some(value => new URL(value).pathname.startsWith('/api/')),
      `${label}: opening the auth page makes no backend request`);
  } finally { await context.close(); }
}

try {
  await checkLanding(base, 'local');
  await checkMarketplace(base, 'local');
  await checkHires(base, 'local');
  await checkAuth(base, 'local');
  verify(service.snapshot().runs.length === 0 && service.snapshot().imports.length === 0, 'browsing the marketplace does not run backend work');

  const staticApp = express();
  const staticRoot = resolve('.vercel/output/static');
  staticApp.use((_req, res, next) => { res.set(deployment.routes[0].headers); next(); });
  staticApp.use(express.static(staticRoot));
  staticApp.use((_req, res) => res.status(404).sendFile('404.html', { root: staticRoot }));
  const staticServer = await new Promise(resolve => { const server = staticApp.listen(0,'127.0.0.1',() => resolve(server)); });
  try {
    const previewBase = process.env.HANDOFF_PREVIEW_URL || `http://127.0.0.1:${staticServer.address().port}`;
    if (process.env.HANDOFF_PREVIEW_URL) assert.equal(new URL(previewBase).protocol,'https:');
    await checkLanding(previewBase, 'catalogue');
    await checkMarketplace(previewBase, 'catalogue');
    await checkHires(previewBase, 'catalogue');
    await checkAuth(previewBase, 'catalogue');
    for (const path of ['/api/workspace','/data/handoff.db','/server/store.js','/frontend/app/page.tsx','/.env','/.handoff-csp.json']) {
      const response = await fetch(previewBase + path);
      verify(response.status === 404, `public preview refuses ${path}`);
      verify((await response.text()).includes('Page not found'), `public preview returns its actual 404 page for ${path}`);
    }
    const response = await fetch(previewBase);
    const policy = response.headers.get('content-security-policy') || '';
    const scriptSources = policy.split(';').map(directive => directive.trim().split(/\s+/))
      .find(([directive]) => directive === 'script-src')?.slice(1) ?? [];
    const expectedSources = ["'self'", ...scriptHashes.map(hash => `'${hash}'`)];
    if (deployment.routes.some(route => route.dest?.startsWith('/api/commerce?'))) {
      expectedSources.push('https://sdk.minepi.com');
    }
    verify(scriptSources.length === expectedSources.length && expectedSources.every(source => scriptSources.includes(source)) &&
      !policy.includes('unsafe-inline') && !policy.includes('unsafe-eval'),
    'static frontend permits only the expected script sources and blocks arbitrary inline scripts');
    verify(response.headers.get('x-content-type-options') === 'nosniff', 'static frontend prevents MIME sniffing');
  } finally { await new Promise(resolve => staticServer.close(resolve)); }
  verify(errors.length === 0,`browser errors: ${errors.join(' | ') || 'none'}`);
  console.log(`PASS: ${checks} real-browser checks.`);
} finally {
  await browser.close();
  service.stop();
  await new Promise(resolve => server.close(resolve));
  store.close();
}
