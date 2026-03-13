import { createServer } from 'http';
import { createHash, randomBytes } from 'crypto';
import { execFile } from 'child_process';
import { randomUUID } from 'crypto';

// Callback URL — must match the redirect URI registered on the NetSuite integration record
export const CALLBACK_PORT_DEFAULT = 3000;
export const callbackUrl = (port: number) => `http://localhost:${port}/callback`;

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: string | number; // NetSuite returns this as a string e.g. "3600"
  token_type: string;
}

// PKCE: 64 random bytes → 86-char base64url verifier, within NetSuite's 43–128 char requirement
export function generatePKCE(): { verifier: string; challenge: string } {
  const verifier = randomBytes(64).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

// State: UUID v4 — unique per request, used to prevent CSRF
export function generateState(): string {
  return randomUUID();
}

function openBrowser(url: string): void {
  const [cmd, ...args] =
    process.platform === 'darwin' ? ['open', url] :
    process.platform === 'win32'  ? ['cmd', '/c', 'start', '', url] :
                                    ['xdg-open', url];
  execFile(cmd, args);
}

const CALLBACK_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

function waitForCallback(port: number, expectedState: string, authUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      server.close();
      reject(new Error('Login timed out after 5 minutes. Re-run to try again.'));
    }, CALLBACK_TIMEOUT_MS);

    const server = createServer((req, res) => {
      const params = new URL(req.url!, `http://localhost:${port}`).searchParams;
      const error = params.get('error');
      const code = params.get('code');
      const returnedState = params.get('state');

      const send = (status: number, body: string, keepAlive = false) => {
        res.writeHead(status, { 'Content-Type': 'text/html' });
        res.end(`<html><body>${body}<p>You may close this tab.</p></body></html>`);
        if (!keepAlive) { clearTimeout(timer); server.close(); }
      };

      if (error) {
        // Keep server alive — user can retry by revisiting the auth URL
        send(400, `<h1>Authorization failed: ${error}</h1><p>Please try again: <a href="${authUrl}">Login again</a></p>`, true);
        console.error(`\nAuthorization failed: ${error}`);
        console.error(`Retry by visiting:\n${authUrl}\n`);
        return;
      }

      if (returnedState !== expectedState) {
        send(400, '<h1>Invalid state — possible CSRF attack.</h1>');
        reject(new Error('State mismatch — authorization response rejected'));
        return;
      }

      if (code) {
        send(200, '<h1>Authorization successful!</h1>');
        resolve(code);
      }
    });

    server.listen(port, 'localhost');
    server.on('error', reject);
  });
}

// Token exchange — confidential clients use Basic Auth header, public clients send client_id in body
export async function exchangeToken({
  tokenUrl,
  params,
  clientId,
  clientSecret,
}: {
  tokenUrl: string;
  params: Record<string, string>;
  clientId: string;
  clientSecret?: string;
}): Promise<TokenResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
  };

  if (clientSecret) {
    const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    headers['Authorization'] = `Basic ${credentials}`;
  } else {
    params = { ...params, client_id: clientId };
  }

  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers,
    body: new URLSearchParams(params),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Token request failed (${response.status}): ${text}`);
  }

  return response.json() as Promise<TokenResponse>;
}

// Full Authorization Code + PKCE flow — opens browser and waits for the callback
export async function authorize({
  account,
  clientId,
  tokenUrl,
  port,
  clientSecret,
}: {
  account: string;
  clientId: string;
  tokenUrl: string;
  port: number;
  clientSecret?: string;
}): Promise<TokenResponse> {
  const { verifier, challenge } = generatePKCE();
  const state = generateState();
  const redirectUri = callbackUrl(port);

  const authUrl = new URL(`https://${account}.app.netsuite.com/app/login/oauth2/authorize.nl`);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('scope', 'mcp');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');

  const authUrlStr = authUrl.toString();
  const callbackPromise = waitForCallback(port, state, authUrlStr);

  console.error('Opening browser for NetSuite login...');
  console.error(`If the browser does not open, visit:\n${authUrlStr}\n`);
  openBrowser(authUrlStr);

  const code = await callbackPromise;

  return exchangeToken({
    tokenUrl,
    params: {
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
      code,
      code_verifier: verifier,
    },
    clientId,
    clientSecret,
  });
}
