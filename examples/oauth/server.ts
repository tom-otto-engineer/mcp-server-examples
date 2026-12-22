// A remote MCP server that requires an OAuth access token (TypeScript SDK v2, web-standard fetch).
// The MCP server is only the resource server: an identity provider (Auth0, WorkOS, Keycloak,
// Cognito…) issues the tokens, and this code verifies them.
import {
  createMcpHandler,
  getOAuthProtectedResourceMetadataUrl,
  McpServer,
  oauthMetadataResponse,
  OAuthError,
  OAuthErrorCode,
  requireBearerAuth,
  type AuthInfo,
  type OAuthMetadata,
} from '@modelcontextprotocol/server';

export const mcpServerUrl = new URL('https://mcp.example.com/mcp');

// Your authorization server's RFC 8414 metadata (copy it from its /.well-known URL).
export const oauthMetadata: OAuthMetadata = {
  issuer: 'https://auth.example.com',
  authorization_endpoint: 'https://auth.example.com/authorize',
  token_endpoint: 'https://auth.example.com/oauth/token',
  response_types_supported: ['code'],
  code_challenge_methods_supported: ['S256'],
};

export type VerifyToken = (token: string) => Promise<AuthInfo>;

function buildServer(): McpServer {
  const server = new McpServer({ name: 'private-notes', version: '1.0.0' });
  server.registerTool('whoami', { description: 'Report which account and scopes the current token carries.' }, async (ctx) => {
    const caller = ctx.http?.authInfo;
    return { content: [{ type: 'text', text: `${caller?.clientId ?? 'unknown'} [${caller?.scopes.join(' ') ?? ''}]` }] };
  });
  return server;
}

export function createApp(verifyAccessToken: VerifyToken) {
  const gate = requireBearerAuth({
    verifier: { verifyAccessToken },
    requiredScopes: ['mcp'],
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpServerUrl),
    expectedResource: mcpServerUrl,
  });
  const handler = createMcpHandler(buildServer);

  return {
    async fetch(request: Request): Promise<Response> {
      // 1. Serve the discovery documents a client reads after a 401.
      const metadata = oauthMetadataResponse(request, { oauthMetadata, resourceServerUrl: mcpServerUrl });
      if (metadata) return metadata;
      // 2. Every MCP request needs a valid bearer token.
      const auth = await gate(request);
      if (auth instanceof Response) return auth;
      // 3. Hand the verified caller to the server; tools read it as ctx.http.authInfo.
      return handler.fetch(request, { authInfo: auth });
    },
  };
}

// Example verifier for an introspection endpoint (RFC 7662). Swap in JWT verification if your
// provider issues JWTs. Always set expiresAt and resource, or the gate rejects the token.
export function introspectionVerifier(introspectionUrl: string, clientId: string, clientSecret: string): VerifyToken {
  return async (token) => {
    const res = await fetch(introspectionUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}` },
      body: new URLSearchParams({ token }),
    });
    const data = (await res.json()) as { active?: boolean; sub?: string; scope?: string; exp?: number; aud?: string | string[] };
    if (!data.active) throw new OAuthError(OAuthErrorCode.InvalidToken, 'Token is not active');
    const audience = [data.aud ?? []].flat().find((aud) => URL.canParse(aud) && new URL(aud).origin === mcpServerUrl.origin);
    return {
      token,
      clientId: data.sub ?? 'unknown',
      scopes: data.scope?.split(' ') ?? [],
      expiresAt: data.exp,
      resource: audience ? new URL(audience) : undefined,
    };
  };
}
