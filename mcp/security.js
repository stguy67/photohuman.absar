import { timingSafeEqual } from 'node:crypto';

export function checkToken(candidate, expected) {
  if (typeof candidate !== 'string' || typeof expected !== 'string' || !expected) return false;
  const a=Buffer.from(candidate), b=Buffer.from(expected);
  return a.length===b.length && timingSafeEqual(a,b);
}
export function allowedOrigin(origin, allowed) {
  if (!origin) return false;
  return allowed.has(origin);
}
export function safeFilename(name) {
  const base=String(name||'character').replace(/[^a-zA-Z0-9._-]/g,'-').replace(/^-+|-+$/g,'').slice(0,100);
  return base.toLowerCase().endsWith('.glb') ? base : base+'.glb';
}
