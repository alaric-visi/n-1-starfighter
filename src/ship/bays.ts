import * as THREE from 'three';
import {
  axialCylinder,
  axialTorus,
  boltRing,
  boxBounds,
  capsuleBetween,
  hullRing,
  latheAlongStation,
  mergeSafe,
  mirrored,
  radialArray,
  strutBetween,
  tubeThrough,
  type Vec3,
} from '../geometry';
import { MATERIALS } from '../materials';
import { HALF_PI } from '../math';
import { SPEC, WING, hullPoint, hullSection, sparPodAttachment, stationToZ } from '../spec';
import type { ShipKit } from './kit';

function buildSensors(kit: ShipKit): void {
  const housings = [
    boxBounds(-0.14, 0.14, 0.24, 0.42, 0.66, 0.98, 0.012),
    boxBounds(-0.1, 0.1, 0.42, 0.47, 0.72, 0.95, 0.01),
    boxBounds(-0.2, 0.2, 0.2, 0.26, 0.9, 1, 0.008),
  ];
  const fins = Array.from({ length: 12 }, (_, i) => boxBounds(-0.085 + i * 0.0152, -0.081 + i * 0.0152, 0.468, 0.495, 0.75, 0.92, 0));
  const dish = latheAlongStation([[0.012, 0.65], [0.05, 0.635], [0.085, 0.605], [0.1, 0.575]], 32).translate(0, 0.33, SPEC.Z0);
  const horn = strutBetween([0, 0.33, stationToZ(0.65)], [0, 0.33, stationToZ(0.585)], 0.006, 8, 0.012);
  const wiring = mirrored((sx) =>
    tubeThrough([[sx * 0.12, 0.4, stationToZ(0.97)], [sx * 0.17, 0.42, stationToZ(1.08)], [sx * 0.15, 0.4, stationToZ(1.3)], [sx * 0.2, 0.42, stationToZ(1.55)]], 0.01, { segments: 28 }),
  );
  const lights = Array.from({ length: 6 }, (_, i) => boxBounds(0.139, 0.144, 0.38, 0.392, 0.7 + i * 0.04, 0.715 + i * 0.04, 0));
  kit.part(
    'sensors',
    'bays',
    [
      kit.mesh(mergeSafe(housings), MATERIALS.dark),
      kit.detail(mergeSafe([dish, horn]), MATERIALS.gold),
      kit.detail(mergeSafe(fins), MATERIALS.steel),
      kit.detail(mergeSafe(wiring), MATERIALS.cableYellow),
      kit.detail(mergeSafe(lights), MATERIALS.lampGreen, { cast: false }),
    ],
    { explode: [0, 0.2, 1.1], delay: 0.3 },
  );
}

function buildPowerCore(kit: ShipKit): void {
  const y = 0.36;
  const centred = (geo: THREE.BufferGeometry): THREE.BufferGeometry => geo.translate(0, y, SPEC.Z0);
  const casing = [
    latheAlongStation([[0.1, 2.58], [0.2, 2.61], [0.215, 2.64], [0.215, 2.74], [0.17, 2.76]], 40),
    latheAlongStation([[0.17, 3.18], [0.215, 3.2], [0.215, 3.28], [0.2, 3.32], [0.1, 3.35]], 40),
  ].map(centred);
  const fins = radialArray(20, () => new THREE.BoxGeometry(0.008, 0.045, 0.4).translate(0, 0.19, -2.97)).map(centred);
  const reactor = centred(latheAlongStation([[0.15, 2.76], [0.158, 2.86], [0.15, 2.97], [0.158, 3.08], [0.15, 3.18]], 40));
  const clamps = [2.86, 3.08].map((s) => axialTorus(0.214, 0.011, 0, y, s, 48));
  const bolts = [2.63, 3.29].map((s) => centred(boltRing(16, 0.18, 0.009, s)));
  const conduit = (sx: number, a: Vec3, b: Vec3, r: number): THREE.BufferGeometry =>
    tubeThrough([[sx * a[0], a[1], stationToZ(a[2])], [sx * (a[0] + 0.14), a[1] + 0.045, stationToZ(a[2] - 0.03)], [sx * b[0], b[1], stationToZ(b[2])]], r, { segments: 20, sides: 8 });
  const conduits = mirrored((sx) => mergeSafe([conduit(sx, [0.2, 0.42, 2.7], [0.6, 0.35, 2.9], 0.02), conduit(sx, [0.17, 0.48, 3.25], [0.55, 0.42, 3], 0.016)]));
  kit.part(
    'core',
    'bays',
    [
      kit.mesh(mergeSafe(casing), MATERIALS.steel),
      kit.detail(reactor, MATERIALS.lampBlue, { cast: false }),
      kit.detail(mergeSafe(fins), MATERIALS.dark),
      kit.detail(mergeSafe([...clamps, ...bolts]), MATERIALS.gold),
      kit.detail(mergeSafe(conduits), MATERIALS.copper),
    ],
    { explode: [0, 0.75, 0], delay: 0.32 },
  );
}

