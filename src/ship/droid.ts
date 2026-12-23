import * as THREE from 'three';
import { cylinderWall, mergeSafe, mirrored, radialArray } from '../geometry';
import { MATERIALS } from '../materials';
import { HALF_PI } from '../math';
import { SPEC, hullSection, stationToZ } from '../spec';
import type { Animator, ShipKit } from './kit';

const SOCKET_Z = stationToZ(SPEC.socketS);
const R: number = SPEC.droidR;
const CABLE_LENGTH = 8;

/* ------------------------------------------------------------------ socket */

function socketShell(side: 1 | -1): Record<'outer' | 'inner' | 'lip' | 'fittings', THREE.BufferGeometry> {
  const { socketR, socketWall, rim, socketFloor } = SPEC;
  const { c, hh } = hullSection(SPEC.socketS);
  const base = c + hh - 0.16;
  const start = side > 0 ? 0 : Math.PI;
  const outerR = socketR + socketWall;

  const wall = (radius: number, bottom: number, top: number): THREE.BufferGeometry =>
    cylinderWall({ radius, height: top - bottom }, 48, start, Math.PI).translate(0, (top + bottom) / 2, SOCKET_Z);

  const outer = wall(outerR, base, rim);
  const inner = wall(socketR, socketFloor, rim);
  const lip = new THREE.RingGeometry(socketR - 0.004, outerR + 0.012, 48, 1, start - HALF_PI, Math.PI)
    .rotateX(-HALF_PI)
    .translate(0, rim + 0.002, SOCKET_Z);

  const ribs = Array.from({ length: 9 }, (_, i) => {
    const phi = start + ((i + 0.5) / 9) * Math.PI;
    return new THREE.BoxGeometry(0.012, rim - base - 0.05, 0.012)
      .translate(0, 0, outerR + 0.004)
      .rotateY(phi)
      .translate(0, (rim + base) / 2, SOCKET_Z);
  });
  const band = wall(outerR + 0.012, rim - 0.031, rim - 0.001);
  return { outer, inner, lip, fittings: mergeSafe([...ribs, band]) };
}

function buildSocket(kit: ShipKit): void {
  const half = (side: 1 | -1, shell: boolean): THREE.Mesh[] => {
    const { outer, inner, lip, fittings } = socketShell(side);
    return [
      kit.mesh(outer, MATERIALS.plainPaint, { shell }),
      kit.detail(inner, MATERIALS.greyPaint, { shell }),
      kit.detail(lip, MATERIALS.greyPaint, { shell }),
      kit.detail(fittings, MATERIALS.dark, { shell }),
    ];
  };
  const floor = new THREE.CylinderGeometry(SPEC.socketR, SPEC.socketR, 0.03, 40).translate(0, SPEC.socketFloor - 0.015, SOCKET_Z);
  const seal = new THREE.TorusGeometry(SPEC.socketR - 0.012, 0.014, 10, 56).rotateX(HALF_PI).translate(0, SPEC.rim - 0.03, SOCKET_Z);
  const guideLamps = Array.from({ length: 12 }, (_, i) =>
    new THREE.SphereGeometry(0.008, 8, 6).translate(SPEC.socketR - 0.022, SPEC.rim - 0.062, 0).rotateY((i / 12) * Math.PI * 2).translate(0, 0, SOCKET_Z),
  );

  kit.part(
    'socket',
    'droid',
    [
      ...half(-1, false),
      kit.mesh(floor, MATERIALS.dark),
      kit.detail(seal, MATERIALS.gold),
      kit.detail(mergeSafe(guideLamps), MATERIALS.lampAmber, { cast: false }),
    ],
    { explode: [0, 1.25, 0], delay: 0.3 },
  );
  kit.part('socketHalf', 'droid', half(1, true), {
    explode: [0.2, 1.25, 0],
    delay: 0.3,
    peel: { pivot: [0, SPEC.rim, SOCKET_Z], push: [0.55, 0.15, 0], delay: 0 },
  });
}

