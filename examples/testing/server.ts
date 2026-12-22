// The server under test: a tool that checks whether a package name is free on npm.
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

export type Registry = (name: string) => Promise<{ status: number }>;

const npmRegistry: Registry = (name) => fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}`, { method: 'HEAD' });

export function createServer(registry: Registry = npmRegistry): McpServer {
  const server = new McpServer({ name: 'name-check', version: '1.0.0' });
  server.registerTool(
    'npm-name-available',
    {
      description: 'Check whether a package name is still free on the npm registry.',
      inputSchema: z.object({ name: z.string().regex(/^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/).describe('npm package name, e.g. mcp-weather') }),
      outputSchema: z.object({ name: z.string(), available: z.boolean() }),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ name }) => {
      const res = await registry(name);
      if (res.status !== 200 && res.status !== 404) {
        return { content: [{ type: 'text', text: `npm answered HTTP ${res.status}; try again later.` }], isError: true };
      }
      const available = res.status === 404;
      return { content: [{ type: 'text', text: `${name} is ${available ? 'available' : 'taken'}` }], structuredContent: { name, available } };
    },
  );
  return server;
}