function buildCoolant(kit: ShipKit): void {
  const tanks: THREE.BufferGeometry[] = [];
  const straps: THREE.BufferGeometry[] = [];
  const pipes: THREE.BufferGeometry[] = [];
  mirrored((sx) => {
    for (const [x, y] of [[0.56, 0.31], [0.63, 0.4]]) {
      tanks.push(capsuleBetween([sx * x, y, stationToZ(2.72)], [sx * x, y, stationToZ(3.13)], 0.052));
      straps.push(...[2.8, 3.05].map((s) => axialTorus(0.054, 0.006, sx * x, y, s, 24)), axialCylinder(0.018, 0.03, sx * x, y, 2.66, 12));
    }
    pipes.push(tubeThrough([[sx * 0.56, 0.31, stationToZ(2.65)], [sx * 0.6, 0.35, stationToZ(2.6)], [sx * 0.63, 0.4, stationToZ(2.65)]], 0.009, { segments: 16 }));
  });
  kit.part(
    'coolant',
    'bays',
    [kit.mesh(mergeSafe(tanks), MATERIALS.coolant), kit.detail(mergeSafe(straps), MATERIALS.steel), kit.detail(mergeSafe(pipes), MATERIALS.copper)],
    { explode: [0, 0.4, -0.3], delay: 0.32 },
  );
}

function buildCartridge(kit: ShipKit): void {
  const y = 0.44;
  const body = latheAlongStation([[0, 6.07], [0.09, 6.09], [0.125, 6.15], [0.13, 6.18], [0.13, 6.78], [0.115, 6.86], [0.06, 6.9], [0, 6.92]], 36).translate(0, y, SPEC.Z0);
  const bands = [6.2, 6.42, 6.64, 6.76].map((s) => axialCylinder(0.134, 0.022, 0, y, s, 36));
  const valve = [axialCylinder(0.03, 0.06, 0, y, 6.05, 16), axialTorus(0.045, 0.007, 0, y, 6.03, 20)];
  const gauge = [6.31, 6.53].map((s) => new THREE.BoxGeometry(0.03, 0.008, 0.09).translate(0, y + 0.131, stationToZ(s)));
  kit.part(
    'cartridge',
    'bays',
    [
      kit.mesh(body, MATERIALS.greyPaint),
      kit.detail(mergeSafe(bands), MATERIALS.dark),
      kit.detail(mergeSafe(valve), MATERIALS.gold),
      kit.detail(mergeSafe(gauge), MATERIALS.lampAmber, { cast: false }),
    ],
    { explode: [1.5, 0.25, 0], delay: 0.35 },
  );
}

function buildJets(kit: ShipKit): void {
  const s = 5.98;
  const { w } = hullSection(s);
  const across = (sx: number, from: number, to: number, r0: number, r1: number): THREE.BufferGeometry =>
    strutBetween([sx * (w + from), 0.42, stationToZ(s)], [sx * (w + to), 0.42, stationToZ(s)], r0, 24, r1);
  const housings = mirrored((sx) => mergeSafe([across(sx, -0.14, 0.01, 0.055, 0.055), across(sx, 0.005, 0.02, 0.066, 0.066)]));
  const bells = mirrored((sx) => across(sx, 0.015, 0.05, 0.024, 0.044));
  kit.part('jets', 'bays', [kit.mesh(mergeSafe(housings), MATERIALS.dark), kit.detail(mergeSafe(bells), MATERIALS.copper)], {
    explode: [0, 0, -0.6],
    delay: 0.35,
  });
}

/* ------------------------------------------------------------------ airframe */

