import * as THREE from 'three';
import { axialCylinder, axialTorus, boxBounds, latheAlongStation, mergeSafe, mirrored, strutBetween, tubeThrough } from '../geometry';
import { MATERIALS } from '../materials';
import { HALF_PI } from '../math';
import { SPEC, hullTopY, stationToZ, wingTopY } from '../spec';
import type { ShipKit } from './kit';

/* ------------------------------------------------------------------ torpedoes */

function buildTorpedoLauncher(kit: ShipKit, sx: 1 | -1): void {
  const { torpedoR: r, torpedoS0: s0, torpedoS1: s1 } = SPEC;
  const x = sx * SPEC.podX;
  const y = SPEC.podY - SPEC.podR - r - 0.012;
  const placed = (geo: THREE.BufferGeometry): THREE.BufferGeometry => geo.translate(x, y, SPEC.Z0);

  const tube = (start: number): THREE.BufferGeometry =>
    placed(
      latheAlongStation(
        [
          [r * 0.72, s0 - 0.03],
          [r * 0.95, s0],
          [r, s0 + 0.06],
          [r, s1 - 0.12],
          [r * 0.86, s1 - 0.04],
          [r * 0.6, s1],
        ],
        32,
        start,
        Math.PI,
      ),
    );
  const bands = [s0 + 0.08, 1.35, 1.95, 2.55, s1 - 0.15].map((s) => axialCylinder(r + 0.011, 0.04, x, y, s, 32));
  const pylons = [1.35, 1.95, 2.55].map((s) => boxBounds(x - 0.022, x + 0.022, y + r * 0.6, SPEC.podY - SPEC.podR + 0.02, s - 0.09, s + 0.09, 0.008));
  const conduit = tubeThrough(
    [
      [x + 0.075, y + 0.075, stationToZ(1.1)],
      [x + 0.085, y + 0.07, stationToZ(1.8)],
      [x + 0.075, y + 0.08, stationToZ(2.75)],
    ],
    0.008,
    { segments: 24 },
  );

  const warhead = placed(latheAlongStation([[0, s0 - 0.01], [0.03, s0 + 0.02], [0.052, s0 + 0.1], [0.06, s0 + 0.22]], 24));
  const body = placed(latheAlongStation([[0.06, s0 + 0.22], [0.06, s1 - 0.24], [0.042, s1 - 0.16]], 24));
  const rings = [s0 + 0.24, 1.7, 2.3].map((s) => axialTorus(0.061, 0.004, x, y, s, 24));

  kit.part(
    `torpedo-${sx}`,
    'weapons',
    [
      kit.mesh(tube(-HALF_PI), MATERIALS.greyPaint),
      kit.detail(warhead, MATERIALS.cableRed),
      kit.detail(body, MATERIALS.chrome),
      kit.detail(mergeSafe(rings), MATERIALS.gold),
      kit.detail(mergeSafe([...bands, ...pylons]), MATERIALS.dark),
      kit.detail(conduit, MATERIALS.copper),
    ],
    { explode: [sx * 1.7, -0.9, 0], delay: 0.15 },
  );
  kit.part(`torpedoSkin-${sx}`, 'weapons', [kit.mesh(tube(HALF_PI), MATERIALS.greyPaint, { shell: true })], {
    explode: [sx * 1.7, -0.75, 0],
    delay: 0.15,
    peel: { pivot: [x, y, stationToZ(2)], push: [sx * 0.25, 0, 0], delay: 0 },
  });
}

/* ------------------------------------------------------------------ blaster cannons */

