import { lerp, monotoneCurve } from './math';

export type SystemId =
  | 'hull'
  | 'cockpit'
  | 'droid'
  | 'engines'
  | 'finials'
  | 'weapons'
  | 'gear'
  | 'bays';

export const SYSTEMS: readonly SystemId[] = [
  'hull',
  'cockpit',
  'droid',
  'engines',
  'finials',
  'weapons',
  'gear',
  'bays',
] as const;

const BLUEPRINT = {
  top: {
    tip: 171,
    tail: 917,
    noseFront: 197,
    capBase: 223,
    podEnd: 405,
    finialTip: 572,
    canopyFront: 420,
    canopyRear: 520,
    canopyW: 40,
    socketC: 548,
    socketD: 45,
    spanOuter: 450,
    podD: 50,
    cannonOff: 26,
    wingLeAtPod: 305,
    spar: 341,
    spikeStart: 685,
  },
  front: {
    podSpacing: 572,
    ringInner: 70,
    ringOuter: 89,
    belly: 1357,
    sill: 1290,
    canopyTop: 1256,
    rim: 1250,
    domeTop: 1236,
    podC: 1332,
    sparC: 1318,
  },
} as const;

const LENGTH = 11;
const TOP = BLUEPRINT.top;
const FRONT = BLUEPRINT.front;
const TOP_SCALE = LENGTH / (TOP.tail - TOP.tip);
export const fromTopPx = (px: number): number => (px - TOP.tip) * TOP_SCALE;

const SPAN = TOP.spanOuter * TOP_SCALE;
const POD_DIAMETER = TOP.podD * TOP_SCALE;
const POD_X = (SPAN - POD_DIAMETER) / 2;
const FRONT_SCALE = (2 * POD_X) / FRONT.podSpacing;
const fromFrontPx = (px: number): number => (FRONT.belly - px) * FRONT_SCALE;

export interface GearLegSpec {
  x: number;
  s: number;
  y: number;
  fold: 1 | -1;
}

export interface GearBaySpec {
  x0: number;
  x1: number;
  s0: number;
  s1: number;
}

export interface GearAssemblySpec {
  id: 'nose' | 'mainS' | 'mainP';
  leg: GearLegSpec;
  side: 1 | -1;
  bay: GearBaySpec;
}

const openRear = fromTopPx(TOP.canopyRear);
const droidH = 1.09;
const droidR = 0.27;

export const SPEC = {
  length: LENGTH,
  span: SPAN,
  Z0: LENGTH / 2,
  podX: POD_X,
  podY: fromFrontPx(FRONT.podC),
  podR: POD_DIAMETER / 2,
  capLen: fromTopPx(TOP.capBase),
  podLen: fromTopPx(TOP.podEnd),
  nozzleR: (FRONT.ringOuter * FRONT_SCALE) / 2,
  ringInnerFront: FRONT.ringInner * FRONT_SCALE,
  finialLen: fromTopPx(TOP.finialTip) - fromTopPx(TOP.podEnd),
  finialRootR: 0.3,
  finialTipR: 0.012,
  noseS: fromTopPx(TOP.noseFront),
  spikeS: fromTopPx(TOP.spikeStart),
  sill: fromFrontPx(FRONT.sill),
  canopyH: fromFrontPx(FRONT.canopyTop) - fromFrontPx(FRONT.sill),
  openFront: fromTopPx(TOP.canopyFront),
  openRear,
  canopyHW: (TOP.canopyW * TOP_SCALE) / 2,
  canopyApexU: 0.72,
  glass: 0.012,
  canopyTravel: 1.5,
  canopyLift: 0.4,
  tubFront: 3.4,
  tubRear: openRear,
  tubHW: 0.27,
  tubFloor: 0.03,
  stature: 1.8,
  hipS: 4.4,
  hipY: 0.18,
  recline: 28,
  helmet: 0.03,
  helmetR: 0.135,
  socketS: fromTopPx(TOP.socketC),
  socketR: (TOP.socketD * TOP_SCALE) / 2,
  socketWall: 0.03,
  rim: fromFrontPx(FRONT.rim),
  domeShow: fromFrontPx(FRONT.domeTop) - fromFrontPx(FRONT.rim),
  socketFloor: 0.2,
  droidH,
  droidR,
  droidBodyH: droidH - droidR,
  droidHoist: 0.95,
  leAtPodS: fromTopPx(TOP.wingLeAtPod),
  sparS: fromTopPx(TOP.spar),
  sparYPod: fromFrontPx(FRONT.sparC),
  sparYRoot: 0.44,
  sparW: 0.16,
  sparT: 0.12,
  cannonX: TOP.cannonOff * TOP_SCALE,
  cannonMuzzleS: fromTopPx(TOP.noseFront) - 0.09,
  cannonBreechS: 1.69,
  cannonR: 0.035,
  torpedoS0: 0.9,
  torpedoS1: 3,
  torpedoR: 0.09,
  parkH: 0.8,
  oleo: 0.05,
  noseLeg: { x: 0, s: 1.12, y: 0.16, fold: 1 } as GearLegSpec,
  mainLeg: { x: 0.43, s: 4.02, y: 0.16, fold: -1 } as GearLegSpec,
  padR: 0.09,
  padT: 0.04,
  strutR: 0.035,
  noseBay: { x0: -0.11, x1: 0.11, s0: 1.05, s1: 2.2 } as GearBaySpec,
  mainBay: { x0: 0.33, x1: 0.53, s0: 2.95, s1: 4.1 } as GearBaySpec,
  altFlight: 2.2,
  altCruise: 150,
  climbPitch: 7,
  vTop: 1100,
  tMax: 46,
  dragA: 0.3,
  nIdle: 0.25,
  rpmMax: 21000,
  stages: {
    fan: 24,
    compressor: 3,
    turbine: 2,
  },
} as const;

