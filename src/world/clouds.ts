import * as THREE from 'three';
import { mulberry32, wrap } from '../math';
import { NOISE_UNIFORM } from '../render/noise';
import { DUSK_GLSL, DUSK_SUN_UNIFORM } from './sky';

const COUNT = 44;
const SPAN = 3600;

export interface Clouds {
  mesh: THREE.Mesh;
  update: (landAlpha: number, distance: number) => void;
}

/** Camera-facing puffs, all drawn in one call; the vertex shader scrolls and wraps them. */
export function createClouds(): Clouds {
  const rand = mulberry32(77);
  const quad = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.getAttribute('position'));
  const places = Array.from({ length: COUNT }, () => {
    const scale = 130 + rand() * 230;
    const lane = rand() - 0.5;
    return [Math.sign(lane) * 60 + lane * 2600, 62 + rand() * 62, wrap(rand() * SPAN, SPAN), scale];
  });
  geometry.setAttribute('aPlace', new THREE.InstancedBufferAttribute(new Float32Array(places.flat()), 4));
  geometry.instanceCount = COUNT;

  const uniforms = {
    uTravel: { value: 0 },
    uLand: { value: 0 },
    uNoise: NOISE_UNIFORM,
    uDuskSun: DUSK_SUN_UNIFORM,
  };
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aPlace;
      uniform float uTravel;
      varying vec2 vP;
      varying vec3 vToPoint;
      varying float vSeed;
      void main() {
        vec3 centre = vec3(aPlace.x, aPlace.y, mod(aPlace.z - uTravel, ${SPAN.toFixed(1)}) - ${(SPAN / 2).toFixed(1)});
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 world = centre + (right * position.x + up * position.y * 0.46) * aPlace.w;
        vP = position.xy * 2.0;
        vSeed = aPlace.z * 0.013;
        vToPoint = world - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform float uLand;
      varying vec2 vP;
      varying vec3 vToPoint;
      varying float vSeed;
      ${DUSK_GLSL}
      float density(vec2 p) {
        float n = texture2D(uNoise, p * vec2(0.16, 0.1) + vSeed).r * 0.65 + texture2D(uNoise, p * vec2(0.47, 0.3) + vSeed * 1.7).g * 0.35;
        return smoothstep(0.32, 0.85, n + 0.42 * (1.0 - dot(p, p)) - 0.2);
      }
      void main() {
        float body = density(vP) * (1.0 - smoothstep(0.55, 1.0, length(vP)));
        if (body < 0.004) discard;
        float dist = length(vToPoint);
        vec3 dir = vToPoint / dist;
        float towards = density(vP + vec2(-0.14, 0.2));
        float light = clamp(0.55 + 0.9 * (body - towards) + 0.3 * vP.y, 0.0, 1.0);
        float rim = pow(max(dot(dir, uDuskSun), 0.0), 4.0);
        vec3 col = mix(vec3(0.10, 0.10, 0.17), vec3(0.95, 0.52, 0.34), light * (0.4 + 0.6 * rim));
        col = mix(col, duskHaze(dir), 1.0 - exp(-pow(dist / 1500.0, 2.0)));
        float alpha = body * 0.72 * uLand * smoothstep(70.0, 260.0, dist) * (1.0 - smoothstep(1300.0, 1780.0, dist));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 30;
  return {
    mesh,
    update(landAlpha, distance) {
      mesh.visible = landAlpha > 0.002;
      uniforms.uLand.value = landAlpha;
      uniforms.uTravel.value = distance % SPAN;
    },
  };
}
