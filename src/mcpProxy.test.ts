import { describe, it, expect, mock, beforeEach } from 'bun:test';

const mockConnect = mock();
const mockSetRequestHandler = mock();
const mockListTools = mock();
const mockCallTool = mock();
const mockListResources = mock();
const mockReadResource = mock();
const mockListPrompts = mock();
const mockGetPrompt = mock();
let mockServerCaps: Record<string, unknown> = {};

mock.module('@modelcontextprotocol/sdk/client/index.js', () => ({
  Client: mock().mockImplementation(() => ({
    connect: mockConnect,
    getServerCapabilities: () => mockServerCaps,
    listTools: mockListTools,
    callTool: mockCallTool,
    listResources: mockListResources,
    readResource: mockReadResource,
    listPrompts: mockListPrompts,
    getPrompt: mockGetPrompt,
  })),
}));

mock.module('@modelcontextprotocol/sdk/client/streamableHttp.js', () => ({
  StreamableHTTPClientTransport: mock(),
}));

mock.module('@modelcontextprotocol/sdk/server/index.js', () => ({
  Server: mock().mockImplementation(() => ({
    setRequestHandler: mockSetRequestHandler,
    connect: mock(),
  })),
}));

mock.module('@modelcontextprotocol/sdk/server/stdio.js', () => ({
  StdioServerTransport: mock(),
}));

mock.module('@modelcontextprotocol/sdk/types.js', () => ({
  ListToolsRequestSchema: 'ListToolsRequestSchema',
  CallToolRequestSchema: 'CallToolRequestSchema',
  ListResourcesRequestSchema: 'ListResourcesRequestSchema',
  ReadResourceRequestSchema: 'ReadResourceRequestSchema',
  ListPromptsRequestSchema: 'ListPromptsRequestSchema',
  GetPromptRequestSchema: 'GetPromptRequestSchema',
}));

const { startProxy } = await import('./mcpProxy.js');

const MCP_URL =
  'https://1234567.suitetalk.api.netsuite.com/services/mcp/v1/suiteapp/com.netsuite.mcpstandardtools';

beforeEach(() => {
  mockServerCaps = {};
  mockConnect.mockClear();
  mockSetRequestHandler.mockClear();
  mockCallTool.mockClear();
});

describe('startProxy', () => {
  it('connects to the upstream HTTP transport', async () => {
    await startProxy(MCP_URL, 'access-token');
    expect(mockConnect).toHaveBeenCalledTimes(1);
  });

  it('registers tool handlers when upstream exposes tools', async () => {
    mockServerCaps = { tools: {} };
    await startProxy(MCP_URL, 'access-token');

    const schemas = mockSetRequestHandler.mock.calls.map((c: unknown[]) => c[0]);
    expect(schemas).toContain('ListToolsRequestSchema');
    expect(schemas).toContain('CallToolRequestSchema');
  });

  it('registers resource handlers when upstream exposes resources', async () => {
    mockServerCaps = { resources: {} };
    await startProxy(MCP_URL, 'access-token');

    const schemas = mockSetRequestHandler.mock.calls.map((c: unknown[]) => c[0]);
    expect(schemas).toContain('ListResourcesRequestSchema');
    expect(schemas).toContain('ReadResourceRequestSchema');
  });

  it('registers prompt handlers when upstream exposes prompts', async () => {
    mockServerCaps = { prompts: {} };
    await startProxy(MCP_URL, 'access-token');

    const schemas = mockSetRequestHandler.mock.calls.map((c: unknown[]) => c[0]);
    expect(schemas).toContain('ListPromptsRequestSchema');
    expect(schemas).toContain('GetPromptRequestSchema');
  });

  it('registers no handlers when upstream has no capabilities', async () => {
    mockServerCaps = {};
    await startProxy(MCP_URL, 'access-token');
    expect(mockSetRequestHandler).not.toHaveBeenCalled();
  });

  it('forwards callTool params to upstream', async () => {
    mockServerCaps = { tools: {} };
    await startProxy(MCP_URL, 'access-token');

    const callToolHandler = mockSetRequestHandler.mock.calls.find(
      (c: unknown[]) => c[0] === 'CallToolRequestSchema'
    )![1] as (req: unknown) => unknown;

    await callToolHandler({ params: { name: 'search', arguments: { q: 'test' } } });
    expect(mockCallTool).toHaveBeenCalledWith({ name: 'search', arguments: { q: 'test' } });
  });
});
