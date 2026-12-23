import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { DUSK_GLSL, DUSK_SUN_UNIFORM } from '../world/sky';
import { screenMaterial } from './screen';

/** Softboxes over a dark room: crisp highlights that describe the ship's shape. */
function studioScene(): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#23272e');
  const panel = (width: number, height: number, position: readonly [number, number, number], color: string, intensity: number): void => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }),
    );
    mesh.position.set(...position);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  panel(9, 14, [-3, 16, 2], '#fff4e4', 7);
  panel(2.2, 18, [8, 14, -4], '#eaf2ff', 8);
  panel(3, 16, [-15, 5, 6], '#cfe2ff', 5);
  panel(3, 16, [15, 5, -6], '#ffe2bd', 3.6);
  panel(20, 2, [0, 3, 16], '#ffffff', 2.4);
  panel(16, 3, [0, 4, -16], '#a9c8ff', 3);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(50, 32), new THREE.MeshBasicMaterial({ color: '#191c21', side: THREE.DoubleSide }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -3;
  scene.add(floor);
  return scene;
}

function duskScene(): THREE.Scene {
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(40, 32, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { uDuskSun: DUSK_SUN_UNIFORM },
      vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec3 vD;
        ${DUSK_GLSL}
        void main() {
          vec3 d = normalize(vD);
          vec3 ground = vec3(0.05, 0.055, 0.045) + duskHaze(d) * 0.35 * exp(d.y * 5.0);
          vec3 sky = duskSky(d) * 2.3 + vec3(0.06, 0.08, 0.13);
          gl_FragColor = vec4(mix(ground, sky, smoothstep(-0.04, 0.03, d.y)), 1.0);
        }
      `,
    }),
  );
  return new THREE.Scene().add(dome);
}

export interface Reflections {
  texture: THREE.Texture;
  /** 0 is the studio, 1 is open sky at dusk. */
  setDusk: (amount: number) => void;
}

/**
 * Prefilters both surroundings once, then cross-fades the two maps directly. They share one layout,
 * so a single full-screen blend gives a correct in-between without filtering anything again.
 */
export function createReflections(renderer: THREE.WebGLRenderer): Reflections {
  const generator = new THREE.PMREMGenerator(renderer);
  const studio = generator.fromScene(studioScene(), 0.02);
  const dusk = generator.fromScene(duskScene(), 0.01);
  generator.dispose();

  const blended = new THREE.WebGLRenderTarget(studio.width, studio.height, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
    depthBuffer: false,
  });
  blended.texture.mapping = THREE.CubeUVReflectionMapping;
  const uMix = { value: 0 };
  const quad = new FullScreenQuad(
    screenMaterial(
      'uniform sampler2D uA; uniform sampler2D uB; uniform float uMix; varying vec2 vUv; void main() { gl_FragColor = mix(texture2D(uA, vUv), texture2D(uB, vUv), uMix); }',
      { uA: { value: studio.texture }, uB: { value: dusk.texture }, uMix },
    ),
  );

  let current = -1;
  const setDusk = (amount: number): void => {
    if (Math.abs(amount - current) < 0.002 && !(amount !== current && (amount === 0 || amount === 1))) return;
    current = amount;
    uMix.value = amount;
    renderer.setRenderTarget(blended);
    quad.render(renderer);
    renderer.setRenderTarget(null);
  };
  setDusk(0);
  return { texture: blended.texture, setDusk };
}
