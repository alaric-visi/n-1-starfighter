import * as THREE from 'three';
import {
  axialTorus,
  bladeRow,
  boltRing,
  boxBounds,
  latheAlongStation,
  mergeSafe,
  mirrored,
  radialArray,
  rotorStage,
  strutBetween,
  tubeThrough,
  type Vec3,
} from '../geometry';
import { MATERIALS } from '../materials';
import { HALF_PI } from '../math';
import { SPEC, finialRadius, stationToZ } from '../spec';
import { createExhaust } from './exhaust';
import type { Animator, ShipKit } from './kit';

const POD_R = SPEC.podR;
const UPPER = [HALF_PI, Math.PI] as const;
const LOWER = [-HALF_PI, Math.PI] as const;

/** Move a shape modelled around the ship's long axis onto the engine pod on one side. */
const ontoPod = (sx: 1 | -1) => (geo: THREE.BufferGeometry): THREE.BufferGeometry =>
  geo.translate(sx * SPEC.podX, SPEC.podY, SPEC.Z0);

/** Ring around the pod axis, before it is moved onto a pod. */
const podRing = (radius: number, tube: number, s: number, segments = 48): THREE.BufferGeometry =>
  axialTorus(radius, tube, 0, 0, s, segments).translate(0, 0, -SPEC.Z0);

/** Point on a pod in cylindrical terms: angle around it, radius, station. */
const polar = (phi: number, r: number, s: number): Vec3 => [Math.cos(phi) * r, Math.sin(phi) * r, -s];

const casing = ([start, length]: readonly [number, number]): THREE.BufferGeometry =>
  latheAlongStation(
    [
      [0.3, SPEC.capLen - 0.16],
      [POD_R - 0.012, SPEC.capLen - 0.1],
      [POD_R, SPEC.capLen - 0.02],
      ...Array.from({ length: 11 }, (_, i): [number, number] => [POD_R + 0.012 * Math.sin((i / 10) * Math.PI), 0.9 + i * 0.22]),
      [POD_R - 0.01, 3.2],
    ],
    56,
    start,
    length,
  );

const intakeLip = (): THREE.BufferGeometry =>
  latheAlongStation(
    [
      [0.3, SPEC.capLen - 0.16],
      [0.315, SPEC.capLen - 0.2],
      [0.335, SPEC.capLen - 0.21],
      [0.35, SPEC.capLen - 0.195],
      [POD_R - 0.004, SPEC.capLen - 0.15],
      [POD_R + 0.003, SPEC.capLen - 0.07],
    ],
    56,
  );

/** Fixed structure inside the casing: rings, bolts, stators and the beams that carry them. */
function engineFrame(): THREE.BufferGeometry {
  const rings = [1, 1.68, 2.35, 3].flatMap((s) => [podRing(POD_R - 0.03, 0.014, s), boltRing(20, POD_R - 0.045, 0.007, s + 0.012)]);
  const beams = [0.25, 0.75, 1.25, 1.75].map((k) => strutBetween(polar(k * Math.PI, 0.322, 1), polar(k * Math.PI, 0.322, 3), 0.011, 8));
  const stators = [1.02, 1.25, 1.45].map((s) => bladeRow(26, { hubR: 0.15, tipR: 0.315, depth: 0.04, pitch: -0.4, twist: 0.2 }, s, 0.1));
  const vanes = bladeRow(22, { hubR: 0.13, tipR: 0.3, depth: 0.05, pitch: 0.5, twist: 0.2 }, 2.55, 0.05);
  return mergeSafe([...rings, ...beams, ...stators, vanes]);
}

function combustor(): { can: THREE.BufferGeometry; plumbing: THREE.BufferGeometry; igniters: THREE.BufferGeometry; ports: THREE.BufferGeometry } {
  const can = latheAlongStation(
    [
      [0.19, 1.72],
      [0.27, 1.75],
      [0.3, 1.79],
      [0.3, 1.86],
      [0.288, 1.88],
      [0.288, 1.93],
      [0.306, 1.95],
      [0.31, 2],
      [0.31, 2.08],
      [0.296, 2.1],
      [0.296, 2.15],
      [0.303, 2.17],
      [0.3, 2.26],
      [0.2, 2.32],
    ],
    48,
  );
  const manifold = podRing(0.322, 0.012, 1.8);
  const injectors = radialArray(14, () => tubeThrough([[0, 0.322, -1.8], [0, 0.352, -1.84], [0, 0.34, -1.9], [0, 0.3, -1.92]], 0.007, { segments: 12 }));
  const feed = tubeThrough([polar(-1.1, 0.335, 1.05), polar(-1.05, 0.345, 1.35), polar(-0.8, 0.345, 1.6), polar(-0.6, 0.325, 1.8)], 0.013, { segments: 30, sides: 8 });
  const igniters = [0.6, 2.2, 3.9].map((phi) =>
    tubeThrough([polar(phi, 0.315, 2.05), polar(phi + 0.15, 0.36, 2.15), polar(phi + 0.45, 0.345, 2.45), polar(phi + 0.5, 0.31, 2.75)], 0.007, { segments: 24 }),
  );
  const ports = [1.905, 2.125].flatMap((s, row) =>
    radialArray(26, () => new THREE.CylinderGeometry(0.009, 0.009, 0.006, 10).translate(0, 0.297, -s), row * 0.12),
  );
  return { can, plumbing: mergeSafe([manifold, ...injectors, feed]), igniters: mergeSafe(igniters), ports: mergeSafe(ports) };
}

