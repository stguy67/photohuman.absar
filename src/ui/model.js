// "Save as 3D model": what the file holds, progress, then the finished file. This module and everything in src/export load when the menu entry is used.
import { h, modal } from './dom.js';
import { saveFile, downloads } from './photo.js';
export function openModel({ engine: E, store: S, app }) {
  const local = () => { const P = E.people, a = P?.current; return !!(a?.local || P?.list.find(p => p.id === P.blended?.id)?.local); }; let ctl = null, blob = null;
  const about = h('p', null, 'One file (.glb) with body, clothes, hair, skeleton and face expressions. For Blender, Unreal, Godot, most 3D viewers, and Unity with a glTF package.'), less = h('p.note', null, 'Hair becomes flat strips, and skin loses its inner glow.'), may = h('p.note', null, 'Made from a photo: share the model only if that person agrees.');
  const st = h('p.pstate', { role: 'status', 'aria-live': 'polite', hidden: true }), bar = h('div.bar', { role: 'progressbar', 'aria-label': 'Making the file', 'aria-valuemin': 0, 'aria-valuemax': 100, hidden: true }, h('i')), main = h('button.main', { onclick: () => blob ? save() : make() }, 'Make the file'), stop = h('button', { onclick: () => d.close() }, 'Cancel');
  const d = modal('Save as 3D model', [about, less, local() ? may : null, st, bar, h('div.btns', null, main, stop)].filter(Boolean), { onclose: () => ctl?.abort() }), move = f => { bar.firstChild.style.transform = `scaleX(${f})`; bar.setAttribute('aria-valuenow', Math.round(f * 100)); }; main.focus(); downloads();
  const name = `photohuman-${(E.people?.current?.name || 'person').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.glb`;
  async function make() {
    if (ctl) return; const c = ctl = new AbortController(), was = app.paused, api = E.acting; main.hidden = true; st.hidden = bar.hidden = false; st.textContent = 'Starting…'; move(0); stop.focus(); let step = -1;
    try {
      await S.idle(); const { exportModel } = await import('../export/model.js'); if (c.signal.aborted) return; api?.pause?.(true); app.paused = true;
      blob = await exportModel(E, { signal: c.signal, onProgress: f => { move(f); const s = f < .46 ? 0 : f < .66 ? 1 : f < .72 ? 2 : 3; if (s !== step) { step = s; st.textContent = ['Painting skin and eyes', 'Painting clothes', 'Cutting hair', 'Trying every expression'][s]; } } });
      if (!d.isConnected) return; const big = blob.size / 1e6; st.textContent = 'Ready.'; bar.hidden = less.hidden = true; main.textContent = `Save file (${big < 10 ? big.toFixed(1) : Math.round(big)} MB)`; stop.textContent = 'Close'; main.hidden = false; main.focus();
    } catch (e) { if (c.signal.aborted) return; console.warn(e); bar.hidden = true; st.textContent = 'The file could not be made. Close other programs or tabs and try again.'; main.textContent = 'Try again'; main.hidden = false; main.focus(); } finally { ctl = null; app.paused = was; api?.pause?.(false); }
  }
  async function save() { main.disabled = true; st.textContent = 'Saving…'; const r = await saveFile(blob, name); main.disabled = false; st.textContent = { saved: 'Saved.', started: 'The download has started.', unsure: 'If no download appears, open Photohuman in its own tab and try there.', declined: 'Not saved.', failed: 'Saving is not available here.' }[r]; }
  return d;
}
