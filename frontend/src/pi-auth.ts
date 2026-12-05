export type CommerceConfig = {
  authEnabled: boolean;
  checkoutEnabled: boolean;
  activationReady: boolean;
  sandbox: boolean;
  network: string;
  price: string | null;
};

export type CommerceAccount = {
  id: string;
  username: string;
};

type PiUser = {
  uid?: string;
  username?: string;
};

type PiAuthResult = {
  accessToken: string;
  user?: PiUser;
};

type PiSdk = {
  init(options: { version: string; sandbox?: boolean }): void;
  authenticate(
    scopes: string[],
    onIncompletePaymentFound: (payment: unknown) => void,
  ): Promise<PiAuthResult>;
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

let sdkPromise: Promise<PiSdk> | null = null;
let sdkInitialized = false;

async function readJson(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(
      typeof body?.error === 'string' ? body.error : 'Handoff could not complete this request.',
    );
    (error as Error & { code?: string }).code =
      typeof body?.code === 'string' ? body.code : undefined;
    throw error;
  }
  return body;
}

export async function fetchCommerceConfig(signal?: AbortSignal): Promise<CommerceConfig> {
  const body = await readJson(
    await fetch(CONFIG_URL, {
      signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    }),
  );
  return {
    authEnabled: body?.authEnabled === true,
    checkoutEnabled: body?.checkoutEnabled === true,
    activationReady: body?.activationReady === true,
    sandbox: body?.sandbox !== false,
    network: typeof body?.network === 'string' ? body.network : 'Pi Testnet',
    price: typeof body?.price === 'string' ? body.price : null,
  };
}

export async function fetchCommerceSession(
  signal?: AbortSignal,
): Promise<CommerceAccount | null> {
  const body = await readJson(
    await fetch(SESSION_URL, {
      signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    }),
  );
  const account = body?.account;
  if (account && typeof account.id === 'string' && typeof account.username === 'string') {
    return { id: account.id, username: account.username };
  }
  return null;
}

function loadSdk() {
  if (window.Pi) return Promise.resolve(window.Pi);
  sdkPromise ??= new Promise<PiSdk>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.async = true;
    script.addEventListener('load', () => {
      if (window.Pi) resolve(window.Pi);
      else reject(new Error('The Pi SDK did not start.'));
    });
    script.addEventListener('error', () => {
      sdkPromise = null;
      reject(new Error('The Pi SDK could not load.'));
    });
    document.head.append(script);
  });
  return sdkPromise;
}

export async function signInWithPi(config: CommerceConfig): Promise<CommerceAccount> {
  const pi = await loadSdk();
  if (!sdkInitialized) {
    pi.init({ version: '2.0', sandbox: config.sandbox });
    sdkInitialized = true;
  }
  // No payments scope is requested here, so incomplete payments cannot occur.
  const auth = await pi.authenticate(['username'], () => {});
  if (!auth?.accessToken) throw new Error('Pi did not return an access token.');

  const result = await readJson(
    await fetch(SIGN_IN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ accessToken: auth.accessToken }),
    }),
  );
  const account = result?.account ?? auth.user;
  return {
    id: typeof account?.id === 'string' ? account.id : (account?.uid ?? ''),
    username: typeof account?.username === 'string' ? account.username : '',
  };
}

export function signInMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  if (code === 'AUTH_DISABLED') return 'Pi sign-in is not configured for this deployment.';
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
