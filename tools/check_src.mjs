// Finds what would only break in the browser: a file that is not there, or a name that another file no longer exports. Needs nothing but Node.
// node tools/check_src.mjs [folder with src/ in it]
import { existsSync, readFileSync, readdirSync } from 'fs'; import path from 'path'; import { fileURLToPath, pathToFileURL } from 'url';
const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..')), files = readdirSync(root + '/src', { recursive: true }).filter(f => f.endsWith('.js')).map(f => path.join(root, 'src', f)), bad = [];
process.on('unhandledRejection', () => { }); process.on('uncaughtException', () => { }); // there is no page here, so some files stop once they run. Their imports have been joined by then, and only that counts
const load = f => import(pathToFileURL(f).href);
for (const f of files) {
  const say = t => bad.push(`${path.relative(root, f)}: ${t}`), text = readFileSync(f, 'utf8');
  try { await load(f); } catch (e) { if (e instanceof SyntaxError || e?.code === 'ERR_MODULE_NOT_FOUND') say(e.message); }
  // Files that are fetched later, when somebody needs them: import('./x.js') and new URL('./x.js', import.meta.url)
  for (const [, names, a, b] of text.matchAll(/(?:\{([^{}]*)\}\s*=\s*await\s+)?(?:import\(\s*'(\.[^']+)'|new URL\(\s*'(\.[^']+)',\s*import\.meta\.url)/g)) {
    const to = path.join(path.dirname(f), a || b); if (!existsSync(to)) { say(`${a || b} does not exist`); continue; }
    if (names) { const m = await load(to).catch(() => null); for (const n of names.split(',').map(s => s.split(':')[0].trim())) if (m && n && !(n in m)) say(`${a} does not export ${n}`); }
  }
}
for (const t of bad) console.log(t); console.log(`${files.length} files, ${bad.length} faults`); process.exit(bad.length ? 1 : 0);
