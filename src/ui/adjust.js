// Right after somebody was made from a photo: the few settings that most often bring them closer to it, together at the top of the People tab. All of them are under Look as well; one click takes the box away and it does not come back for this person.
import { h, icon } from './dom.js';
import { group, range, fromControl } from './widgets.js';
export function createAdjust({ engine: E, store: S, app }) {
  const el = h('div.adjust', { hidden: true }), done = new Set(); let who = null, box = null;
  const bearded = () => S.get('beard.style') !== 'none', face = (n, label, hint) => range(S, { key: 'face:' + n, label, min: -1, max: 1, step: .01, hint });
  /** A slider the panel has too, under a name that says more here. when: whether it is any use for this person. */
  const same = (key, label, when = () => true, more) => { const c = (E.controls || []).find(c => c.key === key); return c && fromControl(S, E, { ...c, ...more, label, when: () => when() && (!c.when || c.when()) }); };
  function open(p) {
    who = p.id; box = group('Not quite right? Adjust it here', [face('eyeSpacing', 'Eye distance'), face('faceWidth', 'Face width'), same('skin.tone', 'Skin depth'), same('skin.warmth', 'Skin warmth', undefined, { hint: 'Cooler or warmer' }),
      same('beard.moustacheFullness', 'Mustache', bearded, { hint: 'Thinner or fuller' }), same('beard.density', 'Beard thickness', bearded), same('hair.length', 'Hair length', () => !bearded()), same('hair.volume', 'Hair volume', () => !bearded()),
      h('p.note', null, 'Everything else is under Look.')].filter(Boolean), { reset: h('button.plain.shut', { 'aria-label': 'Close', title: 'Close', onclick: close }, icon('close')) }); el.replaceChildren(box.el); sync();
  }
  function close() { done.add(who); who = null; const f = el.contains(document.activeElement); el.hidden = true; el.replaceChildren(); box = null; if (f) document.getElementById('tabbody').focus({ preventScroll: true }); }
  function sync() { if (!box) return; if (!(el.hidden = E.people.current?.id !== who)) box.sync(); }
  return { el, sync, open(p) { if (p?.local && !done.has(p.id)) open(p); } };
}
