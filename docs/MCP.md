# PhotoHuman MCP integration

## Architecture

The original PhotoHuman app remains the owner of the WebGL engine, local IndexedDB character library and GLB generation. `src/bridge/browser-bridge.js` exposes a small authenticated command channel to a Node MCP server. The Node server binds only to loopback, validates the browser Origin and pairing token, forwards MCP requests to the paired tab, then saves and validates returned GLB bytes.

No face-generation, rendering or GLB-export algorithm is reimplemented.

## Source contracts verified

- `src/assemble.js` creates the engine modules and loads the first selected person.
- `src/people.js` exposes `list`, `current`, `load(id)`, `fromPhoto(source, opts)`, `figure()` and the local-person storage behavior.
- `docs/PHOTO.md` documents `fromPhoto(file | Blob | ImageBitmap, opts)`, its progress callback and consent rule.
- `src/ui/store.js` exposes `Store.batch(changes)` and `Store.idle()` for controlled appearance changes.
- `src/export/model.js` exports `exportModel(engine, options)`, resolving to a GLB `Blob` and accepting `onProgress`.
- `src/ui/model.js` is the existing UI wrapper around the same exporter; the bridge mirrors its idle/pause/restore lifecycle.

The README describes the exported model as a GLB containing a skeleton (54 joints) and 52 ARKit face shapes. The server validates the GLB header, JSON chunk, mesh primitives, skeleton joints, morph targets and embedded images. A passing structural validation is not a substitute for testing the file in Blender or the target game engine.

## Files

- `src/bridge/browser-bridge.js`: browser-side command handler.
- `src/ui/main.js`: registers the bridge after the engine and store exist.
- `mcp/server.js`: seven MCP tools and output orchestration.
- `mcp/bridge-server.js`: loopback WebSocket server and request routing.
- `mcp/security.js`: token/origin checks and safe filenames.
- `mcp/export-manager.js`: GLB validation and non-overwriting output.
- `mcp/package.json`: Node dependencies.
- `mcp/README.md`: installation and pairing instructions.

## Safety and behavior

- The browser processes source photos locally; the MCP bridge requires explicit consent and accepts only PNG, JPEG or WebP data URLs.
- Photo-derived GLB export requires a separate explicit consent flag.
- Character creation adds a new character; it does not replace or delete existing saved characters.
- Settings changes are limited to known appearance keys and use the app's existing Store.
- Export files are created with exclusive-write semantics. Existing output files are never overwritten.
- The bridge is not a public HTTP API. It binds to `127.0.0.1`, requires a secret token and checks an exact configured Origin.
- The pairing token is read from the page URL fragment and immediately removed from browser history.

## Current implementation status

Stage 1 implementation is committed on `feature/photohuman-mcp`. The source has been inspected and the bridge/MCP code has been added. Runtime integration tests have not yet been run in a real browser, and GLB output has not yet been imported into Blender or the cricket game. Do not treat the implementation as production-verified until those tests pass.
