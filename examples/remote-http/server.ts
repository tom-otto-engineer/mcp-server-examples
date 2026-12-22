// A remote MCP server over Streamable HTTP on Node.js (TypeScript SDK v2).
import { createServer, type Server } from 'node:http';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { localhostHostValidation, localhostOriginValidation, toNodeHandler } from '@modelcontextprotocol/node';
import * as z from 'zod/v4';

// State lives at module scope (or in a database), never on the McpServer:
// the handler builds a fresh McpServer for every request.
const changelog: { version: string; note: string }[] = [];

export function buildServer(): McpServer {
  const server = new McpServer({ name: 'changelog', version: '1.0.0' });

  server.registerTool(
    'add-entry',
    {
      description: 'Add a line to the changelog under a version. Returns the number of entries for that version.',
      inputSchema: z.object({
        version: z.string().describe('Release version, e.g. 1.4.0'),
        note: z.string().min(3).describe('What changed, in one sentence'),
      }),
    },
    async ({ version, note }) => {
      changelog.push({ version, note });
      const count = changelog.filter((e) => e.version === version).length;
      return { content: [{ type: 'text', text: `${count} entr${count === 1 ? 'y' : 'ies'} for ${version}` }] };
    },
  );

  server.registerTool(
    'list-entries',
    {
      description: 'List changelog entries for one version, oldest first.',
      inputSchema: z.object({ version: z.string().describe('Release version, e.g. 1.4.0') }),
      annotations: { readOnlyHint: true },
    },
    async ({ version }) => {
      const lines = changelog.filter((e) => e.version === version).map((e) => `- ${e.note}`);
      return { content: [{ type: 'text', text: lines.length ? lines.join('\n') : `Nothing logged for ${version}.` }] };
    },
  );

  return server;
}

export const handler = createMcpHandler(buildServer);

export function listen(port = 3000): Server {
  const node = toNodeHandler(handler);
  const validateHost = localhostHostValidation();
  const validateOrigin = localhostOriginValidation();
  return createServer((req, res) => {
    // Reject other Host and Origin headers before MCP sees the request (DNS rebinding protection).
    if (!validateHost(req, res) || !validateOrigin(req, res)) return;
    void node(req, res);
  }).listen(port, '127.0.0.1');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  listen(Number(process.env.PORT ?? 3000));
  console.error('changelog MCP server on http://127.0.0.1:3000/mcp');
}
