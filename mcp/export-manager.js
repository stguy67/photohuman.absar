import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { safeFilename } from './security.js';

function inspectGlb(buffer) {
  if(buffer.length<20 || buffer.toString('ascii',0,4)!=='glTF') throw new Error('Export is not a valid binary glTF file.');
  if(buffer.readUInt32LE(4)!==2) throw new Error('Unsupported GLB version.');
  if(buffer.readUInt32LE(8)!==buffer.length) throw new Error('GLB length header does not match file size.');
  const chunkLength=buffer.readUInt32LE(12), chunkType=buffer.readUInt32LE(16);
  if(chunkType!==0x4e4f534a || 20+chunkLength>buffer.length) throw new Error('GLB JSON chunk is missing or invalid.');
  const doc=JSON.parse(buffer.toString('utf8',20,20+chunkLength).replace(/\0+$/g,'').trim());
  const meshes=doc.meshes||[], primitives=meshes.flatMap(m=>m.primitives||[]);
  return {version:doc.asset?.version,meshes:meshes.length,primitives:primitives.length,skins:(doc.skins||[]).length,
    joints:(doc.skins||[]).reduce((n,s)=>n+(s.joints?.length||0),0),
    morphTargets:primitives.reduce((n,p)=>n+(p.targets?.length||0),0),images:(doc.images||[]).length,
    materials:(doc.materials||[]).length,bytes:buffer.length};
}
export async function saveAndValidateGlb({base64,filename,outputDir}) {
  if(typeof base64!=='string'||base64.length>180*1024*1024) throw new Error('GLB payload is missing or too large.');
  const data=Buffer.from(base64,'base64'), stats=inspectGlb(data);
  if(!stats.meshes||!stats.primitives) throw new Error('GLB contains no mesh primitives.');
  if(!stats.skins || !stats.joints) throw new Error('GLB has no usable skeleton skin or joints.');
  if(!stats.morphTargets) throw new Error('GLB has no facial morph targets.');
  if(!stats.images) throw new Error('GLB has no embedded texture images.');
  const dir=path.resolve(outputDir); await mkdir(dir,{recursive:true});
  const name=safeFilename(filename), target=path.join(dir,name);
  if(path.dirname(target)!==dir) throw new Error('Invalid output filename.');
  await writeFile(target,data,{flag:'wx'});
  return {path:target,filename:name,...stats};
}
