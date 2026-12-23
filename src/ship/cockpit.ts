import * as THREE from 'three';
import { boxBounds, mergeSafe, mirrored, parametricSurface, strutBetween, tubeThrough, type Vec3 } from '../geometry';
import { MATERIALS } from '../materials';
import { SPEC, canopyLength, canopyProfile, computePilotPose, stationToZ } from '../spec';
import { createDisplayMaterial, displayQuad } from './displays';
import type { Animator, ShipKit } from './kit';
import { buildPilot } from './pilot';

const canopyStation = (u: number): number => SPEC.openFront + u * canopyLength();

const canopySurface = (u: number, v: number): [number, number, number] => {
  const profile = canopyProfile(u);
  const phi = v * Math.PI;
  return [
    SPEC.canopyHW * profile * Math.cos(phi),
    SPEC.sill + SPEC.canopyH * profile * Math.sin(phi),
    stationToZ(canopyStation(u)),
  ];
};

function canopyFrame(): { frame: THREE.BufferGeometry; bolts: THREE.BufferGeometry } {
  const sills = mirrored((sx) =>
    tubeThrough(
      Array.from({ length: 41 }, (_, i): Vec3 => {
        const u = i / 40;
        return [sx * (SPEC.canopyHW * canopyProfile(u) + 0.006), SPEC.sill + 0.008, stationToZ(canopyStation(u))];
      }),
      0.015,
      { segments: 70, sides: 8 },
    ),
  );
  const hoopPoint = (u: number, v: number, grow: number): Vec3 => {
    const [x, y, z] = canopySurface(u, v);
    return [x * grow, SPEC.sill + (y - SPEC.sill) * grow, z];
  };
  const hoops = [0.42, 0.97].map((u) =>
    tubeThrough(Array.from({ length: 25 }, (_, i) => hoopPoint(u, i / 24, 1.01)), 0.012, { segments: 36, sides: 8 }),
  );
  const spine = tubeThrough(Array.from({ length: 15 }, (_, i) => hoopPoint(0.42 + (i / 14) * 0.55, 0.5, 1.008)), 0.009, {
    segments: 30,
  });
  const bolts = [0.42, 0.97].flatMap((u) =>
    Array.from({ length: 11 }, (_, i) => new THREE.SphereGeometry(0.006, 6, 5).translate(...hoopPoint(u, 0.06 + i * 0.088, 1.055))),
  );
  return { frame: mergeSafe([...sills, ...hoops, spine]), bolts: mergeSafe(bolts) };
}

function buildCanopy(kit: ShipKit): Animator {
  const glass = kit.detail(parametricSurface(canopySurface, 60, 28), MATERIALS.glass, { cast: false, receive: false });
  glass.renderOrder = 5;
  const { frame, bolts } = canopyFrame();

  const posts = [0.18, 0.86].flatMap((u) =>
    mirrored((sx) => {
      const post = kit.detail(new THREE.CylinderGeometry(0.012, 0.012, 1, 12).translate(0, -0.5, 0), MATERIALS.chrome);
      post.position.set(sx * SPEC.canopyHW * canopyProfile(u), SPEC.sill, stationToZ(canopyStation(u)));
      return post;
    }),
  );
  const part = kit.part(
    'canopy',
    'cockpit',
    [glass, kit.detail(frame, MATERIALS.dark), kit.detail(bolts, MATERIALS.steel, { cast: false }), ...posts],
    { explode: [0, 1.7, 0.6], delay: 0.3 },
  );

  return ({ canopy }) => {
    part.group.position.z -= canopy.ds;
    part.group.position.y += canopy.dy;
    for (const post of posts) {
      post.scale.y = Math.max(0.001, canopy.dy);
      kit.setWanted(post, canopy.dy > 0.003);
    }
  };
}

