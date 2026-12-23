import * as THREE from 'three';
import { NOISE_GLSL, NOISE_UNIFORM } from './noise';

/** Which paint scheme the shader lays over the panels. */
export const LIVERY = { plain: 0, hull: 1, pod: 2, wing: 3, finial: 4, droid: 5 } as const;

export interface PaintSpec {
  livery: (typeof LIVERY)[keyof typeof LIVERY];
  /** Typical panel size in metres: along the ship, across it. */
  panel: readonly [number, number];
}

const SURFACE_VERTEX_PARS = /* glsl */ `
varying vec2 vSurf;
varying vec3 vObj;
`;
const SURFACE_VERTEX = /* glsl */ `
vSurf = uv;
vObj = position;
`;

const BUMP_GLSL = /* glsl */ `
vec3 bumpNormal(vec3 surfPos, vec3 n, float height, float facing) {
  vec3 sx = dFdx(surfPos);
  vec3 sy = dFdy(surfPos);
  vec3 r1 = cross(sy, n);
  vec3 r2 = cross(n, sx);
  float det = dot(sx, r1) * facing;
  vec3 grad = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
  return normalize(abs(det) * n - grad);
}
`;

const PAINT_PARS = /* glsl */ `
varying vec2 vSurf;
varying vec3 vObj;
uniform sampler2D uNoise;
uniform vec2 uPanel;
uniform int uLivery;
${NOISE_GLSL}
${BUMP_GLSL}

const vec3 GOLD = vec3(0.62, 0.34, 0.055);
const vec3 CHARCOAL = vec3(0.022, 0.025, 0.03);
const vec3 BARE = vec3(0.42, 0.43, 0.45);

struct PanelHit {
  vec2 id;
  float edge;    // distance to the nearest panel joint, metres
  vec2 rivetUv;  // distance in from the joint, distance along it
};

PanelHit panelAt(vec2 p) {
  float col = floor(p.x / uPanel.x);
  float x = p.x - col * uPanel.x;
  float rowH = uPanel.y * mix(0.7, 1.45, hash21(vec2(col, 3.0)));
  float yy = p.y / rowH + hash21(vec2(col, 7.0));
  float row = floor(yy);
  float y = (yy - row) * rowH;
  float w = uPanel.x;
  float split = step(0.55, hash21(vec2(col, row + 11.0)));
  float half_ = w * 0.5;
  float side = split * step(half_, x);
  x -= side * half_;
  w -= split * half_;
  float dx = min(x, w - x);
  float dy = min(y, rowH - y);
  PanelHit hit;
  hit.id = vec2(col * 2.0 + side, row);
  hit.edge = min(dx, dy);
  hit.rivetUv = dx < dy ? vec2(dx, y) : vec2(dy, x);
  return hit;
}

float band(float x, float a, float b, float aa) {
  return smoothstep(a - aa, a + aa, x) * (1.0 - smoothstep(b - aa, b + aa, x));
}

// rgb: paint colour, a: gloss (1 = polished, 0 = matt)
vec4 livery(vec2 p, vec3 base, float px) {
  vec4 c = vec4(base, 1.0);
  float aa = max(px, 0.0008);
  if (uLivery == ${LIVERY.hull}) {
    float crown = 1.0 - step(5.0, p.y);
    float v = abs(p.y);
    float w = mix(0.1, 0.2, smoothstep(1.95, 3.4, p.x));
    float along = band(p.x, 1.95, 3.52, aa) * crown;
    c = mix(c, vec4(CHARCOAL, 0.05), along * (1.0 - smoothstep(w - aa, w + aa, v)));
    c = mix(c, vec4(GOLD, 1.0), along * band(v, w + 0.022, w + 0.05, aa));
    c.rgb = mix(c.rgb, GOLD, 1.0 - smoothstep(0.66 - aa, 0.66 + aa, p.x));
    c.rgb = mix(c.rgb, CHARCOAL, band(p.x, 0.68, 0.70, aa));
    float spear = 0.1 * (1.0 - (p.x - 5.95) / 1.5);
    float spine = crown * step(5.95, p.x) * step(p.x, 7.45);
    c.rgb = mix(c.rgb, GOLD, spine * (1.0 - smoothstep(spear - aa, spear + aa, v)));
    c.rgb = mix(c.rgb, CHARCOAL, spine * band(v, spear + 0.012, spear + 0.022, aa));
    c.rgb = mix(c.rgb, c.rgb * 0.72, 1.0 - crown);
  } else if (uLivery == ${LIVERY.pod}) {
    c.rgb = mix(c.rgb, GOLD, band(p.x, 0.98, 1.06, aa) + band(p.x, 1.085, 1.1, aa));
    c = mix(c, vec4(CHARCOAL, 0.3), band(p.x, 2.82, 3.02, aa));
    c.rgb = mix(c.rgb, GOLD, band(p.x, 2.785, 2.805, aa));
  } else if (uLivery == ${LIVERY.wing}) {
    c.rgb = mix(c.rgb, GOLD, band(p.y, 2.2, 2.3, aa) + band(p.y, 2.33, 2.35, aa));
    float walk = band(p.y, 0.62, 1.02, aa) * band(p.x, 1.62, 2.28, aa);
    c = mix(c, vec4(CHARCOAL, 0.0), walk * 0.85);
  } else if (uLivery == ${LIVERY.finial}) {
    c.rgb = mix(c.rgb, GOLD, band(p.x, 4.2, 4.24, aa) + band(p.x, 4.27, 4.28, aa));
  }
  return c;
}
`;

