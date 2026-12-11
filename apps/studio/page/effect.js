// An effect: a picture drawn by a shader (effect.glsl) — for designed graphics like glows, glass,
// light streaks and gradients, where every line sits where it's put, rather than objects lit in a
// scene. It takes Shadertoy's shape, so any shader written that way works:
//
//   void mainImage(out vec4 fragColor, in vec2 fragCoord)   // fragCoord in pixels, (0,0) bottom left
//   iResolution (vec3: width, height, 1), iTime (seconds), iDuration (the loop's length, seconds)
//
// Its named numbers are uniforms with a comment giving the default and range, then what it does:
//   uniform float glow;   // 0.8 [0, 2] how bright the glow is
//   uniform vec3 tint;    // #ffeedd the light's color
//   uniform vec2 centre;  // 0.5, 0.45 [0, 1] where the ball sits
// The object's own values (object.json "params") win over the defaults.

const HEAD = `#version 300 es
precision highp float;
uniform vec3 iResolution; uniform float iTime; uniform float iDuration; uniform int iFrame;
out vec4 pylonOut;
`;
const TAIL = `
void main() { vec4 c = vec4(0.0, 0.0, 0.0, 1.0); mainImage(c, gl_FragCoord.xy); pylonOut = vec4(c.rgb, 1.0); }`;

const hex = (s) => { const h = s.replace('#', ''); const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

// The named numbers a shader declares: [{ name, type, value, min, max, about }].
export function paramsOf(src) {
  const out = [];
  const re = /^[ \t]*uniform\s+(float|vec2|vec3|vec4)\s+(\w+)\s*;[ \t]*(?:\/\/[ \t]*(.*))?$/gm;
  let m;
  while ((m = re.exec(src))) {
    const [, type, name, note = ''] = m;
    if (/^i[A-Z]/.test(name)) continue;
    const n = { float: 1, vec2: 2, vec3: 3, vec4: 4 }[type];
    let rest = note.trim(), value = null, min = null, max = null;
    const hx = /^(#[0-9a-fA-F]{3,6})\b/.exec(rest);
    if (hx) { value = hex(hx[1]).concat(n === 4 ? [1] : []).slice(0, n); rest = rest.slice(hx[0].length); }
    else {
      const nums = /^(-?[\d.]+(?:\s*,\s*-?[\d.]+)*)/.exec(rest);
      if (nums) { value = nums[1].split(/\s*,\s*/).map(Number).slice(0, n); rest = rest.slice(nums[0].length); }
    }
    const rg = /^\s*\[\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\]/.exec(rest);
    if (rg) { min = +rg[1]; max = +rg[2]; rest = rest.slice(rg[0].length); }
    if (!value) value = new Array(n).fill(0);
    while (value.length < n) value.push(value[value.length - 1]);
    if (min == null && hx) { min = 0; max = 1; }
    out.push({ name, type, value: n === 1 ? value[0] : value, min, max, about: rest.trim() });
  }
  return out;
}

export class EffectStage {
  constructor(canvas, { width = 800, height = 800 } = {}) {
    this.canvas = canvas; canvas.width = width; canvas.height = height;
    this.w = width; this.h = height;
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
    if (!gl) throw new Error('WebGL 2 isn’t available here.');
    this.gl = gl; this.prog = null; this.params = []; this.values = {}; this.t = 0; this.duration = 6;
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }
  // Compiles a shader. Gives its problems (compile errors with line numbers as in effect.glsl).
  load(src) {
    const gl = this.gl, problems = [];
    if (!/\bvoid\s+mainImage\s*\(/.test(src)) return ['effect.glsl needs void mainImage(out vec4 fragColor, in vec2 fragCoord) { … }.'];
    const headLines = HEAD.split('\n').length - 1;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; };
    const vs = sh(gl.VERTEX_SHADER, '#version 300 es\nlayout(location=0) in vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }');
    const fs = sh(gl.FRAGMENT_SHADER, HEAD + src.replace(/^\s*#version.*$/m, '').replace(/^\s*precision\s+\w+\s+float\s*;/m, '') + TAIL);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(fs) || 'it doesn’t compile';
      // Line numbers as in the file the agent wrote.
      return [log.replace(/ERROR:\s*0:(\d+):/g, (_, l) => `effect.glsl line ${Math.max(1, l - headLines)}:`).trim()];
    }
    const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return [gl.getProgramInfoLog(pr) || 'it doesn’t link'];
    if (this.prog) gl.deleteProgram(this.prog);
    this.prog = pr; this.params = paramsOf(src); this.loc = {};
    for (const n of ['iResolution', 'iTime', 'iDuration', 'iFrame']) this.loc[n] = gl.getUniformLocation(pr, n);
    for (const p of this.params) { this.loc[p.name] = gl.getUniformLocation(pr, p.name); if (!this.loc[p.name]) problems.push(`${p.name} is declared but not used.`); }
    return problems;
  }
  // The object's own values over the defaults.
  set(values) { this.values = Object.assign({}, values || {}); }
  value(p) { const v = this.values[p.name]; return v == null ? p.value : v; }
  setSize(w, h) { this.w = this.canvas.width = w; this.h = this.canvas.height = h; }
  render(t = this.t) {
    const gl = this.gl; if (!this.prog) return;
    this.t = t;
    gl.viewport(0, 0, this.w, this.h); gl.useProgram(this.prog); gl.bindVertexArray(this.vao);
    gl.uniform3f(this.loc.iResolution, this.w, this.h, 1); gl.uniform1f(this.loc.iTime, t);
    gl.uniform1f(this.loc.iDuration, this.duration); gl.uniform1i(this.loc.iFrame, Math.round(t * 30));
    for (const p of this.params) {
      const l = this.loc[p.name]; if (!l) continue;
      const v = this.value(p), a = Array.isArray(v) ? v : [v];
      gl[`uniform${a.length}fv`](l, a);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  grab(t) {
    this.render(t);
    const c = document.createElement('canvas'); c.width = this.w; c.height = this.h;
    c.getContext('2d').drawImage(this.canvas, 0, 0);
    return c;
  }
  dispose() { const e = this.gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); }
}