function buildRails(kit: ShipKit): Animator {
  const rails = mirrored((sx) =>
    boxBounds(
      sx * 0.31 - 0.012,
      sx * 0.31 + 0.012,
      SPEC.sill - 0.004,
      SPEC.sill + 0.012,
      SPEC.openFront - SPEC.canopyTravel - 0.05,
      SPEC.openRear + 0.02,
      0.003,
    ),
  );
  const latches = [3.95, 4.95].flatMap((s) =>
    mirrored((side) => {
      const mesh = kit.detail(boxBounds(-0.025, 0.025, -0.011, 0.011, -0.025, 0.025).translate(0, 0, -SPEC.Z0), MATERIALS.gold);
      mesh.position.set(side * 0.34, SPEC.sill + 0.012, stationToZ(s));
      return { mesh, side };
    }),
  );
  kit.part('rails', 'cockpit', [kit.detail(mergeSafe(rails), MATERIALS.steel), ...latches.map((l) => l.mesh)], {
    explode: [0, 0.6, 0],
    delay: 0.22,
  });

  return ({ canopy }) => {
    for (const { mesh, side } of latches) mesh.position.x = side * (0.34 - 0.03 * canopy.latch);
  };
}

/* ------------------------------------------------------------------ tub */

const TUB_OUTER = SPEC.tubHW + 0.012;

const tubWall = (sx: 1 | -1): THREE.BufferGeometry =>
  boxBounds(sx * SPEC.tubHW, sx * TUB_OUTER, SPEC.tubFloor, SPEC.sill - 0.01, SPEC.tubFront, SPEC.openRear, 0.002);

/** Stiffeners and wiring on the outside of a tub wall, seen when the ship is opened up. */
function tubWallFittings(kit: ShipKit, sx: 1 | -1, shell: boolean): THREE.Mesh[] {
  const x = sx * (TUB_OUTER + 0.008);
  const ribs = [3.55, 3.85, 4.15, 4.45, 4.75, 5.05].map((s) =>
    boxBounds(x - 0.012, x + 0.012, SPEC.tubFloor, SPEC.sill - 0.03, s - 0.012, s + 0.012, 0.003),
  );
  const loom = (y: number, wave: number) =>
    tubeThrough(
      Array.from({ length: 9 }, (_, i): Vec3 => [x + sx * 0.022, y + wave * Math.sin(i * 1.4), stationToZ(3.45 + i * 0.2)]),
      0.009,
      { segments: 40 },
    );
  return [
    kit.detail(mergeSafe(ribs), MATERIALS.steel, { shell }),
    kit.detail(loom(0.5, 0.012), MATERIALS.cableRed, { shell }),
    kit.detail(loom(0.46, 0.016), MATERIALS.cableYellow, { shell }),
    kit.detail(loom(0.3, 0.02), MATERIALS.rubber, { shell }),
  ];
}

function coaming(): THREE.BufferGeometry {
  const y0 = SPEC.sill - 0.02;
  const y1 = SPEC.sill + 0.006;
  return mergeSafe([
    ...mirrored((sx) => boxBounds(sx * 0.24, sx * 0.325, y0, y1, SPEC.openFront - 0.04, SPEC.openRear + 0.04)),
    boxBounds(-0.325, 0.325, y0, y1, SPEC.openFront - 0.06, SPEC.openFront + 0.02),
    boxBounds(-0.325, 0.325, y0, y1, SPEC.openRear - 0.02, SPEC.openRear + 0.06),
  ]);
}

/** Where the main panel's face sits, tipped back towards the pilot's eyes. */
const PANEL = { y: 0.535, s: SPEC.openFront + 0.235, tilt: 0.32 } as const;
const onPanel = (geo: THREE.BufferGeometry, x: number, y: number, out = 0.004): THREE.BufferGeometry =>
  geo.translate(x, y, out).rotateX(-PANEL.tilt).rotateY(Math.PI).translate(0, PANEL.y, stationToZ(PANEL.s));

