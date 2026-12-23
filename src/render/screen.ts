import * as THREE from 'three';

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Material for a full-screen pass; the fragment shader receives `vUv`. */
export const screenMaterial = (
  fragmentShader: string,
  uniforms: Record<string, THREE.IUniform>,
  extra: THREE.ShaderMaterialParameters = {},
): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });
