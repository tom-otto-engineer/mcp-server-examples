// How an MCP server reports failures (TypeScript SDK v2): tool errors the model reads,
// and protocol errors for requests that are wrong in themselves.
import { McpServer, ProtocolError, ProtocolErrorCode, ResourceNotFoundError, ResourceTemplate } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

const defaultRates: Record<string, number> = { EUR: 0.92, GBP: 0.79, JPY: 151.2 };

export function buildServer(fetchRates: () => Promise<Record<string, number>> = async () => defaultRates): McpServer {
  const server = new McpServer({ name: 'fx', version: '1.0.0' });

  server.registerTool(
    'convert-usd',
    {
      description: 'Convert an amount in US dollars to another currency at today’s reference rate.',
      inputSchema: z.object({
        amount: z.number().positive().describe('Amount in USD, e.g. 49.99'),
        currency: z.string().length(3).describe('ISO currency code, e.g. EUR'),
      }),
    },
    async ({ amount, currency }) => {
      // A thrown error becomes an isError result whose text is the error message.
      const table = await fetchRates().catch(() => {
        throw new Error('The rates service is unavailable. Try again in a minute.');
      });
      const code = currency.toUpperCase();
      const rate = table[code];
      if (!rate) {
        // Returning isError yourself gives you full control of the text: include what would work.
        return { content: [{ type: 'text', text: `No rate for ${code}. Supported: ${Object.keys(table).join(', ')}.` }], isError: true };
      }
      return { content: [{ type: 'text', text: `${amount} USD = ${Math.round(amount * rate * 100) / 100} ${code}` }] };
    },
  );

  // Resources have no isError channel: a bad request is a protocol error the client handles.
  server.registerResource(
    'rate',
    new ResourceTemplate('fx://rates/{code}', { list: undefined }),
    { description: 'Today’s USD reference rate for one currency', mimeType: 'text/plain' },
    async (uri, { code }) => {
      const value = String(code);
      if (!/^[A-Z]{3}$/.test(value)) throw new ProtocolError(ProtocolErrorCode.InvalidParams, `Currency codes are three capital letters, got "${value}"`);
      const rate = (await fetchRates())[value];
      if (!rate) throw new ResourceNotFoundError(uri.href);
      return { contents: [{ uri: uri.href, text: String(rate) }] };
    },
  );

  return server;
}
