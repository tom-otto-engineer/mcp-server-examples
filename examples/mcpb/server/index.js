// Notes Search: the server inside an MCP Bundle (.mcpb). Claude Desktop starts it with
// the command in manifest.json and passes the folder the user picked as NOTES_DIR.
import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';

const notesDir = process.env.NOTES_DIR;
if (!notesDir) {
  console.error('NOTES_DIR is not set. Install this bundle and pick a notes folder.');
  process.exit(1);
}

async function listNotes() {
  const entries = await readdir(notesDir, { withFileTypes: true });
  return entries.filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name).sort();
}

function createServer() {
  const server = new McpServer({ name: 'notes-search', version: '1.0.0' });

  server.registerTool(
    'search-notes',
    {
      description: 'Find notes whose text contains every search word (case-insensitive). Returns up to 20 file names, each with its first matching line.',
      inputSchema: z.object({ query: z.string().min(1).describe('Words to look for, e.g. "invoice march"') }),
      annotations: { readOnlyHint: true },
    },
    async ({ query }) => {
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const hits = [];
      for (const name of await listNotes()) {
        const text = await readFile(join(notesDir, name), 'utf8');
        if (!words.every((w) => text.toLowerCase().includes(w))) continue;
        const line = text.split('\n').find((l) => l.toLowerCase().includes(words[0])) ?? '';
        hits.push(`${name}: ${line.trim()}`);
        if (hits.length === 20) break;
      }
      return { content: [{ type: 'text', text: hits.length ? hits.join('\n') : `No notes contain "${query}".` }] };
    },
  );

  server.registerTool(
    'read-note',
    {
      description: 'Read one note from the notes folder by its file name, as returned by search-notes.',
      inputSchema: z.object({ name: z.string().describe('File name including .md, e.g. "2026-12-02.md"') }),
      annotations: { readOnlyHint: true },
    },
    async ({ name }) => {
      // basename() keeps the model inside the folder the user chose: "../secrets.md" becomes "secrets.md".
      const file = basename(name);
      if (!(await listNotes()).includes(file)) throw new Error(`No note called ${file}. Use search-notes to find one.`);
      return { content: [{ type: 'text', text: await readFile(join(notesDir, file), 'utf8') }] };
    },
  );

  return server;
}

void serveStdio(createServer);
console.error(`notes-search reading ${notesDir}`);
