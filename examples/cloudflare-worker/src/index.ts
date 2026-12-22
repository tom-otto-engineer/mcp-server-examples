// An MCP server on Cloudflare Workers (TypeScript SDK v2). The handler is already the
// { fetch } object a Worker exports, so the whole server is this one file.
import { createMcpHandler, hostHeaderValidationResponse, McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

const STATUS_PAGES: Record<string, string> = {
  github: 'https://www.githubstatus.com/api/v2/status.json',
  cloudflare: 'https://www.cloudflarestatus.com/api/v2/status.json',
  openai: 'https://status.openai.com/api/v2/status.json',
};

export function buildServer(fetchImpl: typeof fetch = fetch): McpServer {
  const server = new McpServer({ name: 'status-check', version: '1.0.0' });
  server.registerTool(
    'service-status',
    {
      description: 'Check whether a developer service is having an incident right now. Returns the status page summary, e.g. "All Systems Operational".',
      inputSchema: z.object({ service: z.enum(['github', 'cloudflare', 'openai']).describe('Which service to check') }),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ service }) => {
      const res = await fetchImpl(STATUS_PAGES[service], { headers: { accept: 'application/json' } });
      if (!res.ok) return { content: [{ type: 'text', text: `${service} status page answered HTTP ${res.status}` }], isError: true };
      const body = (await res.json()) as { status?: { description?: string; indicator?: string } };
      return { content: [{ type: 'text', text: `${service}: ${body.status?.description ?? 'unknown'} (${body.status?.indicator ?? 'n/a'})` }] };
    },
  );
  return server;
}

const handler = createMcpHandler(() => buildServer());

// Only answer for your own host names: this blocks DNS-rebinding requests
// that point another domain at your Worker.
const ALLOWED_HOSTS = ['status-check.example.workers.dev', 'localhost', '127.0.0.1'];

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/mcp') return new Response('Not found', { status: 404 });
    return hostHeaderValidationResponse(request, ALLOWED_HOSTS) ?? handler.fetch(request);
  },
};
