import * as THREE from 'three';
import { NOISE_GLSL, NOISE_UNIFORM } from '../render/noise';

/** The lit pool of deck ends here; past it only the backdrop shows. */
const RADIUS = 19;
/** The deck blurs its mirror image, so a third of the resolution is plenty. */
const MIRROR_DIVISOR = 3;

const DECK_PARS = /* glsl */ `
varying vec3 vDeck;
uniform sampler2D uNoise;
uniform sampler2D uReflection;
uniform vec2 uViewport;
uniform float uMirror;
uniform float uAlpha;
${NOISE_GLSL}
float stroke(float d, float halfWidth, float px) {
  return (1.0 - smoothstep(halfWidth - px, halfWidth + px, abs(d))) * min(1.0, halfWidth * 3.0 / px);
}
`;

const DECK_COLOR = /* glsl */ `
vec2 dp = vDeck.xz;
float dpx = max(max(fwidth(dp.x), fwidth(dp.y)), 1e-4);
float dr = length(dp);
float dAngle = atan(dp.x, dp.y);
vec4 scuff = texture2D(uNoise, dp * 0.11);
vec4 grit = texture2D(uNoise, dp * vec2(0.9, 0.23));

// Interlocking plates with recessed joints and corner bolts.
vec2 plate = dp / vec2(1.2, 2.4);
plate.y += 0.5 * mod(floor(plate.x), 2.0);
vec2 plateId = floor(plate);
vec2 inPlate = (0.5 - abs(fract(plate) - 0.5)) * vec2(1.2, 2.4);
float joint = stroke(min(inPlate.x, inPlate.y), 0.007, dpx);
float bolt = (1.0 - smoothstep(0.012 - dpx, 0.012 + dpx, length(inPlate - 0.07))) * (1.0 - smoothstep(0.006, 0.02, dpx));
diffuseColor.rgb *= mix(0.72, 1.25, hash21(plateId)) * (0.7 + 0.6 * scuff.r);
diffuseColor.rgb *= 1.0 - 0.8 * max(joint, bolt * 0.7);

// Landing-pad markings, worn by use.
float worn = smoothstep(0.24, 0.6, scuff.g * 0.65 + grit.b * 0.45);
float ring = max(stroke(dr - 8.6, 0.09, dpx), stroke(dr - 8.95, 0.025, dpx));
float dash = step(0.5, fract(dAngle * 24.0 / 6.2832)) * stroke(dr - 7.6, 0.035, dpx);
float axis = stroke(dp.x, 0.03, dpx) * step(6.2, abs(dp.y)) * step(abs(dp.y), 7.4);
float ticks = stroke(fract(dAngle * 12.0 / 6.2832 + 0.5) - 0.5, 0.006, dpx * 0.25) * step(8.0, dr) * step(dr, 8.5);
float hazardZone = stroke(dr - 10.1, 0.28, dpx);
float hazard = step(0.5, fract((dAngle * 10.1 + (dr - 10.1)) * 1.4));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.44, 0.46), (max(max(dash, axis), ticks)) * worn * 0.8);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.36, 0.06), ring * worn);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.02), vec3(0.62, 0.36, 0.06), hazard), hazardZone * worn * 0.75);

float deckRough = clamp(0.4 + 0.45 * scuff.g + 0.25 * joint - 0.15 * grit.b, 0.12, 1.0);
`;

