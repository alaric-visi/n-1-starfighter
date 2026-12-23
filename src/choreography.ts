import type { CameraPose } from './camera';
import { lerp, smootherstep, wrapAngleDeg } from './math';
import type { FocusState, PresentationState } from './ship/kit';
import {
  BEATS,
  evaluateSimulation,
  progressFromThrottle,
  type BeatKey,
  type FlightSimulationState,
} from './simulation';
import { SYSTEMS, stationToZ, type SystemId } from './spec';

type ViewName = 'hero' | 'top' | 'side' | 'shoulder' | 'orbit' | 'open';

interface TimelineCue {
  t: number;
  view?: ViewName;
  btn?: string;
  drag?: 'throttle' | 'scrub';
  to?: number;
  dur?: number;
}

const BEAT_DURATIONS: Record<BeatKey, number> = {
  droid: 3.4,
  canopy: 2.6,
  spool: 3.4,
  lift: 3,
  throttle: 4.8,
};

const TIMELINE: readonly TimelineCue[] = [
  { t: 0, view: 'open' },
  { t: 0.9, btn: 'explode' },
  { t: 4.3, view: 'top' },
  { t: 7.6, view: 'hero' },
  { t: 8.4, btn: 'cut:hull' },
  { t: 12.2, btn: 'cut:hull' },
  { t: 13.5, view: 'side' },
  { t: 14.2, btn: 'play' },
  { t: 16.5, view: 'shoulder' },
  { t: 20.3, view: 'hero' },
  { t: 20.7, btn: 'iso:engines' },
  { t: 21.2, btn: 'cut:engines' },
  { t: 23, btn: 'cut:engines' },
  { t: 23.4, btn: 'iso:engines' },
  { t: 23.7, view: 'side' },
  { t: 26.6, btn: 'play' },
  { t: 27, view: 'hero' },
  { t: 27.8, drag: 'throttle', to: 1, dur: 4.8 },
  { t: 33.1, view: 'orbit' },
  { t: 38.8, view: 'hero' },
  { t: 39.4, drag: 'scrub', to: 0, dur: 2.8 },
  { t: 43, btn: 'explode' },
];

export const LOOP_DURATION = 46.6;
const ROTOR_RPS = 0.9;
const STREAK_SCALE = 0.06;

const ramp = (t0: number, t1: number, t: number): number => smootherstep((t - t0) / (t1 - t0));

type ProgressSegment = [number, number, 'hold' | 'lin' | 'ease'];

const playStart = TIMELINE.find((c) => c.btn === 'play')!.t;
const PROGRESS_CURVE: ProgressSegment[] = (() => {
  const segs: ProgressSegment[] = [
    [0, 0, 'hold'],
    [playStart, 0, 'lin'],
  ];
  let cursor = playStart;
  for (const beat of BEATS) {
    if (beat.key === 'throttle') break;
    cursor += BEAT_DURATIONS[beat.key];
    segs.push([cursor, beat.b, 'lin']);
  }
  const throttleCue = TIMELINE.find((c) => c.drag === 'throttle')!;
  const scrubCue = TIMELINE.find((c) => c.drag === 'scrub')!;
  segs.push(
    [throttleCue.t, 0.6, 'hold'],
    [throttleCue.t + throttleCue.dur!, progressFromThrottle(throttleCue.to!), 'lin'],
    [scrubCue.t, 1, 'hold'],
    [scrubCue.t + scrubCue.dur!, scrubCue.to!, 'ease'],
    [LOOP_DURATION, 0, 'hold'],
  );
  return segs;
})();

function progressAt(t: number): number {
  if (t <= PROGRESS_CURVE[0][0]) return PROGRESS_CURVE[0][1];
  for (let i = 0; i < PROGRESS_CURVE.length - 1; i++) {
    const [t0, p0] = PROGRESS_CURVE[i];
    const [t1, p1, mode] = PROGRESS_CURVE[i + 1];
    if (t <= t1) {
      const f = (t - t0) / (t1 - t0);
      return p0 + (p1 - p0) * (mode === 'ease' ? smootherstep(f) : f);
    }
  }
  return PROGRESS_CURVE[PROGRESS_CURVE.length - 1][1];
}

