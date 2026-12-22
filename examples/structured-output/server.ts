// Structured tool output: an outputSchema plus structuredContent, so clients and
// agents get typed data instead of parsing prose.
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

const downloads: Record<string, number[]> = {
  'mcp-weather': [120, 180, 260, 240, 310, 400, 455],
  'mcp-notes': [40, 38, 41, 37, 39, 36, 35],
};

const Trend = z.object({
  package: z.string(),
  days: z.number().int(),
  total: z.number().int(),
  dailyAverage: z.number(),
  changePercent: z.number().describe('Last day versus first day, in percent'),
  direction: z.enum(['up', 'flat', 'down']),
});

export function buildServer(): McpServer {
  const server = new McpServer({ name: 'download-stats', version: '1.0.0' });
  server.registerTool(
    'download-trend',
    {
      description: 'Summarise the last 7 days of npm downloads for one of our packages: total, daily average and trend direction.',
      inputSchema: z.object({ package: z.string().describe('npm package name, e.g. mcp-weather') }),
      outputSchema: Trend,
      annotations: { readOnlyHint: true },
    },
    async ({ package: name }) => {
      const series = downloads[name];
      if (!series) return { content: [{ type: 'text', text: `No download data for ${name}.` }], isError: true };
      const total = series.reduce((a, b) => a + b, 0);
      const changePercent = Math.round(((series[series.length - 1] - series[0]) / series[0]) * 1000) / 10;
      const direction = changePercent > 5 ? 'up' : changePercent < -5 ? 'down' : 'flat';
      const trend = { package: name, days: series.length, total, dailyAverage: Math.round((total / series.length) * 10) / 10, changePercent, direction } satisfies z.infer<typeof Trend>;
      return {
        content: [{ type: 'text', text: `${name}: ${total} downloads in ${series.length} days, trending ${direction} (${changePercent}%).` }],
        structuredContent: trend,
      };
    },
  );
  return server;
}
