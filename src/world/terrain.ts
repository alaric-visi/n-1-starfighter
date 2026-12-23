import * as THREE from 'three';
import { smoothstep } from '../math';
import { NOISE_GLSL, NOISE_UNIFORM } from '../render/noise';
import { DUSK_GLSL, DUSK_SUN_UNIFORM } from './sky';

const SIZE = 6400;
const SEGMENTS = 256;
const CELL = SIZE / SEGMENTS;
const BASE = -1.2;
const RELIEF = 190;
/** Ship height by which the deck has faded; the valley floor stays flat beneath it until then. */
const DECK_CLEAR = 12;

const LAND_GLSL = /* glsl */ `
const float BASE = ${BASE.toFixed(1)};
const float RELIEF = ${RELIEF.toFixed(1)};
float valleyC(float z) {
  return 130.0 * sin(z / 1900.0) + 50.0 * sin(z / 730.0 + 1.3);
}
float riverC(float z) {
  return valleyC(z) + 60.0 * sin(z / 310.0);
}
`;

const VERTEX = /* glsl */ `
uniform float uScroll;
uniform float uSwell;
varying vec3 vW;
varying vec3 vN;
varying vec2 vQ;
${NOISE_GLSL}
${LAND_GLSL}
float valleyW(float z) {
  return 290.0 + 110.0 * sin(z / 1300.0 + 0.7);
}
float hills(vec2 q) {
  float h = 0.0;
  float a = 0.55;
  vec2 p = q / 760.0;
  for (int i = 0; i < 5; i++) {
    float n = vnoise(p);
    h += a * mix(n, 1.0 - abs(n * 2.0 - 1.0), 0.45);
    p = p * 2.03 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  float ridge = 1.0 - abs(vnoise(q / 2400.0 + 3.7) * 2.0 - 1.0);
  return clamp(h * 0.85 + ridge * ridge * 0.45 - 0.12, 0.0, 1.2);
}
float land(vec2 q) {
  float d = abs(q.x - valleyC(q.y));
  float flank = smoothstep(valleyW(q.y), valleyW(q.y) + 560.0, d);
  float far = 1.0 + 0.9 * smoothstep(900.0, 2600.0, abs(q.x));
  return BASE + RELIEF * (flank * hills(q) * far + 0.022 * uSwell * vnoise(q / 90.0));
}
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vec2 q = vec2(position.x, -position.y + uScroll);
  float h = land(q);
  const float E = 14.0;
  vN = normalize(vec3(h - land(q + vec2(E, 0.0)), E, h - land(q + vec2(0.0, E))));
  w.y = h;
  vW = w.xyz;
  vQ = q;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform float uLand;
uniform vec3 uShip;
varying vec3 vW;
varying vec3 vN;
varying vec2 vQ;
${NOISE_GLSL}
${LAND_GLSL}
${DUSK_GLSL}

float seg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
/** Plan outline of the ship, mirrored about its centreline. */
float shipSdf(vec2 p) {
  p.x = abs(p.x);
  float d = seg(p, vec2(0.0, 5.0), vec2(0.0, -5.4)) - 0.42;
  d = min(d, seg(p, vec2(2.95, 5.4), vec2(2.95, 2.1)) - 0.37);
  d = min(d, seg(p, vec2(2.95, 2.1), vec2(2.95, -0.3)) - 0.12);
  d = min(d, seg(p, vec2(0.0, 3.0), vec2(2.6, 3.0)) - 0.22);
  return min(d, seg(p, vec2(0.5, 4.3), vec2(2.6, 3.5)) - 0.25);
}

/** One layer of tree crowns. xy: lean of the canopy surface, z: how much crown covers this point. */
vec3 crowns(vec2 p, float size) {
  vec2 cell = floor(p / size);
  vec2 jitter = hash22(cell);
  vec2 centre = (cell + 0.3 + 0.4 * jitter) * size;
  float r = size * mix(0.42, 0.62, jitter.x);
  vec2 d = (p - centre) / r;
  return vec3(d, 1.0 - smoothstep(0.75, 1.0, length(d)));
}

void main() {
  vec3 toCam = cameraPosition - vW;
  float dist = length(toCam);
  vec3 view = toCam / dist;
  float px = max(fwidth(vQ.x), fwidth(vQ.y));
  vec3 n = normalize(vN);
  float height = (vW.y - BASE) / RELIEF;

  vec4 broad = texture2D(uNoise, vQ / 1370.0);
  vec4 middle = texture2D(uNoise, vQ / 310.0 + 0.27);
  vec4 fine = texture2D(uNoise, vQ / 37.0);
  float low = 1.0 - smoothstep(0.05, 0.16, height);
  float steep = smoothstep(0.9, 0.72, n.y);

  // Open ground: meadow on the flats, heath and rock higher up.
  vec3 meadow = mix(vec3(0.085, 0.145, 0.045), vec3(0.165, 0.19, 0.07), middle.r);
  vec3 heath = mix(vec3(0.16, 0.125, 0.075), vec3(0.11, 0.12, 0.06), middle.g);
  vec3 rock = mix(vec3(0.15, 0.135, 0.125), vec3(0.27, 0.245, 0.225), fine.g);
  vec3 col = mix(meadow, heath, smoothstep(0.12, 0.42, height));
  col = mix(col, rock, max(steep, smoothstep(0.62, 0.95, height + 0.25 * (middle.g - 0.5))));
  col = mix(col, vec3(0.55, 0.57, 0.62), smoothstep(1.02, 1.2, height + 0.3 * (middle.r - 0.5)) * (1.0 - 0.6 * steep));

  // Pasture: tussocks up close, drier patches further off.
  float close = 1.0 - smoothstep(0.35, 1.6, px);
  vec4 tussock = texture2D(uNoise, vQ / 11.0);
  col *= 0.82 + 0.36 * fine.g + close * 0.5 * (tussock.g - 0.5);
  col = mix(col, col * vec3(1.35, 1.2, 0.8), smoothstep(0.55, 0.8, fine.r) * 0.5);

  // Fields with their own crop, sown in rows, divided by hedges.
  vec2 warped = vQ + 26.0 * (vec2(broad.g, middle.r) - 0.5);
  vec2 fq = mat2(0.94, 0.34, -0.34, 0.94) * warped / vec2(118.0, 74.0);
  fq.x += 0.5 * mod(floor(fq.y), 2.0);
  vec2 field = floor(fq);
  float kind = hash21(field);
  vec2 rowDir = kind > 0.5 ? vec2(0.94, 0.34) : vec2(-0.34, 0.94);
  float rowPitch = mix(1.7, 3.8, hash21(field + 9.0));
  float rows = sin(dot(vQ + 0.12 * (warped - vQ), rowDir) * 6.2832 / rowPitch) * (1.0 - smoothstep(0.2, 0.5, px / rowPitch));
  vec3 crop = kind < 0.24 ? vec3(0.29, 0.215, 0.07) : kind < 0.5 ? vec3(0.085, 0.175, 0.045) : kind < 0.74 ? vec3(0.155, 0.105, 0.06) : vec3(0.165, 0.205, 0.065);
  crop *= (1.0 + 0.24 * rows) * (0.8 + 0.4 * fine.g);
  float farmed = low * smoothstep(0.34, 0.46, broad.g);
  col = mix(col, crop, farmed);
  vec2 edge = (0.5 - abs(fract(fq) - 0.5)) * vec2(118.0, 74.0);
  float toHedge = min(edge.x, edge.y);
  float hedge = farmed * (1.0 - smoothstep(1.3, 1.3 + max(px, 0.8), toHedge + 1.4 * (fine.b - 0.5))) * min(1.0, 2.6 / px);
  col = mix(col, vec3(0.028, 0.045, 0.018), hedge);

  // Woodland: two layers of crowns shaded as domes, dissolving to plain texture far away.
  float river = abs(vQ.x - riverC(vQ.y));
  float bankside = (1.0 - smoothstep(24.0, 62.0, river)) * low;
  float woodField = broad.r * 0.62 + middle.r * 0.38 + 0.16 * bankside - 0.35 * smoothstep(0.75, 1.0, height);
  float wood = smoothstep(0.545, 0.57, woodField + 0.05 * (fine.r - 0.5));
  float canopy = 0.0;
  if (wood > 0.01) {
    float near = 1.0 - smoothstep(1.2, 3.6, px);
    vec2 ragged = vQ + 2.6 * (tussock.rg - 0.5);
    vec3 a = crowns(ragged, 7.4);
    vec3 b = crowns(ragged + vec2(4.1, 5.3), 5.2);
    vec3 top = a.z > b.z ? a : b;
    float cover = max(a.z, b.z);
    vec3 leaf = mix(vec3(0.032, 0.058, 0.02), vec3(0.085, 0.092, 0.03), fine.r * 0.7 + 0.6 * (tussock.g - 0.3));
    vec4 clump = texture2D(uNoise, vQ / 8.5);
    float round_ = 1.0 - 0.62 * dot(top.xy, top.xy);
    leaf *= mix(0.72, mix(0.2, 1.3 * max(round_, 0.25), cover) * (0.55 + 0.9 * clump.b), near);
    col = mix(col, leaf, wood);
    vec2 lean = top.xy + 1.1 * (clump.rg - 0.5);
    n = normalize(n + vec3(lean.x, 0.0, lean.y) * 0.95 * near * wood * cover);
    canopy = wood;
  }

  // Lone trees on open ground, each trailing a long evening shadow.
  vec2 plotT = floor(vQ / 36.0);
  vec2 lot = hash22(plotT + 5.0);
  float open_ = (1.0 - canopy) * (1.0 - 0.85 * farmed) * (1.0 - smoothstep(0.3, 0.6, height)) * (1.0 - smoothstep(1.5, 5.0, px));
  if (lot.x > 0.42 && open_ > 0.02) {
    vec2 away = -normalize(uDuskSun.xz);
    vec2 p = vQ - (plotT + 0.5 - 0.22 * away + 0.24 * (vec2(lot.y, hash21(plotT + 71.0)) - 0.5)) * 36.0;
    float radius = mix(1.8, 4.2, lot.y);
    float shadow = 1.0 - smoothstep(-0.5, 0.9 + px, seg(p, vec2(0.0), away * radius * 3.0) - radius * 0.72);
    col *= 1.0 - 0.6 * shadow * open_;
    vec2 d = p / radius + 0.35 * (tussock.rg - 0.5);
    float crown = (1.0 - smoothstep(0.85, 1.0 + px / radius, length(d))) * open_;
    col = mix(col, mix(vec3(0.03, 0.052, 0.018), vec3(0.09, 0.095, 0.03), tussock.g), crown);
    n = normalize(n + vec3(d.x, 0.0, d.y) * 1.1 * crown);
  }

  // Lane with lamps, and farmsteads scattered beside it.
  vec3 glow = vec3(0.0);
  float laneX = vQ.x - riverC(vQ.y) - 78.0 - 22.0 * sin(vQ.y / 140.0);
  float lane = (1.0 - smoothstep(2.2, 2.2 + max(px, 0.6), abs(laneX))) * min(1.0, 4.4 / px) * low;
  col = mix(col, vec3(0.2, 0.175, 0.14), lane * 0.8);
  vec2 plot = floor(vQ / 27.0);
  vec2 rnd = hash22(plot + 3.0);
  float settled = smoothstep(0.52, 0.6, texture2D(uNoise, vQ / 900.0 + 0.6).g) * (1.0 - smoothstep(60.0, 130.0, abs(laneX))) * low * (1.0 - canopy);
  if (rnd.x < 0.62 && settled > 0.3 && abs(laneX) > 6.0) {
    vec2 h = (fract(vQ / 27.0) - 0.5) * 27.0 + (rnd - 0.5) * 8.0;
    float turn = rnd.y * 3.1416;
    h = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * h;
    vec2 halfSize = vec2(6.5, 4.0) * mix(0.8, 1.25, rnd.y);
    vec2 inset = halfSize - abs(h);
    float roof = smoothstep(0.0, max(px, 0.3), min(inset.x, inset.y));
    vec3 tiles = mix(vec3(0.23, 0.085, 0.05), vec3(0.12, 0.12, 0.13), step(0.5, rnd.y));
    col = mix(col, tiles * (h.y > 0.0 ? 1.25 : 0.7), roof);
    float panes = 0.35 + 0.65 * smoothstep(0.1, 0.6, sin(h.x * 2.4));
    float window = smoothstep(1.8, 0.0, h.y - halfSize.y) * step(halfSize.y, h.y) * (1.0 - smoothstep(halfSize.x * 0.6, halfSize.x, abs(h.x)));
    glow += vec3(1.0, 0.52, 0.18) * window * panes * 0.55;
  }
  vec2 post = vec2(abs(laneX) - 4.0, (fract(vQ.y / 46.0) - 0.5) * 46.0);
  glow += vec3(1.0, 0.62, 0.28) * low * settled * 2.2 * exp(-dot(post, post) / (2.0 + px * px)) * min(1.0, 2.5 / px);

  // Light: low sun broken by drifting cloud shadow, plus sky fill.
  float shade = smoothstep(0.34, 0.58, texture2D(uNoise, vQ / 2100.0 + 0.11).r);
  float sun = max(dot(n, uDuskSun), 0.0) * mix(0.32, 1.0, shade);
  vec3 lit = col * (vec3(2.5, 1.42, 0.74) * sun + vec3(0.21, 0.26, 0.42) * (0.55 + 0.45 * n.y));

  // The ship's own shadow racing over the ground.
  float drop = (uShip.y - vW.y) / uDuskSun.y;
  vec2 sp = vW.xz - (uShip.xz - uDuskSun.xz * drop);
  if (dot(sp, sp) < 120.0) {
    float blur = 0.35 + drop * 0.0087;
    lit *= 1.0 - 0.6 * (1.0 - smoothstep(-blur, blur, shipSdf(sp)));
  }

  // River: mirrors the sky through ripples.
  float shore = (1.0 - smoothstep(20.0, 25.0, river)) * low;
  lit = mix(lit, vec3(0.2, 0.16, 0.11) * (0.5 + sun), shore * 0.75);
  float bank = 16.5 + 3.0 * (middle.g - 0.5);
  float water = (1.0 - smoothstep(bank - max(px, 0.4), bank + max(px, 0.4), river)) * low;
  if (water > 0.0) {
    vec2 ripple = (texture2D(uNoise, vQ / vec2(19.0, 31.0)).rg + texture2D(uNoise, vQ / vec2(7.0, 11.0)).gr - 1.0) * 0.09;
    vec3 wn = normalize(vec3(ripple.x, 1.0, ripple.y));
    vec3 r = reflect(-view, wn);
    float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(view, wn), 0.0), 5.0);
    float glint = pow(max(dot(r, uDuskSun), 0.0), 260.0);
    vec3 surface = vec3(0.012, 0.024, 0.03) + duskSky(vec3(r.x, abs(r.y), r.z)) * (0.35 + fresnel) + vec3(5.0, 2.7, 1.1) * glint;
    lit = mix(lit, surface, water);
    glow *= 1.0 - water;
  }

  lit += glow;
  float haze = 1.0 - exp(-pow(dist / 1750.0, 1.7));
  haze = max(haze, smoothstep(2500.0, 3100.0, dist));
  lit = mix(lit, duskHaze(-view), haze);
  gl_FragColor = vec4(lit, uLand);
}
`;

