// Studio's page: home (describe an object; the objects), an object in a live 3D view (spin, zoom,
// pick its Setting, point at a part and ask for a change), and the jobs its functions hand it
// (render, check, measure, export) in a hidden copy of this page.
import * as THREE from './three/three.module.js';
import { GLTFExporter } from './three/addons/exporters/GLTFExporter.js';
import { Stage, toBlob } from './stage.js';
import { makeKit } from './kit.js';
import { MATERIALS } from './materials.js';
import { BUILT_IN, DEFAULT_SETTING, swatchOf } from './settings.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const slug = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const when = (t) => { if (!t) return ''; const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); };

/* ---------- The model and its Setting ---------- */
// Builds objects/<id>/model.js. null when there's none yet.
async function buildModel(id) {
  const url = pylon.data(`objects/${id}/model.js`);
  const head = await fetch(url, { method: 'HEAD', cache: 'no-store' }).catch(() => null);
  if (!head || !head.ok) return null;
  let mod;
  try { mod = await import(`${url}?v=${Date.now()}${Math.random().toString(36).slice(2, 6)}`); }
  catch (e) { throw new Error(`model.js doesn’t load: ${e.message}`); }
  if (typeof mod.build !== 'function') throw new Error('model.js needs export function build(k, THREE) { … }.');
  const k = makeKit({ file: (p) => pylon.data(`objects/${id}/${String(p).replace(/^\/+/, '')}`) });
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
  const g = await buildModel(a.object);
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
pylon.jobs.on('render', async (a) => {
  const size = a.size || 1200;
  const { st, g, S } = await staged(a, a.sheet ? 600 : size, a.sheet ? 600 : size);
  const c = a.sheet ? await st.sheet(4, 3, size) : await st.grab();
  const out = { setting: S.name, renderer: st.gpu ? 'webgpu' : 'webgl', parts: g.userData.parts.map((p) => `${p.name}: ${p.materials.join(', ')}${p.textures.length ? ` (${p.textures.join(', ')})` : ''}`), problems: g.userData.problems };
  if (a.png) out.png = await toBlob(c, 'image/png'); else out.jpg = await toBlob(c, 'image/jpeg', 0.92);
  return out;
});
pylon.jobs.on('check', async (a) => {
  let g;
  try { g = await buildModel(a.object); } catch (e) { return { parts: [], problems: [e.message] }; }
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
    problems: g.userData.problems.concat(g.userData.parts.length === 1 && g.userData.parts[0].name === 'Model' ? ['Name its parts with k.part("Name"): people point at parts by name.'] : []),
  };
});
pylon.jobs.on('measure', async (a) => {
  const { st } = await staged(a, 800, 800);
  const [x0, y0, x1, y1] = a.region;
  const rgb = st.sample(x0, y0, x1, y1);
  st.off = new Set();
  return { rgb, hex: '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join(''), without: a.without || [] };
});
pylon.jobs.on('glb', async (a) => {
  const g = await buildModel(a.object);
  if (!g) throw new Error('It has no model.js yet.');
  const buf = await new GLTFExporter().parseAsync(g, { binary: true });
  return { glb: buf };
});
pylon.jobs.on('library', async () => ({
  materials: Object.entries(MATERIALS).map(([name, m]) => ({ name, about: m.about })),
  settings: BUILT_IN,
}));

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
    g.innerHTML = `<div class="ui-empty home-empty" style="grid-column: 1 / -1"><b>No objects yet</b><span>Describe one above, or ask for one in a task.</span></div>`;
    return;
  }
  g.innerHTML = S.list.map((o) => `<button type="button" class="card" data-id="${esc(o.id)}">
      <div class="shot${busy.has(o.id) ? ' busy' : ''}">${o.cover ? `<img src="${esc(pylon.data(o.cover))}?v=${o.changed}" alt="">` : `<div class="brief">${esc(o.brief)}</div>`}</div>
      <span class="name">${esc(o.title)}</span><span class="meta">${esc(when(o.changed))}</span></button>`).join('');
  for (const c of g.querySelectorAll('.card')) c.onclick = () => { location.hash = 'o=' + c.dataset.id; };
}
const brief = $('brief');
const grow = () => { brief.style.height = 'auto'; brief.style.height = Math.min(160, brief.scrollHeight) + 'px'; };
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
  startLive();
  S.loading = true; drawObject();
  await loadModel(true);
}
function startLive() {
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
  S.stage.dispose(); S.stage = null;
  $('layer').innerHTML = '';
}
async function loadModel(first) {
  const st = S.stage;
  const keep = !first && st.model ? st.where() : null;
  let g = null;
  S.err = '';
  try { g = await buildModel(S.id); } catch (e) { S.err = e.message; }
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
  const has = !!(S.stage && S.stage.model);
  const none = $('none');
  none.hidden = has || S.loading;
  if (!has) {
    const pic = S.obj.picture ? `<img src="${esc(pylon.data(`objects/${S.id}/${S.obj.picture.split('/').pop()}`))}" alt="">` : '';
    none.innerHTML = `${pic}<p>${esc(S.obj.brief)}</p>`;
  }
  $('tools').hidden = !has;
  $('help').hidden = !has;
  $('export').hidden = !has;
  const s = settingNamed(S.obj.setting, S.saved);
  $('sw').style.background = swatchOf(s);
  $('sname').textContent = s.name;
  $('view').classList.toggle('light', lightBg(s));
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
$('export').onclick = (e) => {
  ui.menu(e.currentTarget, [
    { label: 'Picture', detail: 'PNG, as it looks now', run: async () => {
      const st = S.stage; if (!st || !st.model) return;
      const keep = st.where(), w = st.w, h = st.h;
      st.setSize(w * 2, h * 2); st.view(keep.az, keep.el, keep.dist);
      const c = st.grab();
      st.setSize(w, h); st.view(keep.az, keep.el, keep.dist); S.dirty = 2;
      download(await toBlob(c, 'image/png'), `${slug(S.obj.title) || 'studio'}.png`);
    } },
    { label: 'Model', detail: 'GLB, for other 3D apps', run: async () => {
      try {
        const g = await buildModel(S.id);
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
    if (fs.some((f) => ours(f) && /\/(model\.js|object\.json)$/.test(f)) || fs.some((f) => f.startsWith('settings/'))) await loadModel(false);
  }, 150);
});
pylon.on('asks', ({ list }) => { S.asks = list; drawHome(); drawBusy(); });
pylon.on('open', ({ item }) => { if (item) location.hash = 'o=' + item; });

if (!pylon.jobs.hidden) route();
