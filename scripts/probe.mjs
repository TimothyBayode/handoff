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
  const optionalResources = ['/favicon.ico', '/api/commerce/session', '/api/commerce/agents', '/api/commerce/config', '/api/commerce/sample'].map(path => new URL(path, url).href);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const source = message.location().url;
    const text = message.text();
    // A standalone catalogue may have neither the optional icon nor a commerce service.
    // The loopback workspace answers the optional account lookups with 401.
    if (optionalResources.includes(source) && /^Failed to load resource:.*\b(401|404)\b/.test(text)) return;
    errors.push(`${source || url}: ${text}`);
  });
}

async function checkLanding(url, label) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    trackErrors(page, url);
    const videoUrl = 'https://www.youtube-nocookie.com/embed/EhQ0zR6wXG4';
    // Exercise the iframe and CSP without depending on YouTube's availability.
    await page.setRequestInterception(true);
    page.on('request', request => request.url() === videoUrl
      ? request.respond({ contentType: 'text/html', body: '<!doctype html><title>Video preview</title>' })
      : request.continue());
    await page.setViewport({width:390,height:844});
    await page.setJavaScriptEnabled(false);
    await page.goto(url,{waitUntil:'networkidle0'});
    verify(await page.title() === 'Handoff - AI Agents Marketplace' &&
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
    verify(await page.$eval('.landing', node =>
      !/\bsample\b|\bpreview-only\b/i.test(node.textContent) &&
      node.textContent.includes('hosted bots') &&
      node.textContent.includes('Live hire and payment records')),
    `${label}: the landing copy describes the live hosted bot catalogue and hire records`);
    await page.$eval('.landing-video-frame', frame => frame.scrollIntoView());
    verify(await page.waitForFrame(frame => frame.url() === videoUrl),
      `${label}: the How Handoff Works video loads in its frame with the frontend security policy`);
    await Promise.all([
      page.waitForNavigation({waitUntil:'networkidle0'}),
      page.click('.landing-hero .landing-cta'),
    ]);
    verify(new URL(page.url()).pathname === '/agents/' &&
      (await page.$$('.agent-card')).length === 0 &&
      await page.$eval('.empty-state strong', node => node.textContent === 'Hosted bot catalogue'),
    `${label}: Browse agents opens the hosted catalogue shell without hardcoded listings`);

    await page.setJavaScriptEnabled(true);
    await page.click('.topbar a[aria-label="Handoff home"]');
    await page.waitForSelector('.landing-hero');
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
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 4);
    verify(await page.$eval('.brand-wordmark', node => node.textContent === 'Handoff'), `${label}: the header shows the Handoff text wordmark`);
    verify(await page.$eval('link[rel~="icon"]', link => new URL(link.href).pathname === '/favicon.jpg'),
      `${label}: the page uses the shared Handoff favicon`);
    verify(requests.some(value => new URL(value).pathname === '/api/commerce/agents'),
      `${label}: the marketplace loads the hosted bot catalogue from the commerce API`);
    assert.deepEqual(
      await page.$$eval('.agent-card h2', nodes => nodes.map(node => node.textContent)),
      ['Follow-up Desk', 'Prospect Brief Desk', 'Recap Desk', 'Support Reply Desk'],
    );
    verify((await page.$$('.agent-card')).length === 4 && await page.$eval('.results-count strong', node => node.textContent === '4'),
      `${label}: the live catalogue renders four hosted bots and its real count`);
    verify(await page.$eval('.sample-compare-link', link =>
      link.getAttribute('href') === '/sample/' && link.textContent.includes('sample brief')),
    `${label}: the marketplace links to the shared sample comparison`);
    assert.deepEqual(
      await page.$$eval('.pricing-badge', nodes => nodes.map(node => node.textContent)),
      ['1.25 Pi', '1.5 Pi', '0.75 Pi', '1 Pi'],
    );
    assert.deepEqual(
      await page.$$eval('.agent-card .agent-category', nodes => nodes.map(node => node.textContent)),
      ['Productivity', 'Sales', 'Writing & Content', 'Customer Service'],
    );
    verify(await page.$('.profile') === null &&
      await page.$eval('.header-signin-button', node => node.getAttribute('href') === '/auth/' && node.textContent.trim() === 'Sign In'),
      `${label}: guests see the header sign-in control instead of a profile menu`);
    const authorAvatars = await page.$$eval('.agent-card .author img', images => images.map(image => image.currentSrc));
    verify(authorAvatars.length === 4 && authorAvatars.every(src => src.startsWith('data:image/svg+xml')),
      `${label}: hosted bot authors use the locally generated Handoff avatar`);
    const emblems = await page.$$eval('.agent-emblem', images => images.map(image => image.currentSrc));
    verify(emblems.length === 4 && emblems.every(src => src.startsWith('data:image/svg+xml')) && new Set(emblems).size === 4,
      `${label}: each hosted bot has a distinct locally generated avatar`);

    const searchInput = 'input[aria-label="Search agents"]';
    verify(await page.$eval(searchInput, node => node.closest('.search-box').nextElementSibling.matches('.filter-toggle')), `${label}: search and Filters sit together above the results`);
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyK');
    await page.keyboard.up('Control');
    await page.waitForSelector(`${searchInput}[aria-expanded="true"]`);
    verify(await page.$eval(searchInput, node => node === document.activeElement), `${label}: the keyboard shortcut opens and focuses search`);
    await page.type(searchInput, 'Recap');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 1);
    verify(await page.$eval('.agent-card h2', node => node.textContent === 'Recap Desk'), `${label}: the search field updates the agent grid as you type`);
    verify(await page.$eval('.search-suggestion-list [role="option"] strong', node => node.textContent === 'Recap Desk'), `${label}: live agent suggestions appear below the search field`);
    await page.type(searchInput, ' no-such-agent');
    await page.waitForSelector('.empty-state');
    verify(await page.$eval('.empty-state', node => node.textContent.includes('No agents found')), `${label}: empty search results are handled`);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.search-suggestions', {hidden:true});
    await page.click('.empty-state button');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 4);

    await page.click('[aria-label="Show filters"]');
    await page.waitForSelector('.filters-popover:not([hidden])', {visible:true});
    assert.deepEqual(
      await page.$$eval('.filter-section', sections => sections.map(section => ({
        title: section.querySelector('.filter-heading')?.textContent.trim(),
        options: [...section.querySelectorAll('.filter-option')].map(label => [
          label.querySelector('input')?.getAttribute('aria-label'),
          label.querySelector('.filter-count')?.textContent,
        ]),
      }))),
      [
        { title: 'Category', options: [['Customer Service', '1'], ['Productivity', '1'], ['Sales', '1'], ['Writing & Content', '1']] },
        { title: 'Price', options: [['0.75 Pi', '1'], ['1 Pi', '1'], ['1.25 Pi', '1'], ['1.5 Pi', '1']] },
      ],
    );
    verify(true, `${label}: filters list the live categories and Pi prices with counts`);
    await page.click('.filter-option input[aria-label="Sales"]');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 1);
    verify(await page.$eval('.agent-card h2', node => node.textContent === 'Prospect Brief Desk'), `${label}: category filters update the grid`);
    await page.click('.filter-option input[aria-label="Sales"]');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 4);
    await page.click('.filter-option input[aria-label="1.25 Pi"]');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 1);
    verify(await page.$eval('.agent-card h2', node => node.textContent === 'Follow-up Desk'), `${label}: price filters update the grid`);
    await page.click('.filter-option input[aria-label="1.25 Pi"]');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 4);
    await page.click('.clear-button');
    await page.waitForFunction(() => document.querySelectorAll('.filter-option input:checked').length === 0);
    await page.click('[aria-label="Close filters"]');
    await page.waitForSelector('.filters-popover', {hidden:true});
    verify(await page.$eval('.filters-popover', node => node.hidden), `${label}: filters clear and close`);

    async function selectSort(value) {
      await page.click('.sort-value');
      const option = await page.waitForSelector(`.sort-menu button[aria-label="${value}"]`, {visible:true});
      await option.click();
      await page.waitForSelector('.sort-menu', {hidden:true});
    }
    for (const [sort, first] of [
      ['Price: low to high', 'Recap Desk'],
      ['Price: high to low', 'Prospect Brief Desk'],
      ['Name A–Z', 'Follow-up Desk'],
    ]) {
      await selectSort(sort);
      await page.waitForFunction(title => document.querySelector('.agent-card h2')?.textContent === title, {}, first);
      verify(await page.$eval('.agent-card h2', (node, expected) => node.textContent === expected, first), `${label}: ${sort} sorting works`);
    }

    await page.click('.agent-card .save-button');
    await page.waitForSelector('.agent-card .save-button[aria-pressed="true"]');
    await page.click('[aria-label="Show filters"]');
    await page.waitForSelector('.filters-popover:not([hidden])', {visible:true});
    await page.click('.filter-actions button');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 1);
    verify(await page.$eval('.agent-card h2', node => node.textContent === 'Follow-up Desk'), `${label}: saved view shows only saved agents`);
    await page.click('.agent-card .save-button');
    await page.waitForSelector('.empty-state');
    verify(await page.$eval('.fill-state, .empty-state', node => node.textContent.includes('No agents found')), `${label}: removing the last saved agent shows the saved-view empty state`);
    await page.click('.clear-saved');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 4);

    await page.click('[aria-label="List view"]');
    await page.waitForSelector('.agent-view-viewport:not([data-sliding]) .agent-grid.list-view');
    verify(await page.$eval('[aria-label="List view"]', node => node.getAttribute('aria-pressed') === 'true'), `${label}: list view is interactive`);
    verify(await page.$$eval('.agent-card .author img', (images, avatars) =>
      images.length === avatars.length && images.every((image, index) => image.currentSrc === avatars[index]), authorAvatars),
    `${label}: authors keep their avatars across Grid and List`);
    await page.click('[aria-label="Grid view"]');
    await page.waitForSelector('.agent-view-viewport:not([data-sliding]) .agent-grid:not(.list-view)');

    await page.click('.agent-card .go-button');
    await page.waitForSelector('.agent-dialog[open]');
    verify(await page.$eval('#dialog-title', node => node.textContent === 'Follow-up Desk') &&
      await page.$eval('.dialog-meta', node => node.textContent.includes('Handoff') && node.textContent.includes('Productivity')) &&
      await page.$eval('.dialog-checkout-note', node => node.textContent.includes('Hosted by Handoff. 1.25 Pi for 30 days of access.')) &&
      (await page.$$('.rating, .dialog-actions [aria-label="Like agent"], .dialog-actions [aria-label="Star agent"]')).length === 0,
    `${label}: the details dialog shows the real hosted bot, author, category and Pi price`);
    verify(await page.$eval('.dialog-launch', node => !node.disabled &&
      node.getAttribute('aria-label') === 'Hire Follow-up Desk' && node.textContent.includes('Hire')),
    `${label}: the details dialog offers the server-priced Hire action`);
    const dialogSave = '.dialog-actions .save-button';
    verify(await page.$eval(dialogSave, node => node.getAttribute('aria-pressed') === 'false'), `${label}: the dialog bookmark starts unsaved`);
    await page.click(dialogSave);
    await page.waitForSelector(`${dialogSave}[aria-pressed="true"]`);
    await page.click(dialogSave);
    await page.waitForSelector(`${dialogSave}[aria-pressed="false"]`);
    verify(true, `${label}: the dialog bookmark toggles saved state`);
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
      verify(await page.$eval('.dialog-launch', node => !node.disabled &&
        node.getAttribute('aria-label') === 'Hire Follow-up Desk'),
      `${label}: the real Hire action is available at ${width}px`);
      await page.keyboard.press('Escape');
      await page.waitForSelector('.agent-dialog', {hidden:true});
    }

    await page.setViewport({width:390,height:844});
    await page.goto(url, {waitUntil:'networkidle0'});
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 4);
    verify(await page.$eval('.main-nav', node => {
      const style = getComputedStyle(node);
      const bounds = node.getBoundingClientRect();
      return style.position === 'fixed' && bounds.bottom <= innerHeight && bounds.bottom > innerHeight - 100 &&
        [...node.querySelectorAll('.nav-item')].every(item => item.hasAttribute('aria-label') &&
          getComputedStyle(item.querySelector('.nav-label')).display === 'none');
    }), `${label}: mobile navigation floats at the bottom and shows icons only`);
    await page.evaluate(async () => {
      scrollTo(0, 80);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    verify(await page.$eval('.main-nav', node => scrollY > 0 && !node.hasAttribute('data-scroll-hidden') &&
      getComputedStyle(node).opacity === '1'), `${label}: mobile navigation stays visible if the page restores its scroll position`);
    verify(await page.$eval('.main-nav a[aria-label="Ask Handoff"]', link => link.getAttribute('href') === '/ask/') &&
      await page.$eval('.main-nav a[aria-label="Activity"]', link => link.getAttribute('href') === '/activity/') &&
      await page.$eval('.main-nav a[aria-label="Transactions"]', link => link.getAttribute('href') === '/transactions/'),
    `${label}: the Ask Handoff, Activity, and Transactions navigation items link to their pages`);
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
    await page.click('.filter-option input[aria-label="Sales"]');
    await page.waitForFunction(() => document.querySelectorAll('.agent-card').length === 1);
    verify(await page.$eval('.agent-card h2', node => node.textContent === 'Prospect Brief Desk'), `${label}: mobile filters update the live grid`);
    await page.click('[aria-label="Close filters"]');
    verify(await page.$eval('.filters-popover', node => node.hidden), `${label}: mobile filters open and close`);

    const profileUrl = new URL('/profile/', base).href;
    await page.goto(profileUrl, {waitUntil:'networkidle0'});
    await page.waitForSelector('.guest-profile img');
    const guestAvatar = await page.$eval('.guest-profile img', image => image.currentSrc);
    verify(guestAvatar.startsWith('data:image/svg+xml'), `${label}: the profile page shows a locally generated guest avatar`);
    await page.goto(profileUrl, {waitUntil:'networkidle0'});
    verify(await page.$eval('.guest-profile img', (image, avatar) => image.currentSrc === avatar, guestAvatar), `${label}: the guest avatar persists across page loads`);

    await page.goto(new URL('/privacy/#contact', base).href, {waitUntil:'networkidle0'});
    await page.waitForSelector('.privacy-page');
    verify(await page.$eval('main', node => {
      const text = node.textContent.replace(/\s+/g, ' ');
      return text.includes('not encrypted') &&
        text.includes('hosted bots') &&
        text.includes('fixed public shared sample brief') &&
        text.includes('never reads or receives files or drafts from the local workspace') &&
        !/\bpreview-only\b|\bpreview\b/i.test(text);
    }), `${label}: Help & Support opens the updated privacy page with the public sample disclosure`);
    const optionalApis = ['/api/commerce/session', '/api/commerce/agents'].map(path => new URL(path, url).href);
    verify(requests.every(value => {
      const request = new URL(value);
      return !request.pathname.startsWith('/api/') ||
        optionalApis.includes(`${request.origin}${request.pathname}`);
    }), `${label}: the optional account lookups are the only API requests`);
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
    const hiresUrl = new URL('/hires/', base).href;
    const requests = [];
    page.on('request', request => requests.push(request.url()));
    trackErrors(page, hiresUrl);
    await page.setViewport({width:1280,height:950});
    await page.goto(hiresUrl, {waitUntil:'networkidle0'});
    verify(new URL(page.url()).pathname === '/hires/' &&
      await page.title() === 'My Hires - Handoff' &&
      (await page.$$('.hire-live-card')).length === 0 &&
      (await page.$$('.hire-table, .hire-summary-card')).length === 0,
    `${label}: My Hires opens without sample jobs or hardcoded totals`);
    verify(await page.$eval('.hire-state', node => node.textContent.includes('Sign in to view your hires')) &&
      await page.$eval('.hire-state a.hire-primary', link => link.getAttribute('href') === '/auth/' && link.textContent.includes('Sign in with Pi')) &&
      await page.$eval('.main-nav a[aria-label="My Hires"]', link => link.getAttribute('aria-current') === 'page'),
    `${label}: signed-out My Hires asks the visitor to sign in with Pi`);
    verify(await page.$('.notification') === null && await page.$('.profile') === null &&
      await page.$eval('.header-signin-button', node => node.getAttribute('href') === '/auth/' && node.textContent.trim() === 'Sign In'),
    `${label}: signed-out My Hires shows the shared guest sign-in header`);

    const detailId = '6b0e83c5-6607-4f53-9a12-2d9c0d1e0001';
    await page.goto(new URL(`/hires/${detailId}/`, base).href, {waitUntil:'networkidle0'});
    verify(new URL(page.url()).pathname === `/hires/${detailId}/` &&
      await page.title() === 'Hire Details - Handoff' &&
      await page.$eval('.hire-state h2', node => node.textContent === 'Sign in to view this hire') &&
      await page.$eval('.hire-back', link => link.getAttribute('href') === '/hires/') &&
      await page.$('.hire-detail-heading') === null,
    `${label}: a dynamic hire detail URL is served by the account shell with an honest signed-out state`);
    await page.goto(new URL('/hires/detail/', base).href, {waitUntil:'networkidle0'});
    verify(await page.title() === 'Hire Details - Handoff' &&
      await page.$eval('.hire-state h2', node => node.textContent === 'Sign in to view this hire'),
    `${label}: the pre-rendered hire detail shell is also available directly`);
    const optionalApis = ['/api/commerce/session', '/api/commerce/agents'].map(path => new URL(path, hiresUrl).href);
    verify(requests.every(value => {
      const request = new URL(value);
      return !request.pathname.startsWith('/api/') ||
        optionalApis.includes(`${request.origin}${request.pathname}`);
    }), `${label}: signing out only triggers the optional catalogue and session lookups`);
    const externalRequests = requests.filter(value => {
      const request = new URL(value);
      return ['http:', 'https:'].includes(request.protocol) && request.origin !== new URL(hiresUrl).origin;
    });
    verify(externalRequests.length === 0, `${label}: hire pages make no third-party requests`);
  } finally { await context.close(); }
}

