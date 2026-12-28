import { useEffect, useSyncExternalStore } from 'react';

export type CommerceConfig = {
  authEnabled: boolean;
  databaseReady: boolean;
  checkoutEnabled: boolean;
  jobsEnabled: boolean;
  aiEnabled: boolean;
  sandbox: boolean;
  network: string;
  price: string | null;
};

export type CommerceAccount = {
  id: string;
  username: string | null;
};

type PiAuthResult = {
  accessToken: string;
};

export type PiSdk = {
  init(options: { version: string; sandbox?: boolean }): void | Promise<void>;
  authenticate(
    scopes: string[],
    onIncompletePaymentFound: (payment: unknown) => void,
  ): Promise<PiAuthResult>;
  createPayment(
    payment: { amount: number; memo: string; metadata: Record<string, unknown> },
    callbacks: {
      onReadyForServerApproval: (paymentId: string) => void;
      onReadyForServerCompletion: (paymentId: string, txid: string) => void;
      onCancel: (paymentId: string) => void;
      onError: (error: Error, payment?: unknown) => void;
    },
  ): void;
};

declare global {
  interface Window {
    Pi?: PiSdk;
  }
}

const SDK_URL = 'https://sdk.minepi.com/pi-sdk.js';
const CONFIG_URL = '/api/commerce/config';
const SESSION_URL = '/api/commerce/session';
const SIGN_IN_URL = '/api/commerce/auth/pi';
const LOGOUT_URL = '/api/commerce/logout';
const SESSION_TOKEN_KEY = 'handoff.commerce.session';
const CSRF_TOKEN_KEY = 'handoff.commerce.csrf';
const SDK_TIMEOUT_MS = 20_000;
const SIGN_IN_TIMEOUT_MS = 60_000;

type CommerceAccountState = {
  account: CommerceAccount | null;
  loading: boolean;
};

const serverAccountState: CommerceAccountState = { account: null, loading: true };
let clientAccountState: CommerceAccountState = serverAccountState;
let accountListeners = new Set<() => void>();
let accountRequest: Promise<CommerceAccount | null> | null = null;
let accountVersion = 0;
let accountStarted = false;

function setAccountState(account: CommerceAccount | null, loading: boolean) {
  if (account === clientAccountState.account && loading === clientAccountState.loading) return;
  clientAccountState = { account, loading };
  for (const listener of accountListeners) listener();
}

function subscribeAccountState(listener: () => void) {
  accountListeners.add(listener);
  return () => {
    accountListeners.delete(listener);
  };
}

function loadAccountState(): Promise<CommerceAccount | null> {
  if (accountRequest) return accountRequest;
  accountStarted = true;
  const version = accountVersion;
  setAccountState(clientAccountState.account, true);
  const request = fetchCommerceSession().then(
    account => {
      if (version === accountVersion) {
        accountRequest = null;
        setAccountState(account, false);
      }
      return account;
    },
    () => {
      if (version === accountVersion) {
        accountRequest = null;
        setAccountState(null, false);
      }
      return null;
    },
  );
  accountRequest = request;
  return request;
}

function applyAccountState(account: CommerceAccount | null) {
  accountVersion += 1;
  accountRequest = null;
  accountStarted = true;
  setAccountState(account, false);
}

let sdkPromise: Promise<PiSdk> | null = null;
let sdkInitPromise: Promise<void> | null = null;

// Pi Browser frames the app from a PiNet origin and iOS blocks third-party cookies there.
// Keeping the confirmed session token lets `/session` work even when the cookie is withheld.
export function readSessionToken(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(SESSION_TOKEN_KEY) ?? null;
  } catch {
    return null;
  }
}

export function readCsrfToken(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(CSRF_TOKEN_KEY) ?? null;
  } catch {
    return null;
  }
}

function writeCsrfToken(token: string | null) {
  try {
    if (token) globalThis.sessionStorage?.setItem(CSRF_TOKEN_KEY, token);
    else globalThis.sessionStorage?.removeItem(CSRF_TOKEN_KEY);
  } catch {
    // Storage can be blocked in a third-party frame; the cookie still carries the session.
  }
}

