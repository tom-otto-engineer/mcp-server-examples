import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import worker from './index';

describe('Cloudflare Workers guide: status-check worker', () => {
  const realFetch = globalThis.fetch;
  const client = new Client({ name: 'learn-test', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });

  beforeAll(async () => {
    // Stand-in for the public status page, so the test runs offline.
    globalThis.fetch = (async (input: RequestInfo | URL) =>
      String(input).includes('githubstatus.com')
        ? Response.json({ status: { description: 'All Systems Operational', indicator: 'none' } })
        : new Response('down', { status: 503 })) as typeof fetch;
    await client.connect(
      new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
        fetch: (input, init) => {
          // workerd always sets Host; a bare Request in Node does not.
          const req = new Request(input, init);
          req.headers.set('host', 'localhost');
          return worker.fetch(req);
        },
      }),
    );
  });
  afterAll(async () => {
    await client.close();
    globalThis.fetch = realFetch;
  });

  it('calls the tool through the Worker fetch handler', async () => {
    const ok = await client.callTool({ name: 'service-status', arguments: { service: 'github' } });
    expect(ok.content).toEqual([{ type: 'text', text: 'github: All Systems Operational (none)' }]);
    const down = await client.callTool({ name: 'service-status', arguments: { service: 'openai' } });
    expect(down.isError).toBe(true);
  });

  it('rejects unknown hosts and other paths', async () => {
    const evil = await worker.fetch(new Request('https://evil.example/mcp', { method: 'POST', body: '{}', headers: { host: 'evil.example' } }));
    expect(evil.status).toBe(403);
    expect((await worker.fetch(new Request('http://localhost/'))).status).toBe(404);
  });

  it('bundles for the Workers runtime with wrangler', () => {
    const config = fileURLToPath(new URL('../wrangler.jsonc', import.meta.url));
    const out = mkdtempSync(join(tmpdir(), 'mcp-worker-'));
    const log = execFileSync('npx', ['wrangler', 'deploy', '--dry-run', '--outdir', out, '-c', config], {
      encoding: 'utf8',
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    expect(log).toContain('--dry-run: exiting now');
  }, 120_000);
});
