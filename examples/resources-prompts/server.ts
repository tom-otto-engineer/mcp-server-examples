// Resources and prompts next to tools (TypeScript SDK v2). Tools are actions the model takes;
// resources are documents the user or client chooses to attach; prompts are templates the user picks.
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

const docs: Record<string, { title: string; body: string }> = {
  'getting-started': { title: 'Getting started', body: '# Getting started\n\nInstall the CLI, then run `acme init`.' },
  'rate-limits': { title: 'Rate limits', body: '# Rate limits\n\n60 requests a minute per API key. Retry after the Retry-After header.' },
};

export function buildServer(): McpServer {
  const server = new McpServer({ name: 'acme-docs', version: '1.0.0' });

  // A fixed resource: one URI, read on demand.
  server.registerResource(
    'changelog',
    'acme://changelog',
    { title: 'Changelog', description: 'Latest product changes, newest first', mimeType: 'text/markdown' },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: '## 2.1.0\n- Added CSV export\n## 2.0.0\n- New API keys' }] }),
  );

  // A template: a family of URIs. The list callback lets clients show every page.
  server.registerResource(
    'doc-page',
    new ResourceTemplate('acme://docs/{slug}', {
      list: async () => ({
        resources: Object.entries(docs).map(([slug, d]) => ({ uri: `acme://docs/${slug}`, name: slug, title: d.title, mimeType: 'text/markdown' })),
      }),
    }),
    { title: 'Documentation page', description: 'One page of the Acme docs', mimeType: 'text/markdown' },
    async (uri, { slug }) => {
      const page = docs[String(slug)];
      return { contents: [{ uri: uri.href, mimeType: 'text/markdown', text: page ? page.body : `No page called ${slug}.` }] };
    },
  );

  // A prompt: a ready-made request the user picks from the client's menu.
  server.registerPrompt(
    'explain-error',
    {
      title: 'Explain an API error',
      description: 'Explain an Acme API error and how to fix it, using the rate-limit docs',
      argsSchema: z.object({ status: z.string().describe('HTTP status code, e.g. 429'), body: z.string().describe('The error response body') }),
    },
    ({ status, body }) => ({
      messages: [
        {
          role: 'user' as const,
          content: { type: 'resource' as const, resource: { uri: 'acme://docs/rate-limits', mimeType: 'text/markdown', text: docs['rate-limits'].body } },
        },
        { role: 'user' as const, content: { type: 'text' as const, text: `The Acme API answered ${status} with:\n\n${body}\n\nWhat happened and how do I fix it?` } },
      ],
    }),
  );

  return server;
}
