import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMcpHandler } from '@modelcontextprotocol/server';
import type { Client } from '@modelcontextprotocol/client';
import { connect } from '../harness';
import { buildServer } from './server';

describe('Structured output guide', () => {
  const handler = createMcpHandler(buildServer);
  let client: Client;
  beforeAll(async () => {
    client = await connect(handler);
  });
  afterAll(async () => {
    await client.close();
    await handler.close();
  });

  it('advertises the output schema in tools/list', async () => {
    const { tools } = await client.listTools();
    const schema = tools[0].outputSchema as { properties: Record<string, unknown>; required: string[] };
    expect(Object.keys(schema.properties)).toEqual(['package', 'days', 'total', 'dailyAverage', 'changePercent', 'direction']);
    expect(schema.required).toContain('direction');
  });

  it('returns typed data and a readable summary together', async () => {
    const result = await client.callTool({ name: 'download-trend', arguments: { package: 'mcp-weather' } });
    expect(result.structuredContent).toEqual({ package: 'mcp-weather', days: 7, total: 1965, dailyAverage: 280.7, changePercent: 279.2, direction: 'up' });
    expect(result.content).toEqual([{ type: 'text', text: 'mcp-weather: 1965 downloads in 7 days, trending up (279.2%).' }]);
    const flat = await client.callTool({ name: 'download-trend', arguments: { package: 'mcp-notes' } });
    expect((flat.structuredContent as { direction: string }).direction).toBe('down');
  });

  it('errors without structured content when there is no data', async () => {
    const missing = await client.callTool({ name: 'download-trend', arguments: { package: 'left-pad' } });
    expect(missing.isError).toBe(true);
    expect(missing.structuredContent).toBeUndefined();
  });
});
