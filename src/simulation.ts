import { clamp01, smoothRange, smootherstep } from './math';
import { SPEC, type SystemId } from './spec';

export type BeatKey = 'droid' | 'canopy' | 'spool' | 'lift' | 'throttle';

export interface SequenceBeat {
  key: BeatKey;
  a: number;
  b: number;
  sys: SystemId;
}

export const BEATS: readonly SequenceBeat[] = [
  { key: 'droid', a: 0, b: 0.15, sys: 'droid' },
  { key: 'canopy', a: 0.15, b: 0.25, sys: 'cockpit' },
  { key: 'spool', a: 0.25, b: 0.45, sys: 'engines' },
  { key: 'lift', a: 0.45, b: 0.6, sys: 'gear' },
  { key: 'throttle', a: 0.6, b: 1, sys: 'engines' },
];

const findBeat = (p: number): SequenceBeat =>
  BEATS.find((beat) => p < beat.b) ?? BEATS[BEATS.length - 1];

const DROID_MAX_COMPRESSION = SPEC.droidH - (SPEC.rim - SPEC.socketFloor) - SPEC.domeShow;
const throttleFromProgress = (p: number): number => clamp01((p - 0.6) / 0.4);
const thrustFactor = (n: number): number =>
  Math.pow(clamp01((n - SPEC.nIdle) / (1 - SPEC.nIdle)), 1.5);
const engineThrust = (v: number, n: number): number =>
  SPEC.tMax * thrustFactor(n) * (1 - SPEC.dragA * (v / SPEC.vTop) ** 2);
const speedFromN = (n: number): number => {
  const k = thrustFactor(n);
  return SPEC.vTop * Math.sqrt(k / (1 - SPEC.dragA + k * SPEC.dragA));
};

export const progressFromThrottle = (throttle: number): number => 0.6 + 0.4 * clamp01(throttle);

export interface FlightSimulationState {
  p: number;
  beat: SequenceBeat;
  beatK: number;
  droid: {
    lift: number;
    comp: number;
    bottom: number;
    top: number;
    h: number;
    depth: number;
  };
  canopy: {
    open: number;
    ds: number;
    dy: number;
    latch: number;
    travel: number;
    closed: boolean;
  };
  engines: {
    nS: number;
    nP: number;
    rpmS: number;
    rpmP: number;
    throttle: number;
    tS: number;
    tP: number;
    glow: number;
  };
  gear: {
    fold: number;
    doors: number;
    oleoExt: number;
    alt: number;
    up: number;
  };
  flight: {
    alt: number;
    v: number;
    height: number;
    pitch: number;
  };
}

export function evaluateSimulation(progress: number): FlightSimulationState {
  const p = clamp01(progress);
  const beat = findBeat(p);
  const hoistDone = smoothRange(p, 0, 0.1);
  const compDone = smoothRange(p, 0.1, 0.15);
  const lift = SPEC.droidHoist * (1 - hoistDone);
  const comp = DROID_MAX_COMPRESSION * compDone;
  const bottom = SPEC.socketFloor + lift;
  const top = bottom + SPEC.droidH - comp;

  const open = 1 - smoothRange(p, 0.15, 0.22);
  const ds = -SPEC.canopyTravel * open;
  const dy = SPEC.canopyLift * (1 - smoothRange(p, 0.22, 0.24));
  const latch = smoothRange(p, 0.24, 0.25);

  const throttle = throttleFromProgress(p);
  const nCruise = SPEC.nIdle + (1 - SPEC.nIdle) * throttle;
  const nSIdle = SPEC.nIdle * smoothRange(p, 0.25, 0.42);
  const nPIdle = SPEC.nIdle * smoothRange(p, 0.28, 0.45);
  const nS = p >= 0.6 ? nCruise : nSIdle;
  const nP = p >= 0.6 ? nCruise : nPIdle;

  const cruiseEase = smootherstep(throttle);
  const alt = SPEC.altFlight * smoothRange(p, 0.45, 0.6) + SPEC.altCruise * cruiseEase;
  const pitch = SPEC.climbPitch * 16 * throttle * throttle * (1 - throttle) * (1 - throttle);
  const oleoExt = Math.min(alt, SPEC.oleo);
  const fold = smoothRange(p, 0.5, 0.565);
  const doors = smoothRange(p, 0.565, 0.6);

  const v = p >= 0.6 ? speedFromN(nCruise) : 0;
  const tS = engineThrust(v, nS);
  const tP = engineThrust(v, nP);

  return {
    p,
    beat,
    beatK: clamp01((p - beat.a) / (beat.b - beat.a)),
    droid: { lift, comp, bottom, top, h: SPEC.droidH - comp, depth: bottom },
    canopy: {
      open,
      ds,
      dy,
      latch,
      travel: SPEC.canopyTravel * open,
      closed: open < 1e-6 && dy < 1e-6,
    },
    engines: {
      nS,
      nP,
      rpmS: nS * SPEC.rpmMax,
      rpmP: nP * SPEC.rpmMax,
      throttle,
      tS,
      tP,
      glow: Math.max(nS, nP),
    },
    gear: { fold, doors, oleoExt, alt, up: fold },
    flight: { alt, v, height: SPEC.parkH + alt, pitch },
  };
}
