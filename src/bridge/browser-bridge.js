// Authenticated local MCP bridge. It only runs when the page URL hash contains #mcp-token=<token>.
const MAX_IMAGE_BYTES = 24 * 1024 * 1024;
const enc = new TextEncoder();
const b64 = bytes => { let s=''; for(let i=0;i<bytes.length;i+=0x8000) s+=String.fromCharCode(...bytes.subarray(i,i+0x8000)); return btoa(s); };
const fromDataUrl = value => {
  if (typeof value !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/i.test(value)) throw new Error('Provide a PNG, JPEG or WebP data URL.');
  const raw = atob(value.slice(value.indexOf(',')+1));
  if (raw.length > MAX_IMAGE_BYTES) throw new Error('Image exceeds the 24 MB limit.');
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
  return new Blob([bytes], {type: value.slice(5,value.indexOf(';'))});
};
const slug = s => String(s || 'character').normalize('NFKD').replace(/[^a-z0-9_-]+/gi,'-').replace(/^-+|-+$/g,'').slice(0,60) || 'character';

export function connectPhotoHumanBridge({engine, store, app}) {
  const hash = new URLSearchParams(location.hash.slice(1));
  const token = hash.get('mcp-token');
  const bridgeUrl = hash.get('mcp-bridge') || 'ws://127.0.0.1:8765/';
  if (!token) return null;
  history.replaceState(null, '', location.pathname + location.search);
  const target = new URL(bridgeUrl);
  target.searchParams.set('token', token);
  const ws = new WebSocket(target.toString());
  let exportState = {status:'idle', progress:0, file:null, error:null};
  const status = () => ({connected: ws.readyState===WebSocket.OPEN, ready: !!engine.people?.current, storage: engine.people?.storage || 'unknown', current: engine.people?.current ? {id:engine.people.current.id,name:engine.people.current.name,local:!!engine.people.current.local} : null, export:{...exportState}});
  // A long photo/export job may outlive the local MCP client connection. Progress delivery must never abort the actual browser job.
  const emit = message => { if (ws.readyState === WebSocket.OPEN) { try { ws.send(JSON.stringify(message)); } catch (e) { console.warn('PhotoHuman bridge message could not be sent:', e); } } };
  const send = (id, ok, result, error) => emit({id,ok,result,error});
  const handle = async m => {
    const {id, method, args={}} = m || {};
    try {
      let result;
      if (method==='get_engine_status') result=status();
      else if (method==='list_characters') result=engine.people.list.map(p=>({id:p.id,name:p.name,local:!!p.local,more:!!p.more,quality:p.quality??null}));
      else if (method==='get_current_character') {
        const p=engine.people.current;
        result=p?{id:p.id,name:p.name,local:!!p.local,params:structuredClone(p.params||{}),face:{...engine.human.sliders.face},body:{...engine.human.sliders.body}}:null;
      } else if (method==='create_character_from_image') {
        if (args.consent !== true) throw new Error('Explicit consent is required. Use only your own photo or an adult’s photo with their permission.');
        const blob=fromDataUrl(args.imageDataUrl);
        exportState={status:'idle',progress:0,file:null,error:null};
        const p=await engine.people.fromPhoto(blob,{onStep:(step,info)=>{emit({event:'progress',task:'create_character_from_image',step,fraction:info?.fraction??null});},choose:async faces=>{if(!faces?.length) throw new Error('No face found.'); return 0;}});
        result={id:p.id,name:p.name,local:true};
      } else if (method==='update_character_settings') {
        if (!engine.people.current) throw new Error('No character is loaded.');
        const changes=args.changes;
        if (!changes || typeof changes!=='object' || Array.isArray(changes) || Object.keys(changes).length>80) throw new Error('Provide a settings object with at most 80 entries.');
        const allowed=(k,v)=>{
          if (k.startsWith('face:')) return k.slice(5) in engine.human.sliders.face && Number.isFinite(v);
          if (k.startsWith('body:')) return k.slice(5) in engine.human.sliders.body && Number.isFinite(v);
          if (!/^(hair|skin|eyes|clothes|glasses|earrings)\.[a-zA-Z0-9_.]+$/.test(k)) return false;
          const old=store.get(k); return old!==undefined && (typeof old===typeof v || old===null);
        };
        for(const [k,v] of Object.entries(changes)) if(!allowed(k,v)) throw new Error('Unsupported setting or value: '+k);
        store.batch(changes); await store.idle(); result={updated:Object.keys(changes),character:engine.people.current.id};
      } else if (method==='export_current_character_glb') {
        if (!engine.people.current) throw new Error('No character is loaded.');
        if (engine.people.current.local && args.consentToExport !== true) throw new Error('Explicit permission to export this photo-derived character is required.');
        const {exportModel}=await import('../export/model.js');
        exportState={status:'running',progress:0,file:null,error:null};
        await store.idle();
        const was=app?.paused, acting=engine.acting;
        acting?.pause?.(true); if(app) app.paused=true;
        let blob;
        try { blob=await exportModel(engine,{signal:undefined,onProgress:f=>{exportState.progress=f;emit({event:'progress',task:'export',fraction:f});}}); }
        finally { if(app) app.paused=was; acting?.pause?.(false); }
        const bytes=new Uint8Array(await blob.arrayBuffer());
        exportState={status:'ready',progress:1,file:null,error:null};
        result={filename:'photohuman-'+slug(engine.people.current.name)+'.glb',mimeType:'model/gltf-binary',byteLength:bytes.length,base64:b64(bytes)};
      } else if (method==='get_export_status') result={...exportState};
      else throw new Error('Unknown bridge method: '+method);
      send(id,true,result);
    } catch(e) { if(method==='export_current_character_glb') exportState={status:'error',progress:exportState.progress,file:null,error:e.message}; send(id,false,null,e?.message||String(e)); }
  };
  ws.addEventListener('open',()=>emit({event:'ready',status:status()}));
  ws.addEventListener('message',e=>{try{const message=JSON.parse(e.data);if(message?.event==='keepalive'){emit({event:'keepalive'});return;}void handle(message);}catch(err){console.error('PhotoHuman bridge:',err);}});
  ws.addEventListener('close',()=>console.info('PhotoHuman local MCP bridge disconnected.'));
  return {status, close:()=>ws.close()};
}
