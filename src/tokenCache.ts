import { authorize, exchangeToken } from './oauth.js';

const SERVICE = 'netsuite-mcp';

interface StoredToken {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

async function loadToken(key: string): Promise<StoredToken | null> {
  try {
    const raw = await Bun.secrets.get({ service: SERVICE, name: key });
    return raw ? (JSON.parse(raw) as StoredToken) : null;
  } catch {
    return null;
  }
}

async function saveToken(key: string, token: StoredToken): Promise<void> {
  await Bun.secrets.set({ service: SERVICE, name: key, value: JSON.stringify(token) });
}

export async function getAccessToken({
  account,
  clientId,
  tokenUrl,
  port = 3000,
  clientSecret,
}: {
  account: string;
  clientId: string;
  tokenUrl: string;
  port?: number;
  clientSecret?: string;
}): Promise<string> {
  const tokenKey = `${account}:${clientId}`;
  const stored = await loadToken(tokenKey);

  // Return cached token if still valid (with 5 min buffer)
  if (stored && stored.expiresAt > Date.now() + 5 * 60 * 1000) {
    return stored.accessToken;
  }

  // Try silent refresh
  if (stored?.refreshToken) {
    try {
      const data = await exchangeToken({
        tokenUrl,
        params: { grant_type: 'refresh_token', refresh_token: stored.refreshToken },
        clientId,
        clientSecret,
      });
      await saveToken(tokenKey, {
        accessToken: data.access_token,
        refreshToken: data.refresh_token ?? stored.refreshToken,
        expiresAt: Date.now() + Number(data.expires_in) * 1000,
      });
      return data.access_token;
    } catch {
      // Fall through to full auth flow
    }
  }

  // Full authorization flow
  const data = await authorize({ account, clientId, tokenUrl, port, clientSecret });

  await saveToken(tokenKey, {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? '',
    expiresAt: Date.now() + Number(data.expires_in) * 1000,
  });

  return data.access_token;
}
