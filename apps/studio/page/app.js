// Studio's page: home (describe an object; the objects), an object in a live 3D view (spin, zoom,
// pick its Setting, point at a part and ask for a change), and the jobs its functions hand it
// (render, check, measure, export) in a hidden copy of this page.
import * as THREE from './three/three.module.js';
import { GLTFExporter } from './three/addons/exporters/GLTFExporter.js';
import { Stage, toBlob } from './stage.js';
import { makeKit } from './kit.js';
import { MATERIALS } from './materials.js';
import { BUILT_IN, DEFAULT_SETTING, swatchOf } from './settings.js';
import { EffectStage } from './effect.js';
import { video } from './mp4.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const slug = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const when = (t) => { if (!t) return ''; const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); };

/* ---------- The model and its Setting ---------- */
// Builds objects/<id>/model.js. null when there's none yet.
async function buildModel(id, params) {
  const url = pylon.data(`objects/${id}/model.js`);
  const head = await fetch(url, { method: 'HEAD', cache: 'no-store' }).catch(() => null);
  if (!head || !head.ok) return null;
  let mod;
  try { mod = await import(`${url}?v=${Date.now()}${Math.random().toString(36).slice(2, 6)}`); }
  catch (e) { throw new Error(`model.js doesn’t load: ${e.message}`); }
  if (typeof mod.build !== 'function') throw new Error('model.js needs export function build(k, THREE) { … }.');
  const k = makeKit({ file: (p) => pylon.data(`objects/${id}/${String(p).replace(/^\/+/, '')}`), params });
  try { await mod.build(k, THREE); } catch (e) { throw new Error(`model.js: ${e.message}${e.stack ? '\n' + String(e.stack).split('\n').slice(1, 3).join('\n') : ''}`); }
  const g = k.build();
  await g.userData.ready;
  if (!g.children.length) g.userData.problems.push('The model is empty: build() added nothing.');
  return g;
}
async function savedSettings() {
  try { return (await pylon.call('settings', {})).filter((s) => !s.builtIn); } catch (e) { return []; }
}
async function settingValues(saved) {
  const out = [];
  for (const s of saved) { try { const r = await fetch(pylon.data(`settings/${slug(s.name)}.json`), { cache: 'no-store' }); if (r.ok) out.push(await r.json()); } catch (e) { /* skip */ } }
  return out;
}
// Whether a Setting's background is light (so text over it is dark).
const lightBg = (s) => { const h = String((s.background && s.background.center) || '#808080').replace('#', ''); const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16); return ((n >> 16 & 255) * 0.3 + (n >> 8 & 255) * 0.59 + (n & 255) * 0.11) > 150; };
const settingNamed = (name, saved) => {
  const all = BUILT_IN.concat(saved || []);
  return all.find((s) => s.name.toLowerCase() === String(name || '').toLowerCase()) || all.find((s) => s.name === DEFAULT_SETTING);
};

// Files a Setting names: a saved Setting's are in data/settings/, a built-in's in the page.
const stageFile = (p) => (String(p).startsWith('settings/') ? pylon.data(p) : p);

