// Studio's material library. A model names a material for each part; the part's color tints it.
// Kept small and named, so improving one improves every model that uses it.
import * as THREE from './three/three.module.js';

// Each: what it's for (the agent reads these in pyl studio guide), its surface, and its default
// color when the model gives none.
export const MATERIALS = {
  'plastic/brick': { about: 'glossy toy-brick plastic', color: '#c91a09', p: { roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.12, specularIntensity: 0.6 } },
  'plastic/matte': { about: 'matte plastic, like a phone case', color: '#e8e6e1', p: { roughness: 0.68, specularIntensity: 0.45 } },
  'plastic/soft-touch': { about: 'soft-touch, rubbery plastic, like a remote', color: '#2a2b2e', p: { roughness: 0.88, sheen: 0.35, sheenRoughness: 0.8, specularIntensity: 0.3 } },
  'plastic/clear': { about: 'see-through tinted plastic', color: '#f5cd2f', p: { roughness: 0.06, transmission: 0.92, thickness: 0.3, ior: 1.46, specularIntensity: 1 } },
  'metal/polished': { about: 'polished metal; its color is the metal (silver by default)', color: '#d7d8da', p: { metalness: 1, roughness: 0.12 } },
  'metal/brushed': { about: 'brushed metal with soft, stretched highlights', color: '#c8cacc', p: { metalness: 1, roughness: 0.34, anisotropy: 0.7 } },
  'metal/gold': { about: 'polished gold', color: '#e3b45a', p: { metalness: 1, roughness: 0.18 } },
  'metal/chrome': { about: 'mirror chrome', color: '#f4f5f6', p: { metalness: 1, roughness: 0.03 } },
  'paint/gloss': { about: 'glossy painted metal, like a car or an appliance', color: '#b3261e', p: { metalness: 0.2, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.04 } },
  'ceramic/glaze': { about: 'glazed ceramic, like a mug', color: '#f2efe8', p: { roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06, specularIntensity: 0.7 } },
  'ceramic/matte': { about: 'unglazed or matte ceramic', color: '#e6e0d6', p: { roughness: 0.82, specularIntensity: 0.35 } },
  'glass/clear': { about: 'clear glass; bends what is behind it (needs something behind to show)', color: '#ffffff', p: { roughness: 0, transmission: 1, thickness: 0.5, ior: 1.5, specularIntensity: 1 } },
  'glass/frosted': { about: 'frosted glass', color: '#ffffff', p: { roughness: 0.42, transmission: 1, thickness: 0.5, ior: 1.5, specularIntensity: 1 } },
  'wood/oak': { about: 'oiled oak with grain', color: '#c4925a', wood: '#a8743f', p: { roughness: 0.55, specularIntensity: 0.4 } },
  'wood/walnut': { about: 'dark walnut with grain', color: '#7a5233', wood: '#5d3a22', p: { roughness: 0.5, specularIntensity: 0.4 } },
  'fabric/cloth': { about: 'woven cloth, soft sheen at the edges', color: '#8a8f99', p: { roughness: 0.95, sheen: 1, sheenRoughness: 0.6, specularIntensity: 0.2 } },
  'paper/matte': { about: 'matte paper or card, like wrapping paper', color: '#f1ede4', p: { roughness: 0.92, specularIntensity: 0.2 } },
  'rubber': { about: 'rubber, like a tire or a grip', color: '#1d1d1f', p: { roughness: 0.86, specularIntensity: 0.3 } },
  'stone/concrete': { about: 'concrete or stone', color: '#a9a6a0', p: { roughness: 0.92, specularIntensity: 0.25 } },
  'light': { about: 'glows (a bulb, a screen, a star); its color is the light’s; glow: n sets how strongly', color: '#f5cd2f', glow: 1, p: { roughness: 0.15, specularIntensity: 1 } },
  'light/soft': { about: 'soft light with feathered edges that adds up where it overlaps: light trails, wisps, haze (best on ribbons)', color: '#ffffff', glow: 1, soft: true, p: { roughness: 1, metalness: 0, specularIntensity: 0, envMapIntensity: 0 } },
};
export const DEFAULT_MATERIAL = 'plastic/brick';

const woodCache = new Map();
function woodTexture(base) {
  if (woodCache.has(base)) return woodCache.get(base);
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) {
    const y = rnd() * 512, w = 1 + rnd() * 4;
    g.strokeStyle = `rgba(${40 + rnd() * 30},${22 + rnd() * 18},10,${0.18 + rnd() * 0.3})`;
    g.lineWidth = w; g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 16) g.lineTo(x, y + Math.sin(x / 60 + i) * 6);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1);
  woodCache.set(base, t);
  return t;
}

// A material for a part: name from the library, color as a tint, o: { roughness, metalness,
// glow, … } to adjust. Unknown names fall back to the default, and say so in errors.
export function makeMaterial(name, color, o = {}) {
  const M = MATERIALS[name];
  if (!M) throw new Error(`No material “${name}”. Studio has: ${Object.keys(MATERIALS).join(', ')}.`);
  const c = new THREE.Color(color == null ? M.color : color);
  const p = Object.assign({ color: c }, M.p);
  for (const k of ['roughness', 'metalness', 'clearcoat', 'transmission', 'thickness', 'ior', 'sheen', 'anisotropy', 'opacity', 'iridescence', 'dispersion']) if (typeof o[k] === 'number') p[k] = o[k];
  if (M.wood && !o.texture) { p.map = woodTexture(M.wood); p.color = new THREE.Color(color == null ? '#ffffff' : color).lerp(new THREE.Color('#ffffff'), 0.4); }
  if (p.sheen) p.sheenColor = c.clone().lerp(new THREE.Color('#ffffff'), 0.3);
  if (typeof o.opacity === 'number' && o.opacity < 1) p.transparent = true;
  if (o.double) p.side = THREE.DoubleSide;
  if (p.iridescence) Object.assign(p, { iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 520 });
  // Glass doesn't hide what glows inside or behind it (soft light draws after it).
  if (p.transmission > 0) p.depthWrite = false;
  if (M.soft) Object.assign(p, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const m = new THREE.MeshPhysicalMaterial(p);
  m.userData.material = name;
  const glow = o.glow != null ? (o.glow === true ? 1 : Number(o.glow) || 0) : M.glow || 0;
  if (glow > 0) m.userData.glow = glow;
  // Soft light fades out across a ribbon's width ('uv') or towards a shape's edges ('view').
  if (M.soft) m.userData.soft = o.feather === 'uv' ? 'uv' : 'view';
  if (M.soft && Array.isArray(o.front)) m.userData.front = o.front;
  return m;
}
