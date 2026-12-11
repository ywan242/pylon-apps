// The kit a model's code builds with (model.js: export function build(k, THREE)). Everything is in
// named parts (k.part('Star', { material: 'light' })) so a person can point at one and the agent can
// change one part's material without touching the rest.
//
// Units: 1 = one stud (8 mm). Brick methods take y in plates (a plate is 0.4, a brick 3 plates);
// shape methods (roundBox, lathe, tube, mesh) take plain units for y too.
import * as THREE from './three/three.module.js';
import { RoundedBoxGeometry } from './three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from './three/addons/utils/BufferGeometryUtils.js';
import { makeMaterial, MATERIALS, DEFAULT_MATERIAL } from './materials.js';

export const COLORS = {
  white: 0xf4f4f4, black: 0x1b1b1d, red: 0xc91a09, darkRed: 0x720e0f, yellow: 0xf2cd37, orange: 0xfe8a18,
  green: 0x237841, brightGreen: 0x4b9f4a, darkGreen: 0x184632, lime: 0xbbe90b, blue: 0x0055bf, lightBlue: 0x5a93db,
  brown: 0x583927, reddishBrown: 0x582a12, tan: 0xe4cd9e, gray: 0xa0a5a9, darkGray: 0x6c6e68, gold: 0xd4a640,
  transYellow: 0xf5cd2f, transOrange: 0xf08f1c, transClear: 0xfcfcfc,
};
const P = 0.4, STUD_R = 0.3, STUD_H = 0.17;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const WARM = 0xffb85c; // the light bulbs and stars spill unless told otherwise

const studGeo = mergeGeometries([
  new THREE.CylinderGeometry(STUD_R, STUD_R, STUD_H * 0.8, 24, 1, true).translate(0, -STUD_H * 0.1, 0).toNonIndexed(),
  new THREE.CylinderGeometry(STUD_R - 0.04, STUD_R, STUD_H * 0.2, 24, 1, false).translate(0, STUD_H * 0.4, 0).toNonIndexed(),
]);