const matchingPresses = (btn: string, t: number): TimelineCue[] =>
  TIMELINE.filter((c) => c.btn === btn && c.t <= t);

const toggleEnvelope = (btn: string, t: number, dur: number, initial = 0): number => {
  const presses = matchingPresses(btn, t);
  const on = (presses.length + initial) % 2 === 1;
  if (!presses.length) return on ? 1 : 0;
  const k = ramp(presses[presses.length - 1].t, presses[presses.length - 1].t + dur, t);
  return on ? k : 1 - k;
};

const EXPLODE_DUR = 3;
const CUT_DUR = 1.6;
const FOCUS_DUR = 0.6;

function presentationAt(t: number): {
  explode: number;
  cut: Record<SystemId, number>;
  focus: FocusState | null;
} {
  const cut = {} as Record<SystemId, number>;
  for (const sys of SYSTEMS) {
    cut[sys] = toggleEnvelope(`cut:${sys}`, t, CUT_DUR);
  }
  let focus: FocusState | null = null;
  for (const sys of SYSTEMS) {
    for (const mode of ['iso', 'solo'] as const) {
      const k = toggleEnvelope(`${mode}:${sys}`, t, FOCUS_DUR);
      if (k > 0.001) {
        focus = { sys, mode, k };
      }
    }
  }
  return { explode: toggleEnvelope('explode', t, EXPLODE_DUR, 1), cut, focus };
}

const DIST_SCALE = 0.84;
const OPEN_ZOOM = 0.5;

const HERO: CameraPose = { tx: 0.3, ty: 0.3, tz: 0.6, az: 138, el: 25, d: 24 * DIST_SCALE, fov: 30 };

/** Each view drifts slowly; `dt` is seconds since it was cut to. */
const CAMERA_VIEWS: Record<ViewName, (dt: number) => CameraPose> = {
  hero: (dt) => ({ ...HERO, az: HERO.az + 1.2 * dt }),
  top: () => ({ tx: 0, ty: 0.2, tz: 0, az: 90, el: 89.4, d: 27 * DIST_SCALE, fov: 30 }),
  side: (dt) => ({ tx: 0, ty: 0.1, tz: 0, az: 92 + 0.8 * dt, el: 7, d: 29 * DIST_SCALE, fov: 30 }),
  shoulder: (dt) => ({ tx: 0, ty: 0.85, tz: stationToZ(4.2), az: 143 - 0.6 * dt, el: 25, d: 2.7, fov: 46 }),
  // Sinks low enough mid-orbit to bring the horizon and sunset into frame.
  orbit: (dt) => ({ ...HERO, az: HERO.az + 11 * dt, el: HERO.el - 18 * Math.sin(Math.min(dt, 6.2) * 0.5) }),
  open: (dt) => ({ ...CAMERA_VIEWS.hero(dt), d: HERO.d * OPEN_ZOOM }),
};

const VIEW_CUES: Array<[number, ViewName]> = TIMELINE.filter((c): c is TimelineCue & { view: ViewName } =>
  Boolean(c.view),
).map((c) => [c.t, c.view]);

const CAMERA_CHANNELS = ['tx', 'ty', 'tz', 'el', 'd', 'fov'] as const;

/** Move every channel of a pose towards another, turning the short way round. */
export function blendCameras(a: CameraPose, b: CameraPose, k: number): CameraPose {
  const out: CameraPose = { ...a, az: a.az + wrapAngleDeg(b.az - a.az) * k };
  for (const channel of CAMERA_CHANNELS) out[channel] = lerp(a[channel], b[channel], k);
  return out;
}

/** A cut between views; long swings pull back so the camera clears the ship. */
function swingBetween(a: CameraPose, b: CameraPose, k: number): CameraPose {
  const swing = Math.min(1, Math.abs(wrapAngleDeg(b.az - a.az)) / 90);
  const pullBack = Math.max(a.d, b.d) * 0.15 * swing * Math.sin(Math.PI * k);
  const pose = blendCameras(a, b, k);
  return { ...pose, d: pose.d + pullBack };
}