async function checkSample(url, label) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    const sampleUrl = new URL('/sample/', url).href;
    const requests = [];
    page.on('request', request => requests.push(request.url()));
    trackErrors(page, sampleUrl);
    await page.setViewport({width:1280,height:950});
    await page.goto(sampleUrl,{waitUntil:'networkidle0'});
    await page.waitForFunction(() => document.querySelectorAll('.sample-card').length === 4);
    verify(new URL(page.url()).pathname === '/sample/' && await page.title() === 'Sample Brief - Handoff' &&
      await page.$eval('#sample-title', node => node.textContent === 'Compare hosted bots on the same brief'),
    `${label}: /sample/ opens the shared sample comparison page`);
    verify(requests.some(value => new URL(value).pathname === '/api/commerce/sample'),
      `${label}: the comparison page loads the shared sample results from the commerce API`);
    const cardTitles = await page.$$eval('.sample-card h2', nodes => nodes.map(node => node.textContent).sort());
    assert.deepEqual(cardTitles, ['Follow-up Desk', 'Prospect Brief Desk', 'Recap Desk', 'Support Reply Desk']);
    verify((await page.$$('.sample-table tbody tr')).length === 4 &&
      (await page.$$('.sample-card')).length === 4 &&
      await page.$$eval('.sample-table tbody tr', rows => {
        const text = rows.map(row => row.textContent).join(' ');
        return ['1.25 Pi', '0.75 Pi', '1 Pi', '1.5 Pi'].every(price => text.includes(price)) &&
          (text.match(/3\/3 rubric checks passed/g) ?? []).length === 4;
      }),
    `${label}: the sample table compares all four hosted bots by price and rubric result`);
    verify(await page.$$eval('.sample-card', cards => cards.every(card => {
      const metrics = [...card.querySelectorAll('.sample-metrics dd')].map(node => node.textContent);
      const checks = [...card.querySelectorAll('.sample-checks li')];
      const output = card.querySelector('.sample-output')?.textContent ?? '';
      const title = card.querySelector('h2')?.textContent ?? '';
      return metrics.length === 3 && /^\d+(\.\d+)? Pi$/.test(metrics[0]) &&
        /^\d+(\.\d+)? (ms|s)$/.test(metrics[1]) && /^3\/3 checks$/.test(metrics[2]) &&
        checks.length === 3 && checks.every(check => check.dataset.passed === 'true') &&
        output.length > 0 && output.includes(
          title === 'Follow-up Desk' ? 'Invoice INV-101' :
          title === 'Recap Desk' ? 'Decision: Launch the new pricing page' :
          title === 'Support Reply Desk' ? 'Ticket T-101' : 'Prospect: Studio North');
    })), `${label}: every sample card shows cost, measured delivery time, rubric checks, and output`);
    verify(await page.$$eval('.sample-card .sample-card-actions a', links =>
      links.length === 4 && links.every(link => link.getAttribute('href')?.startsWith('/agents/?agent='))) &&
      await page.$eval('.sample-actions a[href="/agents/"]', link => link.textContent.includes('Browse hosted bots')) &&
      await page.$eval('.sample-actions a[href="/auth/"]', link => link.textContent.includes('Sign in with Pi')),
    `${label}: sample results link to each bot and to sign-in`);
    verify(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `${label}: the sample comparison fits the desktop viewport without overflow`);
    await page.setViewport({width:390,height:844});
    verify(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('.sample-card, .sample-panel')].every(node =>
        node.getBoundingClientRect().right <= innerWidth)),
    `${label}: the sample comparison fits the mobile viewport without overflow`);
    const externalRequests = requests.filter(value => {
      const request = new URL(value);
      return ['http:', 'https:'].includes(request.protocol) && request.origin !== new URL(sampleUrl).origin;
    });
    verify(externalRequests.length === 0, `${label}: the sample comparison makes no third-party requests`);
    const noJs = await context.newPage();
    await noJs.setJavaScriptEnabled(false);
    await noJs.goto(sampleUrl,{waitUntil:'networkidle0'});
    verify(await noJs.$eval('#sample-title', node => node.textContent === 'Compare hosted bots on the same brief') &&
      await noJs.$eval('.sample-panel h2', node => node.textContent === 'Open with JavaScript to compare'),
    `${label}: /sample/ pre-renders its heading and an honest no-JavaScript state`);
    await noJs.close();
  } finally { await context.close(); }
}

