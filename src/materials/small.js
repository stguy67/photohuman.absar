// What glasses and earrings have in common: how small, shiny things are lit, handed to the graphics chip and waited for.
/** GLSL, the end of a glint(): the highlights of the lamps, added to s. */
export const LAMPS = `for(int i=0;i<lightCount();i++){if(uLCol[i].w<.5)continue;vec3 L=uLDir[i].xyz,H=normalize(L+V);float nl=saturate(dot(N,L)),a=max(rough*rough,uLDir[i].w*.25);if(nl>0.)s+=uLCol[i].rgb*nl*sh[i]*min(D_GGX(saturate(dot(N,H)),a)*V_Smith(NoV,nl,a),60.)*F_Schlick(F0,saturate(dot(H,V)));}`;
/** GLSL: the light of every lamp on the front (d) and on the back (b), and its shadow (sh). off: how far from the surface the shadow is looked up, in metres. */
export const TWO_SIDED = off => `for(int i=0;i<lightCount();i++){vec3 L=uLDir[i].xyz;float nl=dot(N,L);sh[i]=shadow(i,vP,nl>0.?N:-N,nz,${off})*hairShadow(vP,L,nz,.002);vec3 c=uLCol[i].rgb*sh[i]/PI;d+=c*saturate(nl);b+=c*saturate(-nl);}`;
/** Puts a mesh {data: place, normal and four values for the material, ten numbers a point; index} into o, or into new buffers. */
export function upload(gl, o, m) {
  if (!o) { o = { vao: gl.createVertexArray(), vb: gl.createBuffer(), eb: gl.createBuffer() }; gl.bindVertexArray(o.vao); gl.bindBuffer(gl.ARRAY_BUFFER, o.vb); for (const [l, n, a] of [[0, 3, 0], [1, 3, 12], [2, 4, 24]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 40, a); } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.eb); }
  gl.bindVertexArray(o.vao); gl.bindBuffer(gl.ARRAY_BUFFER, o.vb); gl.bufferData(gl.ARRAY_BUFFER, m.data, gl.DYNAMIC_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.index, gl.DYNAMIC_DRAW); gl.bindVertexArray(null); o.count = m.index.length; return o;
}
/** Gives a function that says whether all these programs can be used without waiting. */
export function whenCompiled(gl, all) { const X = gl.getExtension('KHR_parallel_shader_compile'); return () => !X || all.every(p => p.ready || gl.getProgramParameter(p.p, X.COMPLETION_STATUS_KHR)); }
