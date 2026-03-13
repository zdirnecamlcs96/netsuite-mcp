#!/usr/bin/env bun
import { getAccessToken } from './tokenCache.js';
import { startProxy } from './mcpProxy.js';

const { NETSUITE_ACCOUNT, NETSUITE_CLIENT_ID, NETSUITE_CLIENT_SECRET, NETSUITE_PORT, NETSUITE_MCP_PATH } = process.env;

if (!NETSUITE_ACCOUNT || !NETSUITE_CLIENT_ID) {
  console.error('Missing required environment variables: NETSUITE_ACCOUNT, NETSUITE_CLIENT_ID');
  process.exit(1);
}

const account = NETSUITE_ACCOUNT.toLowerCase().replace(/_/g, '-');
const base = `https://${account}.suitetalk.api.netsuite.com`;
const tokenUrl = `${base}/services/rest/auth/oauth2/v1/token`;

// NETSUITE_MCP_PATH controls which MCP endpoint to connect to:
//   unset                   → MCP Standard Tools SuiteApp (9 tools)
//   "all"                   → all tools in account (SuiteApps + ACPs)
//   "<publisherid>.<appid>" → specific SuiteApp only (e.g. com.netsuite.mcptools)
const mcpPath =
  NETSUITE_MCP_PATH === 'all'  ? '/services/mcp/v1/all' :
  NETSUITE_MCP_PATH            ? `/services/mcp/v1/suiteapp/${NETSUITE_MCP_PATH}` :
                                 '/services/mcp/v1/suiteapp/com.netsuite.mcpstandardtools';

const mcpUrl = `${base}${mcpPath}`;

try {
  const accessToken = await getAccessToken({
    account,
    clientId: NETSUITE_CLIENT_ID,
    tokenUrl,
    port: Number(NETSUITE_PORT) || 3000,
    clientSecret: NETSUITE_CLIENT_SECRET,
  });

  await startProxy(mcpUrl, accessToken);
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