/** Flat web with lightening holes, lying in the X/Y plane and centred on the origin. */
function piercedWeb(length: number, height: number, thickness: number, holes: number): THREE.BufferGeometry {
  const web = new THREE.Shape();
  web.moveTo(-length / 2, -height / 2);
  web.lineTo(length / 2, -height / 2);
  web.lineTo(length / 2, height / 2);
  web.lineTo(-length / 2, height / 2);
  const pitch = length / holes;
  const radius = Math.min(height * 0.3, pitch * 0.32);
  for (let i = 0; i < holes; i++) {
    const hole = new THREE.Path();
    hole.absarc((i + 0.5) * pitch - length / 2, 0, radius, 0, Math.PI * 2, true);
    web.holes.push(hole);
  }
  return new THREE.ExtrudeGeometry(web, { depth: thickness, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -thickness / 2);
}

function buildSpars(kit: ShipKit): void {
  const pod = sparPodAttachment();
  const spars = mirrored((sx) => {
    const dx = pod.x - 0.55;
    const dy = pod.y - SPEC.sparYRoot;
    const length = Math.hypot(dx, dy);
    const flange = (y: number) => new THREE.BoxGeometry(length, 0.012, SPEC.sparW).translate(0, y, 0);
    const webs = [-0.045, 0.045].map((z) => piercedWeb(length, SPEC.sparT, 0.012, 15).translate(0, 0, z));
    return mergeSafe([flange(SPEC.sparT / 2), flange(-SPEC.sparT / 2), ...webs])
      .rotateZ(Math.atan2(dy, sx * dx) - (sx < 0 ? Math.PI : 0))
      .translate((sx * (0.55 + pod.x)) / 2, (SPEC.sparYRoot + pod.y) / 2, stationToZ(pod.s));
  });
  kit.part('spars', 'bays', [kit.mesh(mergeSafe(spars), MATERIALS.steel)], { explode: [0, 0.35, 0], delay: 0.1 });
}

function buildRibs(kit: ShipKit): void {
  const steel: THREE.BufferGeometry[] = [];
  const lines: THREE.BufferGeometry[] = [];
  mirrored((sx) => {
    for (const x of [0.7, 0.95, 1.2, 1.45, 1.7, 1.95, 2.2, 2.45]) {
      const s0 = WING.le(x) + 0.09;
      const s1 = WING.te - 0.04;
      steel.push(
        piercedWeb(s1 - s0, WING.thickness(x) * 1.35, 0.01, 6)
          .rotateY(HALF_PI)
          .translate(sx * x, WING.y(x), stationToZ((s0 + s1) / 2)),
      );
    }
    const along = (fraction: number, lift: number): readonly [Vec3, Vec3] => {
      const [a, b] = [0.6, 2.52].map((x): Vec3 => [sx * x, WING.y(x) + lift, stationToZ(WING.le(x) + (WING.te - WING.le(x)) * fraction)]);
      return [a, b];
    };
    steel.push(strutBetween(...along(0.35, 0.03), 0.012, 8), strutBetween(...along(0.65, 0.025), 0.012, 8));
    lines.push(strutBetween(...along(0.5, 0.045), 0.011, 8), strutBetween(...along(0.55, 0.045), 0.008, 8));
  });
  kit.part('ribs', 'bays', [kit.detail(mergeSafe(steel), MATERIALS.steel), kit.detail(mergeSafe(lines), MATERIALS.copper)], {
    explode: [0, 0.2, 0],
    delay: 0.1,
  });
}

function buildFrames(kit: ShipKit): void {
  const ringStations = [1.25, 1.65, 2.05, 5.95, 6.3, 6.7, 7.05, 7.35];
  const rings = ringStations.flatMap((s) => [
    tubeThrough(hullRing(s, 0.95, 48), 0.012, { segments: 72, closed: true }),
    tubeThrough(hullRing(s, 0.86, 48), 0.007, { segments: 72, closed: true }),
  ]);
  const struts = ringStations.flatMap((s) => {
    const outer = hullRing(s, 0.95, 20);
    const inner = hullRing(s, 0.86, 20);
    return outer.map((p, i) => strutBetween(p, inner[(i + 1) % inner.length], 0.004, 5));
  });

  const stringer = (angle: number, from: number, to: number): THREE.BufferGeometry =>
    tubeThrough(
      Array.from({ length: 24 }, (_, i): Vec3 => {
        const s = from + ((to - from) * i) / 23;
        const [x, y] = hullPoint(s, angle);
        const { c } = hullSection(s);
        return [x * 0.95, c + (y - c) * 0.95, stationToZ(s)];
      }),
      0.009,
      { segments: 60 },
    );
  const flank = [0.12, -0.12].flatMap((a) => [stringer(a, 1.1, 7.45), stringer(Math.PI - a, 1.1, 7.45)]);
  const tail = [0.9, Math.PI - 0.9, -0.9, Math.PI + 0.9].map((a) => stringer(a, 5.95, 7.45));
  const spine = strutBetween([0, hullSection(7.6).c, stationToZ(7.4)], [0, hullSection(10.6).c, stationToZ(10.8)], 0.028, 12);

  const harness = (x: number, y: number): THREE.BufferGeometry =>
    tubeThrough(
      Array.from({ length: 12 }, (_, i): Vec3 => [x + 0.012 * Math.sin(i * 1.9), y + 0.01 * Math.cos(i * 2.3), stationToZ(5.8 + i * 0.15)]),
      0.011,
      { segments: 50 },
    );
  kit.part(
    'frames',
    'bays',
    [
      kit.detail(mergeSafe([...rings, ...struts, ...flank, ...tail, spine]), MATERIALS.steel),
      kit.detail(mergeSafe([harness(0.17, 0.33), harness(-0.17, 0.33)]), MATERIALS.cableRed),
      kit.detail(harness(-0.14, 0.29), MATERIALS.cableYellow),
    ],
  );
}

export function buildBays(kit: ShipKit): void {
  buildSensors(kit);
  buildPowerCore(kit);
  buildCoolant(kit);
  buildCartridge(kit);
  buildJets(kit);
  buildSpars(kit);
  buildRibs(kit);
  buildFrames(kit);
}