/* ---------- Jobs (ctx.page.run in its functions) ---------- */
let J = null;
// WebGL by default; WebGPU (stage-gpu.js, loaded only when asked for) for pictures with bounce light.
async function jobStage(w, h, renderer) {
  const gpu = renderer === 'webgpu';
  if (J && (J.w !== w || J.h !== h || J.gpu !== gpu)) { J.dispose(); J = null; }
  if (!J) {
    if (gpu) {
      const { GpuStage, webgpuReady } = await import('./stage-gpu.js');
      const why = await webgpuReady();
      if (why) throw new Error(`${why} Render without --renderer webgpu.`);
      J = new GpuStage(document.createElement('canvas'), { width: w, height: h, pixelRatio: 1, file: stageFile });
      await J.renderer.init(); J.inited = true;
    } else J = new Stage(document.createElement('canvas'), { width: w, height: h, pixelRatio: 1, file: stageFile });
    J.gpu = gpu;
  }
  return J;
}
async function staged(a, w, h) {
  const g = await buildModel(a.object, a.params);
  if (!g) throw new Error(`${a.object} has no model.js yet: write it first (pyl studio show ${a.object} gives the path).`);
  const st = await jobStage(w, h, a.renderer);
  const S = settingNamed(a.setting, a.saved);
  st.off = new Set(a.without || []);
  st.setSetting(S); st.setModel(g);
  await st.ready;
  const v = a.view || [0.3, 0.17, 1];
  st.view(v[0], v[1], v[2]);
  if (typeof st.warm === 'function') await st.warm();
  return { st, g, S };
}
/* ---------- Effects (effect.glsl) ---------- */
async function effectSource(id) {
  const r = await fetch(pylon.data(`objects/${id}/effect.glsl`), { cache: 'no-store' }).catch(() => null);
  return r && r.ok ? r.text() : null;
}
let EJ = null;
async function effectStaged(a, w, h) {
  const src = await effectSource(a.object);
  if (src == null) throw new Error(`${a.object} has no effect.glsl.`);
  if (!EJ) EJ = new EffectStage(document.createElement('canvas'), { width: w, height: h });
  EJ.setSize(w, h);
  const problems = EJ.load(src);
  if (!EJ.prog) throw new Error(problems.join('\n'));
  EJ.set(a.params); EJ.duration = a.duration || 6;
  return { st: EJ, problems };
}
const loadImage = (url) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('The reference picture doesn’t load.')); im.src = url; });
const even = (n) => Math.max(2, Math.round(n / 2) * 2);
// A frame w×h: the reference picture's shape when there is one, else square.
async function frameOf(a, long) {
  let aspect = 1;
  if (a.picture) { try { const im = await loadImage(pylon.data(`objects/${a.object}/${a.picture}`)); aspect = im.naturalWidth / im.naturalHeight; } catch (e) { /* square */ } }
  return aspect >= 1 ? [even(long), even(long / aspect)] : [even(long * aspect), even(long)];
}
// A picture of either kind of object at w×h (time t for effects).
async function picture(a, w, h, t) {
  if (a.kind === 'effect') { const { st } = await effectStaged(a, w, h); return st.grab(t ?? a.time ?? 0); }
  const { st } = await staged(a, w, h);
  return st.grab();
}
const pixels = (src, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
const hexOf = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const rms = (A, B) => { let e = 0; for (let i = 0; i < A.length; i += 4) for (let j = 0; j < 3; j++) { const d = A[i + j] - B[i + j]; e += d * d; } return Math.sqrt(e / (A.length * 0.75)); };

pylon.jobs.on('render', async (a) => {
  const size = a.size || 1200;
  if (a.kind === 'effect') {
    const [w, h] = await frameOf(a, a.sheet ? 400 : size);
    const { st, problems } = await effectStaged(a, w, h);
    let c;
    if (a.sheet) { // twelve moments through its loop, left to right, top to bottom
      c = document.createElement('canvas'); c.width = w * 4; c.height = h * 3;
      const x = c.getContext('2d'); x.font = `${Math.round(h / 16)}px system-ui`; x.fillStyle = 'rgba(255,255,255,.7)';
      for (let i = 0; i < 12; i++) { const t = (st.duration * i) / 12; st.render(t); x.drawImage(st.canvas, (i % 4) * w, Math.floor(i / 4) * h); x.fillText(`${t.toFixed(1)}s`, (i % 4) * w + 8, Math.floor(i / 4) * h + h / 12); }
    } else c = st.grab(a.time || 0);
    const out = { kind: 'effect', params: st.params.map((p) => ({ name: p.name, value: st.value(p) })), problems };
    if (a.png) out.png = await toBlob(c, 'image/png'); else out.jpg = await toBlob(c, 'image/jpeg', 0.92);
    return out;
  }
  const { st, g, S } = await staged(a, a.sheet ? 600 : size, a.sheet ? 600 : size);
  const c = a.sheet ? await st.sheet(4, 3, size) : await st.grab();
  const out = { setting: S.name, renderer: st.gpu ? 'webgpu' : 'webgl', parts: g.userData.parts.map((p) => `${p.name}: ${p.materials.join(', ')}${p.textures.length ? ` (${p.textures.join(', ')})` : ''}`), problems: g.userData.problems };
  if (a.png) out.png = await toBlob(c, 'image/png'); else out.jpg = await toBlob(c, 'image/jpeg', 0.92);
  return out;
});
pylon.jobs.on('check', async (a) => {
  if (a.kind === 'effect') {
    const src = await effectSource(a.object);
    if (src == null) return { problems: ['No effect.glsl yet.'] };
    if (!EJ) EJ = new EffectStage(document.createElement('canvas'), { width: 64, height: 64 });
    const problems = EJ.load(src);
    return { kind: 'effect', params: EJ.prog ? EJ.params.map((p) => Object.assign({}, p, { value: a.params && a.params[p.name] != null ? a.params[p.name] : p.value, default: p.value })) : [], problems };
  }
  let g;
  try { g = await buildModel(a.object, a.params); } catch (e) { return { parts: [], problems: [e.message] }; }
  if (!g) return { parts: [], problems: ['No model.js yet.'] };
  const b = new THREE.Box3().setFromObject(g), s = b.getSize(new THREE.Vector3());
  let tris = 0;
  g.traverse((o) => { if (o.isMesh) { const n = o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3; tris += n * (o.isInstancedMesh ? o.count : 1); } });
  const names = new Map();
  for (const p of g.userData.parts) names.set(p.name, (names.get(p.name) || 0) + 1);
  return {
    parts: g.userData.parts.map((p) => (p.textures.length ? { name: p.name, materials: p.materials, textures: p.textures } : { name: p.name, materials: p.materials })),
    size: { w: +s.x.toFixed(2), h: +s.y.toFixed(2), d: +s.z.toFixed(2), unit: 'stud (8 mm)' },
    triangles: Math.round(tris),
    glowing: g.userData.lights.length,
    params: g.userData.params.length ? g.userData.params.map((p) => Object.assign({}, p, { value: a.params && a.params[p.name] != null ? a.params[p.name] : p.value, default: p.value })) : undefined,
    problems: g.userData.problems.concat(g.userData.parts.length === 1 && g.userData.parts[0].name === 'Model' ? ['Name its parts with k.part("Name"): people point at parts by name.'] : []),
  };
});
pylon.jobs.on('measure', async (a) => {
  if (a.kind === 'effect') {
    const [w, h] = await frameOf(a, 800);
    const c = await picture(a, w, h);
    const [x0, y0, x1, y1] = a.region, X = Math.floor(x0 * w), Y = Math.floor(y0 * h);
    const d = c.getContext('2d').getImageData(X, Y, Math.max(1, Math.round((x1 - x0) * w)), Math.max(1, Math.round((y1 - y0) * h))).data;
    const sum = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) sum[j] += d[i + j];
    const rgb = sum.map((v) => Math.round(v / (d.length / 4)));
    return { rgb, hex: hexOf(...rgb) };
  }
  const { st } = await staged(a, 800, 800);
  const [x0, y0, x1, y1] = a.region;
  const rgb = st.sample(x0, y0, x1, y1);
  st.off = new Set();
  return { rgb, hex: '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join(''), without: a.without || [] };
});
pylon.jobs.on('glb', async (a) => {
  const g = await buildModel(a.object, a.params);
  if (!g) throw new Error('It has no model.js yet.');
  const buf = await new GLTFExporter().parseAsync(g, { binary: true });
  return { glb: buf };
});
pylon.jobs.on('library', async () => ({
  materials: Object.entries(MATERIALS).map(([name, m]) => ({ name, about: m.about })),
  settings: BUILT_IN,
}));

// The render next to the reference picture: how far off it is overall, where it's most off, and
// the colors of both at chosen points. Gives a picture: render | reference | difference.
pylon.jobs.on('compare', async (a) => {
  if (!a.picture) throw new Error('It has no reference picture: give one with pyl studio new --picture, or add picture.png to its folder.');
  const ref = await loadImage(pylon.data(`objects/${a.object}/${a.picture}`));
  const at = (D, w, h, fx, fy) => { const x = Math.min(w - 1, Math.max(0, Math.round(fx * (w - 1)))), y = Math.min(h - 1, Math.max(0, Math.round(fy * (h - 1)))), i = (y * w + x) * 4; return hexOf(D[i], D[i + 1], D[i + 2]); };
  if (a.referenceOnly) {
    const w = ref.naturalWidth, h = ref.naturalHeight, B = pixels(ref, w, h);
    return { size: `${w}×${h}`, points: (a.points || []).map(([fx, fy]) => ({ at: `${fx},${fy}`, reference: at(B, w, h, fx, fy) })) };
  }
  let mine, refPic = ref, w, h;
  if (a.crop) {
    // That part at the reference's own resolution: render the whole frame that big, then cut both.
    const [W, H] = await frameOf(a, Math.min(2400, Math.max(ref.naturalWidth, ref.naturalHeight)));
    const full = await picture(a, W, H);
    const [x0, y0, x1, y1] = a.crop;
    w = Math.max(8, Math.round((x1 - x0) * W)); h = Math.max(8, Math.round((y1 - y0) * H));
    const cut = (src, sw, sh) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(src, x0 * sw, y0 * sh, (x1 - x0) * sw, (y1 - y0) * sh, 0, 0, w, h); return c; };
    mine = cut(full, full.width, full.height); refPic = cut(ref, ref.naturalWidth, ref.naturalHeight);
  } else {
    [w, h] = await frameOf(a, a.size || 600);
    mine = await picture(a, w, h);
  }
  const A = pixels(mine, w, h), B = pixels(refPic, w, h);
  // the most-off parts, on a 6×6 grid
  const cells = [], N = 6;
  for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) {
    const m = [0, 0, 0], r = [0, 0, 0]; let n = 0, e = 0;
    for (let y = Math.floor((gy * h) / N); y < Math.floor(((gy + 1) * h) / N); y++) for (let x = Math.floor((gx * w) / N); x < Math.floor(((gx + 1) * w) / N); x++) {
      const i = (y * w + x) * 4; n++;
      for (let j = 0; j < 3; j++) { m[j] += A[i + j]; r[j] += B[i + j]; e += (A[i + j] - B[i + j]) ** 2; }
    }
    const mm = m.map((v) => v / n), rr = r.map((v) => v / n);
    const lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, dl = lum(mm) - lum(rr);
    const warm = (mm[0] - mm[2]) - (rr[0] - rr[2]);
    const how = Math.abs(dl) > 6 ? (dl > 0 ? 'render brighter' : 'render darker') : Math.abs(warm) > 10 ? (warm > 0 ? 'render warmer' : 'render bluer') : 'shape or detail differs';
    cells.push({ region: [gx / N, gy / N, (gx + 1) / N, (gy + 1) / N].map((v) => +v.toFixed(3)).join(','), off: +Math.sqrt(e / (n * 3)).toFixed(1), render: hexOf(...mm), reference: hexOf(...rr), how });
  }
  cells.sort((p, q) => q.off - p.off);
  // points are fractions of the whole picture, even when cropped
  const inCrop = (fx, fy) => (a.crop ? [(fx - a.crop[0]) / (a.crop[2] - a.crop[0]), (fy - a.crop[1]) / (a.crop[3] - a.crop[1])] : [fx, fy]);
  const points = (a.points || []).map(([fx, fy]) => {
    const [cx, cy] = inCrop(fx, fy);
    if (cx < 0 || cx > 1 || cy < 0 || cy > 1) return { at: `${fx},${fy}`, outside: 'the crop' };
    return { at: `${fx},${fy}`, render: at(A, w, h, cx, cy), reference: at(B, w, h, cx, cy) };
  });
  const c = document.createElement('canvas'); c.width = w * 3; c.height = h;
  const x = c.getContext('2d'); x.drawImage(mine, 0, 0, w, h); x.drawImage(refPic, w, 0, w, h);
  const D = x.createImageData(w, h);
  for (let i = 0; i < A.length; i += 4) { for (let j = 0; j < 3; j++) D.data[i + j] = 128 + (A[i + j] - B[i + j]) * 2; D.data[i + 3] = 255; }
  x.putImageData(D, w * 2, 0);
  return { difference: +rms(A, B).toFixed(2), worst: cells.slice(0, 6), points, jpg: await toBlob(c, 'image/jpeg', 0.9) };
});

