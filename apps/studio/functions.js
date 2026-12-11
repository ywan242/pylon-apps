// Studio's functions: its objects (data/objects/<id>/), its Settings (data/settings/), and the work
// only the page can do (render, check, measure, export) handed to it with ctx.page.run.

const slug = (s, n) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, n || 40).replace(/-+$/, '');
const who = (ctx) => (ctx.by.agent ? `${ctx.by.name} · ${ctx.by.agent}` : ctx.by.name);
const idOk = (id) => { if (!/^[a-z0-9-]{1,60}$/.test(String(id || ''))) throw new Error(`“${id}” isn’t an object id. pyl studio list shows them.`); return id; };
const abs = (ctx, rel) => (ctx.dataDir ? `${ctx.dataDir}/${rel}` : `data/${rel}`);

async function objectOf(ctx, id) {
  idOk(id);
  const o = await ctx.data.read(`objects/${id}/object.json`, null);
  if (!o) throw new Error(`No object “${id}”. pyl studio list shows them.`);
  return o;
}
async function savedSettings(ctx) {
  const out = [];
  for (const n of await ctx.data.list('settings')) {
    if (!n.endsWith('.json')) continue;
    const s = await ctx.data.read(`settings/${n}`, null);
    if (s && s.name) out.push(s);
  }
  return out;
}
// A view by name, or "az,el,dist" (radians, and 1 frames the whole object).
const VIEWS = { front: [0.3, 0.17, 1], back: [0.3 + Math.PI, 0.17, 1], left: [0.3 - Math.PI / 2, 0.17, 1], right: [0.3 + Math.PI / 2, 0.17, 1], top: [0.3, 1.2, 1], close: [0.3, 0.25, 0.55] };
function viewOf(v, own) {
  if (!v) return own && typeof own.az === 'number' ? [own.az, own.el ?? 0.17, own.dist ?? 1] : VIEWS.front;
  const s = String(v).trim().toLowerCase();
  if (VIEWS[s]) return VIEWS[s];
  const n = s.split(/[\s,]+/).map(Number);
  if (n.length >= 2 && n.every((x) => Number.isFinite(x))) return [n[0], n[1], n[2] || 1];
  throw new Error(`“${v}” isn’t a view: front, back, left, right, top, close, or "az,el,dist" in radians.`);
}
// What the page needs to draw an object of either kind: a 3D model (model.js) or an effect
// (effect.glsl), with its named numbers and reference picture.
async function base(ctx, id, o) {
  const files = await ctx.data.list(`objects/${id}`);
  return { object: id, kind: files.includes('effect.glsl') && !files.includes('model.js') ? 'effect' : 'model', empty: !files.includes('effect.glsl') && !files.includes('model.js'), params: o.params || {}, picture: o.picture || '', duration: o.loop || 6 };
}
async function job(ctx, name, args) {
  const r = await ctx.page.run(name, args);
  if (r && r.error) throw new Error(r.error);
  return r;
}

