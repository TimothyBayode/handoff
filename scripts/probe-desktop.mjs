import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const sample = [
  'invoice_id,customer,amount_pi,due_date,status',
  'DESKTOP-101,Sample Studio,12.5,2000-01-01,unpaid',
  'DESKTOP-102,Sample Shop,8,2000-01-01,paid'
].join('\n');

async function openWorkspace(base) {
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  let cookie, csrf;
  async function request(path, { method = 'GET', body, status = 200 } = {}) {
    const url = new URL(path, base);
    assert.equal(url.origin, base);
    const response = await fetch(url, { method, redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { ...(cookie ? { Cookie: cookie } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json', Origin: base, 'X-Handoff-CSRF': csrf }) },
      body: body === undefined ? undefined : JSON.stringify(body) });
    assert.equal(response.status, status, `${method} ${path}`);
    if (path === '/api/bootstrap') {
      const header = response.headers.get('set-cookie') || '';
      assert.match(header, /\bHttpOnly\b/);
      cookie = header.split(';', 1)[0];
      assert.match(cookie, /^handoff_local=[a-f0-9]{64}$/);
    }
    return response.headers.get('content-type')?.includes('application/json') ? response.json() : response.text();
  }
  const snapshot = await request('/api/bootstrap');
  assert.equal(snapshot.mode, 'local');
  csrf = snapshot.csrf;
  assert.match(csrf, /^[a-f0-9]{48}$/);
  return { snapshot, request };
}

export async function verifyDesktopWorkspace(start) {
  const { snapshot, request } = await openWorkspace(await start(false));
  for (const field of ['imports', 'grants', 'runs', 'drafts']) assert.deepEqual(snapshot[field], [], `fresh ${field}`);
  assert.equal(snapshot.model.configured, false);
  assert.deepEqual(snapshot.activation, { configured: false, active: false });
  assert.match(await request('/'), /<title>[^<]*Handoff/);
  assert.equal((await request('/data/handoff.db', { status: 404 })).code, 'NOT_FOUND');

  const input = await request('/api/imports', { method: 'POST', status: 201, body: { name: 'Desktop check.csv', content: sample } });
  const grant = await request('/api/grants', { method: 'POST', status: 201, body: {
    inputIds: [input.id], tools: ['read_invoices', 'draft_reminders', 'export_drafts'], maxRuns: 1, maxDrafts: 2
  } });
  const { runId, report } = await request('/api/runs', { method: 'POST', status: 201,
    body: { grantId: grant.id, mode: 'template' } });
  assert.equal(report.totalStroops, '125000000');
  const { drafts } = await request('/api/workspace');
  assert.equal(drafts.length, 1);
  const [draft] = drafts;
  assert.equal(draft.invoice_id, 'DESKTOP-101');
  assert.equal(draft.mode, 'template');
  const selection = { grantId: grant.id, draftIds: [draft.id] };
  assert.equal((await request('/api/exports', { method: 'POST', status: 403, body: selection })).code, 'APPROVAL_REQUIRED');
  await request(`/api/drafts/${draft.id}`, { method: 'PATCH', body: { state: 'approved' } });
  const exported = await request('/api/exports', { method: 'POST', status: 201, body: selection });
  assert.equal(exported.url, `/api/exports/${exported.id}`);
  const text = await request(exported.url);
  assert.match(text, /invoice DESKTOP-101 for 12\.5 Pi/);
  assert.doesNotMatch(text, /DESKTOP-102/);

  const { snapshot: saved, request: reopened } = await openWorkspace(await start(true));
  assert.deepEqual(saved.imports.map(row => row.id), [input.id]);
  assert.deepEqual(saved.grants.map(row => [row.id, row.used_runs]), [[grant.id, 1]]);
  assert.deepEqual(saved.runs.map(row => [row.id, row.state]), [[runId, 'completed']]);
  assert.deepEqual(saved.drafts.map(row => [row.id, row.state]), [[draft.id, 'approved']]);
  assert.equal(await reopened(exported.url), text);
  await reopened(`/api/grants/${grant.id}/revoke`, { method: 'POST', body: {} });
  assert.equal((await reopened(exported.url, { status: 403 })).code, 'GRANT_REVOKED');
}

function docker(args, output = false) {
  return execFileSync('docker', args, { cwd: root, encoding: 'utf8', timeout: 300_000,
    stdio: output ? ['ignore', 'pipe', 'inherit'] : 'inherit' });
}

async function probeDesktop() {
  try {
    const [context] = JSON.parse(docker(['context', 'inspect'], true));
    const host = (!process.env.DOCKER_CONTEXT && process.env.DOCKER_HOST) || context.Endpoints.docker.Host;
    assert.match(host, /^(unix|npipe):\/\//, 'Use a local Docker context for the desktop check.');
    docker(['version', '--format', '{{.Server.Version}}']);
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('Docker with Compose is required for the desktop check.');
    throw error;
  }

  const directory = mkdtempSync(join(tmpdir(), 'handoff-desktop-'));
  const env = join(directory, 'empty.env');
  const override = join(directory, 'compose.probe.yaml');
  const project = `handoff-check-${randomUUID()}`;
  const base = ['compose', '-p', project, '--env-file', env, '-f', 'compose.yaml'];
  const compose = (args, output) => docker([...base, '-f', override, ...args], output);
  let started = false, failed = false, container;
  try {
    writeFileSync(env, '', { mode: 0o600 });
    writeFileSync(override, 'services:\n  workspace:\n    ports: !override\n      - target: 8080\n        host_ip: 127.0.0.1\n');
    docker([...base, '-f', 'compose.model.yaml', 'config', '--quiet']);
    await verifyDesktopWorkspace(recreate => {
      started = true;
      compose(['up', '--wait', '--wait-timeout', '90', recreate ? '--force-recreate' : '--build']);
      const current = compose(['ps', '--quiet', '--no-trunc', 'workspace'], true).trim();
      assert.match(current, /^[a-f0-9]{64}$/);
      if (recreate) assert.notEqual(current, container);
      container = current;
      assert.match(compose(['exec', '-T', 'workspace', 'id', '-u'], true).trim(), /^[1-9]\d*$/);
      assert.equal(compose(['exec', '-T', 'workspace', 'stat', '-c', '%a', '/data/handoff.db'], true).trim(), '600');
      return `http://${compose(['port', 'workspace', '8080'], true).trim()}`;
    });
  } catch (error) {
    failed = true;
    if (started) {
      try { compose(['logs', '--no-color', '--tail', '80', 'workspace']); } catch { /* Keep the original failure. */ }
    }
    throw error;
  } finally {
    try {
      if (started) compose(['down', '--volumes', '--rmi', 'local']);
    } catch (error) {
      if (!failed) throw error;
      console.error(`Could not clean up test project ${project}.`);
    } finally { rmSync(directory, { recursive: true, force: true }); }
  }
  console.log('Desktop package passed: approved export and workspace data survived container replacement.');
  console.log('Model Runner configuration parsed. No Model Runner inference was tested.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await probeDesktop();
