import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

export async function startProxy(mcpUrl: string, accessToken: string): Promise<void> {
  const upstream = new Client(
    { name: 'netsuite-mcp-proxy', version: '1.0.0' },
    { capabilities: {} }
  );

  const httpTransport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  });

  await upstream.connect(httpTransport);

  const upstreamCaps = upstream.getServerCapabilities() ?? {};

  const server = new Server(
    { name: 'netsuite-mcp-proxy', version: '1.0.0' },
    { capabilities: upstreamCaps }
  );

  if (upstreamCaps.tools) {
    server.setRequestHandler(ListToolsRequestSchema, () => upstream.listTools());
    server.setRequestHandler(CallToolRequestSchema, (req) => upstream.callTool(req.params));
  }

  if (upstreamCaps.resources) {
    server.setRequestHandler(ListResourcesRequestSchema, () => upstream.listResources());
    server.setRequestHandler(ReadResourceRequestSchema, (req) =>
      upstream.readResource(req.params)
    );
  }

  if (upstreamCaps.prompts) {
    server.setRequestHandler(ListPromptsRequestSchema, () => upstream.listPrompts());
    server.setRequestHandler(GetPromptRequestSchema, (req) => upstream.getPrompt(req.params));
  }

  const stdio = new StdioServerTransport();
  await server.connect(stdio);
}
