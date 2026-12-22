import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getMcpConfigForManifest, hasRequiredConfigMissing, MANIFEST_SCHEMAS } from '@anthropic-ai/mcpb';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const source = fileURLToPath(new URL('.', import.meta.url));
const root = fileURLToPath(new URL('../../', import.meta.url));
const manifest = JSON.parse(readFileSync(join(source, 'manifest.json'), 'utf8'));

// Lay the bundle out the way `mcpb pack` would see it: manifest, server and its own node_modules.
const bundle = mkdtempSync(join(tmpdir(), 'notes-search-'));
for (const f of ['manifest.json', 'package.json', 'server']) cpSync(join(source, f), join(bundle, f), { recursive: true });
mkdirSync(join(bundle, 'node_modules'));
symlinkSync(join(root, 'node_modules/zod'), join(bundle, 'node_modules/zod'));
symlinkSync(join(root, 'node_modules/@modelcontextprotocol'), join(bundle, 'node_modules/@modelcontextprotocol'));

// The folder the user picks when they install the bundle.
const notes = mkdtempSync(join(tmpdir(), 'notes-'));
writeFileSync(join(notes, 'groceries.md'), '# Groceries\nOat milk, coffee beans\n');
writeFileSync(join(notes, 'invoices.md'), '# Invoices\nMarch invoice sent to Acme on the 4th\n');
writeFileSync(join(notes, 'ignore.txt'), 'march invoice, but not Markdown');

describe('MCP Bundle guide: notes-search', () => {
  const client = new Client({ name: 'learn-test', version: '1.0.0' });

  beforeAll(async () => {
    // What Claude Desktop does on launch: fill ${__dirname} and ${user_config.*}, then spawn.
    const config = await getMcpConfigForManifest({
      manifest,
      extensionPath: bundle,
      systemDirs: {},
      userConfig: { notes_dir: notes },
      pathSeparator: sep,
    });
    if (!config) throw new Error('manifest did not resolve');
    await client.connect(
      new StdioClientTransport({ command: process.execPath, args: config.args ?? [], env: { ...config.env, PATH: process.env.PATH ?? '' }, stderr: 'pipe' }),
    );
  }, 60_000);
  afterAll(async () => {
    await client.close();
  });

  it('is a valid 0.3 manifest', () => {
    const result = MANIFEST_SCHEMAS['0.3'].safeParse(manifest);
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
  });

  it('asks for the notes folder before it can run', () => {
    expect(hasRequiredConfigMissing({ manifest, userConfig: {} })).toBe(true);
    expect(hasRequiredConfigMissing({ manifest, userConfig: { notes_dir: notes } })).toBe(false);
  });

  it('lists the same tools the manifest declares', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(manifest.tools.map((t: { name: string }) => t.name).sort());
  });

  it('searches only the Markdown notes in the chosen folder', async () => {
    const result = await client.callTool({ name: 'search-notes', arguments: { query: 'March invoice' } });
    expect(result.content).toEqual([{ type: 'text', text: 'invoices.md: March invoice sent to Acme on the 4th' }]);
  });

  it('reads a note and refuses paths outside the folder', async () => {
    const ok = await client.callTool({ name: 'read-note', arguments: { name: 'groceries.md' } });
    expect(JSON.stringify(ok.content)).toContain('Oat milk');
    const escape = await client.callTool({ name: 'read-note', arguments: { name: '../../etc/passwd' } });
    expect(escape.isError).toBe(true);
  });
});