/* ------------------------------------------------------------------ astromech */

/** Curved plate standing just proud of the barrel; heights are fractions of the body. */
const barrelPlate = (y0: number, y1: number, facing: number, halfWidth: number, proud = 0.004): THREE.BufferGeometry =>
  new THREE.CylinderGeometry(R + proud, R + proud, y1 - y0, 10, 1, false, facing - halfWidth, halfWidth * 2).translate(0, (y0 + y1) / 2, 0);

/** Curved plate on the dome, between two angles down from the top. */
const domePlate = (top: number, bottom: number, facing: number, halfWidth: number): THREE.BufferGeometry =>
  new THREE.SphereGeometry(R + 0.003, 10, 6, facing - halfWidth + HALF_PI, halfWidth * 2, top, bottom - top);

/** Seat a shape on the dome, modelled facing +Z. */
const onDome = (geo: THREE.BufferGeometry, facing: number, elevation: number, out = R): THREE.BufferGeometry =>
  geo.translate(0, 0, out).rotateX(-elevation).rotateY(facing);

function buildBarrel(kit: ShipKit): THREE.Mesh[] {
  // Everything on the barrel is built one unit tall and stretched to the body's current height.
  const barrel = cylinderWall({ radius: R, height: SPEC.droidBodyH, open: false }, 56)
    .scale(1, 1 / SPEC.droidBodyH, 1)
    .translate(0, 0.5, 0);

  const blue: THREE.BufferGeometry[] = [];
  const steel: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  for (const facing of [0, Math.PI]) {
    blue.push(barrelPlate(0.8, 0.9, facing, 0.42), barrelPlate(0.2, 0.26, facing, 0.34));
    steel.push(barrelPlate(0.66, 0.77, facing, 0.2, 0.006), barrelPlate(0.52, 0.63, facing, 0.2, 0.006));
    for (let i = 0; i < 5; i++) dark.push(barrelPlate(0.675 + i * 0.018, 0.684 + i * 0.018, facing, 0.17, 0.009));
    for (let i = 0; i < 5; i++) dark.push(barrelPlate(0.535 + i * 0.018, 0.544 + i * 0.018, facing, 0.17, 0.009));
    for (const offset of [-0.62, 0.62]) {
      blue.push(barrelPlate(0.3, 0.76, facing + offset, 0.05));
      steel.push(barrelPlate(0.34, 0.48, facing + offset * 0.55, 0.08, 0.005));
    }
    dark.push(barrelPlate(0.1, 0.16, facing, 0.3, 0.005));
  }
  mirrored((sx) => {
    steel.push(new THREE.CylinderGeometry(0.075, 0.085, 0.045, 24).rotateZ(HALF_PI).translate(sx * (R + 0.015), 0.76, 0));
    blue.push(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 20).rotateZ(HALF_PI).translate(sx * (R + 0.042), 0.76, 0));
  });
  dark.push(new THREE.CylinderGeometry(R * 1.004, R * 0.82, 0.06, 40).translate(0, 0.028, 0));

  return [
    kit.mesh(barrel, MATERIALS.droidPaint),
    kit.detail(mergeSafe(blue), MATERIALS.droidBlue),
    kit.detail(mergeSafe(steel), MATERIALS.steel),
    kit.detail(mergeSafe(dark), MATERIALS.dark),
  ];
}