// o.file(path): the URL of a file in the object's folder (its textures).
export function makeKit(o = {}) {
  const fileUrl = o.file || ((p) => p);
  const parts = new Map();      // name → { name, material, color, o, inst: Map, meshes: [] }
  const geos = new Map();
  const spills = [];            // [position, weight, color]: glowing things that light what's near them
  const problems = [];
  const params = [];            // its named numbers: k.param
  const values = o.params || {};
  let cur = null;
  const col = (c) => (c == null ? null : typeof c === 'string' ? (COLORS[c] ?? new THREE.Color(c).getHex()) : c);
  const geo = (key, make) => { if (!geos.has(key)) geos.set(key, make()); return geos.get(key); };
  const part = () => { if (!cur) kit.part('Model'); return cur; };
  // Which material a piece gets: its own, else its part's; glow and metal flags pick one too.
  const matKey = (color, o = {}) => {
    const p = part();
    const lit = p.material && MATERIALS[p.material] && MATERIALS[p.material].glow; // the part's own light (light, light/soft)
    let name = o.material || (o.glow ? (lit ? p.material : 'light') : o.metal ? (col(color) === COLORS.gold ? 'metal/gold' : 'metal/polished') : p.material) || DEFAULT_MATERIAL;
    if (!MATERIALS[name]) { problems.push(`Part “${p.name}”: no material “${name}”.`); name = DEFAULT_MATERIAL; }
    const c = col(color) ?? col(p.color);
    const adj = {};
    for (const k of ['roughness', 'metalness', 'clearcoat', 'transmission', 'thickness', 'ior', 'sheen', 'anisotropy', 'opacity', 'iridescence', 'dispersion']) { const v = o[k] ?? p.o[k]; if (typeof v === 'number') adj[k] = v; }
    const glow = o.glow ?? p.o.glow;
    if (glow != null) adj.glow = glow;
    if ((o.sides ?? p.o.sides) === 2) adj.double = true;
    if (o.feather) adj.feather = o.feather;
    const front = o.front ?? p.o.front;
    if (Array.isArray(front)) adj.front = front.slice(0, 3).map(Number);
    // A picture on the surface: texture (a file in the object's folder), tile (its size in studs),
    // wrap 'uv' to follow the shape's own UVs (a label around a mug) with repeat [u, v].
    const tex = o.texture ?? p.o.texture;
    if (tex) {
      adj.texture = String(tex);
      const tile = o.tile ?? p.o.tile, wrap = o.wrap ?? p.o.wrap, rep = o.repeat ?? p.o.repeat;
      if (typeof tile === 'number' && tile > 0) adj.tile = tile;
      if (wrap === 'uv') adj.wrap = 'uv';
      if (Array.isArray(rep)) adj.repeat = rep.slice(0, 2).map(Number);
    }
    return JSON.stringify([name, c, adj]);
  };
  const put = (gkey, make, color, m, o) => {
    const p = part(), k = gkey + '|' + matKey(color, o);
    if (!p.inst.has(k)) p.inst.set(k, { geo: geo(gkey, make), mat: matKey(color, o), matrices: [] });
    p.inst.get(k).matrices.push(m);
  };
  const add = (g, color, o) => { part().meshes.push([g, matKey(color, o)]); };
  const studsOn = (matrix, nw, nd, top, color, o) => {
    for (let i = 0; i < nw; i++) for (let j = 0; j < nd; j++) put('stud', () => studGeo, color, matrix.clone().multiply(new THREE.Matrix4().makeTranslation(i + 0.5 - nw / 2, top + STUD_H / 2, j + 0.5 - nd / 2)), o);
  };
  const trs = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V(1, 1, 1));
  const merged = (list) => mergeGeometries(list.map((p) => (p.index ? p.toNonIndexed() : p)));
  // A color partway (t, 0–1) along a list of colors spaced evenly; closed loops come back round.
  const along = (colors, t, closed) => {
    const cs = colors.map((c) => new THREE.Color(col(c)));
    if (cs.length === 1) return cs[0];
    const n = closed ? cs.length : cs.length - 1, x = Math.min(0.99999, Math.max(0, t)) * n, i = Math.floor(x);
    return cs[i % cs.length].clone().lerp(cs[(i + 1) % cs.length], x - i);
  };
  // Color a geometry along its length (its uv.x runs 0–1 from start to end).
  const paint = (g, colors, closed) => {
    const uv = g.attributes.uv, c = new Float32Array(uv.count * 3);
    for (let i = 0; i < uv.count; i++) { const k = along(colors, uv.getX(i), closed); c.set([k.r, k.g, k.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  };
  // Is a piece with these options glowing (its own glow, its part's, or the light material)?
  const glowing = (o) => {
    const p = part(), lit = p.material && MATERIALS[p.material] && MATERIALS[p.material].glow, name = o.material || (o.glow && !lit ? 'light' : p.material);
    return !!(o.glow ?? p.o.glow ?? (name && MATERIALS[name] && MATERIALS[name].glow));
  };
  // A glowing line lights what's near it, in its own colors: a spill every stud or so.
  const spillAlong = (curve, color, o, closed) => {
    if (!glowing(o) || o.spill === 0) return;
    const n = Math.max(2, Math.min(32, Math.round(curve.getLength())));
    for (let i = 0; i < n; i++) {
      const t = closed ? i / n : i / (n - 1);
      const c = o.colors ? along(o.colors, t, closed) : new THREE.Color(col(color) ?? col(part().color) ?? WARM);
      spills.push([curve.getPointAt(t), (o.spill ?? 0.5), c]);
    }
  };

  const kit = {
    // A named number: its value from the object's own (object.json "params", set with
    // pyl studio set or tuned with pyl studio fit), else the default. range: [min, max].
    param(name, value, range, about) {
      name = String(name);
      const r = Array.isArray(range) ? range.map(Number) : [null, null];
      if (!params.some((q) => q.name === name)) params.push({ name, type: 'float', value: +value, min: r[0], max: r[1], about: about || '' });
      const v = values[name];
      return typeof v === 'number' && Number.isFinite(v) ? v : +value;
    },
    COLORS, THREE,
    // Start (or go back to) a named part. Everything added after belongs to it.
    // o: { material, color, roughness, metalness, glow, … } for the whole part.
    part(name, o = {}) {
      name = String(name || 'Model').trim() || 'Model';
      if (!parts.has(name)) parts.set(name, { name, material: null, color: null, o: {}, inst: new Map(), meshes: [] });
      cur = parts.get(name);
      if (o.material) cur.material = o.material;
      if (o.color != null) cur.color = o.color;
      cur.o = Object.assign({}, cur.o, o);
      return name;
    },

    // ---- Bricks (y in plates) ----
    // A brick or plate: min corner (x, z), bottom y; w x d studs; h in plates. o.studs false = tile.
    brick(x, y, z, w, d, h = 3, color, o = {}) {
      const m = trs(x + w / 2, y * P + h * P / 2, z + d / 2, 0, o.rotY || 0, 0);
      put(`box${w}|${d}|${h}`, () => new RoundedBoxGeometry(w - 0.02, h * P - 0.01, d - 0.02, 2, Math.min(0.06, h * P / 4)), color, m, o);
      if (o.studs !== false) studsOn(m, Math.max(1, Math.floor(w + 0.01)), Math.max(1, Math.floor(d + 0.01)), h * P / 2, color, o);
    },
    plate(x, y, z, w, d, color, o) { kit.brick(x, y, z, w, d, 1, color, o); },
    tile(x, y, z, w, d, color, o) { kit.brick(x, y, z, w, d, 1, color, Object.assign({ studs: false }, o)); },
    stud(x, y, z, color, o) { put('stud', () => studGeo, color, trs(x, y * P + STUD_H / 2, z), o); },
    // A branch plate reaching out from (cx, y, cz) at angle, tipped down by droop, ending in a
    // slope. Returns its tip.
    branch(cx, y, cz, angle, len, w, droop, color, o = {}) {
      const base = new THREE.Matrix4().makeTranslation(cx, y * P, cz)
        .multiply(new THREE.Matrix4().makeRotationY(-angle))
        .multiply(new THREE.Matrix4().makeRotationZ(-droop))
        .multiply(new THREE.Matrix4().makeTranslation((o.start || 0) + len / 2, P / 2, 0));
      put(`box${len}|${w}|1`, () => new RoundedBoxGeometry(len - 0.02, P - 0.01, w - 0.02, 2, 0.06), color, base, o);
      studsOn(base, Math.floor(len + 0.01), Math.floor(w + 0.01), P / 2, color, o);
      put(`wedge${w}`, () => {
        const s = new THREE.Shape([new THREE.Vector2(0, -P / 2), new THREE.Vector2(1, -P / 2), new THREE.Vector2(0, P / 2)]);
        return new THREE.ExtrudeGeometry(s, { depth: w - 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 }).translate(0, 0, -(w - 0.06) / 2);
      }, color, base.clone().multiply(new THREE.Matrix4().makeTranslation(len / 2, 0, 0)), o);
      return V(len / 2 + 0.6, -P / 2, 0).applyMatrix4(base);
    },
    // A pointed leaf plate, like branch. Returns its tip.
    leaf(cx, y, cz, angle, len, w, droop, color, o = {}) {
      const base = new THREE.Matrix4().makeTranslation(cx, y * P, cz)
        .multiply(new THREE.Matrix4().makeRotationY(-angle))
        .multiply(new THREE.Matrix4().makeRotationZ(-droop))
        .multiply(new THREE.Matrix4().makeTranslation(o.start || 0, 0, 0));
      put(`leaf${len}|${w}`, () => {
        const h = w / 2, sh = new THREE.Shape();
        sh.moveTo(0, -h * 0.55); sh.quadraticCurveTo(len * 0.45, -h * 1.25, len, 0); sh.quadraticCurveTo(len * 0.45, h * 1.25, 0, h * 0.55); sh.lineTo(0, -h * 0.55);
        const g = new THREE.ExtrudeGeometry(sh, { depth: P - 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.05, bevelSegments: 2, curveSegments: 10 });
        g.rotateX(Math.PI / 2); g.translate(0, P - 0.04, 0);
        return g;
      }, color, base, o);
      put('stud', () => studGeo, color, base.clone().multiply(new THREE.Matrix4().makeTranslation(0.5, P + STUD_H / 2, 0)), o);
      return V(len, 0, 0).applyMatrix4(base);
    },
    // Round things, y in plates: (x, y, z) is the centre (sphere) or the bottom (cylinder, cone).
    sphere(x, y, z, r, color, o = {}) { put('sphere', () => new THREE.SphereGeometry(1, 32, 20), color, new THREE.Matrix4().compose(V(x, y * P, z), new THREE.Quaternion(), V(r, r * (o.sy || 1), r)), o); },
    cylinder(x, y, z, r, hPlates, color, o = {}) { const g = new THREE.CylinderGeometry(o.rTop ?? r, r, hPlates * P, 48); g.translate(x, y * P + hPlates * P / 2, z); add(g, color, o); },
    cone(x, y, z, r, hPlates, color, o = {}) { kit.cylinder(x, y, z, r, hPlates, color, Object.assign({ rTop: 0 }, o)); },
    // A bauble with a gold cap, hanging from (x, y, z).
    bauble(x, y, z, r, color, o = {}) {
      kit.sphere(x, y - (r + 0.05) / P, z, r, color, o);
      put('cap', () => new THREE.CylinderGeometry(0.11, 0.13, 0.12, 16), 'gold', trs(x, y * P - 0.04, z), { material: 'metal/gold' });
    },
    // A light bulb in a socket, pointing out at angle. It glows and lights what's near it.
    bulb(x, y, z, angle, color = 'transYellow', o = {}) {
      const m = trs(x, y * P, z, 0, -angle, -Math.PI / 2 + 0.6);
      put('socket', () => new THREE.CylinderGeometry(0.13, 0.13, 0.18, 16).translate(0, 0.09, 0), 'darkGreen', m, { material: 'plastic/brick' });
      put('bulb', () => new THREE.SphereGeometry(0.2, 20, 14).scale(1, 1.4, 1).translate(0, 0.42, 0), color, m, Object.assign({ material: 'light', glow: o.glow ?? 1 }, o));
      spills.push([V(0, 0.42, 0).applyMatrix4(m), o.spill ?? 1, new THREE.Color(WARM)]);
    },
    candyCane(x, y, z, h, angle = 0, o = {}) {
      const r = h * 0.22, pts = [];
      for (let i = 0; i <= 10; i++) pts.push(V(0, (h * i) / 10, 0));
      for (let i = 1; i <= 14; i++) { const a = Math.PI - (i / 14) * Math.PI; pts.push(V(r + r * Math.cos(a), h + r * Math.sin(a), 0)); }
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, h * 0.075, 14, false);
      const uv = g.attributes.uv, c = new Float32Array(uv.count * 3), red = new THREE.Color(COLORS.red), wht = new THREE.Color(COLORS.white);
      for (let i = 0; i < uv.count; i++) { const s = (uv.getX(i) * 9 + uv.getY(i)) % 1; const k = s < 0.45 ? red : wht; c.set([k.r, k.g, k.b], i * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      g.applyMatrix4(trs(x, y * P, z, o.tilt || 0, -angle, 0));
      add(g, 0xffffff, Object.assign({ vertexColors: true }, o));
    },
    snowflake(x, y, z, r, angle = 0, color = 'white', o = {}) {
      const list = [new THREE.CylinderGeometry(r * 0.22, r * 0.22, 0.12, 6).rotateX(Math.PI / 2)];
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        list.push(new RoundedBoxGeometry(r, r * 0.17, 0.12, 1, 0.03).translate(r / 2, 0, 0).rotateZ(a));
        for (const s of [-1, 1]) list.push(new RoundedBoxGeometry(r * 0.4, r * 0.13, 0.1, 1, 0.025).translate(r * 0.2, 0, 0).rotateZ(s * 0.8).translate(r * 0.58, 0, 0).rotateZ(a));
      }
      const g = merged(list); g.applyMatrix4(trs(x, y * P, z, 0, -angle + Math.PI / 2, 0));
      add(g, color, o);
    },
    bow(x, y, z, s, color, angle = 0, o = {}) {
      const loop = (side) => new THREE.TorusGeometry(s * 0.3, s * 0.1, 10, 24).scale(1, 0.75, 0.7).translate(side * s * 0.32, s * 0.1, 0).rotateZ(side * -0.25);
      const list = [loop(-1), loop(1), new THREE.SphereGeometry(s * 0.15, 16, 12)];
      for (const side of [-1, 1]) list.push(new RoundedBoxGeometry(s * 0.18, s * 0.5, s * 0.07, 1, 0.02).translate(0, -s * 0.25, 0).rotateZ(side * 0.45));
      const g = merged(list); g.applyMatrix4(trs(x, y * P, z, 0, -angle, 0));
      add(g, color, o);
    },
    // A faceted five-point star facing o.angle. It glows if its part's material is light.
    star(x, y, z, r, depth, color, o = {}) {
      const pos = [], ring = [];
      for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.46 : r; ring.push(V(Math.cos(a) * rr, Math.sin(a) * rr, 0)); }
      for (const side of [1, -1]) for (let i = 0; i < 10; i++) {
        const a = ring[i], b = ring[(i + 1) % 10], [p, q] = side > 0 ? [a, b] : [b, a];
        pos.push(0, 0, side * depth, p.x, p.y, p.z, q.x, q.y, q.z);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      g.applyMatrix4(trs(x, y * P, z, 0, -(o.angle || 0), 0));
      add(g, color, o);
      if (o.spill) spills.push([V(x, y * P, z), o.spill, new THREE.Color(WARM)]);
    },
    // A point that lights what's near it (warm unless given a color); weight scales its reach and strength.
    glowAt(x, y, z, w = 1, color) { spills.push([V(x, y * P, z), w, new THREE.Color(col(color) ?? WARM)]); },

    // ---- Shapes (plain units, y too) ----
    // A box with rounded edges, bottom centre at (x, y, z).
    roundBox(x, y, z, w, h, d, radius, color, o = {}) {
      const g = new RoundedBoxGeometry(w, h, d, 4, Math.min(radius, w / 2, h / 2, d / 2));
      g.applyMatrix4(trs(x, y + h / 2, z, o.rotX || 0, o.rotY || 0, o.rotZ || 0)); add(g, color, o);
    },
    // A shape turned around the y axis through (x, z): points are [radius, y] from bottom to top.
    lathe(x, y, z, points, color, o = {}) {
      const g = new THREE.LatheGeometry(points.map(([r, yy]) => new THREE.Vector2(Math.max(0, r), yy)), o.segments || 96);
      g.translate(x, y, z); add(g, color, o);
    },
    // A ball, centre (x, y, z), radius r. o.sy squashes it.
    ball(x, y, z, r, color, o = {}) { kit.sphere(x, y / P, z, r, color, o); },
    // A rod standing on (x, y, z), radius r, height h; o.rTop tapers it (0: a cone).
    rod(x, y, z, r, h, color, o = {}) { kit.cylinder(x, y / P, z, r, h / P, color, o); },
    // A tube along points [[x, y, z], …] with radius r. o.colors: a gradient along it.
    tube(points, r, color, o = {}) {
      const closed = !!o.closed, curve = new THREE.CatmullRomCurve3(points.map((p) => V(...p)), closed);
      const g = new THREE.TubeGeometry(curve, o.segments || Math.max(96, points.length * 4), r, 16, closed);
      if (o.colors) paint(g, o.colors, closed);
      add(g, o.colors ? 0xffffff : color, o);
      spillAlong(curve, color, o, closed);
    },
    // A flat band along points, width wide, seen from both sides. o.twist: half-turns along it;
    // o.around: [x, y, z] lays it flat round that point (no folds); o.colors: a gradient along
    // it; o.closed joins the ends.
    ribbon(points, width, color, o = {}) {
      const closed = !!o.closed, curve = new THREE.CatmullRomCurve3(points.map((p) => V(...p)), closed);
      const n = o.segments || Math.max(200, points.length * 6), fr = curve.computeFrenetFrames(n, closed);
      const pos = [], uv = [], idx = [], tw = (o.twist || 0) * Math.PI, around = o.around ? V(...o.around) : null;
      for (let i = 0; i <= n; i++) {
        const t = i / n, p = curve.getPointAt(t), a = tw * t + (o.angle || 0);
        let N = fr.normals[i], B = fr.binormals[i];
        if (around) { // the band lies across the direction to the centre, like a sash round it
          N = p.clone().sub(around).normalize(); B = new THREE.Vector3().crossVectors(fr.tangents[i], N).normalize();
          [N, B] = [B, N];
        }
        const side = N.clone().multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)).multiplyScalar(width / 2);
        for (const s of [1, -1]) { const q = p.clone().addScaledVector(side, s); pos.push(q.x, q.y, q.z); uv.push(t, s > 0 ? 1 : 0); }
        if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      if (o.colors) paint(g, o.colors, closed);
      add(g, o.colors ? 0xffffff : color, Object.assign({ sides: 2, feather: 'uv' }, o));
      spillAlong(curve, color, o, closed);
    },
    // Any three.js geometry, already placed. A 'color' attribute colors it (and its glow);
    // o.sides: 2 shows both sides of thin surfaces.
    mesh(geometry, color, o = {}) { add(geometry, color, o); },

    build() {
      const group = new THREE.Group(), mats = new Map(), lights = [], loads = [], texs = new Map(), tris = [];
      // Where the object stands (the stage's turntable): pictures stay put on it as it turns.
      const triM = { value: new THREE.Matrix4() };
      // Each picture loads once; its parts start on plain white and get it when it's in.
      const wc = document.createElement('canvas'); wc.width = wc.height = 4; const wg = wc.getContext('2d'); wg.fillStyle = '#fff'; wg.fillRect(0, 0, 4, 4);
      const white = new THREE.CanvasTexture(wc); white.wrapS = white.wrapT = THREE.RepeatWrapping;
      const textureOf = (path, uv, rep, use) => {
        const k = path + (uv ? '|uv' + rep : '');
        if (!texs.has(k)) {
          const rec = { users: [] };
          texs.set(k, rec);
          loads.push(new THREE.TextureLoader().loadAsync(fileUrl(path)).then((t) => {
            t.colorSpace = uv ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
            if (uv && rep) t.repeat.set(rep[0] || 1, rep[1] || 1);
            t.needsUpdate = true;
            for (const fn of rec.users) fn(t);
          }, () => { problems.push(`No picture at ${path} (texture): make it first, e.g. pyl image make "…" --out <its folder>/${path}`); }));
        }
        texs.get(k).users.push(use);
      };
      const matOf = (key) => {
        if (!mats.has(key)) {
          const [name, c, adj] = JSON.parse(key);
          let m;
          try { m = makeMaterial(name, c, adj); } catch (e) { problems.push(e.message); m = makeMaterial(DEFAULT_MATERIAL, c, adj); }
          if (adj.texture) {
            if (adj.wrap === 'uv') { m.map = white; textureOf(adj.texture, true, adj.repeat, (t) => { m.map = t; }); }
            else {
              m.map = null; m.userData.tri = { tile: adj.tile || 8, u: { uTri: { value: white }, uTile: { value: adj.tile || 8 }, uTriM: triM } }; tris.push(m.userData.tri);
              const u = m.userData.tri.u; textureOf(adj.texture, false, null, (t) => { u.uTri.value = t; });
            }
            m.color.set(c == null ? 0xffffff : c);
            m.userData.texture = adj.texture;
            m.needsUpdate = true;
          }
          if (m.userData.glow) lights.push(m);
          mats.set(key, m);
        }
        return mats.get(key);
      };
      for (const p of parts.values()) {
        const pg = new THREE.Group(); pg.name = p.name; pg.userData.part = p.name;
        for (const { geo: g, mat, matrices } of p.inst.values()) {
          const im = new THREE.InstancedMesh(g, matOf(mat), matrices.length);
          matrices.forEach((m, i) => im.setMatrixAt(i, m));
          im.castShadow = im.receiveShadow = true; im.userData.part = p.name; pg.add(im);
          im.computeBoundingBox(); im.computeBoundingSphere();
        }
        for (const [g, mat] of p.meshes) {
          const m = new THREE.Mesh(g, matOf(mat));
          if (JSON.parse(mat)[2].vertexColors || g.attributes.color) {
            const base = m.material; m.material = base.clone(); m.material.vertexColors = true; m.material.color.set(0xffffff);
            if (base.userData.tri) m.material.userData.tri = base.userData.tri;
            if (m.material.userData.glow) lights.push(m.material); // the Setting sets its glow too
          }
          m.castShadow = m.receiveShadow = true; m.userData.part = p.name; pg.add(m);
        }
        if (pg.children.length) group.add(pg);
      }
      // Spill: a cheap warm light from glowing things onto the surfaces near and facing them.
      const N = 128, u = { uSpillP: { value: Array.from({ length: N }, () => new THREE.Vector4()) }, uSpillN: { value: Math.min(N, spills.length) },
        uSpillCol: { value: Array.from({ length: N }, (_, i) => { const c = (spills[i] && spills[i][2]) || new THREE.Color(WARM); return new THREE.Vector3(c.r, c.g, c.b); }) },
        uSpillR: { value: 2.4 }, uSpillI: { value: 1 }, uSpillC: { value: new THREE.Color(0xffffff) } };
      const all = new Set();
      group.traverse((o) => { if (o.isMesh) all.add(o.material); });
      for (const m of all) {
        // Glass catches glow more faintly (it's mostly the light passing through).
        const spill = !m.userData.glow, tri = m.userData.tri, glass = m.transmission > 0, vcGlow = !!(m.userData.glow && m.vertexColors), soft = m.userData.soft;
        if (!spill && !tri && !vcGlow && !soft) continue;
        if (soft === 'uv') m.defines = Object.assign({}, m.defines, { USE_UV: '' });
        const front = soft && m.userData.front, disp = glass ? (m.dispersion || 0) : 0;
        m.onBeforeCompile = (sh) => {
          if (tri) {
            // The picture projected from three sides in model space, blended by the surface's
            // direction: no UVs needed, the same size everywhere.
            Object.assign(sh.uniforms, tri.u);
            sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
uniform mat4 uTriM; varying vec3 vTriP; varying vec3 vTriN;`).replace('#include <begin_vertex>', `#include <begin_vertex>
{ mat4 im = mat4(1.0);
#ifdef USE_INSTANCING
  im = instanceMatrix;
#endif
  vTriP = (uTriM * modelMatrix * im * vec4(position, 1.0)).xyz; vTriN = normalize(mat3(uTriM) * mat3(modelMatrix) * mat3(im) * normal); }`);
            sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D uTri; uniform float uTile; varying vec3 vTriP; varying vec3 vTriN;`).replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 w = pow(abs(normalize(vTriN)), vec3(4.0)); w /= (w.x + w.y + w.z);
  vec3 q = vTriP / uTile;
  vec4 tx = texture2D(uTri, q.zy), ty = texture2D(uTri, q.xz), tz = texture2D(uTri, q.xy);
  vec4 t = tx * w.x + ty * w.y + tz * w.z;
  diffuseColor.rgb *= sRGBTransferEOTF(t).rgb; }`);
          }
          if (vcGlow) {
            // A glowing piece with its own colors glows in them.
            sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
#ifdef USE_COLOR
  totalEmissiveRadiance *= vColor.rgb;
#endif`);
          }
          if (front) {
            // Brightest on the side facing the camera, measured round the point front names.
            sh.uniforms.uFront = { value: new THREE.Vector3(...front) };
            sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
uniform vec3 uFront; varying vec3 vFrontP; varying vec3 vFrontC;`).replace('#include <begin_vertex>', `#include <begin_vertex>
vFrontP = (modelViewMatrix * vec4(transformed, 1.0)).xyz; vFrontC = (modelViewMatrix * vec4(uFront, 1.0)).xyz;`);
            sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vFrontP; varying vec3 vFrontC;`);
          }
          if (soft) {
            // Only its own light, faded at the edges; added on top of what's behind.
            sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `{
  float fe = ${soft === 'uv' ? 'exp(-pow((vUv.y - 0.5) * 4.5, 2.0))' : 'pow(abs(dot(normalize(normal), normalize(vViewPosition))), 1.6)'};
  ${front ? 'fe *= pow(clamp(dot(normalize(vFrontP - vFrontC), normalize(-vFrontC)) * 0.5 + 0.5, 0.0, 1.0), 6.0);' : ''}
  outgoingLight = totalEmissiveRadiance; diffuseColor.a = fe; }
#include <opaque_fragment>`);
          }
          if (spill) {
            Object.assign(sh.uniforms, u);
            sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform vec4 uSpillP[${N}]; uniform vec3 uSpillCol[${N}]; uniform int uSpillN; uniform float uSpillR, uSpillI; uniform vec3 uSpillC;
// How much glass catches glow by how edge-on it's seen (ndv): a thin bright edge, and with
// dispersion a thin color fringe just inside it, blue on the left and orange on the right
// (side: how far left or right this point faces, -1 to 1).
vec3 glassRim(float ndv, float side, float disp) {
  float e = 1.0 - ndv, r = sqrt(max(0.0, 1.0 - ndv * ndv));
  float edge = exp(-pow((1.0 - r) * 60.0, 2.0));
  vec3 hue = mix(vec3(0.2, 0.5, 1.0), vec3(1.0, 0.45, 0.12), smoothstep(-0.3, 0.3, side));
  float fringe = exp(-pow((r - 0.965) * 85.0, 2.0)) * smoothstep(0.05, 0.6, abs(side));
  return vec3(0.01 + 0.15 * pow(e, 3.0)) + 1.6 * edge + disp * 1.6 * fringe * hue;
}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec3 sp = -vViewPosition; float acc = 0.0; vec3 tint = vec3(0.0);
  for (int i = 0; i < ${N}; i++) { if (i >= uSpillN) break;
    vec3 L = (viewMatrix * vec4(uSpillP[i].xyz, 1.0)).xyz - sp; float d = length(L);
    float f = max(0.0, 1.0 - d / (uSpillR * ${glass ? '2.2 * ' : ''}sqrt(uSpillP[i].w))); f *= f;
    float a = f * uSpillP[i].w * (0.3 + 0.7 * max(0.0, dot(normal, L / max(d, 1e-4))));
    acc += a; tint += a * uSpillCol[i]; }
  totalEmissiveRadiance += ${glass ? `glassRim(abs(dot(normal, normalize(vViewPosition))), normal.x, ${disp.toFixed(3)}) * ` : ''}diffuseColor.rgb * (tint / max(acc, 1e-4)) * uSpillC * uSpillI * (1.0 - exp(-acc)); }`);
          }
        };
        m.customProgramCacheKey = () => (spill ? 'spill' + N + (glass ? 'g' + disp : '') : '') + (front ? 'front' : '') + (tri ? 'tri' : '') + (vcGlow ? 'vc' : '') + (soft ? 'soft' + soft : '');
      }
      group.userData.spill = { u, local: spills.slice(0, N), radius: 2.4 };
      group.userData.lights = lights;
      group.userData.problems = problems;
      group.userData.params = params;
      group.userData.ready = Promise.all(loads);
      group.userData.tris = tris; // the stage scales their tile with the model
      group.userData.triM = triM; // and sets where the turntable stands
      group.userData.parts = [...parts.values()].filter((p) => p.inst.size || p.meshes.length).map((p) => {
        const names = new Set();
        for (const { mat } of p.inst.values()) names.add(JSON.parse(mat)[0]);
        for (const [, mat] of p.meshes) names.add(JSON.parse(mat)[0]);
        const textures = new Set();
        for (const k of [...[...p.inst.values()].map((x) => x.mat), ...p.meshes.map((x) => x[1])]) { const t = JSON.parse(k)[2].texture; if (t) textures.add(t); }
        return { name: p.name, materials: [...names], textures: [...textures] };
      });
      return group;
    },
  };
  return kit;
}
