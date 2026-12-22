import { afterEach, describe, expect, it } from 'vitest';
import { createMcpHandler, ProtocolErrorCode } from '@modelcontextprotocol/server';
import type { Client } from '@modelcontextprotocol/client';
import { connect } from '../harness';
import { buildServer } from './server';

describe('Errors guide', () => {
  let client: Client | undefined;
  let handler: ReturnType<typeof createMcpHandler> | undefined;
  async function start(...args: Parameters<typeof buildServer>) {
    handler = createMcpHandler(() => buildServer(...args));
    client = await connect(handler);
    return client;
  }
  afterEach(async () => {
    await client?.close();
    await handler?.close();
  });

  it('converts normally', async () => {
    const c = await start();
    expect((await c.callTool({ name: 'convert-usd', arguments: { amount: 100, currency: 'eur' } })).content).toEqual([
      { type: 'text', text: '100 USD = 92 EUR' },
    ]);
  });

  it('rejects arguments that fail the schema before the handler runs', async () => {
    const c = await start();
    const bad = await c.callTool({ name: 'convert-usd', arguments: { amount: -5, currency: 'EUR' } });
    expect(bad.isError).toBe(true);
    expect(JSON.stringify(bad.content)).toContain('Input validation error');
  });

  it('returns a recoverable tool error with the supported options', async () => {
    const c = await start();
    const unknown = await c.callTool({ name: 'convert-usd', arguments: { amount: 10, currency: 'CHF' } });
    expect(unknown).toMatchObject({ isError: true, content: [{ type: 'text', text: 'No rate for CHF. Supported: EUR, GBP, JPY.' }] });
  });

  it('turns a thrown error into an isError result with its message', async () => {
    const c = await start(async () => {
      throw new Error('ECONNRESET');
    });
    const down = await c.callTool({ name: 'convert-usd', arguments: { amount: 10, currency: 'EUR' } });
    expect(down).toMatchObject({ isError: true, content: [{ type: 'text', text: 'The rates service is unavailable. Try again in a minute.' }] });
  });

  it('answers bad resource reads with protocol errors', async () => {
    const c = await start();
    expect((await c.readResource({ uri: 'fx://rates/GBP' })).contents[0]).toMatchObject({ text: '0.79' });
    await expect(c.readResource({ uri: 'fx://rates/gbp' })).rejects.toMatchObject({ code: ProtocolErrorCode.InvalidParams });
    // On the 2026-07-28 spec a missing resource is reported as invalid params, with the URI in data.
    await expect(c.readResource({ uri: 'fx://rates/CHF' })).rejects.toMatchObject({ message: 'Resource not found: fx://rates/CHF', data: { uri: 'fx://rates/CHF' } });
  });
});