function buildDome(kit: ShipKit): THREE.Mesh[] {
  const dome = new THREE.SphereGeometry(R, 56, 24, 0, Math.PI * 2, 0, HALF_PI);
  const blue = [
    domePlate(0.02, 0.2, 0, Math.PI),
    ...Array.from({ length: 8 }, (_, i) => domePlate(0.3, 0.72, (i / 8) * Math.PI * 2 + 0.39, 0.27)),
    ...Array.from({ length: 10 }, (_, i) => domePlate(1.2, 1.4, (i / 10) * Math.PI * 2 + 0.31, 0.2)),
  ];
  const rings = [
    new THREE.TorusGeometry(R * 0.985, 0.008, 8, 56).rotateX(HALF_PI).translate(0, 0.012, 0),
    new THREE.TorusGeometry(R * Math.sin(0.83), 0.004, 6, 48).rotateX(HALF_PI).translate(0, R * Math.cos(0.83), 0),
  ];
  const eyeHousing = [
    onDome(new THREE.BoxGeometry(0.125, 0.115, 0.05), 0, 0.62, R - 0.002),
    onDome(new THREE.CylinderGeometry(0.047, 0.05, 0.03, 24).rotateX(HALF_PI), 0, 0.62, R + 0.032),
  ];
  const eyeLens = onDome(new THREE.SphereGeometry(0.036, 20, 12).scale(1, 1, 0.55), 0, 0.62, R + 0.042);
  const projectors = [[0.62, 0.34], [Math.PI, 0.3], [0.5, 1.2]].map(([facing, elevation]) =>
    onDome(new THREE.CylinderGeometry(0.016, 0.03, 0.04, 16).rotateX(HALF_PI), facing, elevation, R + 0.012),
  );
  const statusRed = [onDome(new THREE.SphereGeometry(0.012, 10, 8), -0.34, 0.34, R + 0.003), onDome(new THREE.BoxGeometry(0.075, 0.02, 0.01), Math.PI - 0.5, 0.3)];
  const statusBlue = [onDome(new THREE.BoxGeometry(0.075, 0.02, 0.01), Math.PI + 0.5, 0.3), onDome(new THREE.BoxGeometry(0.06, 0.014, 0.01), -0.42, 0.62)];

  return [
    kit.mesh(dome, MATERIALS.chrome),
    kit.detail(mergeSafe(blue), MATERIALS.droidBlue),
    kit.detail(mergeSafe(rings), MATERIALS.dark),
    kit.detail(mergeSafe([...eyeHousing, ...projectors]), MATERIALS.dark),
    kit.detail(eyeLens, MATERIALS.visor),
    kit.detail(mergeSafe(statusRed), MATERIALS.lampRed, { cast: false }),
    kit.detail(mergeSafe(statusBlue), MATERIALS.lampBlue, { cast: false }),
  ];
}

function buildAstromech(kit: ShipKit): Animator {
  const body = new THREE.Group().add(...buildBarrel(kit));
  const neck = kit.detail(new THREE.CylinderGeometry(R + 0.005, R + 0.005, 0.03, 48), MATERIALS.dark);
  const head = new THREE.Group().add(...buildDome(kit));
  const cable = kit.detail(new THREE.CylinderGeometry(0.008, 0.008, CABLE_LENGTH, 8).translate(0, CABLE_LENGTH / 2, 0), MATERIALS.rubber);
  const hook = kit.detail(
    mergeSafe([
      new THREE.TorusGeometry(0.03, 0.008, 8, 20).translate(0, 0.03, 0),
      ...radialArray(3, () => new THREE.CylinderGeometry(0.004, 0.004, 0.11, 6).rotateZ(0.9).translate(0.045, 0, 0)).map((g) => g.rotateX(HALF_PI)),
    ]),
    MATERIALS.steel,
  );
  for (const object of [body, neck, head, cable, hook]) object.position.z = SOCKET_Z;
  kit.part('droid', 'droid', [body, neck, head, cable, hook], { explode: [0, 2.5, 0], delay: 0.35 });

  return ({ droid }) => {
    const height = SPEC.droidBodyH - droid.comp;
    const top = droid.bottom + height;
    body.scale.y = height;
    body.position.y = droid.bottom;
    neck.position.y = top - 0.012;
    head.position.y = top;
    cable.position.y = hook.position.y = top + R - 0.01;
    kit.setWanted(cable, droid.lift > 0.002);
    kit.setWanted(hook, droid.lift > 0.002);
  };
}

export function buildDroid(kit: ShipKit): Animator[] {
  buildSocket(kit);
  return [buildAstromech(kit)];
}