const GUIDE = `Studio: 3D objects and effects you make for the person, finished like product shots
or motion graphics.

The person only says what they want ("a brick holiday tree with warm lights", "this mug in
brushed steel") and looks at the result. You make the model, choose every material and the
Setting, and render, look and fix until it looks like a finished product photo. They never pick
materials or tune lights; don't ask them to.

FIRST, WHICH KIND
A thing with a shape, lit in a scene (a mug, a tree, a product) is a 3D MODEL (model.js, the
kit below). A designed graphic, where every glow, line and edge sits where it was put (a glowing
orb, a light streak, a loop of light, an abstract mark, a gradient) is an EFFECT (effect.glsl,
pyl studio new --kind effect; see EFFECTS). If the person's picture looks drawn rather than
photographed, make an effect: lighting a scene until it looks like a drawing fights you at every
step.

MAKING ONE
1. The object: the person may have made it from Studio's home (you were given its folder), or
   make it: pyl studio new --brief "…" [--title "…"] [--picture @look.png]. A picture shows how it
   should look: match it.
2. Write objects/<id>/model.js (pyl studio show <id> gives the path):
     export function build(k, THREE) {
       k.part('Body', { material: 'ceramic/glaze', color: '#f2efe8' });
       k.lathe(0, 0, 0, [[0, 0], [4, 0], [4.2, 9], [3.9, 9.2]], null);
       k.part('Handle', { material: 'ceramic/glaze' });
       k.tube([[4, 7, 0], [6, 6, 0], [6, 3, 0], [4, 2, 0]], 0.5, null);
     }
   Name every part as a person would ("Star", "Bulbs", "Handle", "Base"): people point at parts
   by these names, and each part has its own material.
3. pyl studio check <id>: fix every problem it lists.
4. pyl studio render <id>: open the picture it gives and look hard. pyl studio render <id> --sheet
   shows 12 angles; one angle hides problems (a star that's a thin blade from the side).
5. Fix the biggest problem first. Decide whether it's the MODEL (shape, parts, colors,
   materials: edit model.js) or the SETTING (light, background, glow, finish: pick another, or
   save your own). Mixing them up wastes rounds. When your eyes disagree with a picture, measure:
   pyl studio measure <id> --region "0.4,0.3,0.6,0.5" [--without bloom]. With a reference
   picture, compare against it every round (MATCHING A PICTURE).
6. Repeat until it looks right, not a fixed count (stop by 20 rounds). Keep short notes in
   objects/<id>/notes.md so later changes build on them.
7. Pick the Setting that suits it: pyl studio setting <id> --use "Warm glow". Then
   pyl studio render <id> once more: the main view with its own Setting is the picture home shows.

MATCHING A PICTURE
pyl studio compare <id> saves render | reference | difference and says how far off it is (under 8
is close, over 25 is far), which regions are most off and how (brighter, darker, bluer), and with
--points "0.4,0.35; 0.12,0.5" both pictures' colors at those spots. Work like this:
- Measure the reference before writing anything: where things sit, how wide, how bright, which
  colors. Before anything is made, compare reads the reference alone: --points "0.4,0.35; …", or
  --grid "0.1,0.3,0.9,0.3,17,1" for a row of 17 points (good for finding edges). Build to those
  numbers, not to your memory of the picture.
- Line up the framing first (the object's position and size): everything else compares wrong
  until it matches. For a model: --view "az,el,dist"; for an effect: its own coordinates.
- Then the biggest region the comparison names; then the next. To judge a thin line or a sharp
  edge, --crop "0.3,0.25,0.7,0.45" compares just that part at the reference's full size.
- Name the numbers you tune (NAMED NUMBERS); pyl studio fit <id> tunes the ones with a range
  toward the picture and keeps what helps. It finds values, not ideas: when it stops improving,
  the shape is wrong, so change the shader or model. It moves one number at a time, so numbers
  that only work together (a curve's height and where it peaks) are yours to set. Thin lines
  score badly when a pixel off, and fit will dim or blur them: leave those out (--skip rim, or
  write them without a [min, max]) and judge them by eye and by --points.

NAMED NUMBERS
Numbers worth tuning get a name, a default and a range. In a model:
  const glow = k.param('glow', 1.2, [0, 3], 'how bright the loop glows');
In an effect, a uniform with a comment (EFFECTS). pyl studio set <id> lists them;
pyl studio set <id> --value glow=0.9 --value tint=#ffeedd sets them (kept in object.json);
--reset goes back to the defaults. Values kept by set or fit win over the defaults in the file:
after changing a default, --reset, or your change won't show.

EFFECTS (effect.glsl)
A shader in Shadertoy's shape, drawn for every pixel:
  uniform float glow;    // 0.8 [0, 2] how bright the glow is
  uniform vec3 tint;     // #ffeedd the light's color
  void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 q = (fragCoord - 0.5 * iResolution.xy) / iResolution.y;   // centred, y up
    float d = length(q) - 0.3;
    vec3 c = tint * glow * exp(-abs(d) * 60.0);
    fragColor = vec4(1.0 - exp(-c), 1.0);   // a soft tone curve: bright adds up without clipping
  }
iResolution (pixels), iTime (seconds) and iDuration (its loop: 6 s, or pyl studio set <id>
--loop 8). Use iTime / iDuration for motion, so the last frame meets the first. Its frame takes
the reference picture's shape. Build it in layers, one function each (background, body, edges,
lights), each from what you measured. pyl studio check <id> gives compile errors with line
numbers and flags named numbers it doesn't use (often a local variable with the same name).
pyl studio render <id> --time 2 shows one moment; --sheet twelve through the loop.

VIDEO
pyl studio export <id> --as mp4 [--seconds 6] [--fps 30] [--size 1080]: an effect through its
loop, or a model turning once. It's written into the object's export/ folder.

A CHANGE ON A PART
The person points at a part and asks ("make the star glass"). The ask names the object and the
part as "<Object> › <Part>". Change that part (its material, color or shape), render a view where
it's clear (--view close, or "az,el,dist" facing it), check it looks right, and say in a line
what you did. Keep the part's name, so the person's pin stays on it.

THE KIT (k)
Units: 1 = one stud (8 mm). Brick methods take y in plates (a plate 0.4, a brick 3 plates).
k.param(name, default, [min, max], about): a named number (NAMED NUMBERS).
  k.part(name, { material, color, roughness, metalness, glow })   everything after belongs to it
  Bricks: k.brick(x, y, z, w, d, h=3, color, o)  k.plate  k.tile  k.stud(x, y, z, color)
    k.branch(cx, y, cz, angle, len, w, droop, color, o) → tip   k.leaf(…) → tip
    k.sphere(x, y, z, r, color)  k.cylinder(x, y, z, r, hPlates, color, { rTop })  k.cone
    k.bauble  k.bulb(x, y, z, angle, color)  k.candyCane  k.snowflake  k.bow  k.star(x, y, z, r, depth, color, { angle, spill })
    k.glowAt(x, y, z, weight, color)   lights what's near (bulbs and stars do this already)
  Shapes (plain units, y too; use these, not the brick ones, outside brick models):
    k.ball(x, y, z, r, color)   centre    k.rod(x, y, z, r, h, color, { rTop })   bottom centre
    k.roundBox(x, y, z, w, h, d, radius, color, o)  (bottom centre)
    k.lathe(x, y, z, [[r, y], …], color)   turned around y: cups, vases, bottles, lamps
    k.tube([[x, y, z], …], r, color, { closed, colors })   handles, cables, rails, neon
    k.ribbon([[x, y, z], …], width, color, { closed, twist, around, colors })   a flat band, both
      sides; around: [x, y, z] lays it flat round that point, with no folds
    k.mesh(geometry, color, o)   any THREE geometry, already placed; a 'color' attribute colors
      it, glow included; o.sides: 2 for thin surfaces seen from both sides
  colors: ['#ff4fa8', '#4a86ff', …] fades along a tube or ribbon (round the loop when closed).
  A glowing tube or ribbon lights what's near it in its own colors; spill: n sets how far and how
  strongly (0 turns it off; 1.5 or so reaches the inside of a glass shell around it).
  Colors: names (red, white, gold, darkGreen, transYellow, …), '#rrggbb' or 0xrrggbb. With
  color null, the material's own color is used.
  Per piece, o.material overrides the part's material; o.glow makes it glow.
The model is fitted to the view whatever its size; real proportions keep it believable.

MATERIALS (pyl studio materials)
Choose what the real thing would be made of: plastic/brick, plastic/matte, plastic/soft-touch,
plastic/clear, metal/polished, metal/brushed, metal/gold, metal/chrome, paint/gloss,
ceramic/glaze, ceramic/matte, glass/clear, glass/frosted, wood/oak, wood/walnut, fabric/cloth,
paper/matte, rubber, stone/concrete, light (glows), light/soft (soft light with feathered edges that adds up where it overlaps: light
trails, glows, haze; best on ribbons). A part's color tints its material. Glass also takes
dispersion (a color fringe) and iridescence (a soap-film sheen), 0–1.

TEXTURES
When a surface needs real detail (wood grain, stone, woven fabric, worn leather) or a print (a
label, a pattern, a logo of the person's own), give the part a picture on top of its material:
  pyl image make "Seamless tileable walnut wood grain, flat top-down, even light, no shadows,
    fills the frame" --size square --out <the object's folder>/textures/walnut.png
  k.part('Coaster', { material: 'wood/walnut', texture: 'textures/walnut.png', tile: 6 })
- By default it's laid on from three sides in model space, so it works on any shape with no
  seams to unwrap; tile is the picture's size in studs (default 8). Grain follows the picture's
  horizontal: make it run the way the real grain would.
- A print that wraps a shape (a label around a mug or a can): make flat artwork, wide, filling
  the frame, and add wrap: 'uv' (repeat: [u, v] to tile it); lathe shapes wrap around once.
  A print on only part of a surface is a part of its own: a thin lathe band or a box just over it.
- Say the exact color and tone in the picture's description ("dark chocolate brown walnut, not
  reddish"): pictures drift warm. Fix a small drift with color, which tints the texture.
- color tints the texture (leave it null to keep the picture's own colors); the material still
  gives the shine (wood/walnut vs paint/gloss over the same picture).
- Each picture takes tens of seconds and counts against the person's plan: make the few the
  object needs, reuse one across parts, and only when a plain material can't do it.
- check lists each part's textures and any missing file.

SETTINGS (pyl studio settings)
Built in: Studio white (soft light on a white sweep), Warm glow (late sun on a wooden table,
bokeh behind), Dark studio (rim lights on black, a glossy floor), Night glass (floating on
near-black, no floor: for glass and soft light). Leave out ground.color for no floor. To make one, save
data/settings/<name>.json: copy pyl studio settings --name "Studio white" and change it; give it a
name and a one-line about. light.rimLight outlines edges from behind; ground.color adds a table or
floor (ground.texture: a picture in data/settings/, e.g. "settings/slate.jpg"; ground.size: how far
it reaches); background.at moves the bright spot; bokeh and bokehAt put soft lights behind.

LESSONS
- Less gloss reads as more color: strong clear coats turn colors pastel.
- Many glowing parts merge into haze: dim them (glow: 0.4) rather than adding light.
- Glass on a plain background looks like white plastic; something glowing inside makes it read
  as glass. Give a glowing part front: [x, y, z] (its centre) to keep it brightest facing you.
- Metals need something to reflect: Dark studio suits them more than Studio white.
- For the final picture, --renderer webgpu gives cleaner edges; work in the default.
- Make things generic: don't recreate a specific commercial product or set.`;