const PAINT_COLOR = /* glsl */ `
vec2 sFw = fwidth(vSurf);
float px = max(max(sFw.x, sFw.y), 1e-5);
vec4 nBroad = texture2D(uNoise, vSurf * 0.37);
vec4 nFine = texture2D(uNoise, vSurf * 2.3 + 0.31);
float nStreak = texture2D(uNoise, vec2(vSurf.x * 0.16, vSurf.y * 2.7) + 0.13).g;
float sHeight = 0.0;
float sRough;
float sMetal;

if (gl_FrontFacing) {
  PanelHit hit = panelAt(vSurf);
  float tint = hash21(hit.id + 17.0);
  float near = 1.0 - smoothstep(0.003, 0.009, px);

  vec4 paint = livery(vSurf, diffuseColor.rgb, px);
  vec3 col = paint.rgb;
  col *= mix(0.9, 1.05, tint);
  col = mix(col, col * vec3(0.6, 0.63, 0.67), step(0.86, tint) * paint.a);

  // Joints: a dark groove whose contrast is conserved when it is thinner than a pixel.
  const float GROOVE = 0.0021;
  float cover = clamp(GROOVE * 2.6 / px, 0.24, 1.0);
  float joint = (1.0 - smoothstep(GROOVE, GROOVE + max(px, 0.0012), hit.edge)) * cover;

  // Flush rivets along every joint.
  const float PITCH = 0.042;
  vec2 rv = vec2(hit.rivetUv.x - 0.02, (fract(hit.rivetUv.y / PITCH) - 0.5) * PITCH);
  float rr = length(rv);
  float rivet = (1.0 - smoothstep(0.004 - px, 0.004 + px, rr)) * near;
  float rivetRing = band(rr, 0.0036, 0.0052, px) * near;

  // Wear: airflow streaks, dirt held in joints, chips where the paint meets an edge.
  float grime = exp(-hit.edge * 42.0) * (0.08 + 0.5 * nBroad.g) + smoothstep(0.5, 0.95, nStreak) * 0.24;
  float chips = smoothstep(0.83, 0.86, nFine.g * 0.7 + nBroad.r * 0.2 + 0.24 * exp(-hit.edge * 70.0));
  col *= 1.0 - vec3(0.32, 0.36, 0.42) * grime;
  col = mix(col, BARE, chips);

  // Heat staining and soot around the exhaust.
  float heat = 0.0;
  float soot = 0.0;
  if (uLivery == ${LIVERY.pod}) heat = smoothstep(2.55, 3.15, vSurf.x + 0.2 * (nStreak - 0.5));
  if (uLivery == ${LIVERY.finial}) {
    heat = 1.0 - smoothstep(3.5, 4.25, vSurf.x + 0.45 * (nStreak - 0.5));
    soot = heat * heat;
  }
  vec3 temper = mix(vec3(0.42, 0.27, 0.10), vec3(0.13, 0.12, 0.26), smoothstep(0.35, 0.85, heat));
  col = mix(col, temper, heat * 0.62);
  col = mix(col, vec3(0.02), soot * 0.55);

  col = mix(col, col * 0.16, joint);
  col = mix(col, col * 0.55, rivetRing * 0.8);
  diffuseColor.rgb = col;

  float bare = max(chips, heat * 0.7);
  sRough = mix(mix(0.62, 0.21, paint.a), 0.42, bare) + 0.1 * (tint - 0.5) + 0.22 * grime + 0.12 * (nFine.b - 0.5);
  sMetal = mix(0.12, 0.85, bare) * (1.0 - joint);
  sHeight = (-0.0022 * joint + 0.0009 * rivet - 0.0006 * chips + 0.0007 * nBroad.r * near) * near;
} else {
  // Inside faces: primer over a machined rib grid.
  vec2 cell = abs(fract(vSurf / vec2(0.16, 0.12)) - 0.5) * vec2(0.16, 0.12);
  float toRib = min(0.08 - cell.x, 0.06 - cell.y);
  float rib = 1.0 - smoothstep(0.006, 0.006 + max(px, 0.003), toRib);
  float pocket = exp(-max(toRib - 0.006, 0.0) * 55.0);
  diffuseColor.rgb = mix(vec3(0.17, 0.19, 0.13), vec3(0.32, 0.34, 0.27), rib) * (1.0 - 0.45 * pocket * (1.0 - rib));
  diffuseColor.rgb *= 0.75 + 0.5 * nBroad.g;
  sRough = 0.7;
  sMetal = 0.25;
  sHeight = 0.006 * rib * (1.0 - smoothstep(0.006, 0.02, px));
}
`;

