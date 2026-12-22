// Integration tests for an MCP server: a real Client calls the real handler in-process.
// No port, no child process, no mocked protocol. Only the outside world (npm) is faked.
import { afterEach, describe, expect, it } from 'vitest';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createServer, type Registry } from './server';

function setup(registry: Registry) {
  const handler = createMcpHandler(() => createServer(registry));
  const transport = new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
    fetch: (url, init) => handler.fetch(new Request(url, init)),
  });
  const client = new Client({ name: 'test-harness', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });
  return { handler, client, connect: () => client.connect(transport) };
}

let current: ReturnType<typeof setup> | undefined;
afterEach(async () => {
  // Close the client first, then the handler, so no call leaks into the next test.
  await current?.client.close();
  await current?.handler.close();
});

describe('npm-name-available', () => {
  it('reports a free name', async () => {
    current = setup(async () => ({ status: 404 }));
    await current.connect();
    const result = await current.client.callTool({ name: 'npm-name-available', arguments: { name: 'my-new-mcp' } });
    expect(result.structuredContent).toEqual({ name: 'my-new-mcp', available: true });
  });

  it('reports a taken name', async () => {
    current = setup(async () => ({ status: 200 }));
    await current.connect();
    const result = await current.client.callTool({ name: 'npm-name-available', arguments: { name: 'react' } });
    expect(result.structuredContent).toEqual({ name: 'react', available: false });
  });

  it('turns registry trouble into a tool error the model can read', async () => {
    current = setup(async () => ({ status: 503 }));
    await current.connect();
    const result = await current.client.callTool({ name: 'npm-name-available', arguments: { name: 'react' } });
    expect(result.isError).toBe(true);
    expect(result.content).toEqual([{ type: 'text', text: 'npm answered HTTP 503; try again later.' }]);
  });

  it('rejects invalid names before calling npm', async () => {
    let called = false;
    current = setup(async () => {
      called = true;
      return { status: 404 };
    });
    await current.connect();
    const result = await current.client.callTool({ name: 'npm-name-available', arguments: { name: 'Not A Name' } });
    expect(result.isError).toBe(true);
    expect(called).toBe(false);
  });

  it('advertises a tool a model can use', async () => {
    current = setup(async () => ({ status: 404 }));
    await current.connect();
    const { tools } = await current.client.listTools();
    expect(tools).toHaveLength(1);
    expect(tools[0].description).toMatch(/npm registry/);
    expect(tools[0].annotations).toMatchObject({ readOnlyHint: true });
  });
});
