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