const turbineCore = (): THREE.BufferGeometry =>
  latheAlongStation(
    [
      [0.12, 2.8],
      [0.24, 2.82],
      [0.26, 2.85],
      [0.26, 2.91],
      [0.245, 2.93],
      [0.245, 2.97],
      [0.26, 2.99],
      [0.26, 3.05],
      [0.12, 3.1],
    ],
    40,
  );

/** Outer shroud, overlapping petals, and the glowing liner behind them. */
function nozzle(): { shroud: THREE.BufferGeometry; petals: THREE.BufferGeometry; liner: THREE.BufferGeometry } {
  const r = SPEC.nozzleR;
  const shroud = latheAlongStation(
    [
      [POD_R - 0.01, 3.1],
      [POD_R + 0.03, 3.12],
      [r - 0.012, 3.18],
      [r, 3.2],
      [r, 3.27],
      [r - 0.012, 3.285],
      [r - 0.03, 3.29],
    ],
    64,
  );
  const petals = radialArray(28, () =>
    new THREE.BoxGeometry(0.098, 0.014, 0.21, 1, 1, 1).rotateX(0.2).rotateZ(0.09).translate(0, r - 0.045, -3.37),
  );
  const actuators = radialArray(14, () => strutBetween([0, r + 0.002, -3.16], [0, r - 0.022, -3.4], 0.007, 6));
  const liner = latheAlongStation(
    [
      [0.27, 3.08],
      [0.36, 3.1],
      [0.4, 3.2],
      [0.385, 3.44],
    ],
    56,
  );
  return { shroud, petals: mergeSafe([...petals, ...actuators]), liner };
}

function buildRotor(kit: ShipKit): THREE.Group {
  const spinner = latheAlongStation(
    [
      [0, 0],
      [0.045, 0.03],
      [0.09, 0.08],
      [0.148, 0.18],
      [0.2, 0.3],
      [0.243, 0.42],
      [0.272, 0.55],
      [0.3, SPEC.capLen],
    ],
    56,
  );
  const compressor = [1.15, 1.35, 1.55].map((s, i) => rotorStage(30, { hubR: 0.13, tipR: 0.28 - i * 0.02, depth: 0.055, pitch: 0.45 }, s));
  const turbine = [2.45, 2.65].map((s) => rotorStage(28, { hubR: 0.12, tipR: 0.29, depth: 0.06, pitch: -0.5, twist: -0.4 }, s));
  const shaft = new THREE.CylinderGeometry(0.06, 0.06, 2.3, 20).rotateX(HALF_PI).translate(0, 0, -1.85);
  const collars = [1.75, 2.38, 2.78].map((s) => new THREE.CylinderGeometry(0.085, 0.085, 0.05, 20).rotateX(HALF_PI).translate(0, 0, -s));

  return new THREE.Group().add(
    kit.mesh(spinner, MATERIALS.chrome),
    kit.detail(rotorStage(SPEC.stages.fan, { hubR: 0.12, tipR: 0.33, depth: 0.09, pitch: 0.6, twist: 0.7 }, 0.88), MATERIALS.steel),
    kit.detail(mergeSafe(compressor), MATERIALS.steel),
    kit.detail(mergeSafe(turbine), MATERIALS.blueMetal),
    kit.detail(mergeSafe([shaft, ...collars]), MATERIALS.chrome),
  );
}

/** Accessory gearbox and wiring slung under the core. */
function accessories(): { boxes: THREE.BufferGeometry; wiring: THREE.BufferGeometry } {
  const local = (x0: number, x1: number, y0: number, y1: number, s0: number, s1: number) =>
    boxBounds(x0, x1, y0, y1, s0, s1, 0.01).translate(0, 0, -SPEC.Z0);
  const boxes = [
    local(-0.09, 0.09, -0.335, -0.26, 1.78, 2.14),
    local(-0.06, 0.06, -0.33, -0.27, 1.5, 1.72),
    local(-0.05, 0.05, -0.33, -0.29, 2.42, 2.66),
  ];
  const wiring = [-1.9, -1.24, -2.1].map((phi, i) =>
    tubeThrough([polar(phi, 0.325, 1.05), polar(phi + 0.1, 0.33, 1.5 + i * 0.05), polar(phi - 0.08, 0.334, 2.1), polar(phi, 0.325, 2.9)], 0.008, { segments: 36 }),
  );
  return { boxes: mergeSafe(boxes), wiring: mergeSafe(wiring) };
}

