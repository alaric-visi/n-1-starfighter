import * as THREE from 'three';
import {
  axialCylinder,
  boxBounds,
  latheAlongStation,
  loftHullPatch,
  mergeSafe,
  mirrored,
  parametricSurface,
  placeOnHull,
  strutBetween,
} from '../geometry';
import { MATERIALS } from '../materials';
import { HALF_PI } from '../math';
import { GEAR_ASSEMBLIES, SPEC, WING, hullSection, stationToZ, wingHalfThickness } from '../spec';
import type { ShipKit } from './kit';

/** Belly surface coordinates start here so paint can tell them from the crown. */
const BELLY_V = 10;

const inCockpitOpening = (s: number, x: number): boolean =>
  s > SPEC.openFront && s < SPEC.openRear && Math.abs(x) < SPEC.tubHW + 0.005;

const inDroidSocket = (s: number, x: number): boolean =>
  Math.hypot(x, s - SPEC.socketS) < SPEC.socketR + SPEC.socketWall;

const inGearBay = (s: number, x: number): boolean =>
  GEAR_ASSEMBLIES.some(({ side, bay }) => s > bay.s0 && s < bay.s1 && x * side > bay.x0 && x * side < bay.x1);

const hullCutout = (s: number, x: number, y: number): boolean => {
  const { c } = hullSection(s);
  if (y > c) return inCockpitOpening(s, x) || inDroidSocket(s, x);
  return y < c && inGearBay(s, x);
};

interface Quadrant {
  id: 'ts' | 'tp' | 'bp' | 'bs';
  angles: readonly [number, number];
  side: 1 | -1;
  up: 1 | -1;
  measureFrom: 'start' | 'end';
  peelTurn: number;
}

const QUADRANTS: readonly Quadrant[] = [
  { id: 'ts', angles: [0, HALF_PI], side: 1, up: 1, measureFrom: 'end', peelTurn: -2 },
  { id: 'tp', angles: [HALF_PI, Math.PI], side: -1, up: 1, measureFrom: 'start', peelTurn: 2 },
  { id: 'bp', angles: [-Math.PI, -HALF_PI], side: -1, up: -1, measureFrom: 'end', peelTurn: -2 },
  { id: 'bs', angles: [-HALF_PI, 0], side: 1, up: -1, measureFrom: 'start', peelTurn: 2 },
];

const SKIN_BANDS: ReadonlyArray<readonly [number, number]> = [
  [SPEC.noseS, 1.9],
  [1.9, SPEC.openFront],
  [SPEC.openFront, SPEC.openRear + 0.1],
  [SPEC.openRear + 0.1, 6.32],
  [6.32, SPEC.spikeS],
];

/* ------------------------------------------------------------------ surface fittings */

/** Raised access panel following the hull curve. */
const hatch = (s0: number, s1: number, angle: number, halfWidth: number): THREE.BufferGeometry =>
  loftHullPatch({ s0, s1, a0: angle - halfWidth, a1: angle + halfWidth, stepS: 0.06, radialSteps: 6, lift: 0.005 });

/** Rows of angled slats in the skin. */
const louvres = (s: number, angle: number, width: number, count: number): THREE.BufferGeometry[] =>
  Array.from({ length: count }, (_, i) =>
    placeOnHull(new THREE.BoxGeometry(width, 0.012, 0.022).rotateX(-0.5), s + i * 0.034, angle, 0.004),
  );

const bladeAntenna = (s: number, angle: number, height: number): THREE.BufferGeometry => {
  const profile = new THREE.Shape();
  profile.moveTo(-0.09, 0);
  profile.lineTo(0.09, 0);
  profile.lineTo(-0.02, height);
  profile.lineTo(-0.08, height);
  const blade = new THREE.ExtrudeGeometry(profile, { depth: 0.008, bevelEnabled: false });
  return placeOnHull(blade.translate(0, 0, -0.004).rotateY(-HALF_PI), s, angle);
};

const sensorDome = (s: number, angle: number, radius: number): THREE.BufferGeometry =>
  placeOnHull(new THREE.SphereGeometry(radius, 16, 8, 0, Math.PI * 2, 0, HALF_PI).scale(1, 0.6, 1.4), s, angle);

