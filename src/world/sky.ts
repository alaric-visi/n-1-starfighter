import * as THREE from 'three';
import { NOISE_UNIFORM } from '../render/noise';

/** Direction towards the low sun during flight. */
export const DUSK_SUN = new THREE.Vector3(-0.5, 0.36, 0.78).normalize();
export const DUSK_SUN_UNIFORM = { value: DUSK_SUN };

/** Shared by the visible sky, the terrain haze, water reflections and the ship's reflections. */
export const DUSK_GLSL = /* glsl */ `
uniform vec3 uDuskSun;
vec3 duskSky(vec3 d) {
  float up = max(d.y, 0.0);
  float toSun = max(dot(d, uDuskSun), 0.0);
  float side = dot(normalize(d.xz + 1e-5), normalize(uDuskSun.xz)) * 0.5 + 0.5;
  vec3 horizon = mix(vec3(0.11, 0.10, 0.19), vec3(0.86, 0.36, 0.13), pow(side, 2.6));
  vec3 mid = mix(vec3(0.045, 0.06, 0.15), vec3(0.17, 0.12, 0.19), side);
  vec3 col = mix(horizon, mid, 1.0 - exp(-up * 6.5));
  col = mix(col, vec3(0.012, 0.022, 0.065), 1.0 - exp(-up * 2.4));
  return col + vec3(1.0, 0.48, 0.18) * pow(toSun, 14.0) * 0.32;
}
/** Colour distance fades into: the sky just above the horizon in that direction. */
vec3 duskHaze(vec3 d) {
  return duskSky(normalize(vec3(d.x, 0.035, d.z))) * 0.82;
}
`;

/** Colour of the darkened hangar behind the deck. */
const STUDIO_GLSL = /* glsl */ `
vec3 studioBackdrop(vec3 d) {
  float up = d.y;
  vec3 wall = vec3(0.020, 0.026, 0.037);
  vec3 dark = vec3(0.0035, 0.005, 0.008);
  float glow = exp(-pow((up - 0.03) * 4.2, 2.0));
  return mix(dark, wall, glow);
}
`;

const RADIUS = 4600;

export interface Sky {
  mesh: THREE.Mesh;
  update: (camera: THREE.Camera, landAlpha: number) => void;
}

export function createSky(): Sky {
  const uLand = { value: 0 };
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uLand, uDuskSun: DUSK_SUN_UNIFORM, uNoise: NOISE_UNIFORM },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLand;
      uniform sampler2D uNoise;
      varying vec3 vDir;
      ${DUSK_GLSL}
      ${STUDIO_GLSL}
      vec3 flightSky(vec3 d) {
        vec3 col = duskSky(d);
        if (d.y > 0.0) {
          vec2 p = d.xz / (d.y + 0.12);
          float wisps = texture2D(uNoise, p * vec2(0.045, 0.16)).r * texture2D(uNoise, p * vec2(0.11, 0.3) + 0.4).g;
          float cirrus = smoothstep(0.24, 0.62, wisps) * smoothstep(0.02, 0.22, d.y);
          float lit = pow(max(dot(d, uDuskSun), 0.0), 3.0);
          col = mix(col, mix(vec3(0.16, 0.12, 0.2), vec3(1.0, 0.5, 0.28), lit), cirrus * 0.55);
          vec2 grid = floor(p * 90.0);
          float star = step(0.9965, fract(sin(dot(grid, vec2(12.99, 78.23))) * 43758.5));
          col += star * smoothstep(0.25, 0.8, d.y) * 0.5;
        }
        col = mix(col, vec3(0.03, 0.036, 0.024), smoothstep(-0.05, -0.16, d.y));
        float sun = max(dot(d, uDuskSun), 0.0);
        return col + vec3(9.0, 5.2, 2.4) * smoothstep(0.99972, 0.99984, sun);
      }
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = uLand < 0.999 ? studioBackdrop(d) : vec3(0.0);
        if (uLand > 0.001) col = mix(col, flightSky(d), uLand);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 32, 20), material);
  mesh.frustumCulled = false;
  // Drawn after everything solid, so hidden sky costs nothing.
  mesh.renderOrder = 20;
  return {
    mesh,
    update(camera, landAlpha) {
      mesh.position.copy(camera.position);
      uLand.value = landAlpha;
    },
  };
}