async function checkActivity(base, label) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    const activityUrl = new URL('/activity/', base).href;
    const requests = [];
    page.on('request', request => requests.push(request.url()));
    trackErrors(page, activityUrl);
    await page.setViewport({width:1280,height:950});
    await page.goto(activityUrl, {waitUntil:'networkidle0'});
    verify(new URL(page.url()).pathname === '/activity/' &&
      await page.title() === 'Activity - Handoff' &&
      await page.$$eval('.activity-event, .activity-panel, .activity-counts', nodes => nodes.length === 0),
    `${label}: Activity opens without seeded sample events or hardcoded counts`);
    verify(await page.$eval('.hire-state', node => node.textContent.includes('Sign in to view your activity')) &&
      await page.$eval('.hire-state a.hire-primary', link => link.getAttribute('href') === '/auth/' && link.textContent.includes('Sign in with Pi')) &&
      await page.$eval('.main-nav a[aria-label="Activity"]', link => link.getAttribute('aria-current') === 'page'),
    `${label}: signed-out Activity asks the visitor to sign in with Pi`);
    verify(await page.$('.notification') === null && await page.$('.profile') === null &&
      await page.$eval('.header-signin-button', node => node.getAttribute('href') === '/auth/' && node.textContent.trim() === 'Sign In'),
    `${label}: signed-out Activity shows the shared guest sign-in header`);

    const detailId = 'activity-example';
    await page.goto(new URL(`/activity/${detailId}/`, base).href, {waitUntil:'networkidle0'});
    verify(new URL(page.url()).pathname === `/activity/${detailId}/` &&
      await page.title() === 'Activity Details - Handoff' &&
      await page.$eval('.hire-state h2', node => node.textContent === 'Sign in to view this activity') &&
      await page.$eval('.hire-back', link => link.getAttribute('href') === '/activity/') &&
      await page.$('.activity-detail-heading') === null,
    `${label}: a dynamic activity detail URL is served by the account shell with an honest signed-out state`);
    await page.goto(new URL('/activity/detail/', base).href, {waitUntil:'networkidle0'});
    verify(await page.title() === 'Activity Details - Handoff' &&
      await page.$eval('.hire-state h2', node => node.textContent === 'Sign in to view this activity'),
    `${label}: the pre-rendered activity detail shell is also available directly`);
    await page.goto(activityUrl, {waitUntil:'networkidle0'});
    verify(await page.$eval('.main-nav a[aria-label="Discover"]', link => link.getAttribute('href') === '/agents/'),
      `${label}: signed-out Activity can navigate back to Discover`);
    const optionalApis = ['/api/commerce/session', '/api/commerce/agents'].map(path => new URL(path, activityUrl).href);
    verify(requests.every(value => {
      const request = new URL(value);
      return !request.pathname.startsWith('/api/') ||
        optionalApis.includes(`${request.origin}${request.pathname}`);
    }), `${label}: activity pages only trigger the optional catalogue and session lookups`);
    const externalRequests = requests.filter(value => {
      const request = new URL(value);
      return ['http:', 'https:'].includes(request.protocol) && request.origin !== new URL(activityUrl).origin;
    });
    verify(externalRequests.length === 0, `${label}: activity pages make no third-party requests`);
  } finally { await context.close(); }
}