function buildPod(kit: ShipKit, sx: 1 | -1): Animator {
  const px = sx * SPEC.podX;
  const atPod = ontoPod(sx);

  const { can, plumbing, igniters, ports } = combustor();
  const { shroud, petals, liner } = nozzle();
  const { boxes, wiring } = accessories();
  const exhaust = createExhaust(atPod);

  const rotor = buildRotor(kit);
  rotor.position.set(px, SPEC.podY, SPEC.Z0);

  const flameHolders = mergeSafe([0.335, 0.375].map((r) => podRing(r, 0.006, 3.4)));
  const halo = new THREE.Mesh(
    atPod(new THREE.RingGeometry(0.29, 0.4, 56).rotateY(Math.PI).translate(0, 0, -3.36)),
    new THREE.MeshBasicMaterial({ color: '#7cc4ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  const linerMaterial = MATERIALS.hotMetal.clone();

  const pod = kit.part(
    `pod-${sx}`,
    'engines',
    [
      kit.mesh(atPod(casing(LOWER)), MATERIALS.podPaint),
      kit.detail(atPod(intakeLip()), MATERIALS.chrome),
      kit.detail(atPod(engineFrame()), MATERIALS.steel),
      kit.mesh(atPod(can), MATERIALS.copper),
      kit.detail(atPod(plumbing), MATERIALS.chrome),
      kit.detail(atPod(mergeSafe([igniters, wiring])), MATERIALS.cableRed),
      kit.detail(atPod(mergeSafe([ports, boxes])), MATERIALS.dark),
      kit.mesh(atPod(turbineCore()), MATERIALS.blueMetal),
      kit.mesh(atPod(shroud), MATERIALS.dark),
      kit.detail(atPod(petals), MATERIALS.steel),
      kit.detail(atPod(mergeSafe([liner, flameHolders])), linerMaterial),
      rotor,
    ],
    { explode: [sx * 1.7, 0, 0], delay: 0.05 },
  );
  // Light, not surface: kept out of the ghosting and shadow passes.
  pod.inner.add(...exhaust.meshes, halo);

  kit.part(`casing-${sx}`, 'engines', [kit.mesh(atPod(casing(UPPER)), MATERIALS.podPaint, { shell: true })], {
    explode: [sx * 2.05, 0.15, 0],
    delay: 0.05,
    peel: { pivot: [px, SPEC.podY + POD_R, stationToZ(1.9)], push: [sx * 0.35, 0.75, 0], delay: 0.05 },
  });

  return ({ engines }, pres) => {
    const speed = sx > 0 ? engines.nS : engines.nP;
    const spin = sx > 0 ? pres.spinS : pres.spinP;
    rotor.rotation.z = spin;
    exhaust.update(speed, engines.throttle, Math.abs(spin) * 0.6);
    linerMaterial.emissiveIntensity = 3.2 * speed * speed + 0.35 * speed;
    halo.material.opacity = Math.min(1, 0.1 + 1.3 * speed * speed);
    halo.visible = speed > 0.01;
  };
}

function buildFinial(kit: ShipKit, sx: 1 | -1): void {
  const px = sx * SPEC.podX;
  const atPod = ontoPod(sx);
  const profile = Array.from({ length: 37 }, (_, i): [number, number] => {
    const d = (i / 36) * SPEC.finialLen;
    return [finialRadius(d), SPEC.podLen + d];
  });
  const skin = ([start, length]: readonly [number, number]) => atPod(latheAlongStation(profile, 40, start, length));

  const spar = new THREE.CylinderGeometry(0.025, 0.012, SPEC.finialLen * 0.9, 12)
    .rotateX(HALF_PI)
    .translate(0, 0, -(SPEC.podLen + SPEC.finialLen * 0.45));
  const frames = [0.08, 0.2, 0.34, 0.5, 0.7, 0.95].flatMap((d) => {
    const r = finialRadius(d);
    const s = SPEC.podLen + d;
    return [
      podRing(r * 0.9, 0.007, s, 28),
      ...radialArray(4, () => strutBetween([0, 0.02, -s], [0, r * 0.9, -s], 0.005, 6)),
    ];
  });

  kit.part(
    `finial-${sx}`,
    'finials',
    [kit.mesh(skin(LOWER), MATERIALS.finialPaint), kit.detail(atPod(mergeSafe([spar, ...frames])), MATERIALS.steel)],
    { explode: [sx * 1.7, 0, -2] },
  );
  kit.part(`finialSkin-${sx}`, 'finials', [kit.mesh(skin(UPPER), MATERIALS.finialPaint, { shell: true })], {
    explode: [sx * 1.7, 0.1, -2],
    peel: { pivot: [px, SPEC.podY, stationToZ(SPEC.podLen)], push: [0, 0.5, 0], delay: 0 },
  });
}

export function buildEngines(kit: ShipKit): Animator[] {
  mirrored((sx) => buildFinial(kit, sx));
  return mirrored((sx) => buildPod(kit, sx));
}
