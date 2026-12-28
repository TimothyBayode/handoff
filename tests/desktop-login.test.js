import test from 'node:test';
import assert from 'node:assert/strict';
import {
  approveDesktopLogin,
  desktopLoginMessage,
  pollDesktopLogin,
  startDesktopLogin,
} from '../frontend/src/pi-auth.ts';

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json' },
});

function mockStorage(t) {
  const data = new Map();
  const previous = globalThis.sessionStorage;
  globalThis.sessionStorage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.sessionStorage;
    else globalThis.sessionStorage = previous;
  });
  return data;
}

const code = '1'.repeat(36);
const pollToken = '2'.repeat(64);
const sessionToken = '3'.repeat(64);
const csrf = '4'.repeat(48);
const expiresAt = 1_800_000_300_000;

test('desktop login start requests a QR approval URL without exposing the poll token in it', async t => {
  const requests = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), options });
    return json(201, {
      code,
      pollToken,
      expiresAt,
      approvalUrl: `https://handoff.example/auth/desktop/?code=${code}`,
    });
  };
  t.after(() => { globalThis.fetch = previousFetch; });

  const started = await startDesktopLogin();
  assert.deepEqual(started, {
    code,
    pollToken,
    expiresAt,
    approvalUrl: `https://handoff.example/auth/desktop/?code=${code}`,
  });
  assert.equal(started.approvalUrl.includes(pollToken), false);

  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/commerce/auth/desktop/start');
  assert.equal(requests[0].options.method, 'POST');
  assert.equal(requests[0].options.credentials, 'same-origin');
  assert.equal(requests[0].options.headers['Content-Type'], 'application/json');
  assert.equal(requests[0].options.body, '{}');
});

test('desktop login start rejects malformed server responses', async t => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => json(201, {
    code,
    pollToken: 'not-a-poll-token',
    expiresAt,
    approvalUrl: `https://handoff.example/auth/desktop/?code=${code}`,
  });
  t.after(() => { globalThis.fetch = previousFetch; });
  await assert.rejects(startDesktopLogin(), { code: 'DESKTOP_LOGIN_INVALID' });
});

test('desktop login polling reports pending and expired states without storing a session', async t => {
  const storage = mockStorage(t);
  const statuses = [{ state: 'pending' }, { state: 'expired' }];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    assert.equal(String(url), '/api/commerce/auth/desktop/status');
    assert.equal(options.method, 'POST');
    assert.equal(options.credentials, 'same-origin');
    assert.deepEqual(JSON.parse(options.body), { pollToken });
    return json(200, statuses.shift());
  };
  t.after(() => { globalThis.fetch = previousFetch; });

  assert.deepEqual(await pollDesktopLogin(pollToken), { state: 'pending' });
  assert.deepEqual(await pollDesktopLogin(pollToken), { state: 'expired' });
  assert.equal(storage.size, 0);
});

test('desktop approval stores the session and confirms it before completing sign-in', async t => {
  const storage = mockStorage(t);
  const requests = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url);
    requests.push({ path, options });
    if (path === '/api/commerce/auth/desktop/status') {
      assert.equal(options.credentials, 'same-origin');
      assert.deepEqual(JSON.parse(options.body), { pollToken });
      return json(200, {
        state: 'approved',
        account: { id: 'account-1', username: 'pioneer' },
        csrf,
        token: sessionToken,
        expires: expiresAt,
      });
    }
    assert.equal(path, '/api/commerce/session');
    assert.equal(options.headers.Authorization, `Bearer ${sessionToken}`);
    return json(200, {
      account: { id: 'account-1', username: 'pioneer' },
      csrf,
      expires: expiresAt,
    });
  };
  t.after(() => { globalThis.fetch = previousFetch; });

  const approved = await pollDesktopLogin(pollToken);
  assert.deepEqual(approved, {
    state: 'approved',
    account: { id: 'account-1', username: 'pioneer' },
  });
  assert.equal(storage.get('handoff.commerce.session'), sessionToken);
  assert.equal(storage.get('handoff.commerce.csrf'), csrf);
  assert.deepEqual(requests.map(request => request.path), [
    '/api/commerce/auth/desktop/status',
    '/api/commerce/session',
  ]);
});

