import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMcpHandler } from '@modelcontextprotocol/server';
import type { Client } from '@modelcontextprotocol/client';
import { connect } from '../harness';
import { buildServer } from './server';

describe('Resources and prompts guide', () => {
  const handler = createMcpHandler(buildServer);
  let client: Client;
  beforeAll(async () => {
    client = await connect(handler);
  });
  afterAll(async () => {
    await client.close();
    await handler.close();
  });

  it('lists the fixed resource and every page of the template', async () => {
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri).sort()).toEqual(['acme://changelog', 'acme://docs/getting-started', 'acme://docs/rate-limits']);
    const { resourceTemplates } = await client.listResourceTemplates();
    expect(resourceTemplates[0].uriTemplate).toBe('acme://docs/{slug}');
  });

  it('reads resources', async () => {
    const page = await client.readResource({ uri: 'acme://docs/rate-limits' });
    expect(page.contents[0]).toMatchObject({ mimeType: 'text/markdown' });
    expect((page.contents[0] as { text: string }).text).toContain('60 requests a minute');
  });

  it('fills the prompt with the arguments and an embedded doc', async () => {
    const { prompts } = await client.listPrompts();
    expect(prompts[0]).toMatchObject({ name: 'explain-error', arguments: [{ name: 'status', required: true }, { name: 'body', required: true }] });
    const { messages } = await client.getPrompt({ name: 'explain-error', arguments: { status: '429', body: '{"error":"rate_limited"}' } });
    expect(messages).toHaveLength(2);
    expect(messages[0].content).toMatchObject({ type: 'resource', resource: { uri: 'acme://docs/rate-limits' } });
    expect(messages[1].content).toMatchObject({ type: 'text', text: expect.stringContaining('answered 429') });
  });
});