exports.guide = async () => GUIDE;

exports.list = async (args, ctx) => {
  const out = [];
  for (const id of await ctx.data.list('objects')) {
    const o = await ctx.data.read(`objects/${id}/object.json`, null);
    if (!o) continue;
    const shots = await ctx.data.list(`objects/${id}/shots`);
    out.push({ id, title: o.title, brief: o.brief, setting: o.setting, made: o.made, changed: o.changed || o.made, cover: (() => { const c = shots.includes('cover.jpg') ? 'cover.jpg' : shots.find((f) => /^main.*\.jpg$/.test(f)); return c ? `objects/${id}/shots/${c}` : ''; })() });
  }
  return out.sort((a, b) => b.changed - a.changed);
};

exports.show = async ({ object }, ctx) => {
  const o = await objectOf(ctx, object);
  const files = await ctx.data.list(`objects/${object}`);
  const shots = await ctx.data.list(`objects/${object}/shots`);
  return Object.assign({ id: object }, o, {
    folder: abs(ctx, `objects/${object}`),
    kind: files.includes('effect.glsl') && !files.includes('model.js') ? 'effect' : 'model',
    model: files.includes('model.js') ? abs(ctx, `objects/${object}/model.js`) : files.includes('effect.glsl') ? undefined : '(none yet: write model.js here, or effect.glsl for an effect)',
    effect: files.includes('effect.glsl') ? abs(ctx, `objects/${object}/effect.glsl`) : undefined,
    picture: o.picture ? abs(ctx, `objects/${object}/${o.picture}`) : '',
    shots: shots.map((n) => abs(ctx, `objects/${object}/shots/${n}`)),
    notes: files.includes('notes.md') ? abs(ctx, `objects/${object}/notes.md`) : '',
    setting: files.includes('effect.glsl') && !files.includes('model.js') ? undefined : o.setting, // Settings light models; an effect draws its own
  });
};

