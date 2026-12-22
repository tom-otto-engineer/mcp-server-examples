import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { listen } from './server';

describe('Remote HTTP guide: changelog server on a real port', () => {
  const server = listen(0);
  let port = 0;
  const client = new Client({ name: 'learn-test', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });

  beforeAll(async () => {
    await new Promise<void>((resolve) => (server.listening ? resolve() : server.once('listening', () => resolve())));
    port = (server.address() as AddressInfo).port;
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
  });
  afterAll(async () => {
    await client.close();
    await new Promise((resolve) => server.close(resolve));
  });

  it('lists and calls tools over HTTP', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['add-entry', 'list-entries']);
    await client.callTool({ name: 'add-entry', arguments: { version: '1.4.0', note: 'Added the export tool' } });
    const added = await client.callTool({ name: 'add-entry', arguments: { version: '1.4.0', note: 'Fixed pagination' } });
    expect(added.content).toEqual([{ type: 'text', text: '2 entries for 1.4.0' }]);
    const listed = await client.callTool({ name: 'list-entries', arguments: { version: '1.4.0' } });
    expect(listed.content).toEqual([{ type: 'text', text: '- Added the export tool\n- Fixed pagination' }]);
  });

  it('rejects a foreign Host header with 403', async () => {
    const status = await new Promise<number>((resolve, reject) => {
      const req = request(
        { host: '127.0.0.1', port, path: '/mcp', method: 'POST', headers: { host: 'evil.example', 'content-type': 'application/json' } },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        },
      );
      req.on('error', reject);
      req.end('{}');
    });
    expect(status).toBe(403);
  });
});