async function checkTransactions(base, label) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    const transactionsUrl = new URL('/transactions/', base).href;
    const requests = [];
    page.on('request', request => requests.push(request.url()));
    trackErrors(page, transactionsUrl);
    await page.setViewport({width:1280,height:950});
    await page.goto(transactionsUrl, {waitUntil:'networkidle0'});
    verify(new URL(page.url()).pathname === '/transactions/' &&
      await page.title() === 'Transactions - Handoff' &&
      await page.$$eval('.transaction-table, .transaction-summary-card, .transaction-controls', nodes => nodes.length === 0),
    `${label}: Transactions opens without seeded sample records or hardcoded totals`);
    verify(await page.$eval('.hire-state', node => node.textContent.includes('Sign in to view your transactions')) &&
      await page.$eval('.hire-state a.hire-primary', link => link.getAttribute('href') === '/auth/' && link.textContent.includes('Sign in with Pi')) &&
      await page.$eval('.main-nav a[aria-label="Transactions"]', link => link.getAttribute('aria-current') === 'page'),
    `${label}: signed-out Transactions asks the visitor to sign in with Pi`);
    verify(await page.$('.notification') === null && await page.$('.profile') === null &&
      await page.$eval('.header-signin-button', node => node.getAttribute('href') === '/auth/' && node.textContent.trim() === 'Sign In'),
    `${label}: signed-out Transactions shows the shared guest sign-in header`);

    const detailId = 'transaction-example';
    await page.goto(new URL(`/transactions/${detailId}/`, base).href, {waitUntil:'networkidle0'});
    verify(new URL(page.url()).pathname === `/transactions/${detailId}/` &&
      await page.title() === 'Transaction Details - Handoff' &&
      await page.$eval('.hire-state h2', node => node.textContent === 'Sign in to view this transaction') &&
      await page.$eval('.hire-back', link => link.getAttribute('href') === '/transactions/') &&
      await page.$('.transaction-detail-heading') === null,
    `${label}: a dynamic transaction detail URL is served by the account shell with an honest signed-out state`);
    await page.goto(new URL('/transactions/detail/', base).href, {waitUntil:'networkidle0'});
    verify(await page.title() === 'Transaction Details - Handoff' &&
      await page.$eval('.hire-state h2', node => node.textContent === 'Sign in to view this transaction'),
    `${label}: the pre-rendered transaction detail shell is also available directly`);
    await page.goto(transactionsUrl, {waitUntil:'networkidle0'});
    const optionalApis = ['/api/commerce/session', '/api/commerce/agents'].map(path => new URL(path, transactionsUrl).href);
    verify(requests.every(value => {
      const request = new URL(value);
      return !request.pathname.startsWith('/api/') ||
        optionalApis.includes(`${request.origin}${request.pathname}`);
    }), `${label}: transaction pages only trigger the optional catalogue and session lookups`);
    const externalRequests = requests.filter(value => {
      const request = new URL(value);
      return ['http:', 'https:'].includes(request.protocol) && request.origin !== new URL(transactionsUrl).origin;
    });
    verify(externalRequests.length === 0, `${label}: transaction pages make no third-party requests`);
  } finally { await context.close(); }
}