const VIEW_BLEND_DUR = 1.6;
const RETURN_START = 43;

function cameraAt(t: number): CameraPose {
  const current = VIEW_CUES.findLastIndex(([start]) => start <= t);
  const poseOf = (index: number): CameraPose => {
    const [start, view] = VIEW_CUES[index];
    return CAMERA_VIEWS[view](t - start);
  };
  const [start] = VIEW_CUES[current];
  const settled = current === 0 || t >= start + VIEW_BLEND_DUR;
  const pose = settled ? poseOf(current) : swingBetween(poseOf(current - 1), poseOf(current), ramp(start, start + VIEW_BLEND_DUR, t));
  if (t <= RETURN_START) return pose;
  return blendCameras(pose, CAMERA_VIEWS.open(0), ramp(RETURN_START, LOOP_DURATION, t));
}

// Pre-integrated spin and flight distance, so any moment can be shown without playing up to it
const DT_TABLE = 1 / 240;
const INTEGRATED = { sS: [0], sP: [0], dist: [0], distTrue: [0] };
for (let i = 1; i * DT_TABLE <= LOOP_DURATION + 1; i++) {
  const sim = evaluateSimulation(progressAt((i - 0.5) * DT_TABLE));
  INTEGRATED.sS.push(INTEGRATED.sS[i - 1] + 2 * Math.PI * ROTOR_RPS * sim.engines.nS * DT_TABLE);
  INTEGRATED.sP.push(INTEGRATED.sP[i - 1] - 2 * Math.PI * ROTOR_RPS * sim.engines.nP * DT_TABLE);
  INTEGRATED.dist.push(INTEGRATED.dist[i - 1] + (sim.flight.v / 3.6) * STREAK_SCALE * DT_TABLE);
  INTEGRATED.distTrue.push(INTEGRATED.distTrue[i - 1] + (sim.flight.v / 3.6) * DT_TABLE);
}

// End each loop on a whole turn, so the blades do not jump when the sequence restarts.
const wholeTurns = (angles: number[]): number[] => {
  const total = angles[Math.floor(LOOP_DURATION / DT_TABLE)];
  const turn = 2 * Math.PI;
  const scale = (Math.round(total / turn) * turn) / total;
  return angles.map((angle) => angle * scale);
};
INTEGRATED.sS = wholeTurns(INTEGRATED.sS);
INTEGRATED.sP = wholeTurns(INTEGRATED.sP);

const sampleTable = (table: number[], t: number): number => {
  const pos = Math.max(0, Math.min(table.length - 2, t / DT_TABLE));
  const i = Math.floor(pos);
  return table[i] + (table[i + 1] - table[i]) * (pos - i);
};

export interface TimelineFrame {
  sim: FlightSimulationState;
  pres: PresentationState;
  camera: CameraPose;
}

export function evaluateTimeline(t: number): TimelineFrame {
  const sim = evaluateSimulation(progressAt(t));
  const { explode, cut, focus } = presentationAt(t);
  const camera = cameraAt(t);
  return {
    sim,
    pres: {
      explode,
      cut,
      focus,
      active: activeSystems(sim, explode),
      spinS: sampleTable(INTEGRATED.sS, t),
      spinP: sampleTable(INTEGRATED.sP, t),
      dist: sampleTable(INTEGRATED.dist, t),
      distTrue: sampleTable(INTEGRATED.distTrue, t),
    },
    camera: {
      ...camera,
      d: camera.d * (1 + 0.32 * explode),
      tx: camera.tx + 0.18 * explode,
      ty: camera.ty + 0.9 * explode,
      tz: camera.tz + 0.73 * explode,
    },
  };
}

function activeSystems(sim: FlightSimulationState, explode: number): SystemId[] {
  if (explode > 0.05 && explode < 0.95) return [];
  if (sim.p <= 0) return ['droid'];
  return [sim.beat.sys];
}