export interface Terrain {
  mesh: THREE.Mesh;
  update: (landAlpha: number, distance: number, ship: THREE.Vector3) => void;
}

export function createTerrain(): Terrain {
  const uniforms = {
    uScroll: { value: 0 },
    uLand: { value: 0 },
    uSwell: { value: 0 },
    uShip: { value: new THREE.Vector3() },
    uDuskSun: DUSK_SUN_UNIFORM,
    uNoise: NOISE_UNIFORM,
  };
  const material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.frustumCulled = false;

  return {
    mesh,
    update(landAlpha, distance, ship) {
      mesh.visible = landAlpha > 0.002;
      if (!mesh.visible) return;
      uniforms.uLand.value = landAlpha;
      // Fading in, it goes under the ship's glass and plumes; solid, it goes last to skip hidden ground.
      material.transparent = landAlpha < 0.999;
      mesh.renderOrder = material.transparent ? -11 : 10;
      uniforms.uSwell.value = smoothstep((ship.y - DECK_CLEAR) / DECK_CLEAR);
      // Advance in whole cells and slide the remainder, so hills never shimmer.
      const scroll = Math.floor(distance / CELL) * CELL;
      uniforms.uScroll.value = scroll;
      mesh.position.z = scroll - distance;
      uniforms.uShip.value.copy(ship);
    },
  };
}
