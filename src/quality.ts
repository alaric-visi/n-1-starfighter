import { clamp } from './math';

export interface QualityTier {
  /** Multisampling for smooth edges. */
  samples: number;
  /** Contact shading between nearby surfaces. */
  ao: boolean;
  /** Mirror image of the ship in the deck. */
  reflections: boolean;
  /** Shadow map width in pixels. */
  shadow: number;
  /** Upper limit on rendered pixels per screen point. */
  pixelRatio: number;
}

const QUALITY_TIERS: readonly QualityTier[] = [
  { samples: 4, ao: true, reflections: true, shadow: 4096, pixelRatio: 2 },
  { samples: 4, ao: true, reflections: true, shadow: 2048, pixelRatio: 1.5 },
  { samples: 2, ao: false, reflections: false, shadow: 1024, pixelRatio: 1 },
];
const LOWEST = QUALITY_TIERS.length - 1;

function rendererName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
}

/** Integrated GPUs share memory with the rest of the computer, so they start one tier down. */
export function chooseStartingTier(gl: WebGLRenderingContext | WebGL2RenderingContext, requested: string | null): number {
  if (requested !== null && Number.isFinite(Number(requested))) return clamp(Math.round(Number(requested)), 0, LOWEST);
  if (matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 700) return LOWEST;
  return /Apple|Intel|Mali|Adreno|PowerVR/i.test(rendererName(gl)) ? 1 : 0;
}

const SETTLE_SECONDS = 0.6;
const WINDOW_SECONDS = 0.5;
const WINDOW_MIN_FRAMES = 6;
const SLOW_FRAME_SECONDS = 0.022;
/** A lower tier must cut frame time at least this much, or the limit was never the graphics. */
const WORTHWHILE_GAIN = 0.92;

const median = (values: readonly number[]): number => values.toSorted((a, b) => a - b)[values.length >> 1];

/**
 * Watches frame times and steps quality down when a tier cannot hold its pace. It judges the typical
 * frame, so one stall costs nothing, and it undoes a step that did not help: browsers cap pages at
 * 30 fps to save battery, and no loss of detail would change that.
 */
export class QualityGovernor {
  private age = 0;
  private elapsed = 0;
  private frames: number[] = [];
  private slowWindows = 0;
  /** Typical frame time before the last step down, until that step has been judged. */
  private paceBeforeStep: number | null = null;

  constructor(
    private tier: number,
    private readonly apply: (tier: QualityTier) => void,
    private locked: boolean,
  ) {
    apply(this.current);
  }

  get current(): QualityTier {
    return QUALITY_TIERS[this.tier];
  }

  observe(dt: number): void {
    if (this.locked) return;
    this.age += dt;
    if (this.age <= SETTLE_SECONDS) return;

    this.elapsed += dt;
    this.frames.push(dt);
    if (this.elapsed < WINDOW_SECONDS || this.frames.length < WINDOW_MIN_FRAMES) return;

    const pace = median(this.frames);
    this.elapsed = 0;
    this.frames = [];
    this.judge(pace);
  }

  private judge(pace: number): void {
    const before = this.paceBeforeStep;
    this.paceBeforeStep = null;
    if (before !== null && pace > before * WORTHWHILE_GAIN) {
      this.locked = true;
      this.moveTo(this.tier - 1);
      return;
    }

    this.slowWindows = pace > SLOW_FRAME_SECONDS ? this.slowWindows + 1 : 0;
    const tolerance = this.age < 6 ? 1 : 2;
    if (this.slowWindows < tolerance || this.tier >= LOWEST) return;
    this.paceBeforeStep = pace;
    this.moveTo(this.tier + 1);
  }

  private moveTo(tier: number): void {
    this.tier = tier;
    this.age = 0;
    this.slowWindows = 0;
    this.apply(this.current);
  }
}
