import { WebSocketServer } from 'ws';
import { checkToken, allowedOrigin } from './security.js';

export function startBridgeServer({token, origins, port=8765}) {
  if (!token) throw new Error('Set PHOT0HUMAN_MCP_TOKEN to a long random secret.');
  const wss=new WebSocketServer({noServer:true,maxPayload:128*1024*1024});
  const server=(awaitable=>awaitable)(null);
  const httpServer = (await import('node:http')).createServer((_req,res)=>{res.writeHead(404);res.end('Not found');});
  const allowed=new Set(origins);
  let browser=null, sequence=0;
  const pending=new Map();
  httpServer.on('upgrade',(req,socket,head)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    const candidate=url.searchParams.get('token');
    if (!checkToken(candidate,token) || !allowedOrigin(req.headers.origin,allowed)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return; }
    wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
  });
  wss.on('connection',ws=>{
    if(browser && browser.readyState===1) browser.close(4001,'A browser is already paired');
    browser=ws;
    ws.on('message',raw=>{
      let m; try{m=JSON.parse(raw.toString());}catch{return;}
      if(m.event==='ready') return;
      if(m.id && pending.has(m.id)){const p=pending.get(m.id);clearTimeout(p.timer);pending.delete(m.id);m.ok?p.resolve(m.result):p.reject(new Error(m.error||'Browser command failed'));}
    });
    ws.on('close',()=>{if(browser===ws)browser=null;for(const [id,p] of pending){clearTimeout(p.timer);p.reject(new Error('PhotoHuman browser disconnected'));pending.delete(id);}});
  });
  httpServer.listen(port,'127.0.0.1');
  return {
    isConnected:()=>!!browser&&browser.readyState===1,
    request(method,args={},timeoutMs=180000){
      if(!browser||browser.readyState!==1) return Promise.reject(new Error('No PhotoHuman browser is paired. Open PhotoHuman with the pairing URL from the README.'));
      const id='ph-'+(++sequence);
      return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Browser command timed out: '+method));},timeoutMs);
        pending.set(id,{resolve,reject,timer});
        browser.send(JSON.stringify({id,method,args}),e=>{if(e){clearTimeout(timer);pending.delete(id);reject(e);}});
      });
    },
    close(){for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error('Bridge stopped'));}wss.close();httpServer.close();}
  };
}
