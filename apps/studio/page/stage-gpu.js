// The same stage drawn with WebGPU, for pictures (pyl studio render --renderer webgpu). The scene,
// turntable, framing and Settings match stage.js; the effects are WebGPU's own: soft occlusion
// where surfaces meet (SSGI), bloom from what glows, depth of field, and many frames blended
// together for clean edges (TRAA).
import * as THREE from './three/three.webgpu.js';
import {
  Fn, Loop, uniform, uniformArray, float, int, vec2, vec3, vec4, mix, smoothstep, max, dot, sqrt, exp, length, sin, fract, floor, atan, step, abs,
  screenUV, positionWorld, positionLocal, positionView, normalWorld, texture, sRGBTransferEOTF, materialColor, materialEmissive, diffuseColor,
  pass, mrt, output, emissive, normalView, packNormalToRGB, unpackRGBToNormal, velocity, sample, renderOutput, reflector, vertexColor, uv, modelViewMatrix, clamp,
} from './three/three.tsl.js';
import { ssgi } from './three/addons/tsl/display/SSGINode.js';
import { traa } from './three/addons/tsl/display/TRAANode.js';
import { bloom } from './three/addons/tsl/display/BloomNode.js';
import { dof } from './three/addons/tsl/display/DepthOfFieldNode.js';
import { Stage } from './stage.js';

const STAGE = 2;

export async function webgpuReady() {
  if (!navigator.gpu) return 'This page has no WebGPU.';
  try { return (await navigator.gpu.requestAdapter()) ? '' : 'No WebGPU adapter on this Mac.'; } catch (e) { return `WebGPU: ${e.message}`; }
}

