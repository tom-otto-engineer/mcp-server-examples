#!/usr/bin/env node
// mcp-slugify: an MCP server published to npm so anyone can run it with `npx -y mcp-slugify`.
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';

export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function createServer(): McpServer {
  const server = new McpServer({ name: 'mcp-slugify', version: '1.0.0' });
  server.registerTool(
    'slugify',
    {
      description: 'Turn a title into a lowercase URL slug: accents removed, words joined with hyphens, at most 80 characters.',
      inputSchema: z.object({ text: z.string().min(1).describe('Title to convert, e.g. "Café opening hours"') }),
      annotations: { readOnlyHint: true },
    },
    async ({ text }) => ({ content: [{ type: 'text', text: slugify(text) }] }),
  );
  return server;
}

void serveStdio(createServer);
console.error('mcp-slugify running on stdio'); // stderr: stdout belongs to the protocol
