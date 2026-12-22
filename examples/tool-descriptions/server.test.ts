import { describe, expect, it } from 'vitest';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { lintTools } from './lint';
import { connect } from '../harness';
import { draftServer, rewrittenServer } from './server';

async function listed(factory: typeof draftServer) {
  const handler = createMcpHandler(factory);
  const client = await connect(handler);
  const { tools } = await client.listTools();
  await client.close();
  await handler.close();
  return tools;
}

describe('Tool descriptions guide', () => {
  it('the draft fails the linter', async () => {
    const result = lintTools(await listed(draftServer));
    expect(result.warnings + result.errors).toBeGreaterThan(0);
    expect(result.findings.map((f) => f.rule)).toEqual(expect.arrayContaining(['description-short', 'param-undocumented']));
  });

  it('the rewrite passes with no errors or warnings, and the descriptions reach the schema', async () => {
    const tools = await listed(rewrittenServer);
    const result = lintTools(tools);
    expect(result.errors).toBe(0);
    expect(result.warnings).toBe(0);
    const search = tools.find((t) => t.name === 'search_issues')!;
    const props = (search.inputSchema as { properties: Record<string, { description?: string; default?: unknown }> }).properties;
    expect(props.query.description).toContain('Words to match');
    expect(props.state.default).toBe('open');
    expect(search.annotations?.readOnlyHint).toBe(true);
  });

  it('the rewrite tells the model how to recover', async () => {
    const handler = createMcpHandler(rewrittenServer);
    const client = await connect(handler);
    const miss = await client.callTool({ name: 'get_issue', arguments: { id: 999 } });
    expect(miss.isError).toBe(true);
    expect(JSON.stringify(miss.content)).toContain('search_issues');
    const hits = await client.callTool({ name: 'search_issues', arguments: { query: 'export' } });
    expect(hits.content).toEqual([{ type: 'text', text: '#101 Export fails on large projects (open)\n#102 Add CSV export (open)' }]);
    await client.close();
    await handler.close();
  });
});