export const GEAR_ASSEMBLIES: readonly GearAssemblySpec[] = [
  { id: 'nose', leg: SPEC.noseLeg, side: 1, bay: SPEC.noseBay },
  { id: 'mainS', leg: SPEC.mainLeg, side: 1, bay: SPEC.mainBay },
  { id: 'mainP', leg: SPEC.mainLeg, side: -1, bay: SPEC.mainBay },
];

/** Convert longitudinal station s (0 at nose, 11 at tail) to Three.js Z coordinate. */
export const stationToZ = (s: number): number => SPEC.Z0 - s;

/** Fuselage cross-section stations: [s, halfWidth, centerY, halfHeight, lowerExp, upperExp]. */
const HULL_STATIONS: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [SPEC.noseS, 0.02, 0.3, 0.03, 2.2, 2.2],
  [0.45, 0.16, 0.31, 0.12, 2.6, 2.3],
  [0.6, 0.33, 0.32, 0.2, 3.2, 2.4],
  [fromTopPx(250), 0.55, 0.33, 0.29, 4, 3],
  [fromTopPx(300), 0.72, 0.345, 0.345, 4, 5],
  [fromTopPx(360), 0.77, 0.345, 0.345, 4, 5],
  [fromTopPx(420), 0.66, 0.345, 0.345, 4, 5],
  [fromTopPx(480), 0.55, 0.345, 0.345, 4, 5],
  [5.2, 0.48, 0.36, 0.36, 3.6, 4],
  [fromTopPx(548), 0.44, 0.44, 0.28, 2.8, 2.6],
  [fromTopPx(600), 0.37, 0.43, 0.25, 2.4, 2.3],
  [fromTopPx(685), 0.25, 0.41, 0.22, 2, 2],
  [fromTopPx(760), 0.13, 0.41, 0.13, 2, 2],
  [fromTopPx(845), 0.07, 0.42, 0.07, 2, 2],
  [fromTopPx(900), 0.05, 0.42, 0.05, 2, 2],
  [LENGTH, 0.005, 0.42, 0.005, 2, 2],
];

export interface HullSection {
  w: number;
  c: number;
  hh: number;
  nL: number;
  nU: number;
}

const hullCurve = (channel: 1 | 2 | 3 | 4 | 5): ((s: number) => number) =>
  monotoneCurve(
    HULL_STATIONS.map((row) => row[0]),
    HULL_STATIONS.map((row) => row[channel]),
  );
const HULL_CURVES = {
  w: hullCurve(1),
  c: hullCurve(2),
  hh: hullCurve(3),
  nL: hullCurve(4),
  nU: hullCurve(5),
};

export const hullSection = (s: number): HullSection => ({
  w: HULL_CURVES.w(s),
  c: HULL_CURVES.c(s),
  hh: HULL_CURVES.hh(s),
  nL: HULL_CURVES.nL(s),
  nU: HULL_CURVES.nU(s),
});

export function hullPoint(s: number, angle: number): [number, number] {
  const sec = hullSection(s);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const exp = 2 / (sin >= 0 ? sec.nU : sec.nL);
  return [
    sec.w * Math.sign(cos) * Math.pow(Math.abs(cos), exp),
    sec.c + sec.hh * Math.sign(sin) * Math.pow(Math.abs(sin), exp),
  ];
}

export function hullTopY(s: number, x: number): number {
  const sec = hullSection(s);
  const u = Math.abs(x) / sec.w;
  return u >= 1 ? -9 : sec.c + sec.hh * Math.pow(1 - Math.pow(u, sec.nU), 1 / sec.nU);
}

