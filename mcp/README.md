# PhotoHuman MCP bridge

A local MCP server for controlling the PhotoHuman browser tab. The browser continues to run the original character-generation and GLB-export code; the MCP server only sends commands and saves the resulting GLB.

## Requirements

- Node.js 20 or newer
- PhotoHuman running in a normal browser tab
- Claude Desktop or another MCP client

## Install

From the repository root:

```sh
cd mcp
npm install
```

Set a random secret and the exact origin where PhotoHuman is open. Examples:

```sh
export PHOT0HUMAN_MCP_TOKEN="$(openssl rand -hex 32)"
export PHOT0HUMAN_ALLOWED_ORIGINS="https://stguy67.github.io"
npm start
```

If you use a different host, replace the origin with that host, including scheme and port. Do not use a wildcard. The server binds only to 127.0.0.1.

The server prints a pairing token to stderr. Keep it private. Open PhotoHuman with the token in the URL fragment (the fragment is not sent to the web server):

```
https://stguy67.github.io/photohuman.absar/#mcp-token=PASTE_TOKEN_HERE
```

Use the actual deployed PhotoHuman URL if it differs. Keep the MCP server running and leave that tab open. The browser bridge connects to `ws://127.0.0.1:8765`.

## Claude Desktop MCP configuration

Add a server entry using the absolute path to this repository:

```json
{
  "mcpServers": {
    "photohuman": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/photohuman.absar/mcp/server.js"],
      "env": {
        "PHOT0HUMAN_MCP_TOKEN": "YOUR_LONG_RANDOM_SECRET",
        "PHOT0HUMAN_ALLOWED_ORIGINS": "https://stguy67.github.io"
      }
    }
  }
}
```

Use the same token in the PhotoHuman URL fragment. The standalone `npm start` command is useful for development; MCP clients normally launch `server.js` directly.

## Tools

- `get_engine_status`
- `list_characters`
- `get_current_character`
- `create_character_from_image`
- `update_character_settings`
- `export_current_character_glb`
- `get_export_status`

Photo-derived character creation requires `consent: true`. Exporting a photo-derived character requires `consentToExport: true`. Images must be PNG, JPEG or WebP data URLs and are processed in the browser. The MCP server never receives the original photo after the browser has decoded it.

GLBs are written to `mcp/output/` by default. Existing files are never overwritten. The exporter validates the GLB header, embedded JSON, mesh primitives, skeleton skin and embedded images before saving.

## Security

- WebSocket server binds to loopback only.
- Browser origin must exactly match `PHOT0HUMAN_ALLOWED_ORIGINS`.
- Pairing token is checked using constant-time comparison.
- Token is passed in the URL fragment and removed from browser history immediately after pairing.
- No public bridge endpoint is created.
- Do not expose port 8765 through a tunnel or reverse proxy.


## Remote MCP deployment

The remote service exposes a Streamable HTTP MCP endpoint at `https://YOUR-HOST/mcp`, a browser WebSocket relay at `wss://YOUR-HOST/bridge`, and a health check at `https://YOUR-HOST/health`. Deploy it as a long-running Node service (for example, a Railway or Render web service using `mcp/Dockerfile`). Do not deploy this process as a Vercel serverless function: the browser relay requires a persistent WebSocket connection.

### Required host environment

- `PHOT0HUMAN_MCP_TOKEN`: a random secret of at least 32 characters. Use the same value for MCP Bearer authentication and browser pairing.
- `PHOT0HUMAN_ALLOWED_ORIGINS`: exact PhotoHuman origin, for example `https://stguy67.github.io` (no path and no wildcard).
- `PORT`: supplied by the hosting platform; defaults to 3000.

Keep the token private. Do not put it in a public repository, screenshots, or shared prompts. Use the host's secret/environment-variable settings.

### Pair the PhotoHuman browser

After deployment, open PhotoHuman with both parameters in its URL fragment (replace the host and token):

```
https://stguy67.github.io/photohuman.absar/#mcp-token=YOUR_SECRET&mcp-bridge=wss%3A%2F%2FYOUR-HOST%2Fbridge
```

The fragment is read by the browser and removed from the address bar. Keep the PhotoHuman tab open while using MCP.

### Connect an MCP client

- **MCP URL:** `https://YOUR-HOST/mcp`
- **Authentication:** HTTP Bearer token, using the same `PHOT0HUMAN_MCP_TOKEN` value.

In Claude, add a custom remote connector with the MCP URL and bearer-token authentication if that Claude client/workspace supports custom remote MCP connectors. In ChatGPT, add a remote MCP connector in the supported developer/app configuration and provide the URL and bearer token where available. Client availability and authentication UI vary by plan and workspace.

### Important deployment notes

- This is a persistent Node service, not a static website. The host must support outbound/inbound WebSocket upgrades.
- The browser bridge only accepts WebSocket connections whose browser Origin exactly matches `PHOT0HUMAN_ALLOWED_ORIGINS`.
- The remote MCP endpoint requires an Authorization Bearer header on every request.
- Use HTTPS/WSS in production. Never disable authentication or use wildcard origins.
- The current service is single-browser/single-user: a newly paired browser replaces the previous browser session. Do not share the endpoint token.
- The endpoint and code are not considered production-verified until deployed and tested with a real MCP client and a real GLB export.
