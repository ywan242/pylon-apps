// The built-in Settings: everything around the model (light, background, ground, glow, camera,
// finish). Saved ones live in data/settings/<name>.json in the same shape (schemas/setting.json).
export const BUILT_IN = [
  {
    name: 'Studio white', about: 'Soft light on a white sweep',
    light: { room: '#2a2a2e', top: 4, key: 9, fill: 1.2, rim: 2, bounce: 0.8, strength: 0.75, rimLight: 0.6,
      sun: { strength: 3.5, from: [-3, 5, 2.5], color: '#ffffff' } },
    background: { center: '#fbfbfc', edge: '#d9d9dc', at: [0.38, 0.62] },
    ground: { shadow: 0.3, contact: 1, contactBlur: 1.2, reflection: 0 },
    glow: { strength: 2, spill: 0.8, bloom: 0.22, bloomRadius: 0.08 },
    camera: { dof: 0.4 },
    finish: { exposure: 1.05, contrast: 1.04, saturation: 1.05, vignette: 0.06 },
  },
  {
    name: 'Warm glow', about: 'Late sun on a wooden table',
    light: { room: '#33281f', top: 2.4, key: 1.5, keyColor: '#fff0e0', fill: 3, rim: 3, rimColor: '#ffc890', bounce: 1, strength: 0.7, rimLight: 2.2,
      sun: { strength: 3.4, from: [4, 3.2, 2], color: '#ffdcb8' } },
    background: { center: '#d2b08a', edge: '#35261a', at: [0.8, 0.75], bokeh: 0.9, bokehColor: '#fff0cc', bokehAt: 0.82 },
    ground: { color: '#a89480', texture: './textures/table-oak.jpg', roughness: 0.6, size: 3, shadow: 0.45, contact: 0.9, contactBlur: 1.6, reflection: 0.12 },
    glow: { strength: 3, spill: 1.8, bloom: 0.5, bloomRadius: 0.15 },
    camera: { dof: 1 },
    finish: { exposure: 1.03, contrast: 1.06, saturation: 0.92, vignette: 0.3 },
  },
  {
    name: 'Dark studio', about: 'Rim lights on black',
    light: { room: '#08080a', top: 1.5, key: 7, fill: 0.3, rim: 6, bounce: 0.1, strength: 0.9, rimLight: 5,
      sun: { strength: 2.6, from: [-3, 5, 2], color: '#ffffff' } },
    background: { center: '#2c2c30', edge: '#050506', at: [0.5, 0.55] },
    ground: { color: '#0b0b0c', roughness: 0.25, size: 2, shadow: 0.5, contact: 0.9, contactBlur: 1.6, reflection: 0.35 },
    glow: { strength: 2.5, spill: 2, bloom: 0.35, bloomRadius: 0.1 },
    camera: { dof: 0.6 },
    finish: { exposure: 1, contrast: 1.08, saturation: 1.05, vignette: 0.3 },
  },
  {
    name: 'Night glass', about: 'Floating on near-black, no floor',
    light: { room: '#000000', top: 0.15, key: 0.4, fill: 0.1, rim: 1.2, bounce: 0, strength: 0.4, rimLight: 0.6,
      sun: { strength: 0.3, from: [-3, 5, 2], color: '#ffffff' } },
    background: { center: '#181818', edge: '#111111', at: [0.5, 0.5] },
    ground: { shadow: 0, contact: 0, reflection: 0 },
    glow: { strength: 3, spill: 2, bloom: 0.35, bloomRadius: 0.22 },
    camera: { dof: 0 },
    finish: { exposure: 1, contrast: 1.05, saturation: 1, vignette: 0 },
  },
];
export const DEFAULT_SETTING = 'Studio white';

// A swatch for menus: the background as a CSS gradient.
export const swatchOf = (s) => {
  const b = (s && s.background) || {};
  return `radial-gradient(circle at 50% 40%, ${b.center || '#eee'}, ${b.edge || '#999'})`;
};
