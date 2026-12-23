import * as THREE from 'three';
import { capsuleBetween, mergeSafe, mirrored, strutBetween, tubeThrough, type Vec3 } from '../geometry';
import { MATERIALS } from '../materials';
import { SPEC, computePilotPose, stationToZ, type PilotPose } from '../spec';
import type { ShipKit } from './kit';

type StationPoint = readonly [number, number];

const at = (x: number, [s, y]: StationPoint): Vec3 => [x, y, stationToZ(s)];
const toTuple = (v: THREE.Vector3): Vec3 => [v.x, v.y, v.z];

/** Two-bone reach from shoulder to hand, with the elbow dropping outward. */
function solveArm(pose: PilotPose, sx: 1 | -1): { shoulder: Vec3; elbow: Vec3; wrist: Vec3 } {
  const { upperArm, forearm } = pose;
  const shoulder = new THREE.Vector3(...at(sx * 0.19, pose.shoulder));
  const hand = sx > 0 ? new THREE.Vector3(...at(0.03, pose.grip)) : new THREE.Vector3(-0.215, 0.47, stationToZ(4.3));
  const reach = Math.min(upperArm + forearm - 0.001, shoulder.distanceTo(hand));
  const direction = hand.clone().sub(shoulder).normalize();
  const along = (upperArm ** 2 - forearm ** 2 + reach ** 2) / (2 * reach);
  const out = Math.sqrt(Math.max(0, upperArm ** 2 - along ** 2));
  const pole = new THREE.Vector3(sx * 0.6, -1, 0.2).normalize();
  const bend = pole.addScaledVector(direction, -pole.dot(direction)).normalize();
  return {
    shoulder: toTuple(shoulder),
    elbow: toTuple(shoulder.clone().addScaledVector(direction, along).addScaledVector(bend, out)),
    wrist: toTuple(shoulder.clone().addScaledVector(direction, reach)),
  };
}

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function buildHelmet(pose: PilotPose): Record<'shell' | 'visor' | 'trim' | 'fittings', THREE.BufferGeometry> {
  const r = SPEC.helmetR;
  /** Helmets are modelled facing +Z at the origin, then tipped back with the seat. */
  const seat = (geo: THREE.BufferGeometry): THREE.BufferGeometry =>
    geo.rotateX(-pose.rc * 0.35).translate(...at(0, pose.helmetC));
  const quarter = Math.PI / 2;

  const shell = new THREE.SphereGeometry(r, 36, 24).scale(0.94, 1.02, 1.06);
  const brow = new THREE.TorusGeometry(r * 0.985, 0.011, 8, 32, Math.PI).rotateX(-quarter * 0.72).translate(0, 0.012, 0.012);
  const visor = new THREE.SphereGeometry(r * 1.03, 32, 14, quarter - 1.05, 2.1, 1.12, 0.85).scale(0.95, 1.02, 1.07);
  const crest = new THREE.TorusGeometry(r * 1.03, 0.012, 6, 28, Math.PI * 0.9).rotateY(quarter).scale(1.4, 1, 1.03).rotateX(0.35);
  const ears = mirrored((sx) =>
    new THREE.CylinderGeometry(0.043, 0.05, 0.03, 20).rotateZ(quarter).translate(sx * r * 0.95, -0.02, 0),
  );
  const mask = new THREE.CapsuleGeometry(0.036, 0.03, 4, 12).rotateX(quarter).translate(0, -0.075, r * 0.86);
  return {
    shell: seat(shell),
    visor: seat(visor),
    trim: seat(mergeSafe([crest, brow])),
    fittings: seat(mergeSafe([...ears, mask])),
  };
}

export function buildPilot(kit: ShipKit): void {
  const pose = computePilotPose();
  const suit: THREE.BufferGeometry[] = [
    capsuleBetween(at(0, pose.hip), at(0, pose.neck), 0.14).scale(1.12, 1, 1),
    capsuleBetween(at(-0.13, pose.shoulder), at(0.13, pose.shoulder), 0.075),
  ];
  const leather: THREE.BufferGeometry[] = [];

  mirrored((sx) => {
    const hip = at(sx * 0.1, pose.hip);
    const knee = at(sx * 0.13, pose.knee);
    const ankle = at(sx * 0.13, pose.ankle);
    const toe = at(sx * 0.13, pose.toe);
    suit.push(capsuleBetween(hip, knee, 0.075), capsuleBetween(knee, mix(knee, ankle, 0.5), 0.057));
    leather.push(
      capsuleBetween(mix(knee, ankle, 0.45), ankle, 0.06),
      capsuleBetween(ankle, toe, 0.046),
      new THREE.SphereGeometry(0.066, 14, 10).scale(1, 0.8, 1).translate(knee[0], knee[1] + 0.02, knee[2] + 0.02),
    );

    const { shoulder, elbow, wrist } = solveArm(pose, sx);
    suit.push(capsuleBetween(shoulder, elbow, 0.052), capsuleBetween(elbow, wrist, 0.042));
    leather.push(
      capsuleBetween(mix(elbow, wrist, 0.62), wrist, 0.046),
      new THREE.SphereGeometry(0.044, 12, 8).scale(0.9, 1, 1.15).translate(...wrist),
    );
  });

  const chest = (x: number, k: number, lift: number): Vec3 => {
    const s = pose.hip[0] + (pose.neck[0] - pose.hip[0]) * k;
    const y = pose.hip[1] + (pose.neck[1] - pose.hip[1]) * k;
    return [x, y + lift * Math.sin(pose.rc), stationToZ(s) + lift * Math.cos(pose.rc)];
  };
  const straps = mirrored((sx) =>
    tubeThrough([chest(sx * 0.09, 1.08, 0.06), chest(sx * 0.085, 0.8, 0.15), chest(sx * 0.05, 0.45, 0.158), chest(sx * 0.1, 0.05, 0.13)], 0.011, {
      segments: 20,
    }),
  );
  const buckle = new THREE.CylinderGeometry(0.03, 0.03, 0.02, 16).rotateX(Math.PI / 2 - pose.rc).translate(...chest(0, 0.42, 0.166));
  const chestPack = new THREE.BoxGeometry(0.13, 0.075, 0.035).rotateX(-pose.rc).translate(...chest(0, 0.68, 0.158));
  const hose = tubeThrough(
    [chest(0.02, 0.7, 0.18), chest(0.1, 0.9, 0.2), chest(0.05, 1.2, 0.17), chest(0, 1.32, 0.13)],
    0.013,
    { segments: 24, sides: 8 },
  );
  const helmet = buildHelmet(pose);

  kit.part(
    'pilot',
    'cockpit',
    [
      kit.mesh(mergeSafe(suit), MATERIALS.suit),
      kit.detail(mergeSafe([...leather, ...straps]), MATERIALS.suitDark),
      kit.detail(mergeSafe([buckle, chestPack]), MATERIALS.steel),
      kit.detail(mergeSafe([hose, helmet.fittings]), MATERIALS.rubber),
      kit.mesh(helmet.shell, MATERIALS.helmet),
      kit.detail(helmet.visor, MATERIALS.visor),
      kit.detail(helmet.trim, MATERIALS.gold),
      kit.detail(strutBetween(chest(-0.045, 0.69, 0.178), chest(-0.03, 0.69, 0.178), 0.006, 8), MATERIALS.lampGreen, { cast: false }),
    ],
    { explode: [0, 1.05, 0], delay: 0.28 },
  );
}
