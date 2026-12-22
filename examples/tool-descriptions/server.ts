// Two versions of the same issue-tracker tools: the first draft most servers ship,
// and the rewrite a model can actually choose between.
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

const issues = [
  { id: 101, title: 'Export fails on large projects', state: 'open', labels: ['bug'] },
  { id: 102, title: 'Add CSV export', state: 'open', labels: ['feature'] },
  { id: 103, title: 'Typo on settings page', state: 'closed', labels: ['bug'] },
];

export function draftServer(): McpServer {
  const server = new McpServer({ name: 'tracker-draft', version: '0.1.0' });
  server.registerTool('search', { description: 'Search tool', inputSchema: z.object({ q: z.string() }) }, async ({ q }) => ({
    content: [{ type: 'text', text: JSON.stringify(issues.filter((i) => i.title.includes(q))) }],
  }));
  server.registerTool('get', { description: 'Gets data', inputSchema: z.object({ id: z.number() }) }, async ({ id }) => ({
    content: [{ type: 'text', text: JSON.stringify(issues.find((i) => i.id === id) ?? null) }],
  }));
  return server;
}

export function rewrittenServer(): McpServer {
  const server = new McpServer({ name: 'tracker', version: '1.0.0' });
  server.registerTool(
    'search_issues',
    {
      title: 'Search issues',
      description:
        'Search issues by words in the title, optionally filtered by state and label. Returns up to 20 issues as id, title and state. Use get_issue for the full record.',
      inputSchema: z.object({
        query: z.string().min(1).describe('Words to match in issue titles, e.g. "export"'),
        state: z.enum(['open', 'closed', 'all']).default('open').describe('Which issues to include; defaults to open'),
        label: z.string().optional().describe('Only issues with this label, e.g. "bug"'),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ query, state, label }) => {
      const hits = issues
        .filter((i) => i.title.toLowerCase().includes(query.toLowerCase()))
        .filter((i) => state === 'all' || i.state === state)
        .filter((i) => !label || i.labels.includes(label))
        .slice(0, 20)
        .map(({ id, title, state: s }) => `#${id} ${title} (${s})`);
      return { content: [{ type: 'text', text: hits.length ? hits.join('\n') : 'No matching issues.' }] };
    },
  );
  server.registerTool(
    'get_issue',
    {
      title: 'Get one issue',
      description: 'Fetch one issue by its number, with title, state and labels. Use search_issues first if you only know words from the title.',
      inputSchema: z.object({ id: z.number().int().positive().describe('Issue number without the #, e.g. 101') }),
      annotations: { readOnlyHint: true },
    },
    async ({ id }) => {
      const issue = issues.find((i) => i.id === id);
      if (!issue) return { content: [{ type: 'text', text: `No issue #${id}. Search with search_issues to find the number.` }], isError: true };
      return { content: [{ type: 'text', text: JSON.stringify(issue) }] };
    },
  );
  return server;
}
