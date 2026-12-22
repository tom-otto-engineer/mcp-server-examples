// Test helper shared by the guide examples: a real Client talking to a real
// createMcpHandler in-process, the way the TypeScript SDK's own testing guide does it.
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

type FetchHandler = { fetch: (request: Request) => Promise<Response> | Response };

export async function connect(handler: FetchHandler, url = 'http://test.local/mcp'): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    fetch: (input, init) => Promise.resolve(handler.fetch(new Request(input, init))),
  });
  const client = new Client({ name: 'learn-test', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });
  await client.connect(transport);
  return client;
}
