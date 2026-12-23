import * as THREE from 'three';
import { boxBounds, mergeSafe, radialArray, strutBetween, tubeThrough, type Vec3 } from '../geometry';
import { MATERIALS } from '../materials';
import { HALF_PI } from '../math';
import { GEAR_ASSEMBLIES, SPEC, hullBottomY, stationToZ, type GearAssemblySpec } from '../spec';
import type { Animator, ShipKit } from './kit';

const STRUT_LENGTH = 0.55;
const DOOR_SWING = HALF_PI * 1.05;

interface BayBounds {
  x0: number;
  x1: number;
  floorY: number;
  sMid: number;
}

function bayBounds({ side, bay }: GearAssemblySpec): BayBounds {
  const [x0, x1] = side > 0 ? [bay.x0, bay.x1] : [-bay.x1, -bay.x0];
  const sMid = (bay.s0 + bay.s1) / 2;
  return { x0, x1, sMid, floorY: Math.max(hullBottomY(sMid, x0), hullBottomY(sMid, x1)) };
}

/** Everything fixed to the upper strut, modelled hanging from the pivot. */
function strutFittings(): { steel: THREE.BufferGeometry; hoses: THREE.BufferGeometry; collars: THREE.BufferGeometry } {
  const collars = [-0.03, -0.16, -0.42, -STRUT_LENGTH + 0.015].map((y) => new THREE.CylinderGeometry(0.054, 0.054, 0.028, 24).translate(0, y, 0));
  const axle = new THREE.CylinderGeometry(0.026, 0.026, 0.17, 16).rotateZ(HALF_PI);
  const lugs = radialArray(6, () => new THREE.CylinderGeometry(0.006, 0.006, 0.012, 6).rotateX(HALF_PI).translate(0, 0.03, 0)).map((g) => g.translate(0, 0, 0.05));
  const brace = strutBetween([0, -0.4, 0.05], [0, -0.05, 0.16], 0.013, 10);
  const actuator = strutBetween([0, -0.24, 0.1], [0, -0.03, 0.165], 0.021, 12);
  const hose = (x: number): THREE.BufferGeometry =>
    tubeThrough([[x, 0, 0.03], [x * 1.4, -0.16, 0.05], [x, -0.36, 0.046], [x * 1.2, -0.52, 0.04]], 0.007, { segments: 26 });
  return {
    steel: mergeSafe([axle, ...lugs, brace, actuator]),
    hoses: mergeSafe([hose(0.032), hose(-0.032)]),
    collars: mergeSafe(collars),
  };
}

function footPad(): { pad: THREE.BufferGeometry; tread: THREE.BufferGeometry } {
  const { padR, padT } = SPEC;
  const pad = mergeSafe([
    new THREE.CylinderGeometry(padR * 0.86, padR, padT * 0.7, 32).translate(0, padT * 0.15, 0),
    ...[0, 1, 2, 3].map((i) => new THREE.BoxGeometry(0.014, 0.03, padR * 0.8).translate(0, padT * 0.5 + 0.012, padR * 0.42).rotateY(i * HALF_PI + Math.PI / 4)),
  ]);
  const tread = new THREE.CylinderGeometry(padR * 1.02, padR * 1.02, padT * 0.3, 32).translate(0, -padT * 0.35, 0);
  return { pad, tread };
}

/** The scissor linkage that keeps the foot aligned, spanning strut to foot. */
function torqueLink(kit: ShipKit): { mesh: THREE.Mesh; update: (footY: number) => void } {
  const mesh = kit.detail(
    mergeSafe([
      strutBetween([0.018, 0, -0.045], [0.018, -0.5, -0.12], 0.008, 8),
      strutBetween([-0.018, 0, -0.045], [-0.018, -0.5, -0.12], 0.008, 8),
      strutBetween([0.018, -0.5, -0.12], [0.018, -1, -0.03], 0.008, 8),
      strutBetween([-0.018, -0.5, -0.12], [-0.018, -1, -0.03], 0.008, 8),
      new THREE.CylinderGeometry(0.012, 0.012, 0.055, 10).rotateZ(HALF_PI).translate(0, -0.5, -0.12),
    ]),
    MATERIALS.steel,
  );
  const top = -STRUT_LENGTH + 0.02;
  mesh.position.y = top;
  return {
    mesh,
    update: (footY) => {
      mesh.scale.y = Math.max(0.05, top - footY);
    },
  };
}

function wellFittings(spec: GearAssemblySpec, { x0, x1, floorY }: BayBounds): { frames: THREE.BufferGeometry; pipes: THREE.BufferGeometry } {
  const { s0, s1 } = spec.bay;
  const roof = 0.292;
  const frames = Array.from({ length: 6 }, (_, i) => {
    const s = s0 + ((i + 0.5) / 6) * (s1 - s0);
    return [
      boxBounds(x0, x1, roof - 0.018, roof, s - 0.008, s + 0.008, 0.002),
      boxBounds(x0, x0 + 0.012, floorY + 0.02, roof, s - 0.008, s + 0.008, 0.002),
      boxBounds(x1 - 0.012, x1, floorY + 0.02, roof, s - 0.008, s + 0.008, 0.002),
    ];
  }).flat();
  const pipe = (x: number): THREE.BufferGeometry =>
    strutBetween([x, roof - 0.024, stationToZ(s0 + 0.03)], [x, roof - 0.024, stationToZ(s1 - 0.03)], 0.007, 8);
  return { frames: mergeSafe(frames), pipes: mergeSafe([pipe(x0 + 0.045), pipe(x1 - 0.045), pipe(x1 - 0.065)]) };
}