// Tunes named numbers toward the reference picture: nudges each up and down, keeps what brings
// the render closer, in smaller steps each round.
pylon.jobs.on('fit', async (a) => {
  if (!a.picture) throw new Error('It has no reference picture to fit to.');
  const ref = await loadImage(pylon.data(`objects/${a.object}/${a.picture}`));
  const [w, h] = await frameOf(a, a.kind === 'effect' ? 220 : 180);
  const B = pixels(ref, w, h);
  let list;
  if (a.kind === 'effect') { const { st } = await effectStaged(a, w, h); list = st.params; }
  else { const g = await buildModel(a.object, a.params); list = g ? g.userData.params : []; }
  const want = a.names && a.names.length ? a.names : null, skip = a.skip || [];
  const vals = Object.assign({}, a.params);
  const knobs = [];
  for (const p of list) {
    if (want && !want.includes(p.name)) continue;
    if (skip.includes(p.name)) continue;
    if (!want && (p.min == null || p.max == null)) continue; // unnamed ones without a range stay put
    const v = vals[p.name] ?? p.value;
    vals[p.name] = Array.isArray(v) ? v.slice() : v;
    const n = Array.isArray(v) ? v.length : 1;
    for (let i = 0; i < n; i++) knobs.push({ p, i: n > 1 ? i : -1, step: p.min != null && p.max != null ? (p.max - p.min) * 0.1 : Math.max(Math.abs(n > 1 ? v[i] : v) * 0.2, 0.05) });
  }
  if (!knobs.length) throw new Error(want ? `No named number called ${want.join(', ')}.` : 'No named numbers with a range to tune: give them one, like // 0.8 [0, 2].');
  const get = (k) => (k.i < 0 ? vals[k.p.name] : vals[k.p.name][k.i]);
  const put = (k, v) => { if (k.p.min != null) v = Math.min(k.p.max, Math.max(k.p.min, v)); if (k.i < 0) vals[k.p.name] = v; else vals[k.p.name][k.i] = v; };
  const score = async () => rms(pixels(await picture(Object.assign({}, a, { params: vals }), w, h), w, h), B);
  const before = await score(); let best = before, tries = 0;
  const rounds = Math.max(1, Math.min(30, a.rounds || (a.kind === 'effect' ? 8 : 3)));
  for (let r = 0; r < rounds; r++) for (const k of knobs) {
    let moved = false;
    for (const sgn of [1, -1]) {
      const old = get(k); put(k, old + sgn * k.step); tries++;
      const e = await score();
      if (e < best - 0.01) { best = e; moved = true; break; }
      put(k, old);
    }
    k.step *= moved ? 1.2 : 0.6;
  }
  const round = (v) => (Array.isArray(v) ? v.map((x) => +x.toFixed(4)) : +v.toFixed(4));
  const changed = {};
  for (const k of knobs) changed[k.p.name] = round(vals[k.p.name]);
  // Report on compare's own scale (it works small, which scores a little differently).
  const [cw, ch] = await frameOf(a, 600), CB = pixels(ref, cw, ch);
  const at600 = async (params) => +rms(pixels(await picture(Object.assign({}, a, { params }), cw, ch), cw, ch), CB).toFixed(2);
  return { before: await at600(a.params), after: best < before ? await at600(vals) : await at600(a.params), tries, params: changed };
});