function instrumentPanel(kit: ShipKit): THREE.Mesh[] {
  const body = mergeSafe([
    boxBounds(-0.22, 0.22, 0.42, 0.62, SPEC.openFront - 0.05, SPEC.openFront + 0.19, 0.02),
    boxBounds(-0.235, 0.235, 0.615, 0.638, SPEC.openFront - 0.04, SPEC.openFront + 0.23, 0.01),
    onPanel(new THREE.BoxGeometry(0.44, 0.2, 0.02), 0, 0, -0.008),
  ]);
  const screens = mergeSafe([
    onPanel(displayQuad('radar', 0.12, 0.12), 0.14, 0.02),
    onPanel(displayQuad('attitude', 0.13, 0.13), 0, 0.02),
    onPanel(displayQuad('engines', 0.12, 0.12), -0.14, 0.02),
  ]);
  const bezels = mergeSafe(
    [-0.14, 0, 0.14].flatMap((x) => [
      onPanel(new THREE.BoxGeometry(0.136, 0.007, 0.012), x, 0.088),
      onPanel(new THREE.BoxGeometry(0.136, 0.007, 0.012), x, -0.048),
    ]),
  );
  const buttons = (row: number, columns: readonly number[]) =>
    mergeSafe(columns.map((c) => onPanel(new THREE.BoxGeometry(0.013, 0.01, 0.01), -0.19 + c * 0.024, -0.065 - row * 0.017)));

  const hud = new THREE.PlaneGeometry(0.17, 0.12, 1, 1).rotateX(0.5).translate(0, 0.71, stationToZ(SPEC.openFront + 0.12));
  const hudArms = mirrored((sx) =>
    strutBetween([sx * 0.088, 0.63, stationToZ(3.79)], [sx * 0.088, 0.762, stationToZ(3.82)], 0.004, 6),
  );
  return [
    kit.mesh(body, MATERIALS.dark),
    kit.detail(screens, createDisplayMaterial(), { cast: false, receive: false }),
    kit.detail(mergeSafe([bezels, ...hudArms]), MATERIALS.steel),
    kit.detail(buttons(0, [0, 1, 4, 5, 9, 12, 15]), MATERIALS.lampAmber, { cast: false }),
    kit.detail(buttons(0, [2, 6, 7, 10, 13]), MATERIALS.lampBlue, { cast: false }),
    kit.detail(buttons(1, [1, 3, 8, 11, 14]), MATERIALS.lampGreen, { cast: false }),
    kit.detail(buttons(1, [0, 5, 16]), MATERIALS.lampRed, { cast: false }),
    kit.detail(hud, MATERIALS.glass, { cast: false, receive: false }),
  ];
}

function sideConsoles(kit: ShipKit): THREE.Mesh[] {
  const top = 0.42;
  const bodies = mirrored((sx) => boxBounds(sx * 0.17, sx * 0.26, 0.3, top, 3.9, 4.75, 0.008));
  const switches: THREE.BufferGeometry[] = [];
  const lamps: THREE.BufferGeometry[] = [];
  const knobs: THREE.BufferGeometry[] = [];
  mirrored((sx) => {
    for (let row = 0; row < 11; row++) {
      const s = 3.96 + row * 0.07;
      for (const x of [0.19, 0.213, 0.236]) {
        const target = (row + Math.round(x * 1000)) % 4 === 0 ? lamps : switches;
        target.push(new THREE.BoxGeometry(0.011, 0.01, 0.02).translate(sx * x, top + 0.005, stationToZ(s)));
      }
      if (row % 3 === 1) {
        knobs.push(new THREE.CylinderGeometry(0.009, 0.011, 0.016, 12).translate(sx * 0.2245, top + 0.008, stationToZ(s + 0.035)));
      }
    }
  });
  return [
    kit.mesh(mergeSafe(bodies), MATERIALS.dark),
    kit.detail(mergeSafe([...switches, ...knobs]), MATERIALS.steel, { cast: false }),
    kit.detail(mergeSafe(lamps), MATERIALS.lampAmber, { cast: false }),
  ];
}