export class GpuStage {
  constructor(canvas, o = {}) {
    this.canvas = canvas;
    this.w = o.width || 800; this.h = o.height || 800; this.pr = o.pixelRatio || 1;
    this.frames = o.frames || 24;
    this.off = new Set();
    this.fileUrl = o.file || ((p) => p);
    this.ready = Promise.resolve();
    const r = this.renderer = new THREE.WebGPURenderer({ canvas, antialias: false, requiredLimits: { maxColorAttachmentBytesPerSample: 64 } });
    r.setPixelRatio(this.pr); r.setSize(this.w, this.h, false);
    r.toneMapping = THREE.NeutralToneMapping;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.VSMShadowMap;
    r.setClearColor(0x000000, 1);
    const scene = this.scene = new THREE.Scene();
    const camera = this.camera = new THREE.PerspectiveCamera(20, this.w / this.h, 0.05, 200);
    camera.layers.enable(STAGE);
    this.turn = new THREE.Group(); scene.add(this.turn);
    this.spin = 0; this.el = 0.17; this.dist = 1;
    this.controls = { target: new THREE.Vector3(), update: () => {} };
    this.vel = { spin: 0, el: 0 };

    /* Backdrop: the same screen-space gradient, beams and bokeh as stage.js */
    const U = this.bgU = { center: uniform(new THREE.Color()), edge: uniform(new THREE.Color()), at: uniform(new THREE.Vector2(0.5, 0.45)),
      asp: uniform(1), beam: uniform(new THREE.Color()), beams: uniform(0), bokeh: uniform(new THREE.Color()), bokehAmt: uniform(0), bokehY: uniform(0.2) };
    const hash = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
    const bg = Fn(() => {
      const uv = vec2(screenUV.x, screenUV.y.oneMinus());
      const q = uv.sub(U.at).mul(vec2(U.asp, 1));
      const col = mix(U.center, U.edge, smoothstep(0.05, 1.05, length(q.mul(vec2(0.75, 1))))).toVar();
      const p = vec2(uv.x.mul(U.asp), uv.y).sub(vec2(U.asp.mul(0.92), 1.2));
      const a = atan(p.y, p.x), rr = length(p);
      const rays = smoothstep(0.6, 1, sin(a.mul(11).add(1.3)).mul(0.5).add(0.5))
        .add(smoothstep(0.55, 1, sin(a.mul(17).add(0.4)).mul(0.5).add(0.5)).mul(0.7))
        .add(smoothstep(0.5, 1, sin(a.mul(6).add(2.1)).mul(0.5).add(0.5)).mul(0.6));
      col.addAssign(U.beam.mul(U.beams).mul(rays.mul(0.65).add(0.35)).mul(exp(rr.mul(-1.15))));
      const g = vec2(uv.x.mul(U.asp), uv.y).mul(6), id = floor(g), f = fract(g).sub(0.5);
      const off = vec2(hash(id.add(3.1)), hash(id.add(7.7))).sub(0.5).mul(0.5);
      const rad = hash(id.add(1.7)).mul(0.2).add(0.12);
      const disc = smoothstep(rad, rad.mul(0.55), length(f.sub(off))).mul(step(0.55, hash(id)));
      const band = smoothstep(0.22, 0, abs(uv.y.sub(U.bokehY)));
      col.addAssign(U.bokeh.mul(U.bokehAmt).mul(disc).mul(band).mul(hash(id.add(9)).mul(0.6).add(0.4)));
      return col;
    });
    const bm = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
    bm.colorNode = bg();
    const backdrop = new THREE.Mesh(new THREE.SphereGeometry(80, 32, 16), bm);
    backdrop.layers.set(STAGE); backdrop.renderOrder = -10; backdrop.frustumCulled = false;
    scene.add(backdrop);

    /* Floor shadow, surface and contact shadow */
    this.shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.ShadowNodeMaterial({ opacity: 0.2, depthWrite: false }));
    this.shadowFloor.material.transparent = true;
    this.shadowFloor.receiveShadow = true; this.shadowFloor.layers.set(STAGE);
    scene.add(this.shadowFloor);
    this.groundFade = uniform(1.6);
    const gm = this.groundMat = new THREE.MeshPhysicalNodeMaterial({ color: 0x808080, roughness: 0.8, specularIntensity: 0.12, transparent: true, depthWrite: false });
    gm.opacityNode = smoothstep(this.groundFade, this.groundFade.mul(0.35), length(positionLocal.xz));
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(16, 16).rotateX(-Math.PI / 2), gm);
    this.ground.layers.set(STAGE); this.ground.renderOrder = -5; this.ground.position.y = -0.0005; this.ground.visible = false;
    scene.add(this.ground);

    const CS = this.CS = { size: 3, height: 0.6, blur: 2.6, darkness: 1.4 };
    this.csRT = new THREE.RenderTarget(512, 512);
    this.csCam = new THREE.OrthographicCamera(-CS.size / 2, CS.size / 2, CS.size / 2, -CS.size / 2, 0, CS.height);
    this.csCam.rotation.x = Math.PI / 2; this.csCam.position.y = 0.001; scene.add(this.csCam);
    // From below, each pixel is darker the closer the object comes to the floor.
    const dm = this.depthM = new THREE.MeshBasicNodeMaterial();
    dm.colorNode = vec3(float(1).sub(float(1).sub(positionView.z.negate().div(CS.height)).clamp().mul(CS.darkness)).clamp());
    // On the floor: the picture from below, softened by many taps.
    this.csOpacity = uniform(0.75); this.csBlur = uniform(CS.blur);
    const csTex = texture(this.csRT.texture);
    const soft = Fn(() => {
      const uv = vec2(positionLocal.x.div(CS.size).add(0.5), positionLocal.z.div(CS.size).add(0.5));
      const acc = float(0).toVar();
      Loop({ start: int(-3), end: int(4), name: 'i' }, ({ i }) => {
        Loop({ start: int(-3), end: int(4), name: 'j' }, ({ j }) => {
          const o = vec2(float(i), float(j)).mul(this.csBlur.div(256 * 1.4));
          acc.addAssign(float(1).sub(csTex.sample(uv.add(o)).r));
        });
      });
      return acc.div(49);
    });
    const csm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    csm.colorNode = vec3(0); csm.opacityNode = soft().mul(this.csOpacity);
    this.csPlane = new THREE.Mesh(new THREE.PlaneGeometry(CS.size, CS.size).rotateX(-Math.PI / 2), csm);
    this.csPlane.position.y = 0.001; this.csPlane.renderOrder = 1; this.csPlane.layers.set(STAGE);
    scene.add(this.csPlane);

    /* Glossy floor: a reflection of the object only */
    this.reflStrength = uniform(0);
    const rf = this.reflNode = reflector({ resolutionScale: 0.5 });
    rf.target.rotateX(-Math.PI / 2); rf.target.position.y = 0.0005; scene.add(rf.target);
    rf.reflector.getVirtualCamera(camera).layers.set(0);
    const rm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    rm.colorNode = rf.rgb.mul(this.reflStrength).mul(smoothstep(1.6, 0, length(positionLocal.xy)));
    this.refl = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), rm);
    this.refl.rotation.x = -Math.PI / 2; this.refl.position.y = 0.0005; this.refl.layers.set(STAGE);
    scene.add(this.refl);

    // The stage's surfaces are left out of bounce light and occlusion.
    for (const m of [bm, this.shadowFloor.material, gm, csm, rm]) m.mrtNode = mrt({ diffuseColor: vec4(0) });

    /* Lights */
    this.envCache = new Map();
    const key = this.key = new THREE.DirectionalLight(0xffffff, 1);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 14; key.shadow.blurSamples = 20; key.shadow.bias = -0.0005;
    Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 0.5, far: 20 });
    scene.add(key, key.target);
    this.rims = [[-3, 2.2, -4], [3, 2.6, -4]].map((p) => { const l = new THREE.DirectionalLight(0xffffff, 0); l.position.set(...p); scene.add(l, l.target); return l; });

    /* Effects */
    this.fx = { bloom: uniform(0.3), bloomRadius: uniform(0.1), contrast: uniform(1), sat: uniform(1), vig: uniform(0), focus: uniform(3), dof: uniform(0) };
    this.pipeline = null; // built on the first render, once the renderer is ready
  }

  buildPipeline() {
    const { scene, camera, fx } = this;
    const sp = pass(scene, camera);
    sp.setMRT(mrt({ output, diffuseColor, emissive, normal: packNormalToRGB(normalView), velocity }));
    const color = sp.getTextureNode('output'), diff = sp.getTextureNode('diffuseColor'), depth = sp.getTextureNode('depth');
    const nrm = sp.getTextureNode('normal'), vel = sp.getTextureNode('velocity'), glow = sp.getTextureNode('emissive');
    const normalOf = sample((uv) => unpackRGBToNormal(nrm.sample(uv)));
    const gi = ssgi(color, depth, normalOf, camera);
    gi.sliceCount.value = 2; gi.stepCount.value = 10; gi.radius.value = 0.35; gi.giIntensity.value = 0; gi.aoIntensity.value = 1.2; gi.thickness.value = 0.05;
    this.gi = gi;
    // Only the object takes occlusion (the stage writes no diffuse color). Bounce light washed
    // the object out, so SSGI is used for its occlusion alone.
    const obj = step(1e-4, diff.r.add(diff.g).add(diff.b));
    let lit = vec4(color.rgb.mul(mix(float(1), gi.a, obj)), color.a);
    const bl = bloom(glow, 0.3, 0.1, 0);
    bl.strength = fx.bloom; bl.radius = fx.bloomRadius;
    lit = vec4(lit.rgb.add(bl.rgb), lit.a);
    const aa = traa(lit, depth, vel, camera);
    const focused = dof(aa, sp.getViewZNode(), fx.focus, fx.focus.mul(0.35), fx.dof);
    const out = renderOutput(mix(aa, focused, fx.dof.greaterThan(0).select(1, 0)));
    const graded = Fn(() => {
      const c = out.rgb.toVar();
      const l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c.assign(mix(vec3(l), c, fx.sat));
      c.assign(c.sub(0.5).mul(fx.contrast).add(0.5));
      const d = length(screenUV.sub(0.5));
      c.mulAssign(float(1).sub(fx.vig.mul(smoothstep(0.25, 0.75, d))));
      return vec4(c.clamp(), 1);
    });
    const pl = new THREE.RenderPipeline(this.renderer);
    pl.outputColorTransform = false;
    pl.outputNode = graded();
    this.pipeline = pl;
  }

  setSize(w, h) {
    this.w = Math.max(1, Math.round(w)); this.h = Math.max(1, Math.round(h));
    this.camera.aspect = this.w / this.h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.w, this.h, false);
    this.bgU.asp.value = this.w / this.h;
  }

  softboxes(L) {
    const k = JSON.stringify(L);
    if (this.envCache.has(k)) return this.envCache.get(k);
    const s = new THREE.Scene(); s.background = new THREE.Color(L.room || '#333');
    const panel = (w, h, pos, v, tint) => { if (!(v > 0)) return; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(tint || 0xffffff).multiplyScalar(v), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m); };
    panel(6, 6, [0, 7, 0], L.top);
    panel(3, 4, [-5, 3, 3], L.key, L.keyColor);
    panel(3, 4, [5, 2, 3], L.fill);
    panel(0.8, 6, [-4, 3, -4], L.rim, L.rimColor);
    panel(0.8, 6, [4, 3, -4], L.rim, L.rimColor);
    panel(10, 2, [0, -0.5, 6], L.bounce);
    const t = new THREE.PMREMGenerator(this.renderer).fromScene(s, 0.02).texture;
    this.envCache.set(k, t);
    return t;
  }

  setSetting(S) {
    this.S = S;
    this.pendingSetting = S;
    const G = S.ground || {}, m = this.groundMat;
    if (G.color && G.texture) this.ready = new THREE.TextureLoader().loadAsync(this.fileUrl(G.texture)).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.anisotropy = 8;
      m.map = t; m.needsUpdate = true;
    }, () => {});
  }
  applySetting() {
    const S = this.pendingSetting; if (!S) return; this.pendingSetting = null;
    const L = S.light || {}, B = S.background || {}, G = S.ground || {}, W = S.glow || {}, F = S.finish || {};
    this.scene.environment = this.softboxes(L);
    this.scene.environmentIntensity = L.strength ?? 0.6;
    const sun = L.sun || {};
    this.key.intensity = sun.strength ?? 3; this.key.position.set(...(sun.from || [-2.5, 6, 3])); this.key.color.set(sun.color || '#ffffff');
    for (const l of this.rims) { l.intensity = L.rimLight ?? 0; l.color.set(L.rimColor || '#ffffff'); }
    this.shadowFloor.material.opacity = G.shadow ?? 0.2;
    this.csOpacity.value = G.contact ?? 0.75; this.csBlur.value = G.contactBlur ?? 2.6;
    this.ground.visible = !!G.color;
    if (G.color) {
      const m = this.groundMat;
      m.color.set(G.color); m.roughness = Math.max(0.6, G.roughness ?? 0.8);
      this.groundFade.value = G.size ?? 1.6;
    }
    const U = this.bgU;
    U.center.value.set(B.center || '#f1f0f2'); U.edge.value.set(B.edge || '#d2d0d5'); U.at.value.set(...(B.at || [0.5, 0.45]));
    U.beams.value = B.beams || 0; if (B.beamColor) U.beam.value.set(B.beamColor);
    U.bokehAmt.value = B.bokeh || 0; if (B.bokehColor) U.bokeh.value.set(B.bokehColor); U.bokehY.value = B.bokehAt ?? 0.2;
    this.renderer.toneMappingExposure = F.exposure ?? 1;
    this.fx.bloom.value = (W.bloom ?? 0.3) * 1.6; this.fx.bloomRadius.value = W.bloomRadius ?? 0.1;
    this.reflection = G.reflection || 0; this.reflStrength.value = this.reflection;
    this.fx.contrast.value = F.contrast ?? 1; this.fx.sat.value = F.saturation ?? 1; this.fx.vig.value = F.vignette ?? 0;
    this.fx.dof.value = ((S.camera || {}).dof ?? 0) * 1.2;
  }

  // The kit's materials, as WebGPU node materials: the pictures laid on from three sides and the
  // light glowing parts spill on what's near become nodes.
  nodeMaterials(g) {
    const done = new Map();
    const W = (this.S && this.S.glow) || {};
    const sp = g.userData.spill;
    let spill = null;
    if (sp && sp.local.length) {
      const n = sp.local.length;
      spill = { P: uniformArray(sp.u.uSpillP.value, 'vec4'), n, R: uniform(sp.u.uSpillR.value), I: uniform(W.spill ?? 1), C: uniform(sp.u.uSpillC.value), Col: uniformArray(sp.u.uSpillCol.value, 'vec3') };
    }
    const triM = g.userData.triM ? uniform(g.userData.triM.value) : null;
    const convert = (m) => {
      if (done.has(m)) return done.get(m);
      const Node = m.isMeshPhysicalMaterial ? THREE.MeshPhysicalNodeMaterial : m.isMeshStandardMaterial ? THREE.MeshStandardNodeMaterial : m.isMeshBasicMaterial ? THREE.MeshBasicNodeMaterial : null;
      if (!Node) { done.set(m, m); return m; }
      const nm = new Node();
      for (const k of Object.keys(m)) {
        if (['uuid', 'id', 'type', 'version', 'onBeforeCompile', 'customProgramCacheKey', 'userData'].includes(k) || typeof m[k] === 'function') continue;
        if (!(k in nm)) continue;
        const v = m[k];
        try { if (v && v.isColor) nm[k].copy(v); else nm[k] = v; } catch (e) { /* read-only */ }
      }
      nm.userData = m.userData;
      const tri = m.userData.tri;
      if (tri && triM) {
        const tex = texture(tri.u.uTri.value), tile = uniform(tri.u.uTile.value);
        nm.colorNode = Fn(() => {
          const p = triM.mul(vec4(positionWorld, 1)).xyz.div(tile);
          const nn = triM.mul(vec4(normalWorld, 0)).xyz.normalize().abs().pow(4).toVar();
          nn.divAssign(nn.x.add(nn.y).add(nn.z));
          const t = tex.sample(p.zy).mul(nn.x).add(tex.sample(p.xz).mul(nn.y)).add(tex.sample(p.xy).mul(nn.z));
          return materialColor.mul(sRGBTransferEOTF(t).rgb);
        })();
      }
      // A glowing piece with its own colors glows in them.
      if (m.userData.glow && m.vertexColors) nm.emissiveNode = materialEmissive.mul(vertexColor().rgb);
      if (m.userData.soft) {
        // Only its own light, faded at the edges; added on top of what's behind.
        nm.colorNode = vec3(0);
        let fe = m.userData.soft === 'uv' ? exp(uv().y.sub(0.5).mul(4.5).pow(2).negate())
          : abs(dot(normalView, positionView.normalize().negate())).pow(1.6);
        if (m.userData.front) { // brightest on the side facing the camera, round that point
          const c = modelViewMatrix.mul(vec4(vec3(...m.userData.front), 1)).xyz; // in view space: the camera is at 0
          fe = fe.mul(clamp(dot(positionView.sub(c).normalize(), c.negate().normalize()).mul(0.5).add(0.5), 0, 1).pow(6));
        }
        // The fade goes into the glow itself, so bloom (which reads the glow) fades with it.
        nm.emissiveNode = (nm.emissiveNode || materialEmissive).mul(fe);
        nm.opacityNode = float(1);
      }
      if (spill && !m.userData.glow) {
        // Glass catches glow mostly at its rim, where it's seen edge-on.
        const reach = m.transmission > 0 ? 2.2 : 1; // light inside glass reaches its whole edge
        const k = m.transmission > 0 ? glassRim(abs(dot(normalView, positionView.normalize().negate())), normalView.x, m.dispersion || 0) : float(1);
        const caught = Fn(() => {
          const acc = float(0).toVar(), tint = vec3(0).toVar();
          Loop(spill.n, ({ i }) => {
            const p = spill.P.element(i);
            const L = p.xyz.sub(positionWorld), d = length(L);
            const f = max(0, float(1).sub(d.div(spill.R.mul(reach).mul(sqrt(p.w))))).toVar();
            f.mulAssign(f);
            const a = f.mul(p.w).mul(max(0, dot(normalWorld, L.div(max(d, 1e-4)))).mul(0.7).add(0.3));
            acc.addAssign(a); tint.addAssign(spill.Col.element(i).mul(a));
          });
          return diffuseColor.rgb.mul(tint.div(max(acc, 1e-4))).mul(spill.C).mul(spill.I).mul(k).mul(float(1).sub(exp(acc.negate())));
        })();
        // Glass adds what it catches to its final color, not its glow, so bloom (which reads the
        // glow) leaves it out, as in WebGL, and its thin rim stays thin.
        if (m.transmission > 0) nm.outputNode = vec4(output.rgb.add(caught), output.a);
        else nm.emissiveNode = materialEmissive.add(caught);
      }
      done.set(m, nm);
      return nm;
    };
    g.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material); });
    g.userData.lights = (g.userData.lights || []).map(convert);
  }

  applyGlow() {
    const g = this.model; if (!g || !this.S) return;
    const W = this.S.glow || {};
    for (const m of g.userData.lights || []) { m.emissive.copy(m.color); m.emissiveIntensity = (W.strength ?? 2) * (m.userData.glow || 1); m.needsUpdate = true; }
  }

  setModel(g) {
    if (this.model) this.turn.remove(this.model);
    this.model = g;
    if (!g) return;
    this.turn.rotation.y = 0; this.turn.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g), s = b.getSize(new THREE.Vector3());
    const k = 1 / Math.max(s.x, s.y, s.z, 1e-6);
    g.scale.multiplyScalar(k);
    const b2 = new THREE.Box3().setFromObject(g), c = b2.getCenter(new THREE.Vector3());
    g.position.set(g.position.x - c.x, g.position.y - b2.min.y, g.position.z - c.z);
    g.updateMatrixWorld(true);
    for (const t of g.userData.tris || []) t.u.uTile.value = t.tile * g.scale.x;
    const sp = g.userData.spill; if (sp) sp.u.uSpillR.value = sp.radius * g.scale.x;
    this.nodeMaterials(g);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
    this.turn.add(g);
    const fb = new THREE.Box3().setFromObject(g);
    this.fitC = fb.getCenter(new THREE.Vector3()); this.fitR = fb.getBoundingSphere(new THREE.Sphere()).radius;
    this.lastSpin = null;
  }

  contactShadow() {
    const r = this.renderer, cam = this.csCam;
    cam.layers.set(0);
    const keep = r.getRenderTarget(), clr = r.getClearColor(new THREE.Color()), a = r.getClearAlpha();
    r.setClearColor(0xffffff, 1);
    this.scene.overrideMaterial = this.depthM;
    r.setRenderTarget(this.csRT); r.clear(); r.render(this.scene, cam);
    this.scene.overrideMaterial = null;
    r.setRenderTarget(keep); r.setClearColor(clr, a);
  }

  async render() {
    if (!this.inited) { await this.renderer.init(); this.inited = true; }
    this.applySetting();
    if (!this.pipeline) this.buildPipeline();
    this.applyGlow();
    this.placeTurn();
    // Shaders build in the background: the first frames after a new pipeline are thrown away,
    // with time for every shader to finish, before the frames that count.
    if (!this.warmed) {
      for (let i = 0; i < 6; i++) { this.pipeline.render(); await new Promise((r) => setTimeout(r, 60)); }
      this.warmed = true;
    }
    this.refl.visible = this.reflection > 0;
    this.fx.focus.value = this.camera.position.distanceTo(this.controls.target);
    for (let i = 0; i < this.frames; i++) this.pipeline.render();
  }

  // A WebGPU canvas shows a new frame only once the page gets a turn to draw it.
  shown() { return new Promise((r) => setTimeout(r, 40)); }

  async grab() {
    await this.render();
    await this.shown();
    const src = this.renderer.domElement, c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  }

  async sheet(cols = 4, rows = 3, px = 300) {
    const keep = this.where();
    const out = document.createElement('canvas'); out.width = cols * px; out.height = rows * px;
    const g = out.getContext('2d'), src = this.renderer.domElement;
    const elev = [0.12, 0.45, 0.1];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const az = (c / cols) * Math.PI * 2 + r * 0.4 + 0.3;
      this.view(az, elev[r % elev.length], r === rows - 1 ? 0.62 : 1.0);
      await this.render();
      await this.shown();
      const s = Math.min(src.width, src.height);
      g.drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, c * px, r * px, px, px);
    }
    if (keep) this.view(keep.az, keep.el, keep.dist);
    return out;
  }

  dispose() { try { this.renderer.dispose(); } catch (e) { /* gone */ } }
}