function pictureExt(b) {
  if (!b || b.length < 4) return '';
  if (b[0] === 0x89 && b[1] === 0x50) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg';
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) return 'webp';
  if (b[0] === 0x47 && b[1] === 0x49) return 'gif';
  return '';
}
exports.new = async ({ brief, title, picture, setting, kind }, ctx) => {
  const effect = String(kind || 'model').toLowerCase() === 'effect';
  if (kind && !['model', 'effect'].includes(String(kind).toLowerCase())) throw new Error('--kind model (a 3D object, the default) or --kind effect (a picture drawn by a shader).');
  brief = String(brief || '').trim();
  if (!brief && !(picture && (picture.bytes || picture).length)) throw new Error('Say what to make: --brief "…" (and --picture @look.png if you have one).');
  if (!title) {
    // The thing itself: "A ceramic mug with a speckled glaze, on a coaster" → "Ceramic mug".
    const words = (brief || 'New object').replace(/[.!?;:,].*$/s, '')
      .replace(/^(please\s+)?((make|build|create|model|design)\s+(me\s+)?)?/i, '')
      .replace(/\s+(with|on|in|that|which|for|made|sitting|standing|under|from|of a|like)\b.*$/i, '')
      .replace(/^(an?|the|some)\s+/i, '').split(/\s+/).slice(0, 5).join(' ') || 'New object';
    title = words.charAt(0).toUpperCase() + words.slice(1);
  }
  title = String(title).trim().slice(0, 80);
  const have = new Set(await ctx.data.list('objects'));
  let id = slug(title) || 'object', n = 2;
  while (have.has(id)) id = `${slug(title) || 'object'}-${n++}`;
  const o = { title, brief, setting: setting || 'Studio white', made: Date.now(), changed: Date.now(), by: who(ctx) };
  const pic = picture && (picture.bytes || picture);
  if (pic && pic.length) {
    const ext = pictureExt(pic);
    if (!ext) throw new Error('The picture should be a PNG, JPEG, WebP or GIF.');
    await ctx.data.write(`objects/${id}/picture.${ext}`, pic);
    o.picture = `picture.${ext}`;
  }
  await ctx.data.write(`objects/${id}/object.json`, o);
  ctx.emit('object.added', { object: id, title });
  if (effect) return { id, title, folder: abs(ctx, `objects/${id}`), next: `Write ${abs(ctx, `objects/${id}/effect.glsl`)} (pyl studio guide: Effects), then pyl studio check ${id}, pyl studio render ${id}${o.picture ? ` and pyl studio compare ${id}` : ''}.` };
  return { id, title, folder: abs(ctx, `objects/${id}`), next: `Write ${abs(ctx, `objects/${id}/model.js`)}, then pyl studio check ${id} and pyl studio render ${id}${o.picture ? ` and pyl studio compare ${id}` : ''}.` };
};