// A video: an effect through its loop, or a 3D object turning once.
pylon.jobs.on('video', async (a) => {
  const fps = a.fps || 30, secs = a.duration || 6, frames = Math.round(fps * secs);
  let canvas, draw;
  if (a.kind === 'effect') {
    const [w, h] = await frameOf(a, a.size || 1080);
    const { st } = await effectStaged(a, w, h); st.duration = secs;
    canvas = st.canvas; draw = (i, t) => st.render(t);
  } else {
    const s = even(a.size || 1080);
    const { st } = await staged(a, s, s);
    const v = a.view || [0.3, 0.17, 1];
    canvas = document.createElement('canvas'); canvas.width = s; canvas.height = s;
    const x = canvas.getContext('2d');
    draw = (i, t) => { st.view(v[0] + (Math.PI * 2 * t) / secs, v[1], v[2]); st.render(); x.drawImage(st.renderer.domElement, 0, 0, s, s); };
  }
  const mp4 = await video(canvas, { fps, frames, draw });
  return { mp4, frames, seconds: secs, size: `${canvas.width}×${canvas.height}` };
});

/* ---------- The page ---------- */
const S = { view: '', id: '', obj: null, list: [], asks: pylon.agent.asks(), saved: [], stage: null, asking: false, draft: null, hover: '', dirty: 2, pic: null, err: '' };

