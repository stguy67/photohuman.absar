// Makes a test portrait of an invented man with each of two image models, to find better source pictures: node tools/people/make_portraits.mjs [minimax|ideogram]
// They run as apps on Hugging Face (MiniMax H3 Image, Ideogram 4.6), so it needs a token of yours in the environment variable HF_TOKEN, and nothing else but Node 18 or newer.
// The pictures go into portrait-tests/ in the root of the repository (git ignores it).
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const folder = fileURLToPath(new URL("../../portrait-tests", import.meta.url));
const token = process.env.HF_TOKEN;
const headers = { "X-HF-Authorization": `Bearer ${token}`, "Content-Type": "application/json" };

const minimaxPrompt = `Studio identification photograph, straight-on head and neck shot of one adult, a 64 year old Black man. His head fills about 75 percent of the frame width, centered, with the whole head visible from the top of the scalp to the chin and a small margin on every side. He faces the camera directly with his head level and both ears equally visible. He is bald and clean-shaven with deep brown skin. His forehead and eyebrows are relaxed, his eyes are open and looking into the lens, and his lips are gently closed in a calm neutral expression. His neck is bare. Behind him is a smooth, evenly lit, plain light gray studio wall. Large soft light sources on both sides and in front give even exposure across the whole face, photographed with cross-polarized light so the skin looks fully matte. Medium format camera at eye level, 100mm lens, f/11, everything from the nose to the ears in sharp focus, accurate natural color. Visible skin texture with fine irregular pores, soft age lines, slightly uneven tone and a few small natural marks, no retouching. No text, no watermark.`;

const ideogramPrompt = JSON.stringify({"high_level_description":"A straight-on studio identification photograph of a 64 year old Black man with a bald head, his face filling most of the frame, relaxed neutral expression.","style_description":{"aesthetics":"plain, clinical, true to life, unretouched reference photo","lighting":"large soft light sources on both sides and in front, cross-polarized, even exposure across the whole face, matte skin","photo":"100mm lens, f/11, eye level, camera exactly centered, everything from nose to ears in sharp focus, accurate color","medium":"photograph"},"compositional_deconstruction":{"background":"A smooth, evenly lit, plain light gray studio wall.","elements":[{"type":"obj","bbox":[50,110,960,890],"desc":"Head and bare neck of a 64 year old Black man facing the camera directly, head level, both ears equally visible. Bald, clean-shaven, deep brown skin. Eyes open and looking into the lens, forehead and eyebrows relaxed, lips gently closed. Matte skin with fine irregular pores, soft age lines, slight uneven tone and a few small natural marks. The whole head is in frame from the top of the scalp to the chin."}]}});

const apps = {
  minimax: {
    base: "https://minimaxai-minimax-h3-image.hf.space",
    input: { prompt: minimaxPrompt, images: null, aspect: "3:4", resolution: "8 MP", seed: 0, randomize: true, enhance: false },
  },
  ideogram: {
    base: "https://ideogram-ai-ideogram-4-6.hf.space",
    input: { prompt: ideogramPrompt, refs: null, width: 2048, height: 2720, edit_res: 1024, steps: 12, seed: 0, randomize_seed: true, snapback: true, magic_prompt: false },
  },
};

async function call(url, options = {}) {
  const res = await fetch(url, { ...options, headers });
  if (!res.ok) throw new Error(`${res.status} from ${url}: ${(await res.text()).slice(0, 300)}`);
  return res;
}

async function generate(name) {
  const { base, input } = apps[name];
  const api = `${base}/gradio_api`;

  // The app's own schema gives the exact input names, so match ours to it.
  const endpoint = (await (await call(`${api}/info`)).json()).named_endpoints["/generate"];
  if (!endpoint) throw new Error("This app has no /generate endpoint any more.");
  const known = endpoint.parameters.map((p) => p.parameter_name);
  const unknown = Object.keys(input).filter((k) => !known.includes(k));
  if (unknown.length) throw new Error(`Input names changed. Not found: ${unknown}. The app has: ${known}`);

  console.log(`${name}: generating...`);
  const { event_id } = await (await call(`${api}/call/v2/generate`, { method: "POST", body: JSON.stringify(input) })).json();
  const events = await (await call(`${api}/call/generate/${event_id}`)).text();

  const done = events.match(/event: complete\r?\ndata: (.*)/);
  if (!done) throw new Error(`the app stopped: ${events.match(/event: error\r?\ndata: (.*)/)?.[1] ?? events.slice(-300)}`);
  const [image, seed] = JSON.parse(done[1]);

  const picture = await call(`${api}/file=${image.path}`);
  const file = path.join(folder, `${name}-seed-${seed}${path.extname(image.path) || ".png"}`); // many of these apps send WebP
  await writeFile(file, Buffer.from(await picture.arrayBuffer()));
  console.log(`${name}: saved ${file}`);
}

const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(apps);
const wrong = names.find((n) => !Object.hasOwn(apps, n));
if (!token || wrong) {
  console.error(wrong ? `There is no "${wrong}" here, only: ${Object.keys(apps).join(", ")}` : "Set HF_TOKEN to a Hugging Face token first.");
  process.exit(1);
}
await mkdir(folder, { recursive: true });
for (const name of names) {
  try { await generate(name); } catch (e) { console.error(`${name} failed: ${e.message}`); process.exitCode = 1; }
}