const DECK_FINISH = /* glsl */ `
{
  vec3 viewDir = normalize(vDeck - cameraPosition);
  float fresnel = 0.05 + 0.95 * pow(1.0 - abs(viewDir.y), 4.0);
  float pool = 1.0 - smoothstep(5.0, ${RADIUS.toFixed(1)}, dr);

  // The mirrored camera sees the same picture upside down, so flip v.
  vec2 screen = gl_FragCoord.xy / uViewport;
  vec2 ripple = (vec2(scuff.b, grit.g) - 0.5) * 0.007;
  vec4 mirrored = textureLod(uReflection, vec2(screen.x, 1.0 - screen.y) + ripple, 3.2 * deckRough);
  float strength = uMirror * (0.16 + 0.75 * fresnel) * (1.0 - 0.65 * deckRough) * (1.0 - joint);
  gl_FragColor.rgb += mirrored.rgb * strength;

  // Edge lamps set into the deck around the pad.
  float lampAngle = (fract(dAngle * 32.0 / 6.2832) - 0.5) * 6.2832 / 32.0 * dr;
  float lamp = length(vec2(lampAngle, dr - 9.45));
  gl_FragColor.rgb += vec3(0.25, 0.62, 1.0) * (3.2 * (1.0 - smoothstep(0.035, 0.035 + max(dpx, 0.01), lamp)) + 0.1 * exp(-lamp * 7.0));

  gl_FragColor.a = uAlpha * pool;
}
`;

const REFLECT_Y = new THREE.Matrix4().makeScale(1, -1, 1);

export interface Deck {
  mesh: THREE.Mesh;
  /** Fade the deck; 0 hides it. */
  setAlpha: (alpha: number) => void;
  setReflections: (on: boolean) => void;
  resize: (width: number, height: number) => void;
  /** Draw the mirrored ship. `others` are hidden while it is drawn. */
  renderReflection: (scene: THREE.Scene, camera: THREE.PerspectiveCamera, others: readonly THREE.Object3D[]) => void;
}

export function createDeck(renderer: THREE.WebGLRenderer): Deck {
  const target = new THREE.WebGLRenderTarget(4, 4, {
    format: THREE.RGBFormat,
    type: THREE.UnsignedInt101111Type,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const mirrorCamera = new THREE.PerspectiveCamera();
  mirrorCamera.matrixAutoUpdate = false;
  mirrorCamera.matrixWorldAutoUpdate = false;

  const uniforms = {
    uNoise: NOISE_UNIFORM,
    uReflection: { value: target.texture },
    uViewport: { value: new THREE.Vector2(1, 1) },
    uMirror: { value: 0 },
    uAlpha: { value: 1 },
  };
  const material = new THREE.MeshStandardMaterial({ color: '#3b4048', roughness: 0.5, metalness: 0.35, envMapIntensity: 0.35, transparent: true });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `varying vec3 vDeck;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvDeck = (modelMatrix * vec4(position, 1.0)).xyz;',
    );
    shader.fragmentShader = (DECK_PARS + shader.fragmentShader)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${DECK_COLOR}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = deckRough;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${DECK_FINISH}`);
  };

  const mesh = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 64), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  // First of the see-through surfaces, so glass and fading panels blend over it.
  mesh.renderOrder = -10;

  let reflective = true;
  return {
    mesh,
    setAlpha(alpha) {
      mesh.visible = alpha > 0.002;
      uniforms.uAlpha.value = alpha;
    },
    setReflections(on) {
      reflective = on;
      uniforms.uMirror.value = on ? 1 : 0;
      if (!on) target.dispose();
    },
    resize(width, height) {
      uniforms.uViewport.value.set(width, height);
      target.setSize(Math.max(1, Math.round(width / MIRROR_DIVISOR)), Math.max(1, Math.round(height / MIRROR_DIVISOR)));
    },
    renderReflection(scene, camera, others) {
      if (!reflective || !mesh.visible) return;
      mirrorCamera.matrixWorld.copy(REFLECT_Y).multiply(camera.matrixWorld).multiply(REFLECT_Y);
      mirrorCamera.matrixWorldInverse.copy(mirrorCamera.matrixWorld).invert();
      mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
      mirrorCamera.projectionMatrixInverse.copy(camera.projectionMatrixInverse);

      const hidden = [mesh, ...others].filter((object) => object.visible);
      for (const object of hidden) object.visible = false;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, mirrorCamera);
      renderer.setRenderTarget(null);
      for (const object of hidden) object.visible = true;
    },
  };
}