function show(view) {
  S.view = view;
  $('home').hidden = view !== 'home';
  $('obj').hidden = view !== 'obj';
  $('back').hidden = view !== 'obj';
  $('export').hidden = view !== 'obj' || !S.stage || !S.stage.model;
  $('title').textContent = view === 'obj' && S.obj ? S.obj.title : 'Studio';
  pylon.frame.set({ title: 'Studio', meta: view === 'obj' && S.obj ? S.obj.title : '' });
}
function route() {
  const m = /^#o=([a-z0-9-]+)/.exec(location.hash);
  if (m) openObject(m[1]); else openHome();
}
addEventListener('hashchange', route);
$('back').onclick = () => { location.hash = ''; };

/* Home */
const busyIds = () => {
  const ids = new Set();
  for (const a of S.asks) if (a.state === 'queued' || a.state === 'working') for (const f of a.files || []) { const m = /^objects\/([^/]+)/.exec(f); if (m) ids.add(m[1]); }
  return ids;
};
async function openHome() {
  stopLive();
  show('home');
  try { S.list = await pylon.call('list', {}); } catch (e) { S.list = []; }
  drawHome();
}
function drawHome() {
  if (S.view !== 'home') return;
  const busy = busyIds();
  const g = $('grid');
  if (!S.list.length) {
    g.innerHTML = `<div class="ui-empty home-empty" style="grid-column: 1 / -1"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.75 13.5 4.75v6.5L8 14.25 2.5 11.25v-6.5z"/><path d="M2.5 4.75 8 7.75l5.5-3M8 7.75v6.5"/></svg><h2>No objects yet</h2><p>Describe one above, or ask for one in a task.</p></div>`;
    return;
  }
  g.innerHTML = S.list.map((o) => `<button type="button" class="card" data-id="${esc(o.id)}">
      <div class="shot${busy.has(o.id) ? ' busy' : ''}">${o.cover ? `<img src="${esc(pylon.data(o.cover))}?v=${o.changed}" alt="">` : `<div class="brief">${esc(o.brief)}</div>`}</div>
      <span class="name">${esc(o.title)}</span><span class="meta">${esc(when(o.changed))}</span></button>`).join('');
  for (const c of g.querySelectorAll('.card')) c.onclick = () => { location.hash = 'o=' + c.dataset.id; };
}
const brief = $('brief');
const grow = () => { brief.style.height = 'auto'; brief.style.height = Math.min(168, brief.scrollHeight) + 'px'; };
brief.addEventListener('input', grow);
brief.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('make').requestSubmit(); } });
$('add-pic').onclick = () => $('file').click();
$('file').onchange = () => {
  const f = $('file').files[0];
  if (!f) return;
  S.pic = f;
  $('pic').hidden = false;
  $('pic').querySelector('img').src = URL.createObjectURL(f);
  $('file').value = '';
};
$('pic').querySelector('.x').onclick = () => { S.pic = null; $('pic').hidden = true; };
$('make').onsubmit = async (e) => {
  e.preventDefault();
  const text = brief.value.trim();
  if (!text && !S.pic) { brief.focus(); return; }
  try {
    const args = { brief: text || 'Make this.' };
    if (S.pic) args.picture = S.pic;
    const r = await pylon.call('new', args);
    await pylon.agent.ask(text || 'Make this object, like the picture.', { files: [`objects/${r.id}/`], title: r.title });
    brief.value = ''; grow(); S.pic = null; $('pic').hidden = true;
    S.list = await pylon.call('list', {});
    drawHome();
  } catch (er) { pylon.toast(er.message); }
};

