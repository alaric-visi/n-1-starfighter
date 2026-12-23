import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { screenMaterial } from './screen';

const BLOOM_LEVELS = 5;

/** Packed 11-11-10 bit HDR: half the memory and bandwidth of half-float RGBA, and no pass here needs alpha. */
const colorTarget = (options: THREE.RenderTargetOptions = {}): THREE.WebGLRenderTarget =>
  new THREE.WebGLRenderTarget(4, 4, { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type, depthBuffer: false, ...options });

/* ------------------------------------------------------------------ ambient occlusion */

/** Contact shading from the depth buffer alone; no second pass over the scene. */
const OCCLUSION_FRAGMENT = /* glsl */ `
uniform sampler2D uDepth;
uniform mat4 uInvProjection;
uniform vec2 uTexel;
uniform float uFocal;
varying vec2 vUv;
const int TAPS = 11;
const float RADIUS = 0.34;
vec3 viewAt(vec2 uv) {
  vec4 p = uInvProjection * vec4(vec3(uv, texture2D(uDepth, uv).r) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
vec3 nearer(vec3 a, vec3 b) {
  return abs(a.z) < abs(b.z) ? a : b;
}
void main() {
  vec3 p = viewAt(vUv);
  float depth = -p.z;
  if (depth > 90.0) {
    gl_FragColor = vec4(1.0, depth, 0.0, 1.0);
    return;
  }
  vec2 ex = vec2(uTexel.x, 0.0);
  vec2 ey = vec2(0.0, uTexel.y);
  vec3 dx = nearer(viewAt(vUv + ex) - p, p - viewAt(vUv - ex));
  vec3 dy = nearer(viewAt(vUv + ey) - p, p - viewAt(vUv - ey));
  vec3 n = normalize(cross(dx, dy));

  float reach = min(RADIUS * uFocal / depth, 0.12);
  float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
  float sum = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float k = (float(i) + 0.5) / float(TAPS);
    float a = spin + float(i) * 2.399963;
    vec2 offset = vec2(cos(a) * uTexel.x / uTexel.y, sin(a)) * reach * k;
    vec3 v = viewAt(vUv + offset) - p;
    float vv = dot(v, v);
    float falloff = max(0.0, 1.0 - vv / (RADIUS * RADIUS));
    sum += falloff * falloff * max(0.0, dot(v, n) - 0.0015 * depth) / (vv + 0.0004);
  }
  float ao = clamp(1.0 - sum * RADIUS * 1.5 / float(TAPS), 0.0, 1.0);
  gl_FragColor = vec4(mix(ao, 1.0, smoothstep(45.0, 90.0, depth)), depth, 0.0, 1.0);
}
`;

const OCCLUSION_BLUR_FRAGMENT = /* glsl */ `
uniform sampler2D uSource;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec2 centre = texture2D(uSource, vUv).rg;
  float sum = 0.0;
  float weight = 0.0;
  for (int y = -2; y < 2; y++) {
    for (int x = -2; x < 2; x++) {
      vec2 s = texture2D(uSource, vUv + (vec2(float(x), float(y)) + 0.5) * uTexel).rg;
      float w = exp(-abs(s.g - centre.g) * 22.0 / max(1.0, centre.g * 0.2));
      sum += s.r * w;
      weight += w;
    }
  }
  gl_FragColor = vec4(weight > 0.0 ? sum / weight : centre.r, centre.g, 0.0, 1.0);
}
`;

/* ------------------------------------------------------------------ bloom */

const BLOOM_DOWN_FRAGMENT = /* glsl */ `
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uThreshold;
varying vec2 vUv;
vec3 take(vec2 offset) {
  vec3 c = min(texture2D(uSource, vUv + offset * uTexel).rgb, vec3(24.0));
  float peak = max(c.r, max(c.g, c.b));
  return c * max(0.0, peak - uThreshold) / max(peak, 1e-4);
}
void main() {
  vec3 sum = take(vec2(0.0)) * 4.0;
  sum += take(vec2(1.0, 1.0)) + take(vec2(-1.0, 1.0)) + take(vec2(1.0, -1.0)) + take(vec2(-1.0, -1.0));
  gl_FragColor = vec4(sum / 8.0, 1.0);
}
`;

const BLOOM_UP_FRAGMENT = /* glsl */ `
uniform sampler2D uSource;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float a = 0.7854 + float(i) * 1.5708;
    vec2 d = vec2(cos(a), sin(a));
    sum += texture2D(uSource, vUv + d * 1.41 * uTexel).rgb * 2.0;
    sum += texture2D(uSource, vUv + vec2(d.x - d.y, d.x + d.y) * 1.41 * uTexel).rgb;
  }
  gl_FragColor = vec4(sum / 12.0 * 0.82, 1.0);
}
`;

/* ------------------------------------------------------------------ final grade */

const GRADE_FRAGMENT = /* glsl */ `
#include <common>
#include <tonemapping_pars_fragment>
uniform sampler2D uScene;
uniform sampler2D uOcclusion;
uniform sampler2D uBloom;
uniform float uOcclusionAmount;
uniform float uSeed;
varying vec2 vUv;
void main() {
  vec3 col = texture2D(uScene, vUv).rgb;
  float bright = smoothstep(0.9, 2.2, max(col.r, max(col.g, col.b)));
  float ao = mix(1.0, texture2D(uOcclusion, vUv).r, uOcclusionAmount * (1.0 - bright));
  col *= mix(vec3(ao), vec3(1.0), 0.12 * (1.0 - ao));
  col += texture2D(uBloom, vUv).rgb * 0.16;

  vec2 c = vUv - 0.5;
  col *= 1.0 - 0.62 * smoothstep(0.12, 0.62, dot(c, c));
  col = ACESFilmicToneMapping(col * 1.12);

  // Cool shadows, warm highlights; then grain fine enough to hide 8-bit banding.
  float l = luminance(col);
  col = mix(col, col * mix(vec3(0.93, 0.99, 1.09), vec3(1.03, 1.0, 0.96), smoothstep(0.04, 0.6, l)), 0.75);
  gl_FragColor = linearToOutputTexel(vec4(col, 1.0));
  float grain = fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  gl_FragColor.rgb += grain * 0.011;
}
`;

