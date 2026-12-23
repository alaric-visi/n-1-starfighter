import * as THREE from 'three';
import { mulberry32, smoothstep } from '../math';

const SIZE = 256;

/** Fractal value noise that tiles seamlessly across the texture. */
function tileableFbm(seed: number, basePeriod: number, octaves: number): Float32Array {
  const out = new Float32Array(SIZE * SIZE);
  let amplitude = 0.5;
  for (let o = 0; o < octaves; o++) {
    const period = basePeriod << o;
    const rand = mulberry32(seed + o * 101);
    const lattice = Float32Array.from({ length: period * period }, rand);
    for (let y = 0; y < SIZE; y++) {
      const gy = (y / SIZE) * period;
      const y0 = Math.floor(gy);
      const fy = smoothstep(gy - y0);
      const row0 = y0 * period;
      const row1 = ((y0 + 1) % period) * period;
      for (let x = 0; x < SIZE; x++) {
        const gx = (x / SIZE) * period;
        const x0 = Math.floor(gx);
        const x1 = (x0 + 1) % period;
        const fx = smoothstep(gx - x0);
        const top = lattice[row0 + x0] + (lattice[row0 + x1] - lattice[row0 + x0]) * fx;
        const bottom = lattice[row1 + x0] + (lattice[row1 + x1] - lattice[row1 + x0]) * fx;
        out[y * SIZE + x] += amplitude * (top + (bottom - top) * fy);
      }
    }
    amplitude *= 0.5;
  }
  return normalise(out);
}

function normalise(values: Float32Array): Float32Array {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return values.map((v) => (v - lo) / (hi - lo));
}

function createNoiseTexture(): THREE.DataTexture {
  const white = mulberry32(5);
  const channels = [
    tileableFbm(11, 4, 6),
    tileableFbm(47, 8, 5),
    tileableFbm(83, 32, 3),
    Float32Array.from({ length: SIZE * SIZE }, white),
  ];
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    for (let c = 0; c < 4; c++) data[i * 4 + c] = Math.round(channels[c][i] * 255);
  }
  const texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The one noise map every shader shares (a third of a megabyte with mipmaps).
 * r: broad clouds, g: medium blotches, b: fine grain, a: white noise.
 */
export const NOISE_UNIFORM = { value: createNoiseTexture() };

/** Hash and smooth value noise, for features that must not repeat. */
export const NOISE_GLSL = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1137));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 7.13);
}
vec2 hash22(vec2 p) {
  return vec2(hash21(p), hash21(p + 41.7));
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
`;