test('desktop approval clears stored credentials when the session cannot be confirmed', async t => {
  const storage = mockStorage(t);
  let sessionCalls = 0;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    const path = String(url);
    if (path === '/api/commerce/auth/desktop/status') {
      return json(200, {
        state: 'approved',
        account: { id: 'account-1', username: 'pioneer' },
        csrf,
        token: sessionToken,
        expires: expiresAt,
      });
    }
    sessionCalls += 1;
    if (sessionCalls === 1) {
      return json(200, { account: { id: 'account-2', username: 'someone-else' } });
    }
    throw new Error('network unavailable');
  };
  t.after(() => { globalThis.fetch = previousFetch; });

  await assert.rejects(pollDesktopLogin(pollToken), { code: 'SESSION_NOT_CONFIRMED' });
  assert.equal(storage.has('handoff.commerce.session'), false);
  assert.equal(storage.has('handoff.commerce.csrf'), false);

  await assert.rejects(pollDesktopLogin(pollToken), { code: 'SESSION_NOT_CONFIRMED' });
  assert.equal(storage.has('handoff.commerce.session'), false);
  assert.equal(storage.has('handoff.commerce.csrf'), false);
});

test('phone approval sends the code with CSRF and the stored bearer token', async t => {
  const storage = mockStorage(t);
  storage.set('handoff.commerce.session', sessionToken);
  storage.set('handoff.commerce.csrf', csrf);
  const requests = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), options });
    return json(200, { ok: true });
  };
  t.after(() => { globalThis.fetch = previousFetch; });

  await approveDesktopLogin(code);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/commerce/auth/desktop/approve');
  assert.equal(requests[0].options.method, 'POST');
  assert.equal(requests[0].options.credentials, 'same-origin');
  assert.equal(requests[0].options.headers['Content-Type'], 'application/json');
  assert.equal(requests[0].options.headers['X-Handoff-CSRF'], csrf);
  assert.equal(requests[0].options.headers.Authorization, `Bearer ${sessionToken}`);
  assert.deepEqual(JSON.parse(requests[0].options.body), { code });
});

test('phone approval relies on the session cookie when no bearer token is stored', async t => {
  const storage = mockStorage(t);
  storage.set('handoff.commerce.csrf', csrf);
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options = {}) => {
    assert.equal('Authorization' in options.headers, false);
    assert.equal(options.headers['X-Handoff-CSRF'], csrf);
    return json(200, { ok: true });
  };
  t.after(() => { globalThis.fetch = previousFetch; });
  await approveDesktopLogin(code);
});

test('phone approval refuses to send without CSRF and surfaces invalid-link errors', async t => {
  mockStorage(t);
  const previousFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return json(404, { code: 'DESKTOP_LOGIN_INVALID', error: 'This PC sign-in link is invalid or expired.' });
  };
  t.after(() => { globalThis.fetch = previousFetch; });

  await assert.rejects(approveDesktopLogin(code), { code: 'CSRF_DENIED' });
  assert.equal(calls, 0);

  globalThis.sessionStorage.setItem('handoff.commerce.csrf', csrf);
  await assert.rejects(approveDesktopLogin(code), { code: 'DESKTOP_LOGIN_INVALID' });
  assert.equal(calls, 1);
  assert.match(
    desktopLoginMessage({ code: 'DESKTOP_LOGIN_INVALID' }),
    /Refresh the QR code on your computer/,
  );
  assert.match(
    desktopLoginMessage({ code: 'SESSION_REQUIRED' }),
    /Sign in with Pi on this phone again/,
  );
  assert.match(
    desktopLoginMessage({ code: 'SESSION_NOT_CONFIRMED' }),
    /could not confirm the sign-in on this computer/,
  );
});
