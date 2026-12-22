import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { fileURLToPath } from 'node:url';

const serverPath = fileURLToPath(new URL('./server.py', import.meta.url));

describe('Python guide: semver-helper over stdio', () => {
  const client = new Client({ name: 'learn-test', version: '1.0.0' });

  beforeAll(async () => {
    await client.connect(new StdioClientTransport({ command: process.env.PYTHON ?? 'python3', args: [serverPath], stderr: 'pipe' }));
  }, 30_000);
  afterAll(async () => {
    await client.close();
  });

  it('advertises the tool with descriptions from the type hints', async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'bump_version')!;
    expect(tool.description).toMatch(/next semantic version/);
    const props = (tool.inputSchema as { properties: Record<string, { description?: string; enum?: string[] }> }).properties;
    expect(props.version.description).toMatch(/MAJOR\.MINOR\.PATCH/);
    expect(props.change.enum).toEqual(['major', 'minor', 'patch']);
  });

  it('bumps versions', async () => {
    const minor = await client.callTool({ name: 'bump_version', arguments: { version: 'v1.4.2', change: 'minor' } });
    expect(minor.content).toEqual([{ type: 'text', text: 'v1.5.0' }]);
    const major = await client.callTool({ name: 'bump_version', arguments: { version: '1.4.2', change: 'major' } });
    expect(major.structuredContent).toEqual({ result: '2.0.0' });
  });

  it('returns a readable error for a bad version', async () => {
    const bad = await client.callTool({ name: 'bump_version', arguments: { version: 'banana', change: 'patch' } });
    expect(bad.isError).toBe(true);
    expect(JSON.stringify(bad.content)).toContain('is not a version like 1.4.2');
  });

  it('serves the rules resource', async () => {
    const res = await client.readResource({ uri: 'semver://rules' });
    expect(res.contents[0]).toMatchObject({ uri: 'semver://rules', mimeType: 'text/markdown' });
  });
});
