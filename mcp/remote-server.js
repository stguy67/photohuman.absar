import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { timingSafeEqual, randomBytes } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { saveAndValidateGlb } from './export-manager.js';
import { createOAuthAuth } from './oauth.js';
import { startHeadlessPhotoHuman } from './headless-browser.js';

const token = process.env.PHOT0HUMAN_MCP_TOKEN;
const origins = new Set((process.env.PHOT0HUMAN_ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean));
const port = Number(process.env.PORT || 3000);
const publicUrl = (process.env.PHOT0HUMAN_PUBLIC_URL || 'https://photohuman-remote-mcp.onrender.com').replace(/\/$/, '');
const oauth = createOAuthAuth({ issuer: publicUrl, resource: publicUrl + '/mcp', secret: token });
if (!token || token.length < 32) throw new Error('Set PHOT0HUMAN_MCP_TOKEN to at least 32 characters.');
if (!origins.size) throw new Error('Set PHOT0HUMAN_ALLOWED_ORIGINS to the exact PhotoHuman app origin.');

const equal = (a,b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x=Buffer.from(a), y=Buffer.from(b);
  return x.length===y.length && timingSafeEqual(x,y);
};
let browser = null, seq = 0;
const pending = new Map();
let lastExport={status:'idle',progress:0,file:null,error:null};
let publicBaseUrl='';
const downloads=new Map();

const server = createServer(async (req,res) => {
  const url = new URL(req.url, 'https://mcp.local');
  if (url.pathname.startsWith('/exports/')) {
    const item=downloads.get(url.pathname.slice('/exports/'.length));
    if (!item || item.expires < Date.now()) { downloads.delete(url.pathname.slice('/exports/'.length)); res.writeHead(404); res.end('Download expired or not found'); return; }
    try { const data=await readFile(item.path); res.writeHead(200,{'content-type':'model/gltf-binary','content-length':data.length,'content-disposition':'attachment; filename="'+item.filename.replace(/[^a-zA-Z0-9._-]/g,'_')+'"','cache-control':'no-store'}); res.end(data); } catch { res.writeHead(404); res.end('Export file unavailable'); }
    return;
  }
  if (url.pathname === '/health') { res.writeHead(200,{'content-type':'application/json'}); res.end(JSON.stringify({ok:true,bridgeConnected:!!browser,headless:headlessStatus})); return; }
  const oauthHandled = await oauth.handle(req, res, url);
  if (oauthHandled !== false) return;
  publicBaseUrl = (req.headers['x-forwarded-proto'] || 'https') + '://' + req.headers.host;
  if (url.pathname !== '/mcp') { res.writeHead(404); res.end('Not found'); return; }
  const oauthClient = oauth.authenticate(req);
  const bearerClient = equal(req.headers.authorization?.replace(/^Bearer\\s+/i,''), token);
  if (!oauthClient && !bearerClient) { oauth.challenge(res); return; }
  if (req.method === 'GET' || req.method === 'DELETE') { res.writeHead(405,{'allow':'POST'}); res.end('Method not allowed'); return; }
  let raw='';
  try {
    for await (const chunk of req) { raw += chunk; if (raw.length > 220*1024*1024) throw new Error('Request too large'); }
    const body=raw ? JSON.parse(raw) : undefined;
    const mcp = createMcpServer();
    const transport = new StreamableHTTPServerTransport({sessionIdGenerator:undefined});
    await mcp.connect(transport);
    await transport.handleRequest(req,res,body);
  } catch(e) { if (!res.headersSent) { res.writeHead(400,{'content-type':'application/json'}); res.end(JSON.stringify({error:e.message})); } }
});