const lightStrip = (s: number, angle: number, length: number): THREE.BufferGeometry =>
  placeOnHull(new THREE.BoxGeometry(0.012, 0.006, length), s, angle, 0.003);

/** Fittings carried by one skin panel, so they peel away and explode with it. */
function skinFittings(kit: ShipKit, band: number, { angles, side, up }: Quadrant): THREE.Mesh[] {
  const [a0, a1] = angles;
  /** 0 at the hull's side, 1 at its crown or belly line. */
  const at = (k: number): number => (side > 0 === up > 0 ? a0 + (a1 - a0) * k : a1 - (a1 - a0) * k);

  const plates: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const amber: THREE.BufferGeometry[] = [];

  if (band === 0) {
    plates.push(hatch(1.02, 1.3, at(0.4), 0.1), hatch(1.42, 1.72, at(0.45), 0.13));
    dark.push(sensorDome(0.8, at(0.62), 0.035), ...louvres(1.5, at(0.04), 0.08, 6));
  } else if (band === 1) {
    plates.push(hatch(2.12, 2.5, at(0.24), 0.08), hatch(2.72, 3.12, at(0.12), 0.09));
    dark.push(...louvres(3.22, at(0.08), 0.1, 8));
    if (up > 0) amber.push(lightStrip(2.3, at(0.08), 0.26));
  } else if (band === 2) {
    plates.push(hatch(4.3, 4.62, at(0.06), 0.07));
    dark.push(...louvres(4.72, at(0.1), 0.1, 8));
    if (up > 0) amber.push(lightStrip(4.0, at(0.1), 0.22));
  } else if (band === 3) {
    plates.push(hatch(6.0, 6.24, at(0.45), 0.2));
    dark.push(...louvres(6.02, at(0.1), 0.08, 5));
  } else {
    plates.push(hatch(6.5, 6.8, at(0.5), 0.26), hatch(6.95, 7.2, at(0.32), 0.2));
    dark.push(...louvres(7.25, at(0.5), 0.07, 5));
    if (up > 0) amber.push(lightStrip(6.65, at(0.1), 0.16));
  }

  const fittings = [
    kit.detail(mergeSafe(plates), MATERIALS.greyPaint, { shell: true }),
    kit.detail(mergeSafe(dark), MATERIALS.dark, { shell: true }),
  ];
  if (amber.length) fittings.push(kit.detail(mergeSafe(amber), MATERIALS.lampAmber, { shell: true, cast: false }));
  return fittings;
}

/* ------------------------------------------------------------------ sections */

function buildFuselage(kit: ShipKit): void {
  SKIN_BANDS.forEach(([s0, s1], band) => {
    const sMid = (s0 + s1) / 2;
    const { w, c } = hullSection(sMid);
    for (const quadrant of QUADRANTS) {
      const { id, angles, side, up, measureFrom, peelTurn } = quadrant;
      const skin = loftHullPatch({
        s0,
        s1,
        a0: angles[0],
        a1: angles[1],
        measureFrom,
        vOffset: up > 0 ? 0 : BELLY_V,
        cutout: hullCutout,
      });
      const staysOn = id === 'bp';
      kit.part(`skin-${band}-${id}`, 'hull', [
        kit.mesh(skin, MATERIALS.hullPaint, { shell: true }),
        ...skinFittings(kit, band, quadrant),
      ], {
        explode: [side * 0.25, up * 1.25, 0],
        delay: 0.05 + band * 0.03,
        peel: staysOn
          ? undefined
          : {
              pivot: [side * w, c, stationToZ(sMid)],
              axis: [0, 0, 1],
              angle: peelTurn,
              push: [side * 0.35, up * 0.15, 0],
              delay: band * 0.07,
            },
      });
    }
  });
}