const PAINT_NORMAL = /* glsl */ `
normal = bumpNormal(-vViewPosition, normal, sHeight, faceDirection);
`;

const METAL_PARS = /* glsl */ `
varying vec2 vSurf;
varying vec3 vObj;
uniform sampler2D uNoise;
${BUMP_GLSL}
`;

const METAL_COLOR = /* glsl */ `
vec2 mUv = vObj.zy * 1.7 + vObj.x * vec2(0.9, 1.3);
vec4 mBroad = texture2D(uNoise, mUv * 0.6);
vec4 mFine = texture2D(uNoise, mUv * vec2(1.4, 7.0));
float sRough = 0.24 * (mBroad.g - 0.45) + 0.18 * (mFine.b - 0.5);
float stain = smoothstep(0.55, 0.9, mBroad.r);
diffuseColor.rgb *= (0.86 + 0.28 * mFine.b) * (1.0 - 0.35 * stain);
`;

type ShaderPatch = (shader: THREE.WebGLProgramParametersWithUniforms) => void;

const insertAfter = (source: string, chunk: string, code: string): string =>
  source.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);

/** `Material.clone` drops shader patches, so remember and re-apply them. */
function patchMaterial<T extends THREE.Material>(material: T, key: string, patch: ShaderPatch): T {
  material.onBeforeCompile = patch;
  material.customProgramCacheKey = () => key;
  return material;
}

/**
 * A private copy whose opacity can be animated. Three.js compiles opaque materials to ignore alpha;
 * writing it unconditionally lets a panel switch to fading without a mid-animation recompile.
 */
export function cloneFadable<T extends THREE.Material>(source: T): T {
  const copy = source.clone();
  copy.forceSinglePass = true;
  return patchMaterial(copy, `${source.customProgramCacheKey()}|fadable`, (shader) => {
    source.onBeforeCompile(shader, undefined as never);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      'gl_FragColor = vec4(outgoingLight, diffuseColor.a);',
    );
  });
}

function patchSurfaceVertex(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = SURFACE_VERTEX_PARS + insertAfter(shader.vertexShader, 'begin_vertex', SURFACE_VERTEX);
  shader.uniforms.uNoise = NOISE_UNIFORM;
}

/** Painted sheet metal: panels, rivets, livery, wear, and ribbed structure on the back. */
export function paintedPanels(color: string, { livery, panel }: PaintSpec): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide });
  material.forceSinglePass = true;
  const uPanel = { value: new THREE.Vector2(...panel) };
  const uLivery = { value: livery };

  return patchMaterial(material, 'painted-panels', (shader) => {
    patchSurfaceVertex(shader);
    Object.assign(shader.uniforms, { uPanel, uLivery });
    const steps: Array<[string, string]> = [
      ['color_fragment', PAINT_COLOR],
      ['roughnessmap_fragment', 'roughnessFactor = clamp(sRough, 0.08, 1.0);'],
      ['metalnessmap_fragment', 'metalnessFactor = sMetal;'],
      ['normal_fragment_maps', PAINT_NORMAL],
    ];
    shader.fragmentShader = PAINT_PARS + steps.reduce((src, [chunk, code]) => insertAfter(src, chunk, code), shader.fragmentShader);
  });
}

/** Machined or cast metal with uneven polish and light staining. */
export function wornMetal(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return patchMaterial(new THREE.MeshStandardMaterial(params), 'worn-metal', (shader) => {
    patchSurfaceVertex(shader);
    shader.fragmentShader =
      METAL_PARS +
      insertAfter(
        insertAfter(shader.fragmentShader, 'color_fragment', METAL_COLOR),
        'roughnessmap_fragment',
        'roughnessFactor = clamp(roughnessFactor + sRough, 0.08, 1.0);',
      );
  });
}

/** Clear canopy: nearly invisible face-on, mirror-like at glancing angles. */
export function canopyGlass(params: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial {
  return patchMaterial(new THREE.MeshPhysicalMaterial(params), 'canopy-glass', (shader) => {
    // Reflections keep full strength however clear the glass is, so they also raise its alpha.
    shader.fragmentShader = insertAfter(
      shader.fragmentShader,
      'normal_fragment_maps',
      `float rim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.6);
       diffuseColor.a = opacity * mix(0.5, 2.6, rim);`,
    ).replace(
      '#include <opaque_fragment>',
      `float shine = max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b));
       float cover = clamp(diffuseColor.a + shine, 0.0, 1.0);
       gl_FragColor = vec4((totalDiffuse * diffuseColor.a + totalSpecular) / max(cover, 1e-3), cover);`,
    );
  });
}