const wss = new WebSocketServer({noServer:true,maxPayload:128*1024*1024});
server.on('upgrade',(req,socket,head)=>{
  const url=new URL(req.url,'https://mcp.local');
  if(url.pathname!=='/bridge') {
    console.warn('[bridge] rejected: wrong path');
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return;
  }
  if(!equal(url.searchParams.get('token'),token)) {
    console.warn('[bridge] rejected: pairing token mismatch');
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return;
  }
  if(!origins.has(req.headers.origin)) {
    console.warn('[bridge] rejected: origin not allowed:', req.headers.origin || '(missing)');
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return;
  }
  console.log('[bridge] WebSocket upgrade accepted from', req.headers.origin);
  wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
});
wss.on('connection',ws=>{
  const heartbeat=setInterval(()=>{if(ws.readyState===1)ws.send(JSON.stringify({event:'keepalive'}));},30000);
  ws.on('close',()=>clearInterval(heartbeat));
  if(browser && browser.readyState===1) browser.close(4001,'Another PhotoHuman tab is paired');
  browser=ws;
  ws.on('message',raw=>{
    let m; try{m=JSON.parse(raw.toString());}catch{return;}
    if(m.event==='ready' || m.event==='keepalive') return;
    if(m.id && pending.has(m.id)) { const p=pending.get(m.id); clearTimeout(p.timer); pending.delete(m.id); m.ok?p.resolve(m.result):p.reject(new Error(m.error||'Browser command failed')); }
  });
  ws.on('close',()=>{if(browser===ws)browser=null; for(const [id,p] of pending){clearTimeout(p.timer);p.reject(new Error('PhotoHuman browser disconnected'));pending.delete(id);}});
});
function call(method,args={},timeoutMs=180000) {
  if(!browser || browser.readyState!==1) return Promise.reject(new Error('No PhotoHuman browser paired. Open the PhotoHuman pairing URL and keep its tab open.'));
  const id='ph-'+(++seq);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Browser command timed out: '+method));},timeoutMs);
    pending.set(id,{resolve,reject,timer});
    browser.send(JSON.stringify({id,method,args}),e=>{if(e){clearTimeout(timer);pending.delete(id);reject(e);}});
  });
}
const out = value => ({content:[{type:'text',text:JSON.stringify(value,null,2)}]});
const fail = e => ({isError:true,content:[{type:'text',text:e?.message||String(e)}]});
function createMcpServer() {
const mcp = new McpServer({name:'photohuman-remote-mcp',version:'1.0.0'});
mcp.registerTool('get_engine_status',{_meta: { securitySchemes: [{ type: 'oauth2', flows: { authorizationCode: { authorizationUrl: publicUrl + '/authorize', tokenUrl: publicUrl + '/token', scopes: { photohuman: 'Control the paired PhotoHuman creator and export GLB files' } } } }] }, description:'Check PhotoHuman browser pairing and current character status.'},async()=>{try{return out({bridgeConnected:!!browser,...await call('get_engine_status',{},10000)});}catch(e){return fail(e);}});
mcp.registerTool('list_characters',{_meta: { securitySchemes: [{ type: 'oauth2', flows: { authorizationCode: { authorizationUrl: publicUrl + '/authorize', tokenUrl: publicUrl + '/token', scopes: { photohuman: 'Control the paired PhotoHuman creator and export GLB files' } } } }] }, description:'List available PhotoHuman characters.'},async()=>{try{return out(await call('list_characters',{},15000));}catch(e){return fail(e);}});
mcp.registerTool('get_current_character',{_meta: { securitySchemes: [{ type: 'oauth2', flows: { authorizationCode: { authorizationUrl: publicUrl + '/authorize', tokenUrl: publicUrl + '/token', scopes: { photohuman: 'Control the paired PhotoHuman creator and export GLB files' } } } }] }, description:'Read the currently loaded PhotoHuman character and settings.'},async()=>{try{return out(await call('get_current_character',{},15000));}catch(e){return fail(e);}});
mcp.registerTool('create_character_from_image',{_meta: { securitySchemes: [{ type: 'oauth2', flows: { authorizationCode: { authorizationUrl: publicUrl + '/authorize', tokenUrl: publicUrl + '/token', scopes: { photohuman: 'Control the paired PhotoHuman creator and export GLB files' } } } }] }, description:'Create a character from a user-provided image. Requires consent and a photo of the user or an adult who gave permission.',inputSchema:{imageDataUrl:z.string().min(30).max(34*1024*1024),consent:z.literal(true)}},async({imageDataUrl,consent})=>{try{return out(await call('create_character_from_image',{imageDataUrl,consent},240000));}catch(e){return fail(e);}});
mcp.registerTool('update_character_settings',{_meta: { securitySchemes: [{ type: 'oauth2', flows: { authorizationCode: { authorizationUrl: publicUrl + '/authorize', tokenUrl: publicUrl + '/token', scopes: { photohuman: 'Control the paired PhotoHuman creator and export GLB files' } } } }] }, description:'Update supported appearance settings on the current character.',inputSchema:{changes:z.record(z.string(),z.union([z.number(),z.string(),z.boolean(),z.array(z.number()),z.null()])).refine(x=>Object.keys(x).length>0&&Object.keys(x).length<=80)}},async({changes})=>{try{return out(await call('update_character_settings',{changes},30000));}catch(e){return fail(e);}});
mcp.registerTool('export_current_character_glb',{_meta: { securitySchemes: [{ type: 'oauth2', flows: { authorizationCode: { authorizationUrl: publicUrl + '/authorize', tokenUrl: publicUrl + '/token', scopes: { photohuman: 'Control the paired PhotoHuman creator and export GLB files' } } } }] }, description:'Export the current character as a validated GLB. Photo-derived characters require explicit export permission.',inputSchema:{consentToExport:z.boolean().default(false)}},async({consentToExport})=>{lastExport={status:'running',progress:0,file:null,error:null};try{const payload=await call('export_current_character_glb',{consentToExport},300000);const saved=await saveAndValidateGlb({base64:payload.base64,filename:payload.filename,outputDir:process.env.PHOT0HUMAN_OUTPUT_DIR||'/tmp/photohuman-output'});const downloadToken=randomBytes(32).toString('hex');downloads.set(downloadToken,{path:saved.path,filename:saved.filename,expires:Date.now()+15*60*1000});lastExport={status:'complete',progress:1,file:saved.filename,error:null};const {base64,...meta}=payload;return out({saved:{filename:saved.filename,bytes:saved.bytes},downloadUrl:publicBaseUrl+'/exports/'+downloadToken,downloadExpiresInSeconds:900,...meta,validation:saved});}catch(e){lastExport={status:'error',progress:0,file:null,error:e.message};return fail(e);}});
mcp.registerTool('get_export_status',{_meta: { securitySchemes: [{ type: 'oauth2', flows: { authorizationCode: { authorizationUrl: publicUrl + '/authorize', tokenUrl: publicUrl + '/token', scopes: { photohuman: 'Control the paired PhotoHuman creator and export GLB files' } } } }] }, description:'Read the latest GLB export status.'},async()=>out({server:lastExport,bridgeConnected:!!browser}));

return mcp;
}
let headlessStatus = { state: process.env.PHOT0HUMAN_CDP_URL ? (process.env.PHOT0HUMAN_CDP_TOKEN ? 'starting' : 'waiting-for-cloudflare-token') : 'waiting-for-remote-browser' };
server.listen(port,'0.0.0.0',()=>{
  process.stdout.write('PhotoHuman remote MCP listening on '+port+'\\n');
  const cdpUrl = process.env.PHOT0HUMAN_CDP_URL;
  const cdpToken = process.env.PHOT0HUMAN_CDP_TOKEN;
  if (!cdpUrl || !cdpToken) {
    process.stdout.write('[headless-photo] waiting for PHOT0HUMAN_CDP_URL and PHOT0HUMAN_CDP_TOKEN; no local Chromium will be started.\\n');
    return;
  }
  const siteUrl = process.env.PHOT0HUMAN_SITE_URL || 'https://stguy67.github.io/photohuman.absar/';
  startHeadlessPhotoHuman({ token, siteUrl, cdpUrl, cdpToken, bridgeUrl: publicUrl.replace(/^https:/, 'wss:') + '/bridge', onStatus: s => {
    headlessStatus = { ...s, at: new Date().toISOString() };
    process.stdout.write('[headless-photo] '+JSON.stringify(headlessStatus)+'\\n');
  }}).catch(e => process.stderr.write('[headless-photo] worker failed: '+e.message+'\\n'));
});
process.on('SIGTERM',()=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error('Server shutting down'));}wss.close();server.close();});
process.on('SIGINT',()=>{wss.close();server.close();});
