# PhotoHuman MCP bridge

PhotoHuman's browser tab runs the character creator and GLB exporter. This service provides a remote MCP endpoint and relays commands to the paired browser.

## Remote deployment

The Render service exposes:

- MCP endpoint: `https://photohuman-remote-mcp.onrender.com/mcp`
- Health: `https://photohuman-remote-mcp.onrender.com/health`
- Browser relay: `wss://photohuman-remote-mcp.onrender.com/bridge`

Deploy as a persistent Node service using `mcp/Dockerfile`. Do not deploy this process as a serverless function; the browser relay needs a persistent WebSocket connection.

### Render environment

- `PHOT0HUMAN_MCP_TOKEN`: a random secret of at least 32 characters. Render generates this through `render.yaml`. It is used to pair the PhotoHuman browser and to sign OAuth client/access credentials. Keep it private.
- `PHOT0HUMAN_ALLOWED_ORIGINS`: exact browser origin, for example `https://stguy67.github.io`.
- `PHOT0HUMAN_PUBLIC_URL`: optional canonical service origin. Defaults to `https://photohuman-remote-mcp.onrender.com`.
- `PORT`: supplied by Render; defaults to 3000.

### Pair the PhotoHuman browser

Open the deployed PhotoHuman site with the pairing values in the URL fragment (replace the token locally; never share the resulting URL):

```
https://stguy67.github.io/photohuman.absar/#mcp-token=YOUR_SECRET&mcp-bridge=wss%3A%2F%2Fphotohuman-remote-mcp.onrender.com%2Fbridge
```

The fragment is read by the browser and removed from the address bar. Keep the tab open while using the MCP tools. The health endpoint reports `bridgeConnected: true` when paired.

### Connect ChatGPT

1. In ChatGPT on the web, add a custom MCP server with URL `https://photohuman-remote-mcp.onrender.com/mcp`.
2. Choose **OAuth**. Do not enter the browser pairing secret as a static OAuth credential.
3. ChatGPT discovers the OAuth protected-resource and authorization-server metadata, registers a public OAuth client through DCR, and uses authorization-code flow with PKCE.
4. Review the PhotoHuman consent page and approve the requested access.
5. Install the plugin and test `get_engine_status`.

OAuth metadata endpoints:

- `/.well-known/oauth-protected-resource/mcp`
- `/.well-known/oauth-authorization-server`
- `/register`, `/authorize`, and `/token`

OAuth access tokens are signed and scoped to this MCP resource. Client registrations and issued access tokens survive a process restart while the Render secret remains unchanged; short-lived authorization codes do not. Rotating the Render secret invalidates existing OAuth connections and browser pairings.

### Connect another MCP client

Use the same HTTPS MCP URL and OAuth authorization-code/PKCE flow. Clients that only support a manually supplied static Bearer token are not compatible with this remote endpoint.

## Tools

- `get_engine_status`
- `list_characters`
- `get_current_character`
- `create_character_from_image`
- `update_character_settings`
- `export_current_character_glb`
- `get_export_status`

All tools require the `photohuman` OAuth scope. Photo-derived character creation requires explicit consent, and photo-derived exports require explicit export permission.

## Security and limitations

- Browser pairing uses a separate high-entropy secret in the URL fragment; it is never sent to the static website server.
- Browser Origin must exactly match `PHOT0HUMAN_ALLOWED_ORIGINS`.
- OAuth uses authorization code + PKCE (S256), registered redirect URIs, short-lived one-time authorization codes, and signed resource-scoped access tokens.
- The current bridge supports one paired browser at a time; a new tab replaces the previous paired tab.
- GLB download links expire after 15 minutes. Render's temporary filesystem may lose exported files after a restart or instance replacement.
- The service is not considered fully verified until ChatGPT completes OAuth, the browser pairs, and a real GLB export is validated end to end.