async function checkAskGrid(base, label) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    const askUrl = new URL('/ask/', base).href;
    const requests = [];
    page.on('request', request => requests.push(request.url()));
    trackErrors(page, askUrl);
    await page.setViewport({width:1280,height:950});
    await page.goto(askUrl, {waitUntil:'networkidle0'});
    verify(new URL(page.url()).pathname === '/ask/' &&
      await page.title() === 'Ask Grid - Handoff' &&
      await page.$$eval('.ask-history-panel, .ask-agent-card, .ask-compare-panel, .ask-suggestion', nodes => nodes.length === 0),
    `${label}: Ask Grid opens without saved conversations, sample recommendations, or prompts`);
    verify(await page.$eval('.hire-state', node => node.textContent.includes('Sign in to ask Grid')) &&
      await page.$eval('.hire-state a.hire-primary', link => link.getAttribute('href') === '/auth/' && link.textContent.includes('Sign in with Pi')),
    `${label}: signed-out Ask Grid asks the visitor to sign in with Pi`);
    verify(await page.$('.topbar .main-nav') !== null &&
      await page.$('.topbar input[type="search"], .topbar .search-box') === null &&
      await page.$('.ask-nav') === null,
    `${label}: Ask Grid keeps the standard header with no separate navigation sidebar`);
    verify(await page.$eval('.main-nav a[aria-label="Ask Handoff"]', link =>
      link.getAttribute('href') === '/ask/' &&
      link.getAttribute('aria-current') === 'page' &&
      link.classList.contains('active')) &&
      await page.$eval('.main-nav a[aria-label="Discover"]', link => link.getAttribute('href') === '/agents/') &&
      await page.$eval('.main-nav a[aria-label="My Hires"]', link => link.getAttribute('href') === '/hires/'),
    `${label}: Ask Grid marks Ask Handoff active in the shared header navigation`);
    verify(await page.$eval('.header-signin-button', node => node.getAttribute('href') === '/auth/' && node.textContent.trim() === 'Sign In'),
    `${label}: signed-out Ask Grid shows the shared guest sign-in header`);
    const optionalApis = ['/api/commerce/session', '/api/commerce/agents'].map(path => new URL(path, askUrl).href);
    verify(requests.every(value => {
      const request = new URL(value);
      return !request.pathname.startsWith('/api/') ||
        optionalApis.includes(`${request.origin}${request.pathname}`);
    }), `${label}: Ask Grid only triggers the optional catalogue and session lookups`);
    const externalRequests = requests.filter(value => {
      const request = new URL(value);
      return ['http:', 'https:'].includes(request.protocol) && request.origin !== new URL(askUrl).origin;
    });
    verify(externalRequests.length === 0, `${label}: Ask Grid makes no third-party requests`);
  } finally { await context.close(); }
}

