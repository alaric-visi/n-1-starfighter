import './style.css';
import { LOOP_DURATION, blendCameras, evaluateTimeline } from './choreography';
import { installDevTools } from './devtools';
import { clamp } from './math';
import { QualityGovernor, chooseStartingTier } from './quality';
import { createStage } from './stage';

const CAMERA_LAG_SECONDS = 0.12;
const LONGEST_STEP_SECONDS = 0.1;
/** One moment from each scene: cutaway, engine isolation, lift-off, climb, valley. */
const WARM_UP_SECONDS = [9.4, 20.8, 22.4, 28.4, 30, 37];

function main(): void {
  const canvas = document.getElementById('gl');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Missing #gl canvas element');

  const stage = createStage(canvas);
  const params = new URLSearchParams(location.search);
  const requestedTier = params.get('tier');

  const resize = (maxPixelRatio: number): void =>
    stage.resize(Math.max(1, innerWidth), Math.max(1, innerHeight), clamp(devicePixelRatio || 1, 0.75, maxPixelRatio));

  const governor = new QualityGovernor(
    chooseStartingTier(stage.renderer.getContext(), requestedTier),
    (tier) => {
      stage.setQuality(tier);
      resize(tier.pixelRatio);
    },
    requestedTier !== null,
  );
  addEventListener('resize', () => resize(governor.current.pixelRatio));

  let frozenTime = params.has('t') ? Number(params.get('t')) : null;
  if (import.meta.env.DEV) installDevTools(stage, (t) => (frozenTime = t));

  // Draw every scene once before the first frame is shown, so shaders do not compile mid-sequence.
  for (const t of WARM_UP_SECONDS) {
    const { sim, pres, camera: pose } = evaluateTimeline(t);
    stage.frame(sim, pres, pose);
  }

  let elapsed = 0;
  let previous = performance.now();
  let camera = evaluateTimeline(0).camera;

  const tick = (now: number): void => {
    const dt = clamp((now - previous) / 1000, 0, LONGEST_STEP_SECONDS);
    previous = now;
    if (frozenTime === null) {
      elapsed += dt;
      governor.observe(dt);
    }
    const { sim, pres, camera: target } = evaluateTimeline(frozenTime ?? elapsed % LOOP_DURATION);
    camera = frozenTime === null ? blendCameras(camera, target, 1 - Math.exp(-dt / CAMERA_LAG_SECONDS)) : target;
    stage.frame(sim, pres, camera);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

main();