// How much glass catches glow by how edge-on it's seen (as kit.js): a thin bright rim, and with
// dispersion, thin color bands inside it (blue outermost, red innermost).
function glassRim(ndv, side, disp) {
  const e = float(1).sub(ndv), r = sqrt(max(0, float(1).sub(ndv.mul(ndv))));
  const edge = exp(float(1).sub(r).mul(60).pow(2).negate());
  const hue = mix(vec3(0.2, 0.5, 1.0), vec3(1.0, 0.45, 0.12), smoothstep(-0.3, 0.3, side));
  const fringe = exp(r.sub(0.965).mul(85).pow(2).negate()).mul(smoothstep(0.05, 0.6, abs(side)));
  return vec3(e.pow(3).mul(0.15).add(0.01)).add(vec3(edge.mul(1.6))).add(hue.mul(fringe).mul(disp * 1.6));
}

// Framing, views and the turntable are the same as the WebGL stage's.
for (const k of ['view', 'place', 'where']) GpuStage.prototype[k] = Stage.prototype[k];
GpuStage.prototype.placeTurn = function () {
  const g = this.model; if (!g) return;
  this.turn.rotation.y = this.spin; this.turn.updateMatrixWorld(true);
  if (this.lastSpin === this.spin) return;
  this.lastSpin = this.spin;
  const sp = g.userData.spill;
  if (sp) sp.local.forEach(([p, w], i) => { const q = g.localToWorld(p.clone()); sp.u.uSpillP.value[i].set(q.x, q.y, q.z, w); });
  if (g.userData.triM) g.userData.triM.value.copy(this.turn.matrixWorld).invert();
  this.contactShadow();
};