/* An object */
async function openObject(id) {
  let o;
  try { o = await pylon.call('show', { object: id }); } catch (e) { pylon.toast(e.message); location.hash = ''; return; }
  S.id = id; S.obj = o; S.draft = null; S.err = '';
  setAsking(false);
  show('obj');
  S.saved = await settingValues(await savedSettings());
  if (o.kind === 'effect') { startEffect(); S.loading = true; drawObject(); await loadEffect(); return; }
  startLive();
  S.loading = true; drawObject();
  await loadModel(true);
}
// An effect plays in the view, through its loop, at the reference picture's shape.
function startEffect() {
  stopLive();
  const old = $('cv'), cv = old.cloneNode(false), v = $('view');
  old.replaceWith(cv);
  S.stage = new EffectStage(cv, { width: 8, height: 8 });
  S.stage.effect = true;
  const fit = () => {
    if (!S.stage) return;
    const r = Math.min(devicePixelRatio || 1, 2), W = v.clientWidth, H = v.clientHeight, a = S.aspect || 1;
    const w = Math.min(W, H * a), h = w / a;
    S.stage.setSize(Math.round(w * r), Math.round(h * r));
    cv.style.cssText = `width:${w}px;height:${h}px;position:absolute;left:${(W - w) / 2}px;top:${(H - h) / 2}px`;
  };
  S.fit = fit;
  S.ro = new ResizeObserver(fit); S.ro.observe(v);
  const t0 = performance.now();
  const tick = () => {
    if (!S.stage) return;
    S.raf = requestAnimationFrame(tick);
    const st = S.stage; if (st.prog) st.render(((performance.now() - t0) / 1000) % st.duration);
  };
  tick();
}
async function loadEffect() {
  const st = S.stage; if (!st || !st.effect) return;
  S.err = '';
  S.aspect = 1;
  if (S.obj.picture) { try { const im = await loadImage(pylon.data(`objects/${S.id}/${S.obj.picture.split('/').pop()}`)); S.aspect = im.naturalWidth / im.naturalHeight; } catch (e) { /* square */ } }
  const src = await effectSource(S.id);
  S.loading = false;
  if (src != null) { const pr = st.load(src); if (!st.prog) S.err = pr.join('\n'); }
  st.set(S.obj.params); st.duration = S.obj.loop || 6;
  if (S.fit) S.fit();
  drawObject();
}
function startLive() {
  if (S.stage && S.stage.effect) stopLive();
  if (S.stage) return;
  // A fresh canvas each time: the last one's WebGL context was let go.
  const old = $('cv'), cv = old.cloneNode(false), v = $('view');
  old.replaceWith(cv);
  hookCanvas(cv);
  S.stage = new Stage(cv, { file: stageFile, live: true, width: v.clientWidth || 800, height: v.clientHeight || 600, pixelRatio: Math.min(devicePixelRatio || 1, 2) });
  S.stage.controls.addEventListener('change', () => { S.dirty = 2; });
  S.ro = new ResizeObserver(() => { if (!S.stage) return; S.stage.setSize(v.clientWidth, v.clientHeight); S.dirty = 2; });
  S.ro.observe(v);
  const tick = () => {
    if (!S.stage) return;
    S.raf = requestAnimationFrame(tick);
    S.stage.controls.update();
    if (S.dirty > 0) { S.dirty--; S.stage.render(); }
    drawLayer();
  };
  tick();
}
function stopLive() {
  if (!S.stage) return;
  cancelAnimationFrame(S.raf);
  S.ro.disconnect();
  S.stage.dispose(); S.stage = null; S.fit = null;
  $('cv').style.cssText = '';
  $('layer').innerHTML = '';
}
async function loadModel(first) {
  const st = S.stage;
  const keep = !first && st.model ? st.where() : null;
  let g = null;
  S.err = '';
  try { g = await buildModel(S.id, S.obj.params); } catch (e) { S.err = e.message; }
  S.loading = false;
  if (!S.stage || st !== S.stage) return;
  st.setSetting(settingNamed(S.obj.setting, S.saved)); st.ready.then(() => { S.dirty = 2; });
  if (g || !st.model) st.setModel(g);
  const v = keep || S.obj.view || { az: 0.3, el: 0.17, dist: 1 };
  if (st.model) st.view(v.az, v.el ?? 0.17, v.dist ?? 1);
  S.dirty = 2;
  drawObject();
}
function drawObject() {
  if (S.view !== 'obj') return;
  const fx = !!(S.stage && S.stage.effect);
  const has = !!(S.stage && (S.stage.model || (fx && S.stage.prog)));
  const none = $('none');
  none.hidden = has || S.loading;
  if (!has) {
    const pic = S.obj.picture ? `<img src="${esc(pylon.data(`objects/${S.id}/${S.obj.picture.split('/').pop()}`))}" alt="">` : '';
    none.innerHTML = `${pic}<p>${esc(S.obj.brief)}</p>`;
  }
  $('tools').hidden = !has || fx;
  $('help').hidden = !has || fx;
  $('export').hidden = !has;
  const s = settingNamed(S.obj.setting, S.saved);
  $('sw').style.background = swatchOf(s);
  $('sname').textContent = s.name;
  $('view').classList.toggle('light', !fx && lightBg(s));
  let er = $('view').querySelector('.error');
  if (S.err) { if (!er) { er = document.createElement('div'); er.className = 'error'; $('view').appendChild(er); } er.textContent = S.err; }
  else if (er) er.remove();
  drawBusy();
}

