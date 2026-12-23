import type { StageController } from './stage';
import { evaluateTimeline } from './choreography';

export interface FrameCost {
  t: number;
  /** Mean wall time per frame with the GPU queue drained, in milliseconds. */
  ms: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

export interface DevTools {
  stage: StageController;
  /** Freeze the showcase and draw the exact frame at `t` seconds; `null` resumes playback. */
  seek: (t: number | null) => void;
  measure: (t: number, frames?: number) => FrameCost;
}

declare global {
  interface Window {
    __n1?: DevTools;
  }
}

export function installDevTools(stage: StageController, setFrozenTime: (t: number | null) => void): void {
  const { renderer } = stage;
  const pixel = new Uint8Array(4);
  const draw = (t: number): void => {
    const { sim, pres, camera } = evaluateTimeline(t);
    stage.frame(sim, pres, camera);
  };
  const drainGpu = () => {
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  };

  window.__n1 = {
    stage,
    seek: (t) => {
      setFrozenTime(t);
      if (t !== null) draw(t);
    },
    measure(t, frames = 40) {
      for (let i = 0; i < 3; i++) draw(t);
      drainGpu();

      renderer.info.autoReset = false;
      renderer.info.reset();
      const start = performance.now();
      for (let i = 0; i < frames; i++) draw(t + i / 60);
      drainGpu();
      const ms = (performance.now() - start) / frames;
      const { render, memory } = renderer.info;
      const cost = {
        t,
        ms: Number(ms.toFixed(2)),
        drawCalls: Math.round(render.calls / frames),
        triangles: Math.round(render.triangles / frames),
        geometries: memory.geometries,
        textures: memory.textures,
      };
      renderer.info.autoReset = true;
      return cost;
    },
  };
}