function buildCannon(kit: ShipKit, sx: 1 | -1): void {
  const { cannonMuzzleS: muzzle, cannonBreechS: breech, cannonR: r } = SPEC;
  const x = sx * SPEC.cannonX;
  const surfaceY = (s: number): number => Math.max(hullTopY(s, x), wingTopY(s, Math.abs(x)));
  const y = surfaceY(breech) + 0.075;
  const length = breech - muzzle;

  const barrel = latheAlongStation(
    [
      [0.011, 0.006],
      [0.02, 0],
      [0.024, 0.02],
      [0.024, 0.1],
      [0.017, 0.115],
      [0.017, length * 0.42],
      [r * 0.8, length * 0.44],
      [r * 0.8, length * 0.55],
      [r, length * 0.58],
      [r, length * 0.97],
      [r * 0.7, length],
    ],
    28,
  ).translate(x, y, stationToZ(muzzle));

  const coolingFins = Array.from({ length: 11 }, (_, i) => axialCylinder(r + 0.009, 0.009, x, y, muzzle + length * 0.6 + i * 0.026, 24));
  const brakeSlots = [0.035, 0.06, 0.085].flatMap((d) => [
    new THREE.BoxGeometry(0.054, 0.012, 0.01).translate(x, y, stationToZ(muzzle + d)),
    new THREE.BoxGeometry(0.012, 0.054, 0.01).translate(x, y, stationToZ(muzzle + d)),
  ]);
  const recoilRods = [-1, 1].map((side) =>
    strutBetween([x + side * 0.032, y - 0.012, stationToZ(muzzle + length * 0.3)], [x + side * 0.032, y - 0.012, stationToZ(breech - 0.05)], 0.006, 8),
  );
  const mounts = [0.95, breech - 0.12].flatMap((s) => [
    boxBounds(x - 0.022, x + 0.022, surfaceY(s) - 0.03, y, s - 0.06, s + 0.06, 0.008),
    axialCylinder(r + 0.014, 0.045, x, y, s, 24),
  ]);
  const feedCable = tubeThrough(
    [
      [x, y + 0.02, stationToZ(breech - 0.01)],
      [x, y + 0.03, stationToZ(breech + 0.08)],
      [x * 0.96, y - 0.02, stationToZ(breech + 0.17)],
      [x * 0.94, surfaceY(breech + 0.2) - 0.02, stationToZ(breech + 0.21)],
    ],
    0.011,
    { segments: 24, sides: 8 },
  );

  kit.part(
    `cannon-${sx}`,
    'weapons',
    [
      kit.mesh(barrel, MATERIALS.steel),
      kit.detail(mergeSafe([...coolingFins, ...recoilRods]), MATERIALS.chrome),
      kit.detail(mergeSafe([...mounts, ...brakeSlots]), MATERIALS.dark),
      kit.detail(feedCable, MATERIALS.rubber),
      kit.detail(new THREE.SphereGeometry(0.011, 10, 8).translate(x, y, stationToZ(muzzle + 0.004)), MATERIALS.lampGreen, { cast: false }),
    ],
    { explode: [sx * 0.3, 0.35, 1.7], delay: 0.2 },
  );
}

function buildBreech(kit: ShipKit, sx: 1 | -1): void {
  const x = sx * SPEC.cannonX;
  const housing = [
    boxBounds(x - 0.075, x + 0.075, 0.43, 0.57, 1.59, 1.72, 0.012),
    boxBounds(x - 0.075, x + 0.075, 0.43, 0.57, 2.3, 2.45, 0.012),
    boxBounds(x - 0.08, x + 0.08, 0.415, 0.435, 1.59, 2.45),
  ];
  const coils = Array.from({ length: 13 }, (_, i) => axialTorus(0.052, 0.011, x, 0.5, 1.76 + i * 0.042, 24));
  const chamber = axialCylinder(0.03, 0.62, x, 0.5, 2.01, 16);
  const glow = [1.74, 2.285].map((s) => axialTorus(0.045, 0.007, x, 0.5, s, 24));
  const feedLine = tubeThrough(
    [
      [x, 0.5, stationToZ(2.45)],
      [x * 0.85, 0.47, stationToZ(2.55)],
      [x * 0.4, 0.38, stationToZ(2.7)],
    ],
    0.018,
    { segments: 20, sides: 8 },
  );

  kit.part(
    `breech-${sx}`,
    'weapons',
    [
      kit.mesh(mergeSafe(housing), MATERIALS.dark),
      kit.detail(mergeSafe(coils), MATERIALS.copper),
      kit.detail(chamber, MATERIALS.chrome),
      kit.detail(mergeSafe(glow), MATERIALS.lampGreen, { cast: false }),
      kit.detail(feedLine, MATERIALS.cableYellow),
    ],
    { explode: [sx * 0.3, 0.6, 0.7], delay: 0.22 },
  );
}

export function buildWeapons(kit: ShipKit): void {
  mirrored((sx) => {
    buildTorpedoLauncher(kit, sx);
    buildCannon(kit, sx);
    buildBreech(kit, sx);
  });
}