/* Asking for a change on a part */
const partOf = (a) => { const t = S.obj && S.obj.title; return t && a.title && a.title.startsWith(t + ' › ') ? a.title.slice(t.length + 3) : ''; };
const mine = (a) => (a.files || []).some((f) => f.startsWith(`objects/${S.id}/`)) && (a.state === 'queued' || a.state === 'working' || a.state === 'needs');
function drawBusy() {
  if (S.view !== 'obj') return;
  // A change about the whole object (no part): a ring around the view.
  $('view').classList.toggle('busy', S.asks.some((a) => mine(a) && a.state === 'working' && !partOf(a)));
}
function setAsking(on) {
  if (on && window.ui) ui.closeMenu();
  S.asking = on;
  $('ask').classList.toggle('on', on);
  $('ask').setAttribute('aria-pressed', String(on));
  $('view').classList.toggle('asking', on);
  $('hint').hidden = !on;
  if (!on) S.hover = '';
}
$('ask').onclick = () => { S.draft = null; setAsking(!S.asking); };
addEventListener('keydown', (e) => {
  if (S.view !== 'obj') return;
  const typing = /^(INPUT|TEXTAREA)$/.test((e.target && e.target.tagName) || '');
  if (e.key === 'Escape') { if (S.draft) { S.draft = null; } else setAsking(false); return; }
  if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'c' || e.key === 'C') && S.stage && S.stage.model) { e.preventDefault(); S.draft = null; setAsking(!S.asking); }
});
let down = null, lastPick = 0;
function hookCanvas(cv) {
const at = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
cv.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
cv.addEventListener('pointermove', (e) => {
  if (!S.asking || S.draft || !S.stage) return;
  const now = performance.now();
  if (now - lastPick < 60) return; // raycasting thousands of bricks: not on every move
  lastPick = now;
  const p = at(e); S.hover = S.stage.pick(p.x, p.y);
});
cv.addEventListener('pointerleave', () => { S.hover = ''; });
cv.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) { down = null; return; }
  down = null;
  if (!S.asking || !S.stage) return;
  const p = at(e);
  const part = S.stage.pick(p.x, p.y);
  if (!part) return;
  S.draft = { part, text: '' };
  setAsking(false);
  S.hover = '';
  drawComposer(true);
});
}
function drawComposer(focus) {
  const layer = $('layer');
  let c = layer.querySelector('.composer');
  if (!S.draft) { if (c) c.remove(); return; }
  if (!c) {
    c = document.createElement('div');
    c.className = 'composer';
    c.innerHTML = `<div class="on"></div><textarea class="ui-field" aria-label="What should change?" placeholder="What should change?"></textarea>
      <div class="row"><span class="who">The agent starts on it</span><button type="button" class="ui-button quiet sm" data-act="cancel">Cancel</button><button type="button" class="ui-button primary sm" data-act="ask">Ask <span class="ui-kbd">↵</span></button></div>`;
    layer.appendChild(c);
    const ta = c.querySelector('textarea');
    ta.addEventListener('input', () => { S.draft.text = ta.value; });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
    c.querySelector('[data-act=cancel]').onclick = () => { S.draft = null; };
    c.querySelector('[data-act=ask]').onclick = send;
  }
  c.querySelector('.on').textContent = `On ${S.draft.part}`;
  if (focus) setTimeout(() => c.querySelector('textarea').focus(), 0);
}
async function send() {
  const d = S.draft;
  if (!d || !d.text.trim()) { const ta = $('layer').querySelector('.composer textarea'); if (ta) ta.focus(); return; }
  const v = $('view').getBoundingClientRect();
  const key = slug(d.part) || 'part';
  ringEl(d.part); // there before Pylon looks for it
  try {
    await pylon.agent.ask(d.text.trim(), {
      files: [`objects/${S.id}/`],
      title: `${S.obj.title} › ${d.part}`,
      picture: { x: v.left, y: v.top, w: v.width, h: v.height },
      ring: `[data-ring="${key}"]`,
    });
    S.draft = null;
  } catch (e) { pylon.toast(e.message); }
}
// An element over each part with a change waiting or being made: Pylon rings it, and it follows
// the part as the object turns (none while the part is out of view).
function ringEl(part) {
  const key = slug(part) || 'part';
  let el = $('layer').querySelector(`[data-ring="${key}"]`);
  if (!el) { el = document.createElement('div'); el.className = 'ringel'; el.dataset.ring = key; el.dataset.part = part; $('layer').appendChild(el); }
  return el;
}
function drawLayer() {
  const st = S.stage, layer = $('layer');
  if (!st) return;
  const want = new Set();
  for (const a of S.asks) if (mine(a)) { const p = partOf(a); if (p) want.add(p); }
  if (S.draft) want.add(S.draft.part);
  for (const el of layer.querySelectorAll('.ringel')) if (!want.has(el.dataset.part)) el.remove();
  for (const p of want) {
    const el = ringEl(p), r = st.model ? st.partRect(p) : null;
    el.style.cssText = r ? `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px` : 'width:0;height:0';
  }
  // The part under the pointer while asking, and the part a draft is about.
  const hp = S.draft ? S.draft.part : S.hover;
  let hl = layer.querySelector('.hl');
  const r = hp && st.model ? st.partRect(hp) : null;
  if (r && (S.asking || S.draft)) {
    if (!hl) { hl = document.createElement('div'); hl.className = 'hl'; hl.innerHTML = '<span class="tag"></span>'; layer.prepend(hl); }
    hl.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
    hl.querySelector('.tag').textContent = hp;
    hl.querySelector('.tag').hidden = !!S.draft;
  } else if (hl) hl.remove();
  drawComposer(false);
  const c = layer.querySelector('.composer');
  if (c && r) {
    const W = layer.clientWidth, H = layer.clientHeight;
    const x = Math.max(8, Math.min(r.x, W - 288));
    let y = r.y + r.h + 8;
    if (y + c.offsetHeight > H - 70) y = Math.max(8, r.y - c.offsetHeight - 8);
    c.style.left = x + 'px'; c.style.top = y + 'px';
  }
}