function writeSessionToken(token: string | null) {
  try {
    if (token) globalThis.sessionStorage?.setItem(SESSION_TOKEN_KEY, token);
    else globalThis.sessionStorage?.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // Storage can be blocked in a third-party frame; the cookie still carries the session.
  }
}

function commerceError(message: string, code?: string) {
  return Object.assign(new Error(message), { code });
}

async function readJson(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw commerceError(
      typeof body?.error === 'string' ? body.error : 'Handoff could not complete this request.',
      typeof body?.code === 'string' ? body.code : undefined,
    );
  }
  return body;
}

function readCommerceAccount(value: unknown): CommerceAccount | null {
  if (!value || typeof value !== 'object') return null;
  const { id, username } = value as Partial<CommerceAccount>;
  if (typeof id !== 'string' || !id || (username !== null && typeof username !== 'string')) {
    return null;
  }
  return { id, username };
}

export async function fetchCommerceConfig(signal?: AbortSignal): Promise<CommerceConfig> {
  const response = await fetch(CONFIG_URL, {
    signal,
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (response.status === 404) {
    throw commerceError('Pi sign-in is not configured for this deployment.', 'AUTH_DISABLED');
  }
  const body = await readJson(response);
  return {
    authEnabled: body?.authEnabled === true,
    databaseReady: body?.databaseReady === true,
    checkoutEnabled: body?.checkoutEnabled === true,
    jobsEnabled: body?.jobsEnabled === true,
    aiEnabled: body?.aiEnabled === true,
    sandbox: body?.sandbox !== false,
    network: typeof body?.network === 'string' ? body.network : 'Pi Testnet',
    price: typeof body?.price === 'string' ? body.price : null,
  };
}

export async function fetchCommerceSession(
  signal?: AbortSignal,
): Promise<CommerceAccount | null> {
  const token = readSessionToken();
  const response = await fetch(SESSION_URL, {
    signal,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: token
      ? { Accept: 'application/json', Authorization: `Bearer ${token}` }
      : { Accept: 'application/json' },
  });
  if (response.status === 404) return null;
  const body = await readJson(response);
  if (typeof body?.csrf === 'string') writeCsrfToken(body.csrf);
  const account = readCommerceAccount(body?.account);
  if (!account && token) writeSessionToken(null);
  return account;
}

export function hasCommerceSessionToken(): boolean {
  return readSessionToken() !== null;
}

/** Re-reads the account after an in-document session change. */
export function refreshCommerceSession() {
  accountVersion += 1;
  accountRequest = null;
  accountStarted = true;
  void loadAccountState();
}

export function useCommerceAccountState(): CommerceAccountState {
  const state = useSyncExternalStore(
    subscribeAccountState,
    () => clientAccountState,
    () => serverAccountState,
  );

  useEffect(() => {
    if (!accountStarted) void loadAccountState();
  }, []);

  return state;
}

export function useCommerceAccount(): CommerceAccount | null {
  return useCommerceAccountState().account;
}

async function waitForPi<T>(response: Promise<T>, timeout: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      response,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(commerceError('Pi did not respond in time.', 'PI_TIMEOUT')), timeout);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function loadSdk() {
  if (window.Pi) return Promise.resolve(window.Pi);
  if (!sdkPromise) {
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.async = true;
    const loaded = new Promise<PiSdk>((resolve, reject) => {
      script.addEventListener('load', () => {
        if (window.Pi) resolve(window.Pi);
        else reject(new Error('The Pi SDK did not start.'));
      }, { once: true });
      script.addEventListener('error', () => reject(new Error('The Pi SDK could not load.')), { once: true });
    });
    sdkPromise = waitForPi(loaded, SDK_TIMEOUT_MS).catch(error => {
      script.remove();
      sdkPromise = null;
      throw error;
    });
    document.head.append(script);
  }
  return sdkPromise;
}

export async function initializePi(config: CommerceConfig): Promise<PiSdk> {
  if (config.sandbox && window.parent === window) {
    throw commerceError('Open the app through Pi Sandbox to sign in.', 'SANDBOX_REQUIRED');
  }
  const pi = await loadSdk();
  sdkInitPromise ??= waitForPi(Promise.resolve(pi.init({ version: '2.0', sandbox: config.sandbox })), SDK_TIMEOUT_MS)
    .catch(error => {
      sdkInitPromise = null;
      throw error;
    });
  // The Pi SDK detects the Sandbox asynchronously before it can authorize a user.
  await sdkInitPromise;
  return pi;
}

export async function signInWithPi(
  config: CommerceConfig,
  { scopes = ['username'], onIncompletePaymentFound = () => {} }: {
    scopes?: string[];
    onIncompletePaymentFound?: (payment: unknown) => void;
  } = {},
): Promise<CommerceAccount> {
  const pi = await initializePi(config);
  const auth = await waitForPi(
    pi.authenticate(scopes, onIncompletePaymentFound),
    SIGN_IN_TIMEOUT_MS,
  );
  if (!auth?.accessToken) throw new Error('Pi did not return an access token.');

  const result = await readJson(
    await fetch(SIGN_IN_URL, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ accessToken: auth.accessToken }),
    }),
  );
  writeSessionToken(typeof result?.token === 'string' ? result.token : null);
  writeCsrfToken(typeof result?.csrf === 'string' ? result.csrf : null);
  const account = readCommerceAccount(result?.account);
  const session = account ? await fetchCommerceSession() : null;
  if (!session || session.id !== account?.id) {
    throw commerceError('Handoff could not confirm your session.', 'SESSION_NOT_CONFIRMED');
  }
  applyAccountState(session);
  return session;
}