export function hullBottomY(s: number, x: number): number {
  const sec = hullSection(s);
  const u = Math.abs(x) / sec.w;
  return u >= 1 ? sec.c : sec.c - sec.hh * Math.pow(1 - Math.pow(u, sec.nL), 1 / sec.nL);
}

export function canopyProfile(u: number): number {
  if (u <= 0 || u >= 1) return 0;
  const apex = SPEC.canopyApexU;
  const d = u < apex ? (apex - u) / apex : (u - apex) / (1 - apex);
  const exp = u < apex ? 1.6 : 4;
  return Math.sqrt(Math.max(0, 1 - Math.pow(d, exp)));
}

export const canopyLength = (): number => SPEC.openRear - SPEC.openFront;

export interface PilotPose {
  H: number;
  thigh: number;
  shank: number;
  hip: [number, number];
  crown: [number, number];
  helmetC: [number, number];
  shoulder: [number, number];
  neck: [number, number];
  knee: [number, number];
  ankle: [number, number];
  toe: [number, number];
  rc: number;
  upperArm: number;
  forearm: number;
  grip: [number, number];
}

export function computePilotPose(): PilotPose {
  const H = SPEC.stature;
  const thigh = 0.245 * H;
  const shank = 0.246 * H;
  const torso = 0.47 * H;
  const shoulderH = 0.288 * H;
  const rc = (SPEC.recline * Math.PI) / 180;
  const spineDir: [number, number] = [Math.sin(rc), Math.cos(rc)];
  const hip: [number, number] = [SPEC.hipS, SPEC.hipY];
  const alongSpine = (dist: number): [number, number] => [
    hip[0] + spineDir[0] * dist,
    hip[1] + spineDir[1] * dist,
  ];
  const crown = alongSpine(torso + SPEC.helmet);
  const helmetC = alongSpine(torso + SPEC.helmet - SPEC.helmetR);
  const shoulder = alongSpine(shoulderH);
  const neck = alongSpine(shoulderH + 0.05);
  const thighAngle = (12 * Math.PI) / 180;
  const knee: [number, number] = [
    hip[0] - thigh * Math.cos(thighAngle),
    hip[1] + thigh * Math.sin(thighAngle),
  ];
  const ankleY = SPEC.tubFloor + 0.08;
  const dy = knee[1] - ankleY;
  const ankle: [number, number] = [
    knee[0] - Math.sqrt(Math.max(0, shank * shank - dy * dy)),
    ankleY,
  ];
  const toe: [number, number] = [ankle[0] - 0.13, ankle[1] + 0.2];

  return {
    H,
    thigh,
    shank,
    hip,
    crown,
    helmetC,
    shoulder,
    neck,
    knee,
    ankle,
    toe,
    rc,
    upperArm: 0.186 * H,
    forearm: 0.146 * H,
    grip: [4.12, 0.44],
  };
}

export function sparPodAttachment(): { x: number; y: number; s: number } {
  const dy = SPEC.sparYPod - SPEC.podY;
  return {
    x: SPEC.podX - Math.sqrt(SPEC.podR * SPEC.podR - dy * dy),
    y: SPEC.sparYPod,
    s: SPEC.sparS,
  };
}

const WING_ROOT_X = 0.5;
const WING_TIP_X = sparPodAttachment().x + 0.02;
const alongWing = (x: number, root: number, tip: number): number =>
  lerp(root, tip, (x - WING_ROOT_X) / (WING_TIP_X - WING_ROOT_X));

/** Wing planform and thickness, as functions of distance from the centreline. */
export const WING = {
  rootX: WING_ROOT_X,
  tipX: WING_TIP_X,
  te: SPEC.sparS + SPEC.sparW / 2 + 0.03,
  y: (x: number): number => alongWing(x, SPEC.sparYRoot, SPEC.sparYPod),
  thickness: (x: number): number => alongWing(x, 0.08, 0.065),
  le: (x: number): number => alongWing(x, 1.16, SPEC.leAtPodS),
} as const;

/** Half-thickness at chord fraction v, tapering to a sharp trailing edge. */
export const wingHalfThickness = (x: number, v: number): number =>
  WING.thickness(x) * Math.min(1, Math.sqrt(Math.max(0, v) / 0.15)) * (1 - 0.25 * v * v);

export function wingTopY(s: number, absX: number): number {
  if (absX < WING.rootX || absX > WING.tipX || s < WING.le(absX)) return -9;
  return WING.y(absX) + WING.thickness(absX);
}

export function finialRadius(dist: number): number {
  const u = Math.min(1, Math.max(0, dist / SPEC.finialLen));
  return SPEC.finialTipR + (SPEC.finialRootR - SPEC.finialTipR) * Math.pow(1 - u, 2.2);
}
