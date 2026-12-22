# MCP server examples

Small, working Model Context Protocol servers, each with a test that starts the server and talks to it with a real MCP client. Every example is the code behind one of the [Launch MCP maker guides](https://launchmcp.co/learn), so the guide and this repo never drift apart.

Built on the TypeScript SDK v2 (`@modelcontextprotocol/server`, `@modelcontextprotocol/client`) with zod 4, plus one Python server on the official `mcp` package.

## Run them

```bash
npm install
pip install "mcp==2.3.0"   # only for examples/python-server
npm test                   # 42 tests across 11 examples
```

Node 20 or newer. The Cloudflare example runs `wrangler deploy --dry-run`, so it needs no Cloudflare account.

## The examples

| Folder | What it shows | Guide |
|---|---|---|
| [`examples/python-server`](examples/python-server) | A stdio server in Python with typed tools | [Build an MCP server in Python](https://launchmcp.co/learn/build-an-mcp-server-in-python) |
| [`examples/remote-http`](examples/remote-http) | A remote server over Streamable HTTP on Node.js | [Build a remote MCP server](https://launchmcp.co/learn/build-a-remote-mcp-server) |
| [`examples/oauth`](examples/oauth) | A remote server that requires an OAuth access token (resource server only) | [Add OAuth to a remote MCP server](https://launchmcp.co/learn/add-oauth-to-a-remote-mcp-server) |
| [`examples/cloudflare-worker`](examples/cloudflare-worker) | The whole server as one Cloudflare Worker file | [Deploy an MCP server on Cloudflare Workers](https://launchmcp.co/learn/deploy-an-mcp-server-on-cloudflare-workers) |
| [`examples/tool-descriptions`](examples/tool-descriptions) | First-draft tool descriptions next to a rewrite, checked by a linter | [Write MCP tool descriptions](https://launchmcp.co/learn/write-mcp-tool-descriptions) |
| [`examples/structured-output`](examples/structured-output) | `outputSchema` plus `structuredContent` | [MCP structured tool output](https://launchmcp.co/learn/mcp-structured-tool-output) |
| [`examples/errors`](examples/errors) | Tool errors the model can recover from vs protocol errors | [Handle errors in an MCP server](https://launchmcp.co/learn/handle-errors-in-an-mcp-server) |
| [`examples/resources-prompts`](examples/resources-prompts) | Resources and prompts next to tools | [MCP resources and prompts](https://launchmcp.co/learn/mcp-resources-and-prompts) |
| [`examples/testing`](examples/testing) | Testing a server in-process with Vitest | [Test an MCP server with Vitest](https://launchmcp.co/learn/test-an-mcp-server-with-vitest) |
| [`examples/npm-package`](examples/npm-package) | A server packaged for `npx -y` and the MCP Registry | [Publish an MCP server to npm](https://launchmcp.co/learn/publish-an-mcp-server-to-npm) |
| [`examples/mcpb`](examples/mcpb) | A Claude Desktop extension (MCP Bundle) with user config | [Ship a Claude Desktop extension](https://launchmcp.co/learn/ship-a-claude-desktop-extension-mcpb) |

`examples/harness.ts` is the shared test helper: an in-process client connected to a server's fetch handler.

## Shipping your own

Once your server works, these free checks help before you launch: the [MCP server validator](https://launchmcp.co/mcp-server-validator), the [server.json generator](https://launchmcp.co/mcp-server-json-generator) for the official registry, and the [tool description linter](https://launchmcp.co/mcp-tool-description-linter). When it's ready, [launch it on Launch MCP](https://launchmcp.co/submit).

## License

MIT
