import * as THREE from 'three';
import { LIVERY, canopyGlass, paintedPanels, wornMetal } from './render/paint';

const GOLD_HEX = '#c8962f';

const metal = (color: string, roughness: number, metalness: number): THREE.MeshStandardMaterial =>
  wornMetal({ color, roughness, metalness });

const matt = (color: string, roughness = 0.85): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness });

/** Unlit light source; values above 1 bloom. */
const lamp = (color: string, intensity: number): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) });

const PAINT_WHITE = '#e6e4dc';

export const MATERIALS = {
  hullPaint: paintedPanels(PAINT_WHITE, { livery: LIVERY.hull, panel: [0.6, 0.31] }),
  podPaint: paintedPanels(PAINT_WHITE, { livery: LIVERY.pod, panel: [0.52, 0.29] }),
  wingPaint: paintedPanels(PAINT_WHITE, { livery: LIVERY.wing, panel: [0.34, 0.44] }),
  finialPaint: paintedPanels(PAINT_WHITE, { livery: LIVERY.finial, panel: [0.46, 0.4] }),
  plainPaint: paintedPanels(PAINT_WHITE, { livery: LIVERY.plain, panel: [0.4, 0.26] }),
  greyPaint: paintedPanels('#9b9fa3', { livery: LIVERY.plain, panel: [0.36, 0.24] }),
  droidPaint: paintedPanels('#e9e8e4', { livery: LIVERY.droid, panel: [0.41, 0.3] }),
  chrome: metal('#d5d8dc', 0.2, 1),
  dark: metal('#24272c', 0.46, 0.55),
  steel: metal('#8b9097', 0.38, 0.9),
  gold: metal(GOLD_HEX, 0.3, 0.95),
  copper: metal('#b5653a', 0.36, 0.95),
  blueMetal: metal('#3c7598', 0.36, 0.85),
  droidBlue: new THREE.MeshPhysicalMaterial({ color: '#1c4f8f', roughness: 0.35, metalness: 0.5, clearcoat: 0.8 }),
  coolant: new THREE.MeshPhysicalMaterial({ color: '#4fa9b6', roughness: 0.25, metalness: 0.4, clearcoat: 0.6 }),
  rubber: matt('#17191c', 0.8),
  cableRed: matt('#8c2f26', 0.6),
  cableYellow: matt('#b58a2a', 0.6),
  suit: matt('#8a6a45', 0.9),
  suitDark: matt('#3a2f26', 0.75),
  helmet: new THREE.MeshPhysicalMaterial({ color: '#e8e4d8', roughness: 0.4, clearcoat: 0.9, clearcoatRoughness: 0.1 }),
  visor: new THREE.MeshPhysicalMaterial({ color: '#1a1206', roughness: 0.08, metalness: 0.7, clearcoat: 1 }),
  bayWell: new THREE.MeshStandardMaterial({ color: '#4c5148', roughness: 0.75, metalness: 0.35, side: THREE.BackSide }),
  /** Exhaust liner; its glow follows engine speed. */
  hotMetal: new THREE.MeshStandardMaterial({ color: '#2b2320', roughness: 0.6, metalness: 0.6, emissive: '#ff6a24' }),
  glass: canopyGlass({
    color: '#b9d3df',
    roughness: 0.04,
    transparent: true,
    opacity: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
  lampRed: lamp('#ff3a26', 3.2),
  lampGreen: lamp('#4dff86', 2.4),
  lampAmber: lamp('#ffb03a', 2.6),
  lampBlue: lamp('#58b8ff', 3),
  lampWhite: lamp('#fff2dc', 3.4),
};

/* ------------------------------------------------------------------ highlight & isolation */

const HIGHLIGHT_PX = 1.7;

/** Gold rim drawn around whichever system the sequence is currently showing. */
export const HIGHLIGHT_MATERIAL = new THREE.ShaderMaterial({
  vertexShader: /* glsl */ `
    uniform float uPx;
    uniform vec2 uRes;
    void main() {
      vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      vec2 d = (projectionMatrix * vec4(normalize(normalMatrix * normal), 0.0)).xy;
      float l = length(d);
      d = l > 1e-5 ? d / l : vec2(0.0);
      clip.xy += d * uPx * 2.0 / uRes * clip.w;
      gl_Position = clip;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uCol;
    void main() {
      gl_FragColor = vec4(uCol, 1.0);
    }
  `,
  side: THREE.BackSide,
  polygonOffset: true,
  polygonOffsetFactor: 2,
  polygonOffsetUnits: 2,
  uniforms: {
    uPx: { value: HIGHLIGHT_PX },
    uRes: { value: new THREE.Vector2(1600, 900) },
    uCol: { value: new THREE.Color(GOLD_HEX).multiplyScalar(1.3) },
  },
});

export const GHOST_MATERIAL = new THREE.ShaderMaterial({
  vertexShader: /* glsl */ `
    varying vec3 vN;
    varying vec3 vV;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal);
      vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uCol;
    uniform vec3 uSil;
    uniform float uA;
    uniform float uSolid;
    varying vec3 vN;
    varying vec3 vV;
    void main() {
      float d = abs(dot(normalize(vN), normalize(vV)));
      float f = pow(clamp(1.0 - d, 0.0, 1.0), 2.2);
      vec3 lit = uSil * (0.55 + 0.45 * d);
      gl_FragColor = vec4(mix(uCol, lit, uSolid), mix(uA * (0.03 + 0.55 * f), 1.0, uSolid));
    }
  `,
  uniforms: {
    uCol: { value: new THREE.Color('#7fa4c8') },
    uSil: { value: new THREE.Color('#d9d9d5') },
    uA: { value: 0.5 },
    uSolid: { value: 0 },
  },
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  forceSinglePass: true,
});