async function checkWorkspace(base, label) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    const workspaceUrl = new URL('/workspace/', base).href;
    const requests = [];
    page.on('request', request => requests.push(request.url()));
    trackErrors(page, workspaceUrl);
    await page.setViewport({width:1280,height:950});
    await page.goto(workspaceUrl,{waitUntil:'networkidle0'});
    await page.waitForSelector('.workspace-local-layout');
    verify(new URL(page.url()).pathname === '/workspace/' && await page.title() === 'Workspace - Handoff' &&
      await page.$eval('.workspace-local-intro h1', node => node.textContent === 'Local workspace') &&
      await page.$$eval('.workspace-local-agent', nodes => nodes.length === 4) &&
      await page.$$eval('.workspace-local-status-card', nodes => nodes.length === 3),
    `${label}: /workspace/ opens the local workspace with four bots and its status cards`);
    const externalRequests = requests.filter(value => {
      const request = new URL(value);
      return ['http:', 'https:'].includes(request.protocol) && request.origin !== new URL(workspaceUrl).origin;
    });
    verify(externalRequests.length === 0, `${label}: the local workspace makes no third-party requests`);
    verify(await page.$eval('.workspace-local-status-card', node => node.textContent.includes('Local AI')), `${label}: the local workspace shows local AI status`);

    await page.type('input[name="workspace-import-name"]', 'probe-invoices.csv');
    await page.type('textarea[name="workspace-import-content"]',
      'invoice_id,customer,amount_pi,due_date,status\nINV-301,Probe Studio,4.5,2026-11-20,unpaid\n');
    await page.click('[data-action="save-import"]');
    await page.waitForFunction(() => document.querySelector('.workspace-local-import-item') !== null &&
      document.querySelector('input[name="workspace-grant-input"]')?.checked === true);
    verify(await page.$eval('.workspace-local-notice', node => node.textContent.includes('Saved probe-invoices.csv')),
      `${label}: saving an import in the local workspace stores it locally`);
    await page.click('[data-action="create-grant"]');
    await page.waitForSelector('.workspace-local-grant-card');
    await page.waitForSelector('.workspace-local-grant-card [data-action="run-template"]:not([disabled])');
    verify(await page.$eval('.workspace-local-grant-card', node => node.textContent.includes('Follow-up Desk') &&
      node.textContent.includes('probe-invoices.csv') && node.textContent.includes('0/10 runs')),
    `${label}: creating a permission shows its bot, input, and run limit`);
    await page.click('.workspace-local-grant-card [data-action="run-template"]');
    await page.waitForSelector('.workspace-local-draft[data-state="pending"]');
    verify(await page.$eval('.workspace-local-draft', node => node.textContent.includes('INV-301') &&
      node.textContent.includes('Probe Studio') && node.textContent.includes('Template') &&
      node.textContent.includes('pending')),
    `${label}: a template run drafts a reviewable item in the local workspace`);
    await page.click('.workspace-local-draft [data-action="approve"]');
    await page.waitForSelector('.workspace-local-draft[data-state="approved"]');
    await page.waitForSelector('.workspace-local-grant-card [data-action="export"]:not([disabled])');
    await page.click('.workspace-local-grant-card [data-action="export"]');
    await page.waitForSelector('.workspace-local-download');
    const exportUrl = await page.$eval('.workspace-local-download', link => link.getAttribute('href'));
    const exported = await page.evaluate(async href => {
      const response = await fetch(href);
      return { status: response.status, text: await response.text() };
    }, exportUrl);
    verify(exported.status === 200 && exported.text.includes('Invoice INV-301') &&
      exported.text.includes('Probe Studio'),
    `${label}: approving and exporting produces the local approved text download`);
    verify(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `${label}: the local workspace fits the desktop viewport without overflow`);
    await page.setViewport({width:390,height:844});
    verify(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && innerWidth === 390),
      `${label}: the local workspace fits the mobile viewport without overflow`);
    const noJs = await context.newPage();
    await noJs.setJavaScriptEnabled(false);
    await noJs.goto(workspaceUrl,{waitUntil:'networkidle0'});
    verify(await noJs.$eval('h1', node => node.textContent === 'Local workspace') &&
      await noJs.$eval('.workspace-local-main', node => node.textContent.includes('Open this page in a browser with JavaScript')),
    `${label}: /workspace/ pre-renders its heading and an honest no-JavaScript state`);
    await noJs.close();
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
    verify(await page.title() === 'Sign In - Handoff' &&
      await page.$$eval('#auth-title', nodes => nodes.length === 1 &&
        nodes[0].textContent === 'Sign In to Continue') &&
      await page.$$eval('.auth-access-panel h2', nodes => nodes.length === 0),
    `${label}: the auth route shows a single Sign In to Continue heading`);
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
    verify(await page.$$eval('.auth-avatar-marquee', strips => strips.length === 2 &&
      strips.every(strip => strip.getAttribute('aria-label') === 'Hosted bot avatars')) &&
      await page.$$eval('.auth-avatar-marquee .auth-avatar-track', tracks =>
        tracks.length === 2 &&
        getComputedStyle(tracks[0]).animationDirection === 'reverse' &&
        getComputedStyle(tracks[1]).animationDirection === 'normal'),
    `${label}: the hosted bot avatar strips scroll in opposite directions`);
    verify(await page.$$eval('.auth-avatar-marquee img', avatars =>
      avatars.length >= 24 && avatars.every(image => image.complete && image.naturalWidth > 0 &&
        image.src.startsWith('data:image/'))) &&
      await page.$eval('.auth-avatar-marquee .auth-avatar-track', track => {
        const style = getComputedStyle(track);
        return style.animationName === 'auth-avatar-scroll' &&
          style.animationIterationCount === 'infinite';
      }),
    `${label}: the avatar strips show self-scrolling hosted bot avatars`);
    verify(await page.$eval('.auth-button', button => !button.disabled) &&
      (await page.$$('.auth-soon')).length === 0,
    `${label}: only the Pi sign-in option is offered and it can be chosen`);
    verify((await page.$$('.auth-ad-copy, .auth-ad-view, .auth-ad-panel, .auth-ad-art')).length === 0 &&
      await page.$$eval('.auth-avatar-marquee', strips => strips.length === 2),
    `${label}: the auth page drops the marketplace ad and keeps one avatar strip per side`);
    verify(await page.$eval('.auth-page', page => {
      const style = getComputedStyle(page);
      return style.backgroundColor === 'rgb(255, 255, 255)' &&
        style.backgroundImage === 'none';
    }), `${label}: the auth page background is plain white`);
    verify(await page.evaluate(() => {
      const strips = document.querySelectorAll('.auth-avatar-marquee');
      const panel = document.querySelector('.auth-access-panel').getBoundingClientRect();
      return strips[0].getBoundingClientRect().bottom <= panel.top &&
        strips[1].getBoundingClientRect().top >= panel.bottom;
    }), `${label}: the avatar strips sit above and below the sign-in control`);
    verify(await page.evaluate(() => {
      const middle = innerWidth / 2;
      return ['.auth-brand', '.auth-access-panel h1', '.auth-agreement', '.auth-button'].every(selector => {
        const rect = document.querySelector(selector).getBoundingClientRect();
        return Math.abs(rect.left + rect.width / 2 - middle) <= 1;
      });
    }), `${label}: the sign-in content is centred on the page horizontally`);
    verify(await page.evaluate(() => {
      const panel = document.querySelector('.auth-access-panel').getBoundingClientRect();
      return Math.abs(panel.top + panel.height / 2 - innerHeight / 2) <= 1;
    }), `${label}: the sign-in content is centred on the page vertically`);
    verify(await page.$eval('.auth-agreement', node => node.textContent.startsWith('By connecting your Pi profile, you agree to our')) &&
      await page.$eval('.auth-agreement a[href="/privacy/#hosted-bots"]', link => link.textContent === 'Terms of Service') &&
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
      return ['.auth-brand', '.auth-access-panel h1', '.auth-agreement', '.auth-wallets',
        '.auth-button'].every(selector => {
        const rect = document.querySelector(selector).getBoundingClientRect();
        return Math.abs(rect.left + rect.width / 2 - middle) <= 1;
      });
    }), `${label}: the left panel contents are centred on its horizontal middle`);
    verify(await page.evaluate(() => {
      const panel = document.querySelector('.auth-access-panel').getBoundingClientRect();
      const top = document.querySelector('.auth-brand').getBoundingClientRect().top;
      const bottom = document.querySelector('.auth-button').getBoundingClientRect().bottom;
      return Math.abs((top + bottom) / 2 - (panel.top + panel.height / 2)) <= 1;
    }), `${label}: the left panel contents are centred vertically`);

    await page.setViewport({width:320,height:640});
    verify(await page.evaluate(() => {
      const strips = document.querySelectorAll('.auth-avatar-marquee');
      const panel = document.querySelector('.auth-access-panel').getBoundingClientRect();
      const root = document.documentElement;
      return strips[0].getBoundingClientRect().bottom <= panel.top &&
        strips[1].getBoundingClientRect().top >= panel.bottom &&
        root.scrollWidth === root.clientWidth;
    }), `${label}: the mobile auth page stacks the strips around the sign-in control`);

    const authSessionUrl = new URL('/api/commerce/session', url).href;
    verify(await page.$eval('.auth-feedback', node => node.textContent === '') &&
      !requests.some(value => new URL(value).pathname.startsWith('/api/') && value !== authSessionUrl),
      `${label}: opening the auth page makes only the optional session lookup`);
  } finally { await context.close(); }
}

