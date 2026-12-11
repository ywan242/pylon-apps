// One object on a seamless stage, lit like a product photo, under a Setting: a screen-space
// gradient backdrop, softbox reflections, a soft key shadow and a contact shadow, an optional
// glossy floor, bloom only on what glows, depth of field and a color grade. The live view and the
// hidden render jobs each make one.
import * as THREE from './three/three.module.js';
import { Reflector } from './three/addons/objects/Reflector.js';
import { EffectComposer } from './three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from './three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from './three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from './three/addons/postprocessing/ShaderPass.js';
import { BokehPass } from './three/addons/postprocessing/BokehPass.js';
import { HorizontalBlurShader } from './three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from './three/addons/shaders/VerticalBlurShader.js';

const STAGE = 2; // layer for the stage: seen by the main camera, not by reflections or shadow cameras
const FULL = 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const UVV = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

export class Stage {
  constructor(canvas, o = {}) {
    this.canvas = canvas;
    this.w = o.width || 800; this.h = o.height || 800;
    this.pr = o.pixelRatio || 1;
    this.off = new Set(); // effects switched off (for measuring): bloom, dof, ao, grade, glow, spill, shadow, reflection, beams
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: !!o.keep });
    r.setPixelRatio(this.pr); r.setSize(this.w, this.h, false);
    r.toneMapping = THREE.NeutralToneMapping;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.VSMShadowMap;
    r.setClearColor(0x000000, 1);
    const scene = this.scene = new THREE.Scene();
    const camera = this.camera = new THREE.PerspectiveCamera(20, this.w / this.h, 0.05, 200);
    camera.layers.enable(STAGE);
    // The scene stays put; the object turns on a turntable. Dragging sideways turns it, up and
    // down raises or lowers the camera (never below the table), scrolling moves closer.
    this.turn = new THREE.Group(); scene.add(this.turn);
    this.spin = 0; this.el = 0.17; this.dist = 1;
    this.controls = Object.assign(new EventTarget(), { target: new THREE.Vector3(), update: () => this.tickControls() });
    this.vel = { spin: 0, el: 0 };
    if (o.live) this.hookPointer(canvas);

    /* Backdrop: a gradient in screen space, so it never shows an edge */
    this.bgU = { uRes: { value: new THREE.Vector2() }, uCenter: { value: new THREE.Color() }, uEdge: { value: new THREE.Color() },
      uBeam: { value: new THREE.Color() }, uBeams: { value: 0 }, uBokeh: { value: new THREE.Color() }, uBokehAmt: { value: 0 },
      uAt: { value: new THREE.Vector2(0.5, 0.45) }, uBokehY: { value: 0.2 } };
    const backdrop = new THREE.Mesh(new THREE.SphereGeometry(80, 32, 16), new THREE.ShaderMaterial({
      uniforms: this.bgU, side: THREE.BackSide, depthWrite: false, vertexShader: FULL,
      fragmentShader: `
        uniform vec2 uRes, uAt; uniform vec3 uCenter, uEdge, uBeam, uBokeh; uniform float uBeams, uBokehAmt, uBokehY;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          vec2 uv = gl_FragCoord.xy / uRes; float asp = uRes.x / uRes.y;
          vec2 q = (uv - uAt) * vec2(asp, 1.0);
          vec3 col = mix(uCenter, uEdge, smoothstep(0.05, 1.05, length(q * vec2(0.75, 1.0))));
          if (uBeams > 0.0) {
            vec2 p = vec2(uv.x * asp, uv.y) - vec2(0.92 * asp, 1.2);
            float a = atan(p.y, p.x), r = length(p);
            float rays = smoothstep(0.6, 1.0, 0.5 + 0.5 * sin(a * 11.0 + 1.3)) + 0.7 * smoothstep(0.55, 1.0, 0.5 + 0.5 * sin(a * 17.0 + 0.4)) + 0.6 * smoothstep(0.5, 1.0, 0.5 + 0.5 * sin(a * 6.0 + 2.1));
            col += uBeam * uBeams * (0.35 + 0.65 * rays) * exp(-r * 1.15);
          }
          if (uBokehAmt > 0.0) {
            // Out-of-focus lights: soft round discs in a band at uBokehY.
            vec2 g = vec2(uv.x * asp, uv.y) * 6.0, id = floor(g), f = fract(g) - 0.5;
            vec2 off = (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.5;
            float rad = 0.12 + 0.2 * hash(id + 1.7);
            float disc = smoothstep(rad, rad * 0.55, length(f - off)) * step(0.55, hash(id));
            float band = smoothstep(0.22, 0.0, abs(uv.y - uBokehY));
            col += uBokeh * uBokehAmt * disc * band * (0.4 + 0.6 * hash(id + 9.0));
          }
          gl_FragColor = vec4(col, 1.0);
        }`,
    }));
    backdrop.layers.set(STAGE); backdrop.renderOrder = -10; backdrop.frustumCulled = false;
    scene.add(backdrop);

    /* Floor: catches the key light's soft shadow, nothing else */
    this.shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.2, depthWrite: false }));
    this.shadowFloor.receiveShadow = true; this.shadowFloor.layers.set(STAGE);
    scene.add(this.shadowFloor);

    /* Surface: a table or floor under the object (when the Setting has one), fading into the
       background at its edge, catching shadows and reflections like the rest */
    this.groundU = { uFade: { value: 1.6 } };
    const gm = new THREE.MeshPhysicalMaterial({ color: 0x808080, roughness: 0.8, specularIntensity: 0.12, transparent: true, depthWrite: false });
    gm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.groundU);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGP = position.xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGP; uniform float uFade;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= smoothstep(uFade, uFade * 0.35, length(vGP));');
    };
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(16, 16).rotateX(-Math.PI / 2), gm);
    this.ground.layers.set(STAGE); this.ground.renderOrder = -5; this.ground.position.y = -0.0005; this.ground.visible = false;
    scene.add(this.ground);
    this.fileUrl = o.file || ((p) => p);
    this.ready = Promise.resolve();

    /* Contact shadow: the object's depth seen from below, blurred */
    const CS = this.CS = { size: 3, height: 0.6, blur: 2.6, darkness: 1.4 };
    const cs = new THREE.Group(); cs.position.y = 0.001; scene.add(cs);
    this.csRT = new THREE.WebGLRenderTarget(512, 512); this.csBlurRT = new THREE.WebGLRenderTarget(512, 512);
    this.csRT.texture.generateMipmaps = this.csBlurRT.texture.generateMipmaps = false;
    const csGeo = new THREE.PlaneGeometry(CS.size, CS.size).rotateX(Math.PI / 2);
    this.csPlane = new THREE.Mesh(csGeo, new THREE.MeshBasicMaterial({ map: this.csRT.texture, opacity: 0.75, transparent: true, depthWrite: false }));
    this.csPlane.renderOrder = 1; this.csPlane.scale.y = -1; this.csPlane.layers.set(STAGE); cs.add(this.csPlane);
    this.csBlur = new THREE.Mesh(csGeo); this.csBlur.visible = false; cs.add(this.csBlur);
    this.csCam = new THREE.OrthographicCamera(-CS.size / 2, CS.size / 2, CS.size / 2, -CS.size / 2, 0, CS.height);
    this.csCam.rotation.x = Math.PI / 2; cs.add(this.csCam);
    this.hBlur = new THREE.ShaderMaterial(HorizontalBlurShader); this.vBlur = new THREE.ShaderMaterial(VerticalBlurShader);
    this.hBlur.depthTest = this.vBlur.depthTest = false;
    const depthM = this.depthM = new THREE.MeshDepthMaterial();
    depthM.onBeforeCompile = (s) => {
      s.uniforms.darkness = { value: CS.darkness };
      s.fragmentShader = 'uniform float darkness;\n' + s.fragmentShader.replace('gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );', 'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );');
    };
    depthM.depthTest = depthM.depthWrite = false;

    /* Glossy floor reflection (only in Settings that want it) */
    const refl = this.refl = new Reflector(new THREE.PlaneGeometry(14, 14), {
      textureWidth: Math.round(this.w * 0.6), textureHeight: Math.round(this.h * 0.6), multisample: 0,
      shader: {
        name: 'SoftReflection',
        uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uStrength: { value: 0.35 }, uBlur: { value: 0.004 }, uFade: { value: 1.6 } },
        vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec2 vPos;
          void main() { vUv = textureMatrix * vec4(position, 1.0); vPos = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform sampler2D tDiffuse; uniform float uStrength, uBlur, uFade; varying vec4 vUv; varying vec2 vPos;
          void main() {
            vec4 c = vec4(0.0);
            for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) c += texture2DProj(tDiffuse, vUv + vec4(vec2(float(i), float(j)) * uBlur * vUv.w, 0.0, 0.0));
            c /= 25.0;
            gl_FragColor = vec4(c.rgb * uStrength * smoothstep(uFade, 0.0, length(vPos)), 1.0);
          }`,
      },
    });
    refl.material.transparent = true; refl.material.blending = THREE.AdditiveBlending; refl.material.depthWrite = false;
    refl.rotation.x = -Math.PI / 2; refl.position.y = 0.0005; refl.layers.set(STAGE); refl.renderOrder = 0;
    { const get = refl.getReflectionCamera.bind(refl); refl.getReflectionCamera = (c) => { const rc = get(c); rc.layers.set(0); return rc; }; }
    scene.add(refl);

    /* Lights: a softbox environment plus a key light for shadows */
    this.pmrem = new THREE.PMREMGenerator(r);
    this.envCache = new Map();
    const key = this.key = new THREE.DirectionalLight(0xffffff, 1);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 14; key.shadow.blurSamples = 20; key.shadow.bias = -0.0005;
    Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 0.5, far: 20 });
    scene.add(key, key.target);
    // Rim lights: from behind on each side, outlining the object's edges (matte ones too).
    this.rims = [[-3, 2.2, -4], [3, 2.6, -4]].map((p) => { const l = new THREE.DirectionalLight(0xffffff, 0); l.position.set(...p); scene.add(l, l.target); return l; });

    /* Effects */
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    const composer = this.composer = new EffectComposer(r, rt);
    composer.setPixelRatio(this.pr); composer.setSize(this.w, this.h);
    composer.addPass(new RenderPass(scene, camera));
    const gtao = this.gtao = new GTAOPass(scene, camera, this.w, this.h);
    gtao.updateGtaoMaterial({ radius: 0.25, distanceExponent: 2, thickness: 1, scale: 1.4 });
    gtao.blendIntensity = 1;
    // Occlusion only between the object's own parts: the stage's planes end in a hard depth step
    // that would draw a line across the background.
    { const run = gtao.render.bind(gtao); gtao.render = (...a) => { camera.layers.disable(STAGE); run(...a); camera.layers.enable(STAGE); }; }
    composer.addPass(gtao);
    const bc = this.bloomComposer = new EffectComposer(r, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
    bc.renderToScreen = false; bc.setPixelRatio(this.pr); bc.setSize(this.w, this.h);
    bc.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(this.w, this.h), 0.4, 0.5, 0);
    bc.addPass(this.bloom);
    this.mix = new ShaderPass(new THREE.ShaderMaterial({
      uniforms: { baseTexture: { value: null }, bloomTexture: { value: bc.renderTarget2.texture }, uOn: { value: 1 } }, vertexShader: UVV,
      fragmentShader: 'uniform sampler2D baseTexture, bloomTexture; uniform float uOn; varying vec2 vUv; void main() { gl_FragColor = texture2D(baseTexture, vUv) + uOn * vec4(texture2D(bloomTexture, vUv).rgb, 0.0); }',
    }), 'baseTexture');
    composer.addPass(this.mix);
    this.dof = new BokehPass(scene, camera, { focus: 3, aperture: 0.004, maxblur: 0.006 });
    composer.addPass(this.dof);
    composer.addPass(new OutputPass());
    this.grade = new ShaderPass(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uContrast: { value: 1 }, uSat: { value: 1 }, uVig: { value: 0 } }, vertexShader: UVV,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uContrast, uSat, uVig; varying vec2 vUv;
        void main() { vec4 c = texture2D(tDiffuse, vUv); vec3 col = c.rgb;
          float l = dot(col, vec3(0.2126, 0.7152, 0.0722)); col = mix(vec3(l), col, uSat);
          col = (col - 0.5) * uContrast + 0.5;
          vec2 d = vUv - 0.5; col *= 1.0 - uVig * smoothstep(0.25, 0.75, length(d));
          gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a); }`,
    }));
    composer.addPass(this.grade);
    this.black = new THREE.MeshBasicMaterial({ color: 0 });
    this.model = null;
    this.S = null;
    this.setSize(this.w, this.h);
  }

  setSize(w, h) {
    this.w = Math.max(1, Math.round(w)); this.h = Math.max(1, Math.round(h));
    this.camera.aspect = this.w / this.h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.w, this.h, false);
    this.composer.setSize(this.w, this.h); this.bloomComposer.setSize(this.w, this.h);
    this.gtao.setSize(this.w, this.h);
    this.bgU.uRes.value.set(this.w * this.pr, this.h * this.pr);
  }

  softboxes(L) {
    const k = JSON.stringify(L);
    if (this.envCache.has(k)) return this.envCache.get(k);
    const s = new THREE.Scene(); s.background = new THREE.Color(L.room || '#333');
    const panel = (w, h, pos, v, tint) => { if (!(v > 0)) return; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint || 0xffffff).multiplyScalar(v), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m); };
    panel(6, 6, [0, 7, 0], L.top);
    panel(3, 4, [-5, 3, 3], L.key, L.keyColor);
    panel(3, 4, [5, 2, 3], L.fill);
    panel(0.8, 6, [-4, 3, -4], L.rim, L.rimColor);
    panel(0.8, 6, [4, 3, -4], L.rim, L.rimColor);
    panel(10, 2, [0, -0.5, 6], L.bounce);
    const t = this.pmrem.fromScene(s, 0.02).texture;
    this.envCache.set(k, t);
    return t;
  }

  // A Setting (settings.js shape). Missing values keep sensible defaults.
  setSetting(S) {
    this.S = S;
    const L = S.light || {}, B = S.background || {}, G = S.ground || {}, W = S.glow || {}, F = S.finish || {};
    this.scene.environment = this.softboxes(L);
    this.scene.environmentIntensity = L.strength ?? 0.6;
    const sun = L.sun || {};
    this.key.intensity = sun.strength ?? 3; this.key.position.set(...(sun.from || [-2.5, 6, 3])); this.key.color.set(sun.color || '#ffffff');
    for (const l of this.rims) { l.intensity = L.rimLight ?? 0; l.color.set(L.rimColor || '#ffffff'); }
    this.shadowFloor.material.opacity = G.shadow ?? 0.2;
    this.csPlane.material.opacity = G.contact ?? 0.75;
    const blur = G.contactBlur ?? 2.6; if (blur !== this.CS.blur) { this.CS.blur = blur; if (this.model) this.contactShadow(); }
    this.ground.visible = !!G.color;
    if (G.color) {
      const m = this.ground.material;
      // The floor's own shine comes from the reflection; its surface stays soft, so lights never
      // show as hot spots on it.
      m.color.set(G.color); m.roughness = Math.max(0.6, G.roughness ?? 0.8);
      this.groundU.uFade.value = G.size ?? 1.6;
      const want = G.texture ? this.fileUrl(G.texture) : '';
      if (want !== this.groundTex) {
        this.groundTex = want;
        if (m.map) { m.map.dispose(); m.map = null; m.needsUpdate = true; }
        if (want) this.ready = new THREE.TextureLoader().loadAsync(want).then((t) => {
          if (this.groundTex !== want) return;
          t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.anisotropy = 8;
          m.map = t; m.needsUpdate = true;
        }, () => {});
      }
    }
    this.bgU.uCenter.value.set(B.center || '#f1f0f2'); this.bgU.uEdge.value.set(B.edge || '#d2d0d5');
    this.bgU.uAt.value.set(...(B.at || [0.5, 0.45])); this.bgU.uBokehY.value = B.bokehAt ?? 0.2;
    this.bgU.uBeams.value = B.beams || 0; if (B.beamColor) this.bgU.uBeam.value.set(B.beamColor);
    this.bgU.uBokehAmt.value = B.bokeh || 0; if (B.bokehColor) this.bgU.uBokeh.value.set(B.bokehColor);
    this.renderer.toneMappingExposure = F.exposure ?? 1;
    this.bloom.strength = W.bloom ?? 0.3; this.bloom.radius = W.bloomRadius ?? 0.1; this.bloom.threshold = 0;
    this.reflection = G.reflection || 0;
    this.refl.material.uniforms.uStrength.value = this.reflection;
    this.grade.uniforms.uContrast.value = F.contrast ?? 1; this.grade.uniforms.uSat.value = F.saturation ?? 1; this.grade.uniforms.uVig.value = F.vignette ?? 0;
    this.applyGlow();
  }

  applyGlow() {
    const g = this.model; if (!g || !this.S) return;
    const W = this.S.glow || {};
    const on = !this.off.has('glow');
    const sp = g.userData.spill;
    if (sp) sp.u.uSpillI.value = on && !this.off.has('spill') ? (W.spill ?? 1) : 0;
    for (const m of g.userData.lights || []) { m.emissive.copy(m.color); m.emissiveIntensity = on ? (W.strength ?? 2) * (m.userData.glow || 1) : 0; m.needsUpdate = true; }
  }

  // The model: fitted to 1 unit, standing at the origin.
  setModel(g) {
    if (this.model) { this.turn.remove(this.model); }
    this.model = g;
    if (!g) return;
    this.turn.rotation.y = 0; this.turn.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g), s = b.getSize(new THREE.Vector3());
    const k = 1 / Math.max(s.x, s.y, s.z, 1e-6);
    g.scale.multiplyScalar(k);
    const b2 = new THREE.Box3().setFromObject(g), c = b2.getCenter(new THREE.Vector3());
    g.position.set(g.position.x - c.x, g.position.y - b2.min.y, g.position.z - c.z);
    g.updateMatrixWorld(true);
    const sp = g.userData.spill;
    for (const t of g.userData.tris || []) t.u.uTile.value = t.tile * g.scale.x;
    if (sp) sp.u.uSpillR.value = sp.radius * g.scale.x;
    this.turn.add(g);
    // The framing, from the object standing still (so it doesn't breathe as it turns).
    const fb = new THREE.Box3().setFromObject(g);
    this.fitC = fb.getCenter(new THREE.Vector3()); this.fitR = fb.getBoundingSphere(new THREE.Sphere()).radius;
    // Each part's box on the turntable, once: rings and pointing follow parts as it turns.
    this.boxes = new Map();
    for (const c of g.children) if (c.userData.part) { const b = new THREE.Box3().setFromObject(c); if (!b.isEmpty()) this.boxes.set(c.userData.part, b); }
    this.applyGlow();
    this.lastSpin = null;
    this.placeTurn();
  }
  // After the turntable moves: glow spill, pictures and the contact shadow follow the object.
  placeTurn() {
    const g = this.model; if (!g) return;
    this.turn.rotation.y = this.spin; this.turn.updateMatrixWorld(true);
    if (this.lastSpin === this.spin) return;
    this.lastSpin = this.spin;
    const sp = g.userData.spill;
    if (sp) sp.local.forEach(([p, w], i) => { const q = g.localToWorld(p.clone()); sp.u.uSpillP.value[i].set(q.x, q.y, q.z, w); });
    if (g.userData.triM) g.userData.triM.value.copy(this.turn.matrixWorld).invert();
    this.contactShadow();
  }

  // A view: the object turned so the camera sees it from az (around, radians; 0.3 is the front
  // view), the camera el up (radians), at dist × the framing distance. The camera itself always
  // stands at the front, so the scene behind never changes.
  view(az = 0.3, el = 0.17, dist = 1) {
    if (!this.model) return;
    this.spin = 0.3 - az; this.el = el; this.dist = dist;
    this.vel.spin = this.vel.el = 0;
    this.place();
  }
  place() {
    this.el = Math.min(1.3, Math.max(0.02, this.el)); this.dist = Math.min(3, Math.max(0.3, this.dist));
    this.placeTurn();
    const c = this.fitC, r = this.fitR, fov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const fit = r / Math.sin(Math.min(fov, Math.atan(Math.tan(fov) * this.camera.aspect)));
    this.controls.target.copy(c);
    const d = new THREE.Vector3(Math.sin(0.3) * Math.cos(this.el), Math.sin(this.el), Math.cos(0.3) * Math.cos(this.el)).normalize();
    this.camera.position.copy(c).add(d.multiplyScalar(fit * 0.82 * this.dist));
    this.camera.lookAt(c);
  }
  // Where it's seen from now, as az, el, dist (to save or repeat a view).
  where() {
    if (!this.model) return null;
    return { az: 0.3 - this.spin, el: this.el, dist: this.dist };
  }
  hookPointer(cv) {
    let last = null;
    cv.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; last = { x: e.clientX, y: e.clientY, t: performance.now() }; this.dragging = true; this.vel.spin = this.vel.el = 0; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => {
      if (!last || !this.model) return;
      const dx = e.clientX - last.x, dy = e.clientY - last.y, dt = Math.max(1, performance.now() - last.t);
      last = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.spin += dx * 0.008; this.el += dy * 0.005;
      this.vel.spin = (dx * 0.008) * Math.min(1, 16 / dt); this.vel.el = 0;
      this.place(); this.controls.dispatchEvent(new Event('change'));
    });
    const up = () => { last = null; this.dragging = false; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { if (!this.model) return; e.preventDefault(); this.dist *= Math.exp(e.deltaY * 0.0015); this.place(); this.controls.dispatchEvent(new Event('change')); }, { passive: false });
  }
  // Each frame: a flicked turntable slows to a stop.
  tickControls() {
    if (this.dragging || Math.abs(this.vel.spin) < 1e-4) { if (!this.dragging) this.vel.spin = 0; return; }
    this.spin += this.vel.spin; this.vel.spin *= 0.92;
    this.place(); this.controls.dispatchEvent(new Event('change'));
  }

  contactShadow() {
    const r = this.renderer, clear = r.getClearAlpha();
    r.setClearAlpha(0);
    this.scene.overrideMaterial = this.depthM;
    r.setRenderTarget(this.csRT); r.clear(); r.render(this.scene, this.csCam);
    this.scene.overrideMaterial = null;
    const blur = (amount) => {
      this.csBlur.visible = true;
      this.csBlur.material = this.hBlur; this.hBlur.uniforms.tDiffuse.value = this.csRT.texture; this.hBlur.uniforms.h.value = amount / 256;
      r.setRenderTarget(this.csBlurRT); r.render(this.csBlur, this.csCam);
      this.csBlur.material = this.vBlur; this.vBlur.uniforms.tDiffuse.value = this.csBlurRT.texture; this.vBlur.uniforms.v.value = amount / 256;
      r.setRenderTarget(this.csRT); r.render(this.csBlur, this.csCam);
      this.csBlur.visible = false;
    };
    blur(this.CS.blur); blur(this.CS.blur * 0.4);
    r.setRenderTarget(null); r.setClearAlpha(clear);
  }

  render() {
    const off = this.off, S = this.S || {};
    this.placeTurn();
    this.refl.visible = this.reflection > 0 && !off.has('reflection');
    this.shadowFloor.visible = !off.has('shadow'); this.csPlane.visible = !off.has('shadow');
    this.gtao.enabled = !off.has('ao');
    this.grade.enabled = !off.has('grade');
    this.mix.material.uniforms.uOn.value = off.has('bloom') ? 0 : 1;
    const dofAmt = off.has('dof') ? 0 : ((S.camera || {}).dof ?? 0);
    this.dof.enabled = dofAmt > 0;
    this.dof.uniforms.focus.value = this.camera.position.distanceTo(this.controls.target);
    this.dof.uniforms.aperture.value = 0.004 * dofAmt;
    const beams = this.bgU.uBeams.value; if (off.has('beams')) this.bgU.uBeams.value = 0;
    if (!off.has('bloom')) this.renderBloom();
    this.composer.render();
    this.bgU.uBeams.value = beams;
  }
  // Bloom only on what glows: a second render where everything else is black.
  renderBloom() {
    const glowing = new Set((this.model && this.model.userData.lights) || []), saved = new Map();
    // Glass lets the glow inside it through: hidden here rather than blacked out.
    const hidden = [];
    this.scene.traverse((o) => {
      if (!o.isMesh || glowing.has(o.material) || !o.layers.isEnabled(0)) return;
      if (o.material.transmission > 0 && o.visible) { o.visible = false; hidden.push(o); return; }
      saved.set(o, o.material); o.material = this.black;
    });
    this.camera.layers.disable(STAGE);
    this.bloomComposer.render();
    this.camera.layers.enable(STAGE);
    for (const [o, m] of saved) o.material = m;
    for (const o of hidden) o.visible = true;
  }

  // The part under a point on the canvas (CSS px from its top left), or ''.
  pick(x, y) {
    if (!this.model) return '';
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1), this.camera);
    const hit = ray.intersectObject(this.model, true)[0];
    let o = hit && hit.object;
    while (o && !o.userData.part) o = o.parent;
    return o ? o.userData.part : '';
  }
  // A part's box on the canvas (CSS px), or null when it's off the canvas.
  partRect(name) {
    const b = this.model && this.boxes && this.boxes.get(name);
    if (!b) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(this.turn.matrixWorld).project(this.camera);
      if (p.z > 1) continue;
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
    if (x0 === Infinity) return null;
    const r = { x: (x0 + 1) / 2 * this.w, y: (1 - y1) / 2 * this.h, w: (x1 - x0) / 2 * this.w, h: (y1 - y0) / 2 * this.h };
    if (r.x > this.w || r.y > this.h || r.x + r.w < 0 || r.y + r.h < 0) return null;
    return r;
  }

  // Before a picture: every shader built and one frame thrown away, so the first picture of a
  // new model isn't missing what was still compiling.
  async warm() {
    try { await this.renderer.compileAsync(this.scene, this.camera); } catch (e) { /* older drivers: the frame below does it */ }
    this.render();
    await new Promise((r) => setTimeout(r, 30));
  }
  // The picture as it is now, drawn into a 2D canvas right after rendering (so nothing's lost).
  grab() {
    this.render();
    const src = this.renderer.domElement, c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  }
  // Many angles in one picture (four sides at three heights, the bottom row close up).
  sheet(cols = 4, rows = 3, px = 300) {
    const keep = this.where();
    const out = document.createElement('canvas'); out.width = cols * px; out.height = rows * px;
    const g = out.getContext('2d'), src = this.renderer.domElement;
    const elev = [0.12, 0.45, 0.1];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const az = (c / cols) * Math.PI * 2 + r * 0.4 + 0.3;
      this.view(az, elev[r % elev.length], r === rows - 1 ? 0.62 : 1.0);
      this.render();
      const s = Math.min(src.width, src.height);
      g.drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, c * px, r * px, px, px);
    }
    if (keep) this.view(keep.az, keep.el, keep.dist);
    return out;
  }
  // The average color of a region (fractions of the picture), after a fresh render.
  sample(x0, y0, x1, y1) {
    const src = this.grab(), c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    g.drawImage(src, x0 * src.width, y0 * src.height, Math.max(1, (x1 - x0) * src.width), Math.max(1, (y1 - y0) * src.height), 0, 0, 64, 64);
    const d = g.getImageData(0, 0, 64, 64).data; let r = 0, gg = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4;
    return [r / n, gg / n, b / n].map(Math.round);
  }

  dispose() {
    try { this.renderer.dispose(); this.renderer.forceContextLoss(); } catch (e) { /* gone */ }
  }
}

export const toBlob = (canvas, type = 'image/jpeg', q = 0.92) => new Promise((res) => canvas.toBlob(res, type, q));