function buildTailSpike(kit: ShipKit): void {
  const skin = loftHullPatch({ s0: SPEC.spikeS, s1: SPEC.length, a0: -Math.PI, a1: Math.PI, radialSteps: 40 });

  const collar = (s: number, thickness: number, width: number): THREE.BufferGeometry => {
    const { w, c } = hullSection(s);
    return axialCylinder(w + thickness, width, 0, c, s, 40);
  };
  const collars = [7.9, 8.05, 8.75, 8.9, 9.85, 10].map((s) => collar(s, 0.022, 0.07));
  const trim = [7.975, 8.825, 9.925].map((s) => collar(s, 0.012, 0.075));
  const { c: tailC, hh: tailHh } = hullSection(8.4);
  const fins = [0, 1, 2, 3].map((i) =>
    new THREE.BoxGeometry(0.008, 0.07, 0.34).translate(0, tailHh + 0.02, 0).rotateZ(Math.PI / 4 + i * HALF_PI).translate(0, tailC, stationToZ(8.4)),
  );
  const { c: spikeC } = hullSection(SPEC.spikeS);

  kit.part(
    'spike',
    'hull',
    [
      kit.mesh(skin, MATERIALS.hullPaint, { shell: true }),
      kit.detail(mergeSafe([...collars, ...fins]), MATERIALS.dark, { shell: true }),
      kit.detail(mergeSafe(trim), MATERIALS.gold, { shell: true }),
      kit.detail(new THREE.SphereGeometry(0.018, 10, 8).translate(0, 0.42, stationToZ(SPEC.length)), MATERIALS.lampWhite, {
        shell: true,
        cast: false,
      }),
    ],
    {
      explode: [0, 0, -2.4],
      delay: 0.12,
      peel: { pivot: [0, spikeC, stationToZ(SPEC.spikeS)], push: [0.5, 0.45, 0], delay: 0.35 },
    },
  );
}

function buildDorsalTrim(kit: ShipKit): void {
  const rails = mirrored((sx) => boxBounds(sx * 0.4, sx * 0.44, SPEC.sill, SPEC.sill + 0.009, 2.2, 3.4, 0.003));
  const antennas = [bladeAntenna(6.15, HALF_PI, 0.13), bladeAntenna(7.05, HALF_PI, 0.09), bladeAntenna(2.75, -HALF_PI, 0.1)];
  kit.part('trim', 'hull', [
    kit.detail(mergeSafe(rails), MATERIALS.gold, { shell: true }),
    kit.detail(mergeSafe(antennas), MATERIALS.dark, { shell: true }),
  ], {
    explode: [0, 1.25, 0],
    delay: 0.08,
    peel: { pivot: [0, 0.7, 0], push: [0, 0.4, 0], delay: 0.1 },
  });
}

/* ------------------------------------------------------------------ wings */

function wingSkin(sx: 1 | -1, upper: boolean): THREE.BufferGeometry {
  const stationAt = (x: number, v: number): number => WING.le(x) + (WING.te - WING.le(x)) * v;
  const xAt = (u: number): number => WING.rootX + (WING.tipX - WING.rootX) * u;
  return parametricSurface(
    (u, v) => {
      const x = xAt(u);
      return [sx * x, WING.y(x) + (upper ? 1 : -1) * wingHalfThickness(x, v), stationToZ(stationAt(x, v))];
    },
    28,
    32,
    { flip: upper === sx < 0, surfaceUv: (u, v) => [stationAt(xAt(u), v), xAt(u)] },
  );
}

/** Radiator slats along the upper leading edge, over a recessed duct. */
function wingRadiator(sx: 1 | -1): { slats: THREE.BufferGeometry; duct: THREE.BufferGeometry } {
  const count = 46;
  const slats = Array.from({ length: count }, (_, i) => {
    const x = WING.rootX + 0.18 + ((WING.tipX - WING.rootX - 0.3) * i) / (count - 1);
    return new THREE.BoxGeometry(0.009, 0.034, 0.17)
      .rotateZ(sx * 0.35)
      .translate(sx * x, WING.y(x) + WING.thickness(x) * 0.8 + 0.01, stationToZ(WING.le(x) + 0.13));
  });
  const ductAt = (offset: number, lift: number) => [WING.rootX + 0.15, WING.tipX - 0.1].map((x) => [
    sx * x,
    WING.y(x) + WING.thickness(x) * 0.8 + lift,
    stationToZ(WING.le(x) + offset),
  ] as const);
  const rail = (offset: number) => {
    const [a, b] = ductAt(offset, 0.022);
    return strutBetween(a, b, 0.008, 8);
  };
  return { slats: mergeSafe(slats), duct: mergeSafe([rail(0.045), rail(0.215)]) };
}

