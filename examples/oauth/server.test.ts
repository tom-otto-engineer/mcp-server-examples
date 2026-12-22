import { afterEach, describe, expect, it } from 'vitest';
import { OAuthError, OAuthErrorCode, type AuthInfo } from '@modelcontextprotocol/server';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createApp, introspectionVerifier, mcpServerUrl } from './server';

const hour = () => Math.floor(Date.now() / 1000) + 3600;
const tokens: Record<string, AuthInfo> = {
  good: { token: 'good', clientId: 'alice', scopes: ['mcp', 'notes:read'], expiresAt: hour(), resource: mcpServerUrl },
  noscope: { token: 'noscope', clientId: 'bob', scopes: ['profile'], expiresAt: hour(), resource: mcpServerUrl },
  otherAudience: { token: 'otherAudience', clientId: 'eve', scopes: ['mcp'], expiresAt: hour(), resource: new URL('https://other.example.com/mcp') },
};
const app = createApp(async (token) => {
  const info = tokens[token];
  if (!info) throw new OAuthError(OAuthErrorCode.InvalidToken, 'unknown token');
  return info;
});

function post(token?: string) {
  return app.fetch(
    new Request(mcpServerUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    }),
  );
}

describe('OAuth guide: bearer-protected server', () => {
  let client: Client | undefined;
  afterEach(async () => {
    await client?.close();
    client = undefined;
  });

  it('answers 401 with a WWW-Authenticate challenge pointing at the metadata', async () => {
    const res = await post();
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain('resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource/mcp"');
  });

  it('serves protected resource metadata naming the authorization server', async () => {
    const res = await app.fetch(new Request('https://mcp.example.com/.well-known/oauth-protected-resource/mcp'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { resource: string; authorization_servers: string[] };
    expect(body.resource).toBe('https://mcp.example.com/mcp');
    expect(body.authorization_servers).toEqual(['https://auth.example.com']);
  });

  it('rejects missing scopes with 403 and tokens for another audience with 401', async () => {
    expect((await post('noscope')).status).toBe(403);
    expect((await post('otherAudience')).status).toBe(401);
    expect((await post('nonsense')).status).toBe(401);
  });

  it('passes the verified caller to tools', async () => {
    client = new Client({ name: 'learn-test', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });
    await client.connect(
      new StreamableHTTPClientTransport(mcpServerUrl, {
        fetch: (input, init) => {
          const req = new Request(input, init);
          req.headers.set('authorization', 'Bearer good');
          return app.fetch(req);
        },
      }),
    );
    const result = await client.callTool({ name: 'whoami', arguments: {} });
    expect(result.content).toEqual([{ type: 'text', text: 'alice [mcp notes:read]' }]);
  });

  it('maps an introspection response to AuthInfo', async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      Response.json({ active: true, sub: 'alice', scope: 'mcp notes:read', exp: 2_000_000_000, aud: ['https://mcp.example.com/mcp', 'other'] })) as typeof fetch;
    try {
      const info = await introspectionVerifier('https://auth.example.com/introspect', 'id', 'secret')('t');
      expect(info).toMatchObject({ clientId: 'alice', scopes: ['mcp', 'notes:read'], expiresAt: 2_000_000_000 });
      expect(info.resource?.href).toBe('https://mcp.example.com/mcp');
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
