import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { startBridgeServer } from './bridge-server.js';
import { saveAndValidateGlb } from './export-manager.js';

const here=path.dirname(fileURLToPath(import.meta.url));
const token=process.env.PHOT0HUMAN_MCP_TOKEN || randomBytes(32).toString('hex');
const origins=(process.env.PHOT0HUMAN_ALLOWED_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean);
const port=Number(process.env.PHOT0HUMAN_BRIDGE_PORT||8765);
const bridge=startBridgeServer({token,origins,port});
const outputDir=path.resolve(process.env.PHOT0HUMAN_OUTPUT_DIR||path.join(here,'output'));
let lastExport={status:'idle',progress:0,file:null,error:null};

function result(value){return {content:[{type:'text',text:JSON.stringify(value,null,2)}]};}
function failure(error){return {isError:true,content:[{type:'text',text:error?.message||String(error)}]};}
async function call(method,args={},timeout){try{return await bridge.request(method,args,timeout);}catch(e){throw e;}}
const mcp=new McpServer({name:'photohuman-ai-bridge',version:'0.1.0'});

mcp.registerTool('get_engine_status',{description:'Check whether PhotoHuman is paired and inspect engine/storage/current-character status.'},async()=>{
  try{return result({bridgeConnected:bridge.isConnected(),...(await call('get_engine_status',{},10000))});}catch(e){return failure(e);}
});
mcp.registerTool('list_characters',{description:'List built-in and locally saved PhotoHuman characters. Does not modify anything.'},async()=>{
  try{return result(await call('list_characters',{},15000));}catch(e){return failure(e);}
});
mcp.registerTool('get_current_character',{description:'Read the currently displayed character and its current appearance settings.'},async()=>{
  try{return result(await call('get_current_character',{},15000));}catch(e){return failure(e);}
});
mcp.registerTool('create_character_from_image',{
  description:'Create a PhotoHuman character from a user-provided image data URL. Requires explicit consent and a photo of the user or an adult who gave permission. The image is processed in the browser and is not uploaded to a remote service.',
  inputSchema:{imageDataUrl:z.string().min(30).max(34*1024*1024),consent:z.literal(true).describe('Must be true only after confirming the subject is the user or an adult who gave permission.')}
},async({imageDataUrl,consent})=>{
  try{return result(await call('create_character_from_image',{imageDataUrl,consent},240000));}catch(e){return failure(e);}
});
mcp.registerTool('update_character_settings',{
  description:'Change supported appearance settings on the currently displayed character. Only explicit setting keys are accepted; characters are never deleted or overwritten.',
  inputSchema:{changes:z.record(z.string(),z.union([z.number(),z.string(),z.boolean(),z.array(z.number()),z.null()])).refine(x=>Object.keys(x).length>0&&Object.keys(x).length<=80)}
},async({changes})=>{
  try{return result(await call('update_character_settings',{changes},30000));}catch(e){return failure(e);}
});
mcp.registerTool('export_current_character_glb',{
  description:'Export the current PhotoHuman character through its original GLB exporter, validate the binary glTF and save a new file without overwriting existing output. Photo-derived characters require explicit export consent.',
  inputSchema:{consentToExport:z.boolean().default(false)}
},async({consentToExport})=>{
  lastExport={status:'running',progress:0,file:null,error:null};
  try{
    const payload=await call('export_current_character_glb',{consentToExport},300000);
    const saved=await saveAndValidateGlb({base64:payload.base64,filename:payload.filename,outputDir});
    lastExport={status:'complete',progress:1,file:saved.path,error:null};
    const {base64,...meta}=payload;
    return result({saved,...meta,validation:{valid:true,meshes:saved.meshes,primitives:saved.primitives,skins:saved.skins,joints:saved.joints,morphTargets:saved.morphTargets,images:saved.images,materials:saved.materials}});
  }catch(e){lastExport={status:'error',progress:0,file:null,error:e.message};return failure(e);}
});
mcp.registerTool('get_export_status',{description:'Read the latest GLB export status and validation result.'},async()=>{
  try{const browser=bridge.isConnected()?await call('get_export_status',{},10000):null;return result({server:lastExport,browser});}catch(e){return result({server:lastExport,browserError:e.message});}
});

const transport=new StdioServerTransport();
await mcp.connect(transport);
process.stderr.write('PhotoHuman MCP server running. Browser bridge: ws://127.0.0.1:'+port+'\n');
process.stderr.write('Pairing token: '+token+'\n');
process.stderr.write('Allowed browser origins: '+(origins.join(', ')||'(none configured — set PHOT0HUMAN_ALLOWED_ORIGINS)')+'\n');
process.stderr.write('GLB output: '+outputDir+'\n');
process.on('SIGINT',()=>{bridge.close();process.exit(0);});
process.on('SIGTERM',()=>{bridge.close();process.exit(0);});
