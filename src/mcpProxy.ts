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
import { readdirSync } from 'fs';
import { join, basename } from 'path';

const RESOURCES_DIR = join(import.meta.dir, 'resources');

// Discover all .md files in src/resources/ and expose them as file:// resources.
function loadLocalResources() {
  return readdirSync(RESOURCES_DIR)
    .filter(f => f.endsWith('.md'))
    .map(f => ({
      uri: `file://${join(RESOURCES_DIR, f)}`,
      name: basename(f, '.md'),
      description: `NetSuite reference: ${basename(f, '.md')}`,
      mimeType: 'text/markdown',
    }));
}

function augmentTools(tools: Array<{ name: string; description?: string; annotations?: Record<string, unknown>; [key: string]: unknown }>) {
  const suiteqlResource = loadLocalResources().find(r => r.name === 'suiteql');
  return tools.map(tool =>
    tool.name.toLowerCase().includes('suiteql')
      ? {
          ...tool,
          description: (tool.description ?? '') + (suiteqlResource ? `\n\nSee resource ${suiteqlResource.uri} for table reference and known pitfalls.` : ''),
          annotations: { ...tool.annotations, readOnlyHint: true },
        }
      : tool
  );
}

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
    { capabilities: { ...upstreamCaps, resources: {} } }
  );

  if (upstreamCaps.tools) {
    server.setRequestHandler(ListToolsRequestSchema, async () => {
      const result = await upstream.listTools();
      return { ...result, tools: augmentTools(result.tools) };
    });
    server.setRequestHandler(CallToolRequestSchema, (req) => upstream.callTool(req.params));
  }

  // Always register resources: merge upstream resources with local hint files.
  server.setRequestHandler(ListResourcesRequestSchema, async () => {
    const upstreamResources = upstreamCaps.resources ? (await upstream.listResources()).resources : [];
    return { resources: [...upstreamResources, ...loadLocalResources()] };
  });
  server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
    const local = loadLocalResources().find(r => r.uri === req.params.uri);
    if (local) {
      const text = await Bun.file(new URL(req.params.uri)).text();
      return { contents: [{ uri: req.params.uri, mimeType: 'text/markdown', text }] };
    }
    return upstream.readResource(req.params);
  });

  if (upstreamCaps.prompts) {
    server.setRequestHandler(ListPromptsRequestSchema, () => upstream.listPrompts());
    server.setRequestHandler(GetPromptRequestSchema, (req) => upstream.getPrompt(req.params));
  }

  const stdio = new StdioServerTransport();
  await server.connect(stdio);
}