function buildLeg(kit: ShipKit, spec: GearAssemblySpec, bounds: BayBounds): Animator {
  const { id, leg, side, bay } = spec;
  const fittings = strutFittings();
  const strut = kit.mesh(new THREE.CylinderGeometry(0.045, 0.04, STRUT_LENGTH, 24).translate(0, -STRUT_LENGTH / 2, 0), MATERIALS.plainPaint);
  const piston = kit.detail(new THREE.CylinderGeometry(SPEC.strutR * 0.8, SPEC.strutR * 0.8, 1, 20).translate(0, -0.5, 0), MATERIALS.chrome);
  piston.position.y = -0.5;

  const { pad, tread } = footPad();
  const foot = new THREE.Group().add(
    kit.mesh(pad, MATERIALS.steel),
    kit.detail(tread, MATERIALS.rubber),
    kit.detail(new THREE.SphereGeometry(0.042, 20, 12).translate(0, SPEC.padT / 2 + 0.02, 0), MATERIALS.dark),
  );
  const link = torqueLink(kit);
  const lamp = kit.detail(new THREE.SphereGeometry(0.018, 12, 8).scale(1, 1, 0.5).translate(0, -0.2, 0.06), MATERIALS.lampWhite, { cast: false });

  const assembly = new THREE.Group().add(
    strut,
    kit.detail(fittings.steel, MATERIALS.steel),
    kit.detail(fittings.hoses, MATERIALS.rubber),
    kit.detail(fittings.collars, MATERIALS.dark),
    piston,
    foot,
    link.mesh,
    lamp,
  );
  assembly.position.set(leg.x * side, leg.y, stationToZ(leg.s));

  const { frames, pipes } = wellFittings(spec, bounds);
  const well = kit.detail(boxBounds(bounds.x0, bounds.x1, bounds.floorY - 0.01, 0.3, bay.s0, bay.s1, 0), MATERIALS.bayWell, { cast: false });
  kit.part(`leg-${id}`, 'gear', [well, kit.detail(frames, MATERIALS.greyPaint), kit.detail(pipes, MATERIALS.copper), assembly], {
    explode: [0, -1.5, 0],
    delay: 0.18,
  });

  return ({ gear }) => {
    const reach = leg.y + SPEC.parkH + gear.oleoExt;
    assembly.rotation.x = leg.fold * gear.fold * HALF_PI;
    foot.position.y = SPEC.padT / 2 - reach;
    piston.scale.y = reach - SPEC.padT - 0.5;
    link.update(foot.position.y + SPEC.padT);
  };
}

function buildDoors(kit: ShipKit, { id, side, bay }: GearAssemblySpec, { x0, x1, floorY, sMid }: BayBounds): Animator {
  const width = (x1 - x0) / 2;
  const length = bay.s1 - bay.s0;
  const doors = ([[x0, 1], [x1, -1]] as const).map(([hingeX, sign]) => {
    const leaf = new THREE.BoxGeometry(width, 0.01, length).translate((sign * width) / 2, -0.005, 0);
    const ribs = [
      ...Array.from({ length: 5 }, (_, i) => new THREE.BoxGeometry(width * 0.86, 0.014, 0.012).translate((sign * width) / 2, 0.007, (i / 4 - 0.5) * length * 0.88)),
      new THREE.BoxGeometry(0.012, 0.014, length * 0.9).translate(sign * width * 0.5, 0.007, 0),
    ];
    const hinges = [-0.36, 0, 0.36].map((k) => new THREE.CylinderGeometry(0.009, 0.009, 0.06, 10).rotateX(HALF_PI).translate(0, 0.004, k * length));
    const group = new THREE.Group().add(
      kit.mesh(leaf, MATERIALS.plainPaint, { shell: true }),
      kit.detail(mergeSafe([...ribs, ...hinges]), MATERIALS.steel, { shell: true }),
    );
    group.position.set(hingeX, floorY, stationToZ(sMid));
    return { group, sign };
  });
  kit.part(`doors-${id}`, 'gear', doors.map((d) => d.group), {
    explode: [side * 0.2, -1.1, 0],
    delay: 0.18,
    peel: { pivot: [0, 0, 0], push: [0, -0.3, 0], delay: 0 },
  });

  return ({ gear }) => {
    for (const { group, sign } of doors) group.rotation.z = -sign * (1 - gear.doors) * DOOR_SWING;
  };
}

/** Side stays that brace the main legs, drawn only as part of the fixed structure. */
const sideStay = (side: 1 | -1): THREE.BufferGeometry => {
  const top: Vec3 = [side * 0.46, 0.24, stationToZ(3.2)];
  return strutBetween(top, [side * 0.46, 0.2, stationToZ(3.9)], 0.012, 8);
};

export function buildGear(kit: ShipKit): Animator[] {
  kit.part('stays', 'gear', [kit.detail(mergeSafe([sideStay(1), sideStay(-1)]), MATERIALS.steel)], { explode: [0, -1.5, 0], delay: 0.18 });
  return GEAR_ASSEMBLIES.flatMap((spec) => {
    const bounds = bayBounds(spec);
    return [buildLeg(kit, spec, bounds), buildDoors(kit, spec, bounds)];
  });
}