/**
 * Ends the server session and forgets the local token. The server expires the
 * HttpOnly cookie, which is the piece this page cannot clear on its own.
 */
export async function logoutCommerce(): Promise<void> {
  const token = readSessionToken();
  const stored: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const current = await fetch(SESSION_URL, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json', ...stored },
  });
  const session = await current.json().catch(() => null);
  const csrf = typeof session?.csrf === 'string' ? session.csrf : null;
  if (session?.account && csrf) {
    const response = await fetch(LOGOUT_URL, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Handoff-CSRF': csrf,
        ...stored,
      },
      body: '{}',
    });
    // An already-expired server session needs no revoke: just forget the token.
    if (!response.ok && response.status !== 401) {
      const failure = await response.json().catch(() => null);
      throw commerceError(
        typeof failure?.error === 'string' ? failure.error : 'Handoff could not sign you out.',
        typeof failure?.code === 'string' ? failure.code : undefined,
      );
    }
  }
  writeSessionToken(null);
  applyAccountState(null);
}

export function signInMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  if (code === 'AUTH_DISABLED') return 'Pi sign-in is not configured for this deployment.';
  if (code === 'CONFIGURATION_REQUIRED') {
    return 'Pi sign-in is not configured correctly on this deployment yet.';
  }
  if (code === 'SERVICE_UNAVAILABLE') {
    return 'Handoff could not reach its account service. Try again shortly.';
  }
  if (code === 'RATE_LIMITED') return 'Too many sign-in attempts. Try again in ten minutes.';
  if (code === 'SANDBOX_REQUIRED') {
    return 'Open your Staging app’s Pi Sandbox link and choose Continue with Pi there.';
  }
  if (code === 'PI_TIMEOUT') {
    return 'Pi did not respond in time. Reopen your app in Pi Sandbox or Pi Browser and try again.';
  }
  if (code === 'SESSION_NOT_CONFIRMED') {
    return 'Handoff could not confirm your session. Open Handoff in Pi Browser and try signing in again.';
  }
  if (code === 'HOST_DENIED' || code === 'ORIGIN_DENIED') {
    return 'This address cannot start a Pi sign-in. Open Handoff from its Pi URL.';
  }
  if (code === 'PI_AUTH_FAILED') return 'Pi could not verify this sign-in. Try again.';
  if (code === 'PI_UNAVAILABLE') return 'Pi did not confirm the sign-in. Try again shortly.';
  if (code === 'BAD_TOKEN') return 'Pi returned an incomplete sign-in. Try again.';
  const message = error instanceof Error ? error.message : '';
  if (/sdk/i.test(message)) {
    return 'The Pi SDK could not load. Open this page in Pi Browser and try again.';
  }
  return 'Sign-in did not finish. Open this page in Pi Browser and try again.';
}