export interface PipelineQuality {
  samples: number;
  ao: boolean;
}

/**
 * Scene → occlusion → bloom → grade. Only the scene target is multisampled, and occlusion and bloom
 * run at half resolution or below, so memory grows slowly with window size.
 */
export class RenderPipeline {
  private readonly quad = new FullScreenQuad();
  private readonly sceneTarget: THREE.WebGLRenderTarget;
  private readonly occlusion = colorTarget({ format: THREE.RGFormat, type: THREE.HalfFloatType });
  private readonly occlusionBlurred = colorTarget({ format: THREE.RGFormat, type: THREE.HalfFloatType });
  private readonly bloom = Array.from({ length: BLOOM_LEVELS }, () => colorTarget());
  private occlusionOn = true;
  private frame = 0;

  private readonly occlusionPass: THREE.ShaderMaterial;
  private readonly occlusionBlurPass: THREE.ShaderMaterial;
  private readonly bloomDownPass = screenMaterial(BLOOM_DOWN_FRAGMENT, {
    uSource: { value: null },
    uTexel: { value: new THREE.Vector2() },
    uThreshold: { value: 0 },
  });
  private readonly bloomUpPass = screenMaterial(
    BLOOM_UP_FRAGMENT,
    { uSource: { value: null }, uTexel: { value: new THREE.Vector2() } },
    { blending: THREE.AdditiveBlending, transparent: true },
  );
  private readonly gradePass: THREE.ShaderMaterial;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
  ) {
    const depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.sceneTarget = colorTarget({ depthBuffer: true, depthTexture, samples: 4 });
    this.occlusionPass = screenMaterial(OCCLUSION_FRAGMENT, {
      uDepth: { value: depthTexture },
      uInvProjection: { value: camera.projectionMatrixInverse },
      uTexel: { value: new THREE.Vector2() },
      uFocal: { value: 1 },
    });
    this.occlusionBlurPass = screenMaterial(OCCLUSION_BLUR_FRAGMENT, {
      uSource: { value: this.occlusion.texture },
      uTexel: { value: new THREE.Vector2() },
    });
    this.gradePass = screenMaterial(GRADE_FRAGMENT, {
      uScene: { value: this.sceneTarget.texture },
      uOcclusion: { value: this.occlusionBlurred.texture },
      uBloom: { value: this.bloom[0].texture },
      uOcclusionAmount: { value: 1 },
      uSeed: { value: 0 },
      toneMappingExposure: { value: 1 },
    });
  }

  setQuality({ samples, ao }: PipelineQuality): void {
    this.sceneTarget.samples = samples;
    this.sceneTarget.dispose();
    this.occlusionOn = ao;
    this.gradePass.uniforms.uOcclusionAmount.value = ao ? 1 : 0;
  }

  /** Sizes are in physical pixels. */
  resize(width: number, height: number): void {
    const at = (divisor: number): [number, number] => [Math.max(1, Math.round(width / divisor)), Math.max(1, Math.round(height / divisor))];
    const [halfW, halfH] = at(2);
    this.sceneTarget.setSize(width, height);
    this.occlusion.setSize(halfW, halfH);
    this.occlusionBlurred.setSize(halfW, halfH);
    this.bloom.forEach((target, i) => target.setSize(...at(2 ** (i + 1))));
    this.occlusionPass.uniforms.uTexel.value.set(1 / halfW, 1 / halfH);
    this.occlusionBlurPass.uniforms.uTexel.value.set(1 / halfW, 1 / halfH);
  }

  render(): void {
    this.renderer.setRenderTarget(this.sceneTarget);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (this.occlusionOn) this.renderOcclusion();
    this.renderBloom();
    this.gradePass.uniforms.uSeed.value = this.frame++ % 61;
    this.draw(this.gradePass, null);
  }

  private renderOcclusion(): void {
    this.occlusionPass.uniforms.uFocal.value = this.camera.projectionMatrix.elements[5] / 2;
    this.draw(this.occlusionPass, this.occlusion);
    this.draw(this.occlusionBlurPass, this.occlusionBlurred);
  }

  private renderBloom(): void {
    const down = this.bloomDownPass.uniforms;
    this.bloom.forEach((target, i) => {
      const source = i === 0 ? this.sceneTarget : this.bloom[i - 1];
      down.uSource.value = source.texture;
      down.uTexel.value.set(1 / source.width, 1 / source.height);
      down.uThreshold.value = i === 0 ? 0.95 : 0;
      this.draw(this.bloomDownPass, target);
    });
    const up = this.bloomUpPass.uniforms;
    for (let i = BLOOM_LEVELS - 1; i > 0; i--) {
      const source = this.bloom[i];
      up.uSource.value = source.texture;
      up.uTexel.value.set(1 / source.width, 1 / source.height);
      this.draw(this.bloomUpPass, this.bloom[i - 1]);
    }
  }

  private draw(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.quad.render(this.renderer);
  }
}