const rendererOf = (r) => {
  const s = String(r || 'webgl').toLowerCase();
  if (s !== 'webgl' && s !== 'webgpu') throw new Error('--renderer webgl or --renderer webgpu.');
  return s;
};
exports.render = async ({ object, view, sheet, setting, size, renderer, time }, ctx) => {
  const o = await objectOf(ctx, object);
  const b = await base(ctx, object, o);
  if (b.kind === 'effect') {
    const px = Math.max(128, Math.min(2400, Math.round(size || (sheet ? 400 : 1200))));
    const r = await job(ctx, 'render', Object.assign(b, { sheet: !!sheet, size: px, time: +time || 0 }));
    const file = `objects/${object}/shots/${sheet ? 'sheet' : time ? `t${slug(String(time))}` : 'main'}.jpg`;
    await ctx.data.write(file, r.jpg);
    if (!sheet && !time) await ctx.data.write(`objects/${object}/shots/cover.jpg`, r.jpg);
    return { picture: abs(ctx, file), params: r.params.length ? r.params : undefined, problems: r.problems.length ? r.problems : undefined, look: sheet ? `Twelve moments through its ${b.duration}s loop.` : o.picture ? `Look at it, then pyl studio compare ${object} to see how far it is from the reference.` : 'Open the picture and look hard; fix the biggest problem first.' };
  }
  const rd = rendererOf(renderer);
  const v = viewOf(view, o.view);
  const px = Math.max(256, Math.min(2400, Math.round(size || (sheet ? 300 : 1200))));
  const r = await job(ctx, 'render', Object.assign(b, { view: v, sheet: !!sheet, setting: setting || o.setting, saved: await savedSettings(ctx), size: px, renderer: rd }));
  const name = (sheet ? 'sheet' : (view ? slug(String(view)) || 'view' : 'main') + (setting ? '-' + slug(setting) : '')) + (rd === 'webgpu' ? '-webgpu' : '');
  const file = `objects/${object}/shots/${name}.jpg`;
  await ctx.data.write(file, r.jpg);
  if (!sheet && !view && !setting && rd === 'webgl') await ctx.data.write(`objects/${object}/shots/cover.jpg`, r.jpg);
  return { picture: abs(ctx, file), setting: r.setting, parts: r.parts, problems: r.problems.length ? r.problems : undefined, look: 'Open the picture and look hard; fix the biggest problem first.' };
};

exports.check = async ({ object }, ctx) => {
  const o = await objectOf(ctx, object);
  const r = await job(ctx, 'check', await base(ctx, object, o));
  return Object.assign(r, { ok: !r.problems.length });
};

exports.measure = async ({ object, region, without, view, setting }, ctx) => {
  const o = await objectOf(ctx, object);
  const q = String(region || '').split(/[\s,]+/).map(Number);
  if (q.length !== 4 || q.some((x) => !(x >= 0 && x <= 1))) throw new Error('--region is "x0,y0,x1,y1", fractions of the picture from its top left (0 to 1).');
  const off = (without || []).map(String);
  const OK = ['bloom', 'dof', 'ao', 'grade', 'glow', 'spill', 'shadow', 'reflection', 'beams'];
  const bad = off.filter((x) => !OK.includes(x));
  if (bad.length) throw new Error(`--without takes ${OK.join(', ')}.`);
  return job(ctx, 'measure', Object.assign(await base(ctx, object, o), { region: q, without: off, view: viewOf(view, o.view), setting: setting || o.setting, saved: await savedSettings(ctx) }));
};

// The render next to the person's reference picture: how far off, where, and colors at points.
// "x,y; x,y" → [[x,y], …], saying which one is wrong.
const pointsOf = (points, grid) => {
  const out = [];
  for (const part of String(points || '').split(';').map((t) => t.trim()).filter(Boolean)) {
    const p = part.split(/[\s,]+/).map(Number);
    if (p.length !== 2 || p.some((v) => !(v >= 0 && v <= 1))) throw new Error(`--points: “${part}” isn’t a point. Each is x,y in fractions of the picture from its top left (0 to 1), separated by ;`);
    out.push(p);
  }
  if (grid) {
    const g = String(grid).split(/[\s,]+/).map(Number);
    if (g.length !== 6 || g.slice(0, 4).some((v) => !(v >= 0 && v <= 1)) || !(g[4] >= 1 && g[5] >= 1) || g[4] * g[5] > 400) throw new Error('--grid is "x0,y0,x1,y1,nx,ny": a box in fractions (0 to 1) and how many points across and down (up to 400 in all).');
    const [x0, y0, x1, y1, nx, ny] = g;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out.push([+(x0 + (nx > 1 ? ((x1 - x0) * i) / (nx - 1) : 0)).toFixed(4), +(y0 + (ny > 1 ? ((y1 - y0) * j) / (ny - 1) : 0)).toFixed(4)]);
  }
  return out;
};
exports.compare = async ({ object, points, grid, crop, view, setting, size, time }, ctx) => {
  const o = await objectOf(ctx, object);
  if (!o.picture) throw new Error(`${o.title} has no reference picture. Add one to its folder as picture.png (and "picture": "picture.png" in object.json), or make it with pyl studio new --picture.`);
  const pts = pointsOf(points, grid);
  let box = null;
  if (crop) {
    box = String(crop).split(/[\s,]+/).map(Number);
    if (box.length !== 4 || box.some((v) => !(v >= 0 && v <= 1)) || box[2] <= box[0] || box[3] <= box[1]) throw new Error('--crop is "x0,y0,x1,y1", fractions of the picture from its top left (0 to 1).');
  }
  const b = await base(ctx, object, o);
  if (b.empty) {
    if (!pts.length) throw new Error(`Nothing is made yet, so there's only the reference to read: give --points or --grid to get its colors.`);
    const r = await job(ctx, 'compare', Object.assign(b, { points: pts, referenceOnly: true }));
    return { reference: abs(ctx, `objects/${object}/${o.picture}`), size: r.size, points: r.points };
  }
  const r = await job(ctx, 'compare', Object.assign(b, { points: pts, crop: box, size: Math.max(200, Math.min(1200, Math.round(size || 600))), time: +time || 0, view: viewOf(view, o.view), setting: setting || o.setting, saved: await savedSettings(ctx) }));
  const file = `objects/${object}/shots/compare${box ? '-crop' : ''}.jpg`;
  await ctx.data.write(file, r.jpg);
  return { picture: abs(ctx, file), shows: `render | reference | difference${box ? `, of ${box.join(',')} at the reference's full size` : ''} (grey where they match, light where the render is brighter, dark where it is darker)`, difference: r.difference, scale: 'typical difference per color channel, 0 to 255: under 8 is close, over 25 is far', worst: r.worst, points: pts.length ? r.points : undefined };
};

// Named numbers: show them, or set them by name.
const parseValue = (v) => {
  v = String(v).trim();
  if (/^#[0-9a-f]{3,6}$/i.test(v)) { const h = v.slice(1).length === 3 ? v.slice(1).replace(/./g, '$&$&') : v.slice(1); const n = parseInt(h, 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255].map((x) => +x.toFixed(4)); }
  const n = v.split(/\s*,\s*/).map(Number);
  if (!n.length || n.some((x) => !Number.isFinite(x))) throw new Error(`“${v}” isn’t a number, a list of numbers (0.2,0.4,1) or a color (#ffeedd).`);
  return n.length === 1 ? n[0] : n;
};
exports.set = async ({ object, value, reset, loop }, ctx) => {
  const o = await objectOf(ctx, object);
  const b = await base(ctx, object, o);
  const known = (await job(ctx, 'check', b)).params || [];
  o.params = reset ? {} : Object.assign({}, o.params);
  for (const kv of value || []) {
    const m = /^\s*([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(String(kv));
    if (!m) throw new Error(`“${kv}” isn’t name=value.`);
    if (/\s\w+\s*=/.test(m[2])) throw new Error(`“${kv}”: one name=value per --value, like --value a=1 --value b=2.`);
    if (!known.some((p) => p.name === m[1])) throw new Error(`${o.title} has no named number “${m[1]}”${known.length ? `: ${known.map((p) => p.name).join(', ')}` : ''}.`);
    o.params[m[1]] = parseValue(m[2]);
  }
  if (loop != null) { if (!(loop > 0 && loop <= 60)) throw new Error('--loop is the loop’s length in seconds, up to 60.'); o.loop = +loop; }
  o.changed = Date.now();
  await ctx.data.write(`objects/${object}/object.json`, o);
  ctx.emit('object.changed', { object });
  const now = (await job(ctx, 'check', Object.assign(b, { params: o.params }))).params || [];
  return { params: now.map((p) => ({ name: p.name, value: p.value, range: p.min != null ? [p.min, p.max] : undefined, about: p.about || undefined })), loop: b.kind === 'effect' ? o.loop || 6 : undefined };
};

// Tunes named numbers toward the reference picture and keeps the result.
exports.fit = async ({ object, only, skip, rounds, view, setting }, ctx) => {
  const o = await objectOf(ctx, object);
  if (!o.picture) throw new Error(`${o.title} has no reference picture to fit to.`);
  const b = await base(ctx, object, o);
  const r = await job(ctx, 'fit', Object.assign(b, { names: (only || []).map(String), skip: (skip || []).map(String), rounds: +rounds || 0, view: viewOf(view, o.view), setting: setting || o.setting, saved: await savedSettings(ctx) }));
  if (r.after < r.before) {
    o.params = Object.assign({}, o.params, r.params); o.changed = Date.now();
    await ctx.data.write(`objects/${object}/object.json`, o);
    ctx.emit('object.changed', { object });
  }
  return { difference: { before: r.before, after: r.after }, kept: r.after < r.before ? r.params : 'nothing: no change brought it closer', tries: r.tries, next: `pyl studio compare ${object} to look. Fitting tunes numbers one at a time, not shapes: if it stops improving, the shader or model needs a different idea, not other values. Kept values override the defaults in the file (pyl studio set ${object} --reset to drop them).` };
};

exports.materials = async (args, ctx) => (await job(ctx, 'library', {})).materials;

// The built-in Settings (their values are in the page: page/settings.js).
const BUILT_IN = [
  { name: 'Studio white', about: 'Soft light on a white sweep' },
  { name: 'Warm glow', about: 'Late sun on a wooden table' },
  { name: 'Dark studio', about: 'Rim lights on black' },
];
exports.settings = async ({ name }, ctx) => {
  const saved = await savedSettings(ctx);
  const all = BUILT_IN.map((s) => Object.assign({ builtIn: true }, s)).concat(saved);
  if (name) {
    const s = all.find((x) => x.name.toLowerCase() === String(name).toLowerCase());
    if (!s) throw new Error(`No Setting “${name}”: ${all.map((x) => x.name).join(', ')}.`);
    if (!s.builtIn) return s;
    return (await job(ctx, 'library', {})).settings.find((x) => x.name === s.name);
  }
  return all.map((s) => ({ name: s.name, about: s.about || '', builtIn: !!s.builtIn }));
};

exports.setting = async ({ object, use }, ctx) => {
  const o = await objectOf(ctx, object);
  const saved = await savedSettings(ctx);
  const names = BUILT_IN.map((s) => s.name).concat(saved.map((s) => s.name));
  const name = names.find((n) => n.toLowerCase() === String(use || '').toLowerCase());
  if (!name) throw new Error(`No Setting “${use}”: ${names.join(', ')}.`);
  o.setting = name; o.changed = Date.now();
  await ctx.data.write(`objects/${object}/object.json`, o);
  ctx.emit('object.changed', { object });
  return `${o.title} is shown under ${name}.`;
};

exports.export = async ({ object, as, size, renderer, seconds, fps, view }, ctx) => {
  const o = await objectOf(ctx, object);
  const kind = String(as || '').toLowerCase();
  if (!['glb', 'png', 'mp4'].includes(kind)) throw new Error('--as png, --as mp4 or --as glb.');
  const b = await base(ctx, object, o);
  const fname = slug(o.title) || object;
  if (kind === 'mp4') {
    const secs = +seconds || (b.kind === 'effect' ? b.duration : 6), rate = Math.round(+fps || 30);
    if (!(secs > 0 && secs <= 60)) throw new Error('--seconds is up to 60.');
    if (![24, 25, 30, 60].includes(rate)) throw new Error('--fps 24, 25, 30 or 60.');
    const r = await job(ctx, 'video', Object.assign(b, { duration: secs, fps: rate, size: Math.max(256, Math.min(2160, Math.round(size || 1080))), view: viewOf('', o.view), setting: o.setting, saved: await savedSettings(ctx), renderer: rendererOf(renderer) }));
    await ctx.data.write(`objects/${object}/export/${fname}.mp4`, r.mp4);
    return { file: abs(ctx, `objects/${object}/export/${fname}.mp4`), seconds: r.seconds, frames: r.frames, size: r.size, shows: b.kind === 'effect' ? 'the effect through its loop' : 'the object turning once', check: b.kind === 'effect' ? `pyl studio render ${object} --sheet shows twelve of its frames.` : undefined };
  }
  if (b.kind === 'effect' && kind === 'glb') throw new Error('An effect is a picture, not a 3D model: --as png or --as mp4.');
  if (kind === 'png' && b.kind === 'effect') {
    const r = await job(ctx, 'render', Object.assign(b, { size: Math.max(512, Math.min(4096, Math.round(size || 2048))), png: true }));
    await ctx.data.write(`objects/${object}/export/${fname}.png`, r.png);
    return { file: abs(ctx, `objects/${object}/export/${fname}.png`) };
  }
  if (kind === 'glb') {
    const r = await job(ctx, 'glb', b);
    await ctx.data.write(`objects/${object}/export/${fname}.glb`, r.glb);
    return { file: abs(ctx, `objects/${object}/export/${fname}.glb`) };
  }
  const r = await job(ctx, 'render', Object.assign(b, { view: viewOf(view, o.view), setting: o.setting, saved: await savedSettings(ctx), size: Math.max(512, Math.min(4096, Math.round(size || 2048))), png: true, renderer: rendererOf(renderer) }));
  await ctx.data.write(`objects/${object}/export/${fname}.png`, r.png);
  return { file: abs(ctx, `objects/${object}/export/${fname}.png`) };
};

exports.remove = async ({ object }, ctx) => {
  const o = await objectOf(ctx, object);
  await ctx.data.remove(`objects/${object}`);
  return `Deleted ${o.title}.`;
};

exports.checkData = async ({ files }, ctx) => {
  const bad = [];
  const saved = await savedSettings(ctx);
  const names = new Set(BUILT_IN.map((s) => s.name.toLowerCase()).concat(saved.map((s) => s.name.toLowerCase())));
  for (const f of files || []) {
    const m = /^objects\/([^/]+)\/object\.json$/.exec(f);
    if (m) {
      if (!/^[a-z0-9-]{1,60}$/.test(m[1])) bad.push(`objects/${m[1]}: an object's folder name is its id: lowercase letters, digits and dashes.`);
      const o = await ctx.data.read(f, null);
      if (o && o.setting && !names.has(String(o.setting).toLowerCase())) bad.push(`${f}: no Setting “${o.setting}” (built in, or in settings/).`);
      if (o && o.picture && !(await ctx.data.list(`objects/${m[1]}`)).includes(o.picture)) bad.push(`${f}: its picture “${o.picture}” isn’t in its folder.`);
    }
    const s = /^settings\/([^/]+)\.json$/.exec(f);
    if (s) {
      const v = await ctx.data.read(f, null);
      if (v && v.name && slug(v.name) !== s[1]) bad.push(`${f}: name it ${slug(v.name)}.json (its name in lowercase with dashes).`);
    }
  }
  return bad;
};
