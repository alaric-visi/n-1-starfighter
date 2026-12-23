import * as THREE from 'three';
import { latheAlongStation } from '../geometry';
import { NOISE_UNIFORM } from '../render/noise';

const START = 3.42;
const LENGTH = 3.4;

const VERTEX = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec2 vSurf;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalMatrix * normal;
  vV = -mv.xyz;
  vSurf = uv;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform float uThrust;
uniform float uFlow;
uniform float uShell;
varying vec3 vN;
varying vec3 vV;
varying vec2 vSurf;
void main() {
  float k = clamp((vSurf.x - ${START.toFixed(2)}) / ${LENGTH.toFixed(2)}, 0.0, 1.0);
  float facing = abs(dot(normalize(vN), normalize(vV)));
  float n = texture2D(uNoise, vec2(vSurf.x * 0.35 - uFlow, vSurf.y * 0.5)).g;
  float reach = mix(0.1, 1.0, uThrust);
  float fade = pow(max(0.0, 1.0 - k / reach), mix(2.4, 1.3, uShell));
  float cells = 0.5 + 0.5 * cos(k * 46.0);
  float diamonds = 1.0 + (1.0 - uShell) * uThrust * 1.6 * cells * cells * exp(-k * 3.0);
  float body = pow(facing, mix(1.1, 2.0, uShell)) * fade * diamonds * (0.65 + 0.7 * n);
  vec3 cold = vec3(0.10, 0.33, 1.0);
  vec3 hot = vec3(0.75, 0.92, 1.0);
  vec3 col = mix(cold, hot, (1.0 - uShell) * exp(-k * 5.0));
  float power = mix(1.9, 0.6, uShell) * mix(0.12, 1.0, uThrust);
  gl_FragColor = vec4(col * body * power, 1.0);
}
`;

export interface Exhaust {
  meshes: THREE.Mesh[];
  update: (engineSpeed: number, throttle: number, flow: number) => void;
}

/** Two nested flame shells around the finial: a hot core with shock cells, and a cooler sheath. */
export function createExhaust(place: (geo: THREE.BufferGeometry) => THREE.BufferGeometry): Exhaust {
  const uThrust = { value: 0 };
  const uFlow = { value: 0 };

  const shell = (radii: readonly [number, number, number], uShell: number): THREE.Mesh => {
    const profile = Array.from({ length: 25 }, (_, i): [number, number] => {
      const k = i / 24;
      const [root, belly, tip] = radii;
      const r = (1 - k) * (1 - k) * root + 2 * k * (1 - k) * belly + k * k * tip;
      return [r, START + k * LENGTH];
    });
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uNoise: NOISE_UNIFORM, uThrust, uFlow, uShell: { value: uShell } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });
    const mesh = new THREE.Mesh(place(latheAlongStation(profile, 40)), material);
    mesh.renderOrder = 6;
    return mesh;
  };

  const meshes = [shell([0.36, 0.3, 0.05], 0), shell([0.42, 0.44, 0.16], 1)];
  return {
    meshes,
    update(engineSpeed, throttle, flow) {
      uThrust.value = Math.min(1, engineSpeed * 0.25 + throttle);
      uFlow.value = flow;
      for (const mesh of meshes) mesh.visible = engineSpeed > 0.01;
    },
  };
}