function seatAndControls(kit: ShipKit): THREE.Mesh[] {
  const pose = computePilotPose();
  const recline = (geo: THREE.BufferGeometry): THREE.BufferGeometry =>
    geo.rotateX(-pose.rc).translate(0, SPEC.hipY - 0.08, stationToZ(SPEC.hipS + 0.14));

  const shell = mergeSafe([
    boxBounds(-0.2, 0.2, SPEC.hipY - 0.14, SPEC.hipY - 0.1, SPEC.hipS - 0.42, SPEC.hipS + 0.08, 0.012),
    recline(new THREE.BoxGeometry(0.44, 0.8, 0.045).translate(0, 0.4, -0.02)),
    ...mirrored((sx) => recline(new THREE.BoxGeometry(0.035, 0.6, 0.12).translate(sx * 0.205, 0.32, 0.04))),
  ]);
  const cushions = mergeSafe([
    ...[0.1, 0.23, 0.36, 0.49].map((y) => recline(new THREE.CapsuleGeometry(0.03, 0.27, 4, 10).rotateZ(Math.PI / 2).scale(1, 1.9, 1).translate(0, y, 0.012))),
    recline(new THREE.CapsuleGeometry(0.04, 0.12, 4, 12).rotateZ(Math.PI / 2).scale(1, 1.6, 1).translate(0, 0.72, 0.02)),
    boxBounds(-0.17, 0.17, SPEC.hipY - 0.1, SPEC.hipY - 0.06, SPEC.hipS - 0.4, SPEC.hipS + 0.04, 0.015),
  ]);

  const [gripS, gripY] = pose.grip;
  const controls = mergeSafe([
    strutBetween([0.03, SPEC.tubFloor + 0.02, stationToZ(gripS + 0.03)], [0.03, gripY - 0.04, stationToZ(gripS)], 0.012),
    strutBetween([-0.215, 0.42, stationToZ(4.32)], [-0.215, 0.5, stationToZ(4.28)], 0.01),
    ...mirrored((sx) => strutBetween([sx * 0.13, 0.05, stationToZ(3.5)], [sx * 0.13, 0.2, stationToZ(3.56)], 0.01)),
  ]);
  const grips = mergeSafe([
    strutBetween([0.03, gripY - 0.05, stationToZ(gripS)], [0.03, gripY + 0.05, stationToZ(gripS - 0.015)], 0.019, 12, 0.022),
    new THREE.SphereGeometry(0.02, 12, 8).translate(-0.215, 0.505, stationToZ(4.28)),
    ...mirrored((sx) => boxBounds(sx * 0.13 - 0.045, sx * 0.13 + 0.045, 0.15, 0.24, 3.55, 3.57)),
  ]);
  return [
    kit.mesh(shell, MATERIALS.dark),
    kit.detail(cushions, MATERIALS.suitDark),
    kit.detail(controls, MATERIALS.steel),
    kit.detail(grips, MATERIALS.rubber),
  ];
}

function buildTub(kit: ShipKit): void {
  const floor = boxBounds(-TUB_OUTER, TUB_OUTER, SPEC.tubFloor, SPEC.tubFloor + 0.025, SPEC.tubFront, SPEC.openRear);
  const treads = Array.from({ length: 12 }, (_, i) =>
    boxBounds(-0.2, 0.2, SPEC.tubFloor + 0.025, SPEC.tubFloor + 0.032, 3.5 + i * 0.07, 3.52 + i * 0.07, 0.002),
  );
  const bulkheads = mergeSafe([
    boxBounds(-TUB_OUTER, TUB_OUTER, SPEC.tubFloor, SPEC.sill - 0.01, SPEC.tubFront - 0.02, SPEC.tubFront, 0.004),
    boxBounds(-TUB_OUTER, TUB_OUTER, SPEC.tubFloor, SPEC.sill - 0.01, SPEC.openRear - 0.02, SPEC.openRear, 0.004),
  ]);

  kit.part(
    'tub',
    'cockpit',
    [
      kit.mesh(mergeSafe([floor, ...treads]), MATERIALS.dark),
      kit.mesh(tubWall(-1), MATERIALS.greyPaint),
      kit.mesh(bulkheads, MATERIALS.greyPaint),
      kit.mesh(coaming(), MATERIALS.dark),
      ...tubWallFittings(kit, -1, false),
      ...instrumentPanel(kit),
      ...sideConsoles(kit),
      ...seatAndControls(kit),
    ],
    { explode: [0, 0.55, 0], delay: 0.25 },
  );
  kit.part(
    'tubWall',
    'cockpit',
    [kit.mesh(tubWall(1), MATERIALS.greyPaint, { shell: true }), ...tubWallFittings(kit, 1, true)],
    {
      explode: [0.4, 0.55, 0],
      delay: 0.25,
      peel: { pivot: [SPEC.tubHW, SPEC.tubFloor, stationToZ(4.3)], axis: [0, 0, 1], angle: -1.4, push: [0.3, 0, 0], delay: 0 },
    },
  );
}

export function buildCockpit(kit: ShipKit): Animator[] {
  buildTub(kit);
  buildPilot(kit);
  return [buildCanopy(kit), buildRails(kit)];
}
