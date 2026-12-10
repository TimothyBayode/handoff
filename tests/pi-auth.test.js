import test from 'node:test';
import assert from 'node:assert/strict';
import { signInWithPi } from '../frontend/src/pi-auth.ts';

function mockWindow(t, value) {
  const previousWindow = globalThis.window;
  globalThis.window = value;
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });
}

test('Sandbox sign-in rejects a page opened directly without the Pi host', async t => {
  const authenticate = t.mock.fn();
  const browser = { Pi: { authenticate } };
  browser.parent = browser;
  mockWindow(t, browser);

  await assert.rejects(signInWithPi({ sandbox: true }), { code: 'SANDBOX_REQUIRED' });
  assert.equal(authenticate.mock.callCount(), 0);
});

test('Pi sign-in requires the server to confirm the same browser session', async t => {
  const accessToken = 'fake-pi-authorization-token';
  const account = { id: 'verified-account', username: null };
  let startInit;
  let finishInit;
  const initializing = new Promise(resolve => { startInit = resolve; });
  const initialized = new Promise(resolve => { finishInit = resolve; });
  const authenticate = t.mock.fn(async scopes => {
    assert.deepEqual(scopes, ['username']);
    return { accessToken, user: { uid: 'unverified-sdk-user', username: 'sdk-name' } };
  });
  mockWindow(t, {
    Pi: {
      init(options) {
        assert.deepEqual(options, { version: '2.0', sandbox: false });
        startInit();
        return initialized;
      },
      authenticate,
    },
  });

  let signedInAccount;
  let sessionAccount = null;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'same-origin');
    if (url === '/api/commerce/auth/pi') {
      assert.equal(options.method, 'POST');
      assert.deepEqual(JSON.parse(options.body), { accessToken });
      return Response.json({ account: signedInAccount });
    }
    assert.equal(url, '/api/commerce/session');
    return Response.json({ account: sessionAccount });
  });

  const config = { sandbox: false };
  const unverifiedSignIn = assert.rejects(signInWithPi(config), { code: 'SESSION_NOT_CONFIRMED' });
  await initializing;
  assert.equal(authenticate.mock.callCount(), 0);
  finishInit();
  await unverifiedSignIn;
  signedInAccount = account;
  await assert.rejects(signInWithPi(config), { code: 'SESSION_NOT_CONFIRMED' });
  sessionAccount = { ...account, id: 'different-account' };
  await assert.rejects(signInWithPi(config), { code: 'SESSION_NOT_CONFIRMED' });
  sessionAccount = account;
  assert.deepEqual(await signInWithPi(config), account);
});

test('an unresponsive Pi authorization times out without sending a late token to Handoff', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let startAuth;
  let finishAuth;
  const authenticating = new Promise(resolve => { startAuth = resolve; });
  const authorization = new Promise(resolve => { finishAuth = resolve; });
  mockWindow(t, {
    Pi: {
      init() {},
      authenticate() {
        startAuth();
        return authorization;
      },
    },
  });
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('No authorization should be sent after a timeout');
  });

  const failed = assert.rejects(signInWithPi({ sandbox: false }), { code: 'PI_TIMEOUT' });
  await authenticating;
  t.mock.timers.tick(60_000);
  await failed;
  finishAuth({ accessToken: 'fake-late-authorization-token' });
  await Promise.resolve();
  assert.equal(fetch.mock.callCount(), 0);
});