try {
  await checkLanding(base, 'local');
  await checkMarketplace(base, 'local');
  await checkHires(base, 'local');
  await checkActivity(base, 'local');
  await checkTransactions(base, 'local');
  await checkAskGrid(base, 'local');
  await checkAuth(base, 'local');
  await checkSample(base, 'local');
  verify(service.snapshot().runs.length === 0 && service.snapshot().imports.length === 0, 'browsing the marketplace does not run backend work');
  await checkWorkspace(base, 'local');
  verify(service.snapshot().runs.length === 1 && service.snapshot().drafts.length === 1,
    'the browser workspace run used the real local workspace service');

  const staticApp = express();
  const staticRoot = resolve('.vercel/output/static');
  const filesystemRoute = deployment.routes.findIndex(route => route.handle === 'filesystem');
  const rewriteRoutes = deployment.routes
    .slice(1, filesystemRoute === -1 ? undefined : filesystemRoute)
    .filter(route => typeof route.dest === 'string' && route.src?.startsWith('^') && !route.dest.startsWith('/api/'));
  verify(deployment.routes.some(route =>
    route.src === '^/hires/[A-Za-z0-9_-]+/?$' && route.dest === '/hires/detail/index.html'),
  'the deployment config rewrites dynamic hire detail URLs to the account shell');
  verify(deployment.routes.some(route =>
    route.src === '^/activity/(?!detail/?$)[A-Za-z0-9_-]+/?$' && route.dest === '/activity/detail/index.html'),
  'the deployment config rewrites dynamic activity detail URLs to the account shell');
  verify(deployment.routes.some(route =>
    route.src === '^/transactions/(?!detail/?$)[A-Za-z0-9_-]+/?$' && route.dest === '/transactions/detail/index.html'),
  'the deployment config rewrites dynamic transaction detail URLs to the account shell');
  verify(deployment.routes.some(route =>
    route.src === '^/ask/?$' && route.dest === '/ask/index.html'),
  'the deployment config serves the pre-rendered Ask Grid shell');
  staticApp.use((_req, res, next) => { res.set(deployment.routes[0].headers); next(); });
  // The standalone static probe host mounts the same read-only catalogue and sample the local backend serves.
  for (const path of ['/api/commerce/agents', '/api/commerce/sample']) {
    staticApp.get(path, async (_req, res, next) => {
      try {
        const response = await fetch(new URL(path, base));
        res.status(response.status).type('application/json').send(await response.text());
      } catch (error) { next(error); }
    });
  }
  staticApp.use((req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method)) return next();
    const route = rewriteRoutes.find(candidate => new RegExp(candidate.src).test(req.path));
    if (!route) return next();
    res.sendFile(route.dest.slice(1), { root: staticRoot }, error => {
      if (error && !res.headersSent) next(error.code === 'ENOENT' ? undefined : error);
    });
  });
  staticApp.use(express.static(staticRoot));
  staticApp.use((_req, res) => res.status(404).sendFile('404.html', { root: staticRoot }));
  const staticServer = await new Promise(resolve => { const server = staticApp.listen(0,'127.0.0.1',() => resolve(server)); });
  try {
    const previewBase = process.env.HANDOFF_PREVIEW_URL || `http://127.0.0.1:${staticServer.address().port}`;
    if (process.env.HANDOFF_PREVIEW_URL) assert.equal(new URL(previewBase).protocol,'https:');
    await checkLanding(previewBase, 'catalogue');
    await checkMarketplace(previewBase, 'catalogue');
    await checkHires(previewBase, 'catalogue');
    await checkActivity(previewBase, 'catalogue');
    await checkTransactions(previewBase, 'catalogue');
    await checkAskGrid(previewBase, 'catalogue');
    await checkAuth(previewBase, 'catalogue');
    await checkSample(previewBase, 'catalogue');
    for (const path of ['/api/workspace','/workspace/','/data/handoff.db','/server/store.js','/frontend/app/page.tsx','/.env','/.handoff-csp.json']) {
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