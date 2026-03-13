# netsuite-mcp

Local MCP proxy for NetSuite. Authenticates via OAuth 2.0 Authorization Code + PKCE (browser login), then bridges your MCP client (VS Code, etc.) to NetSuite's MCP endpoint over stdio.

Tokens are cached in the OS keychain via [Bun secrets](https://bun.sh/docs/runtime/secrets) — subsequent runs skip the browser until the refresh token expires.

> **Why not JWT / Token-Based Auth (TBA)?**
> NetSuite's MCP gateway is hard-coded to require a **User Session** (via OAuth 2.0 Authorization Code Flow) rather than a **Machine Session** (via JWT or TBA). Server-to-server credentials are rejected at the MCP endpoint regardless of scope or configuration.

---

## Prerequisites

- [Bun](https://bun.sh) installed (`curl -fsSL https://bun.sh/install | bash`)
- A **non-administrator** NetSuite role assigned to your account. Navigate to **Setup > Users/Roles > Manage Roles** → open the role → **Permissions > Setup**, and add the following with **Full** level:
  - Log in using OAuth 2.0 Access Token
  - MCP Server Connection
  - REST Web Services
- [MCP Standard Tools SuiteApp](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/article_143403258.html) installed in your NetSuite account
- An **Integration record** created at **Setup > Integration > Manage Integrations > New**. Under the **OAuth 2.0** section, configure:
  - **Authorization Code Grant** ✅
  - **Public Client** ✅
  - **NetSuite AI Connector Service** (MCP scope) ✅
  - **Redirect URI**: `http://localhost:3000/callback` (or your custom port)
  - **OAuth 2.0 Consent Policy**: Always Ask

  Once saved, copy the **Client ID** and **Client Secret** — they are only shown once and will be needed as `NETSUITE_CLIENT_ID` and `NETSUITE_CLIENT_SECRET`.

---

## Step 1 — Install the NetSuite AI Connector SuiteApp

1. Go to **Customization > SuiteBundler > Search & Install Bundles**
2. Search for **NetSuite Connector for AI** and install it

---

## Step 2 — Run the Proxy

### Environment Variables

| Variable | Required | Description |
|---|---|---|
| `NETSUITE_ACCOUNT` | Yes | Account ID (e.g. `1234567`, `tstdrv1234567`, or `1234567_SB1`). Normalised to lowercase with `_` replaced by `-` internally. |
| `NETSUITE_CLIENT_ID` | Yes | Client ID from the integration record |
| `NETSUITE_CLIENT_SECRET` | No | Client secret — omit for public client (PKCE only). When set, sent as `Authorization: Basic` header |
| `NETSUITE_PORT` | No | Callback port (default: `3000`). If taken, set a free port and register `http://localhost:<PORT>/callback` as the redirect URI on the integration record. |
| `NETSUITE_MCP_PATH` | No | Which MCP endpoint to use (see table below) |

### MCP Endpoint Selection

| `NETSUITE_MCP_PATH` | Endpoint | Tools exposed |
|---|---|---|
| _(unset)_ | `/services/mcp/v1/suiteapp/com.netsuite.mcpstandardtools` | MCP Standard Tools (9 tools) |
| `all` | `/services/mcp/v1/all` | All tools in account (SuiteApps + ACPs) |
| `com.netsuite.mcptools` _(example)_ | `/services/mcp/v1/suiteapp/com.netsuite.mcptools` | Specific SuiteApp only |

### Via bunx

```bash
NETSUITE_ACCOUNT=1234567 \
NETSUITE_CLIENT_ID=your-client-id \
bunx git+ssh://git@github.com:zdirnecamlcs96/netsuite-mcp.git
```

On first run, a browser window opens for NetSuite login. After login, select a role with **NetSuite AI Connector** permissions and click **Allow** on the consent screen. The login prompt times out after **5 minutes** — re-run the command to try again.

---

## Step 3 — Connect VS Code

### `.vscode/mcp.json`

```json
{
  "inputs": [
    {
      "id": "netsuiteAccount",
      "type": "promptString",
      "description": "NetSuite account ID (e.g. 1234567 or 1234567_SB1)"
    },
    {
      "id": "netsuiteClientId",
      "type": "promptString",
      "description": "NetSuite OAuth 2.0 client ID",
      "password": true
    },
    {
      "id": "netsuiteClientSecret",
      "type": "promptString",
      "description": "NetSuite OAuth 2.0 client secret — leave blank for public client (PKCE only)",
      "password": true
    }
  ],
  "servers": {
    "netsuite": {
      "type": "stdio",
      "command": "bunx",
      "args": ["git+ssh://git@github.com:zdirnecamlcs96/netsuite-mcp.git"],
      "env": {
        "NETSUITE_ACCOUNT": "${input:netsuiteAccount}",
        "NETSUITE_CLIENT_ID": "${input:netsuiteClientId}",
        "NETSUITE_CLIENT_SECRET": "${input:netsuiteClientSecret}"
      }
    }
  }
}
```

---

## How It Works

1. Looks up the OS keychain for a valid cached access token (service: `netsuite-mcp`, key: `<normalised-account>:<clientId>`)
2. If expired, silently refreshes using the stored refresh token (public clients receive a new one-time-use refresh token on each refresh)
3. If no token exists, opens a browser → user logs into NetSuite and selects a role → authorization code captured on `localhost` (times out after 5 minutes)
4. Exchanges the authorization code for tokens using PKCE (SHA-256 challenge, no client secret required for public clients)
5. Starts a local MCP stdio server and proxies all requests to NetSuite with `Authorization: Bearer <token>`

---

## Clearing the Cached Token

Tokens are stored via [Bun secrets](https://bun.sh/docs/runtime/secrets) in the OS keychain under service `netsuite-mcp`. The key is the normalised account ID + client ID, e.g. `1234567:abc123` or `1234567-sb1:abc123` (note: `NETSUITE_ACCOUNT=1234567_SB1` normalises to `1234567-sb1`).

To force a fresh login, open **Keychain Access**, search for `netsuite-mcp`, and delete the matching entry.

---

## References

- [NetSuite MCP Setup Guide](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_0714082142.html#bridgehead_0804033331)
- [OAuth 2.0 Authorization Code Grant Flow](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_158074210415.html)
- [Bun secrets](https://bun.sh/docs/runtime/secrets)