/* Setting and Export menus */
$('setting').onclick = async (e) => {
  const btn = e.currentTarget;
  S.draft = null; setAsking(false);
  S.saved = await settingValues(await savedSettings());
  const cur = settingNamed(S.obj.setting, S.saved).name;
  ui.menu(btn, BUILT_IN.concat(S.saved).map((s) => ({
    icon: `<span class="sw" style="background:${esc(swatchOf(s))}"></span>`,
    label: s.name,
    detail: s.name === cur ? '✓' : '',
    run: async () => {
      S.obj.setting = s.name;
      if (S.stage) { S.stage.setSetting(s); S.dirty = 2; S.stage.ready.then(() => { S.dirty = 2; }); }
      drawObject();
      try { await pylon.call('setting', { object: S.id, use: s.name }); } catch (er) { pylon.toast(er.message); }
    },
  })), { className: 'settings-menu' });
};
const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
// A video, made by the export function (it writes it into the object's export/ folder).
async function downloadVideo() {
  pylon.toast('Making the video…');
  try {
    const r = await pylon.call('export', { object: S.id, as: 'mp4' });
    const rel = `objects/${S.id}/export/${r.file.split('/').pop()}`;
    download(await (await fetch(pylon.data(rel), { cache: 'no-store' })).blob(), r.file.split('/').pop());
  } catch (er) { pylon.toast(er.message); }
}
// The finished picture: rendered with WebGPU from the angle on screen (slower, cleaner).
async function renderPicture() {
  const st = S.stage; if (!st || !st.model) return;
  const v = st.where();
  pylon.toast('Rendering…');
  try {
    const r = await pylon.call('export', { object: S.id, as: 'png', renderer: 'webgpu', view: `${v.az.toFixed(3)},${v.el.toFixed(3)},${v.dist.toFixed(3)}` });
    const name = r.file.split('/').pop();
    download(await (await fetch(pylon.data(`objects/${S.id}/export/${name}`), { cache: 'no-store' })).blob(), name);
  } catch (er) { pylon.toast(er.message); }
}
$('export').onclick = (e) => {
  if (S.stage && S.stage.effect) {
    ui.menu(e.currentTarget, [
      { label: 'Picture', detail: 'PNG, as it looks now', run: async () => { download(await toBlob(S.stage.grab(), 'image/png'), `${slug(S.obj.title) || 'studio'}.png`); } },
      { label: 'Video', detail: 'MP4, through its loop', run: downloadVideo },
    ]);
    return;
  }
  ui.menu(e.currentTarget, [
    { label: 'Picture', detail: 'PNG, as it looks now', run: async () => {
      const st = S.stage; if (!st || !st.model) return;
      const keep = st.where(), w = st.w, h = st.h;
      st.setSize(w * 2, h * 2); st.view(keep.az, keep.el, keep.dist);
      const c = st.grab();
      st.setSize(w, h); st.view(keep.az, keep.el, keep.dist); S.dirty = 2;
      download(await toBlob(c, 'image/png'), `${slug(S.obj.title) || 'studio'}.png`);
    } },
    { label: 'Render', detail: 'Best quality picture, this angle', run: renderPicture },
    { label: 'Video', detail: 'MP4, turning once', run: downloadVideo },
    { label: 'Model', detail: 'GLB, for other 3D apps', run: async () => {
      try {
        const g = await buildModel(S.id, S.obj.params);
        const buf = await new GLTFExporter().parseAsync(g, { binary: true });
        download(new Blob([buf], { type: 'model/gltf-binary' }), `${slug(S.obj.title) || 'studio'}.glb`);
      } catch (er) { pylon.toast(er.message); }
    } },
  ]);
};

/* Changes from outside */
let again = null;
pylon.on('data.changed', ({ files }) => {
  clearTimeout(again);
  again = setTimeout(async () => {
    if (S.view === 'home') { try { S.list = await pylon.call('list', {}); } catch (e) { /* keep */ } drawHome(); return; }
    if (S.view !== 'obj') return;
    const fs = files || [];
    const ours = (f) => f.startsWith(`objects/${S.id}/`);
    if (fs.some((f) => f.startsWith('settings/'))) S.saved = await settingValues(await savedSettings());
    if (fs.some((f) => ours(f) && f.endsWith('object.json'))) { try { S.obj = await pylon.call('show', { object: S.id }); } catch (e) { location.hash = ''; return; } show('obj'); }
    if (S.stage && S.stage.effect) { if (fs.some((f) => ours(f) && /\/(effect\.glsl|object\.json|picture\.\w+)$/.test(f))) await loadEffect(); return; }
    if (fs.some((f) => ours(f) && /\/(model\.js|object\.json)$/.test(f)) || fs.some((f) => f.startsWith('settings/'))) await loadModel(false);
  }, 150);
});
pylon.on('asks', ({ list }) => { S.asks = list; drawHome(); drawBusy(); });
pylon.on('open', ({ item }) => { if (item) location.hash = 'o=' + item; });

if (!pylon.jobs.hidden) route();
