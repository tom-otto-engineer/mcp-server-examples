import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, statSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const source = fileURLToPath(new URL('.', import.meta.url));
const root = fileURLToPath(new URL('../../', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Build the package the way a maker would, in its own folder with its own node_modules
// (linked from this repo's install, with zod 4 as `zod`), so nothing leaks in from elsewhere.
const dir = mkdtempSync(join(tmpdir(), 'mcp-slugify-'));
for (const f of ['package.json', 'tsconfig.json', 'src']) cpSync(join(source, f), join(dir, f), { recursive: true });
mkdirSync(join(dir, 'node_modules'));
symlinkSync(join(root, 'node_modules/zod'), join(dir, 'node_modules/zod'));
for (const m of ['@modelcontextprotocol', '@types', 'typescript']) symlinkSync(join(root, 'node_modules', m), join(dir, 'node_modules', m));

describe('npm publishing guide: mcp-slugify', () => {
  const client = new Client({ name: 'learn-test', version: '1.0.0' });

  beforeAll(async () => {
    // The same build `npm publish` runs through prepublishOnly.
    execFileSync(process.execPath, [join(dir, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'], { cwd: dir, stdio: 'pipe' });
    await client.connect(new StdioClientTransport({ command: 'node', args: [pkg.bin['mcp-slugify']], cwd: dir, stderr: 'pipe' }));
  }, 120_000);
  afterAll(async () => {
    await client.close();
  });

  it('has the package.json fields npx and the MCP Registry need', () => {
    expect(pkg.type).toBe('module');
    expect(pkg.bin['mcp-slugify']).toBe('dist/index.js');
    expect(pkg.files).toEqual(['dist']);
    expect(pkg.scripts.prepublishOnly).toContain('build');
    expect(pkg.mcpName).toMatch(/^io\.github\.[^/]+\/mcp-slugify$/);
    expect(pkg.dependencies['@modelcontextprotocol/server']).toBeTruthy();
  });

  it('builds an executable entry point with a node shebang', () => {
    const built = readFileSync(`${dir}/dist/index.js`, 'utf8');
    expect(built.startsWith('#!/usr/bin/env node')).toBe(true);
    expect(statSync(`${dir}/dist/index.js`).size).toBeGreaterThan(100);
  });

  it('packs only the build output', () => {
    const [packed] = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: dir, encoding: 'utf8' }));
    const files = packed.files.map((f: { path: string }) => f.path).sort();
    expect(files).toEqual(['dist/index.js', 'package.json']);
  });

  it('runs over stdio like `npx -y mcp-slugify` would', async () => {
    const result = await client.callTool({ name: 'slugify', arguments: { text: 'Café opening hours: 2026 edition!' } });
    expect(result.content).toEqual([{ type: 'text', text: 'cafe-opening-hours-2026-edition' }]);
  });
});