/** Control surfaces that close the trailing edge, with their hinges. */
function wingFlaps(sx: 1 | -1): { flaps: THREE.BufferGeometry; hinges: THREE.BufferGeometry } {
  const spans: ReadonlyArray<readonly [number, number]> = [
    [0.56, 1.18],
    [1.2, 1.86],
    [1.88, WING.tipX - 0.04],
  ];
  const chord = 0.17;
  const flaps = spans.map(([xa, xb]) =>
    parametricSurface(
      (u, v) => {
        const x = xa + (xb - xa) * u;
        const around = v * 2;
        const upper = around <= 1;
        const aft = upper ? 1 - around : around - 1;
        const half = wingHalfThickness(x, 1) * 0.94 * (1 - aft * 0.93);
        return [sx * x, WING.y(x) + (upper ? half : -half), stationToZ(WING.te + 0.008 + aft * chord)];
      },
      6,
      12,
      { flip: sx > 0, surfaceUv: (u, v) => [WING.te + v * chord, xa + (xb - xa) * u] },
    ),
  );
  const hinges = [0.72, 1.02, 1.36, 1.7, 2.04, 2.3].map((x) =>
    boxBounds(sx * x - 0.016, sx * x + 0.016, WING.y(x) - 0.075, WING.y(x) - 0.02, WING.te - 0.12, WING.te + 0.09, 0.008),
  );
  return { flaps: mergeSafe(flaps), hinges: mergeSafe(hinges) };
}

function buildWing(kit: ShipKit, sx: 1 | -1): void {
  const rootY = WING.y(WING.rootX);
  const pivot = [sx * WING.rootX, rootY, stationToZ(1.8)] as const;
  const { slats, duct } = wingRadiator(sx);
  const { flaps, hinges } = wingFlaps(sx);

  kit.part(
    `wingTop-${sx}`,
    'hull',
    [
      kit.mesh(wingSkin(sx, true), MATERIALS.wingPaint, { shell: true }),
      kit.detail(slats, MATERIALS.copper, { shell: true }),
      kit.detail(duct, MATERIALS.dark, { shell: true }),
    ],
    {
      explode: [sx * 0.55, 0.95, 0],
      delay: 0.1,
      peel: { pivot, axis: [0, 0, 1], angle: sx * 1.5, push: [sx * 0.1, 0.25, 0], delay: 0.2 },
    },
  );
  kit.part(`wingBot-${sx}`, 'hull', [kit.mesh(wingSkin(sx, false), MATERIALS.wingPaint, { shell: true })], {
    explode: [sx * 0.55, -0.95, 0],
    delay: 0.1,
    peel: sx > 0 ? { pivot, axis: [0, 0, 1], angle: -sx * 1.3, push: [0, -0.2, 0], delay: 0.25 } : undefined,
  });

  const navX = WING.tipX - 0.1;
  const navLight = new THREE.SphereGeometry(0.022, 12, 8)
    .scale(1, 0.7, 2)
    .translate(sx * navX, WING.y(navX) + 0.03, stationToZ(WING.le(navX) + 0.004));
  kit.part(
    `flaps-${sx}`,
    'hull',
    [
      kit.mesh(flaps, MATERIALS.greyPaint),
      kit.detail(hinges, MATERIALS.steel),
      kit.detail(navLight, sx > 0 ? MATERIALS.lampGreen : MATERIALS.lampRed, { cast: false }),
    ],
    { explode: [sx * 0.55, 0, -0.55], delay: 0.12 },
  );
}

function buildNoseProbe(kit: ShipKit): void {
  const probe = latheAlongStation(
    [
      [0.001, 0.02],
      [0.006, 0.05],
      [0.008, 0.26],
      [0.018, 0.29],
      [0.024, 0.4],
    ],
    12,
  ).translate(0, 0.3, stationToZ(0));
  kit.part('probe', 'hull', [kit.detail(probe, MATERIALS.chrome)], { explode: [0, 0, 1.5], delay: 0.15 });
}

export function buildHull(kit: ShipKit): void {
  buildFuselage(kit);
  buildTailSpike(kit);
  buildDorsalTrim(kit);
  buildNoseProbe(kit);
  mirrored((sx) => buildWing(kit, sx));
}
