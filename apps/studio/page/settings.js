// The built-in Settings: everything around the model (light, background, ground, glow, camera,
// finish). Saved ones live in data/settings/<name>.json in the same shape (schemas/setting.json).
export const BUILT_IN = [
  {
    name: 'Studio white', about: 'Soft even light on a white sweep',
    light: { room: '#3c3c40', top: 5.5, key: 5, fill: 2.2, rim: 4, bounce: 1.6, strength: 0.6,
      sun: { strength: 3.2, from: [-2.5, 6, 3], color: '#ffffff' } },
    background: { center: '#f1f0f2', edge: '#d2d0d5' },
    ground: { shadow: 0.16, contact: 0.75, reflection: 0 },
    glow: { strength: 2, spill: 0.8, bloom: 0.22, bloomRadius: 0.08 },
    camera: { dof: 0.6 },
    finish: { exposure: 1, contrast: 1.06, saturation: 1.08, vignette: 0.18 },
  },
  {
    name: 'Warm glow', about: 'Warm key light, light beams, glow on',
    light: { room: '#2a2420', top: 4, key: 6, keyColor: '#ffd2a0', fill: 0.7, rim: 3.2, rimColor: '#ffc890', bounce: 0.4, strength: 0.65,
      sun: { strength: 3, from: [3, 5, -1.5], color: '#ffd6a8' } },
    background: { center: '#8a8590', edge: '#4a4650', beams: 0.45, beamColor: '#ffd9a8', bokeh: 0.45, bokehColor: '#ffc987' },
    ground: { shadow: 0.22, contact: 0.75, reflection: 0.4 },
    glow: { strength: 3, spill: 1.8, bloom: 0.55, bloomRadius: 0.15 },
    camera: { dof: 1 },
    finish: { exposure: 1, contrast: 1.1, saturation: 1.12, vignette: 0.35 },
  },
  {
    name: 'Dark studio', about: 'Rim lights on near black',
    light: { room: '#111114', top: 2.6, key: 2, fill: 0.5, rim: 4, bounce: 0.2, strength: 1,
      sun: { strength: 1.2, from: [-2.5, 6, 2], color: '#ffffff' } },
    background: { center: '#3a3b40', edge: '#0e0e11' },
    ground: { shadow: 0.35, contact: 0.75, reflection: 0.3 },
    glow: { strength: 3, spill: 2.2, bloom: 0.55, bloomRadius: 0.15 },
    camera: { dof: 1 },
    finish: { exposure: 1, contrast: 1.08, saturation: 1.1, vignette: 0.4 },
  },
];
export const DEFAULT_SETTING = 'Studio white';

// A swatch for menus: the background as a CSS gradient.
export const swatchOf = (s) => {
  const b = (s && s.background) || {};
  return `radial-gradient(circle at 50% 40%, ${b.center || '#eee'}, ${b.edge || '#999'})`;
};
