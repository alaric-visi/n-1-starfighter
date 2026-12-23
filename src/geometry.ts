import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { SPEC, hullPoint, hullSection, stationToZ } from './spec';

/*
 * Convention: skinned surfaces carry `uv` in metres (u = station along the ship, v = distance across
 * it). The paint shader draws panels, rivets and livery from those coordinates, so detail keeps a
 * true physical size without any texture maps.
 */

export type Vec3 = readonly [number, number, number];
type SurfacePoint = [number, number, number];

const UP = new THREE.Vector3(0, 1, 0);
const vec = (p: Vec3): THREE.Vector3 => new THREE.Vector3(p[0], p[1], p[2]);

export function buildOutlineGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const copy = new THREE.BufferGeometry();
  copy.setAttribute('position', geo.getAttribute('position'));
  if (geo.index) copy.setIndex(geo.index);
  const welded = mergeVertices(copy, 1e-4);
  welded.computeVertexNormals();
  return welded;
}

/** Merge geometries of mixed origin, keeping indices only when every input has them. */
export function mergeSafe(geometries: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const allIndexed = geometries.every((g) => g.index);
  const merged = mergeGeometries(geometries.map((g) => (allIndexed || !g.index ? g : g.toNonIndexed())));
  if (!merged) throw new Error('Failed to merge geometries');
  return merged;
}

/** Both sides of the ship from one builder: `sx` is +1 to starboard and -1 to port. */
export const mirrored = <T>(build: (sx: 1 | -1) => T): [T, T] => [build(1), build(-1)];

/* ------------------------------------------------------------------ primitives */

export function latheAlongStation(
  profile: ReadonlyArray<readonly [number, number]>,
  segments = 48,
  phiStart = 0,
  phiLength = Math.PI * 2,
): THREE.BufferGeometry {
  const build = (points: THREE.Vector2[]): THREE.BufferGeometry => {
    const lathe = new THREE.LatheGeometry(points, segments, phiStart, phiLength);
    lathe.rotateX(Math.PI / 2);
    lathe.computeVertexNormals();
    return lathe;
  };
  const facesOutward = (geo: THREE.BufferGeometry): boolean => {
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    let radialDot = 0;
    for (let i = 0; i < pos.count; i += 7) {
      radialDot += pos.getX(i) * norm.getX(i) + pos.getY(i) * norm.getY(i);
    }
    return radialDot >= 0;
  };

  const points = profile.map(([r, s]) => new THREE.Vector2(Math.max(r, 1e-4), -s));
  const forward = build(points);
  const geo = facesOutward(forward) ? forward : build([...points].reverse());

  const maxR = Math.max(...profile.map(([r]) => r));
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, -pos.getZ(i), uv.getX(i) * phiLength * maxR);
  }
  return geo;
}

/** Upright cylinder wall centred on the origin, with `uv` in metres. */
export function cylinderWall(
  { radius, height, open = true }: { radius: number; height: number; open?: boolean },
  segments = 48,
  start = 0,
  sweep = Math.PI * 2,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radius, radius, height, segments, 1, open, start, sweep);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * height, uv.getX(i) * sweep * radius);
  return geo;
}

/** Axis-aligned box from bounds; a small bevel gives edges a highlight to catch. */
export function boxBounds(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  s0: number,
  s1: number,
  bevel = 0.005,
): THREE.BufferGeometry {
  const w = Math.abs(x1 - x0);
  const h = Math.abs(y1 - y0);
  const d = Math.abs(s1 - s0);
  const radius = Math.min(bevel, w * 0.3, h * 0.3, d * 0.3);
  const geo = bevel > 0 ? new RoundedBoxGeometry(w, h, d, 1, radius) : new THREE.BoxGeometry(w, h, d);
  return geo.translate((x0 + x1) / 2, (y0 + y1) / 2, stationToZ((s0 + s1) / 2));
}

/** Turn a shape built along +Y so that it spans the segment a→b. */
function alignToSegment<T extends THREE.BufferGeometry>(geo: T, a: Vec3, b: Vec3): T {
  const start = vec(a);
  const end = vec(b);
  const direction = end.clone().sub(start).normalize();
  const middle = start.add(end).multiplyScalar(0.5);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, direction));
  geo.translate(middle.x, middle.y, middle.z);
  return geo;
}

const distanceBetween = (a: Vec3, b: Vec3): number => vec(a).distanceTo(vec(b));

export const strutBetween = (a: Vec3, b: Vec3, radius: number, radialSegments = 12, endRadius = radius) =>
  alignToSegment(
    new THREE.CylinderGeometry(endRadius, radius, distanceBetween(a, b), radialSegments),
    a,
    b,
  );

export const capsuleBetween = (a: Vec3, b: Vec3, radius: number) =>
  alignToSegment(new THREE.CapsuleGeometry(radius, Math.max(0.001, distanceBetween(a, b)), 6, 16), a, b);

/** Smooth hose or pipe through a list of points. */
export function tubeThrough(
  points: readonly Vec3[],
  radius: number,
  { segments = points.length * 6, sides = 6, closed = false } = {},
): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(vec), closed), segments, radius, sides, closed);
}

/** Ring around the longitudinal axis, centred on x/y at station s. */
export const axialTorus = (radius: number, tube: number, x: number, y: number, s: number, segments = 40) =>
  new THREE.TorusGeometry(radius, tube, 8, segments).translate(x, y, stationToZ(s));

/** Cylinder whose axis runs along the ship. */
export const axialCylinder = (radius: number, length: number, x: number, y: number, s: number, segments = 24) =>
  new THREE.CylinderGeometry(radius, radius, length, segments).rotateX(Math.PI / 2).translate(x, y, stationToZ(s));

/** Copies of a shape spaced evenly around the longitudinal axis, before any offset. */
export function radialArray(
  count: number,
  build: (index: number) => THREE.BufferGeometry,
  phase = 0,
): THREE.BufferGeometry[] {
  return Array.from({ length: count }, (_, i) => build(i).rotateZ(phase + (i / count) * Math.PI * 2));
}

/** Bolt heads on a flange, facing along the ship. */
export const boltRing = (count: number, ringR: number, boltR: number, station: number): THREE.BufferGeometry =>
  mergeSafe(
    radialArray(count, () =>
      new THREE.CylinderGeometry(boltR, boltR, boltR * 1.4, 6).rotateX(Math.PI / 2).translate(0, ringR, -station),
    ),
  );

/* ------------------------------------------------------------------ turbomachinery */

interface BladeSpec {
  hubR: number;
  tipR: number;
  depth: number;
  pitch: number;
  /** Extra rotation from root to tip, in radians. */
  twist?: number;
}

function buildBlade({ hubR, tipR, depth, pitch, twist = 0.55 }: BladeSpec): THREE.BufferGeometry {
  const span = tipR - hubR;
  const blade = new THREE.BoxGeometry(0.01, span, depth, 1, 4, 2);
  const pos = blade.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / span + 0.5;
    const chord = pos.getZ(i) / depth;
    const camber = 0.012 * (1 - 4 * chord * chord);
    const thin = 1 - 0.75 * Math.abs(chord * 2) - 0.2 * t;
    const x = pos.getX(i) * Math.max(0.12, thin) + camber;
    const z = pos.getZ(i) * (1 + 0.25 * t);
    const angle = pitch + twist * (t - 0.4);
    pos.setXYZ(i, x * Math.cos(angle) + z * Math.sin(angle), hubR + t * span, z * Math.cos(angle) - x * Math.sin(angle));
  }
  blade.computeVertexNormals();
  return blade;
}

export function bladeRow(count: number, blade: BladeSpec, station: number, phase = 0): THREE.BufferGeometry {
  return mergeSafe(radialArray(count, () => buildBlade(blade), phase)).translate(0, 0, -station);
}

export function rotorStage(count: number, blade: BladeSpec, station: number): THREE.BufferGeometry {
  const disc = latheAlongStation(
    [
      [blade.hubR * 0.6, station - blade.depth * 0.7],
      [blade.hubR, station - blade.depth * 0.6],
      [blade.hubR, station + blade.depth * 0.6],
      [blade.hubR * 0.6, station + blade.depth * 0.7],
    ],
    32,
  );
  return mergeSafe([bladeRow(count, blade, station), disc]);
}

/* ------------------------------------------------------------------ hull lofting */

/** Angles that split a hull cross-section arc into equal lengths, plus the total arc length. */
function equalArcAngles(s: number, a0: number, a1: number, steps: number): { angles: number[]; length: number } {
  const sampleCount = 200;
  const cumulative = [0];
  let prev = hullPoint(s, a0);
  for (let i = 1; i <= sampleCount; i++) {
    const point = hullPoint(s, a0 + ((a1 - a0) * i) / sampleCount);
    cumulative.push(cumulative[i - 1] + Math.hypot(point[0] - prev[0], point[1] - prev[1]));
    prev = point;
  }

  const length = cumulative[sampleCount];
  const angles = [a0];
  let idx = 1;
  for (let i = 1; i < steps; i++) {
    const target = (length * i) / steps;
    while (idx < sampleCount && cumulative[idx] < target) idx++;
    const f = (target - cumulative[idx - 1]) / Math.max(1e-9, cumulative[idx] - cumulative[idx - 1]);
    angles.push(a0 + ((a1 - a0) * (idx - 1 + f)) / sampleCount);
  }
  angles.push(a1);
  return { angles, length };
}

type HullCutout = (s: number, x: number, y: number) => boolean;

interface HullPatch {
  s0: number;
  s1: number;
  a0: number;
  a1: number;
  stepS?: number;
  radialSteps?: number;
  /** Which edge of the patch the surface v coordinate is measured from. */
  measureFrom?: 'start' | 'end';
  /** Added to v; belly panels use it to stay distinct from the crown. */
  vOffset?: number;
  /** Height above the hull surface, for plates and markings laid on top. */
  lift?: number;
  cutout?: HullCutout;
}

interface LoftVertex {
  s: number;
  angle: number;
  v: number;
}

const midpoint = (a: LoftVertex, b: LoftVertex): LoftVertex => ({
  s: (a.s + b.s) / 2,
  angle: (a.angle + b.angle) / 2,
  v: (a.v + b.v) / 2,
});

export function loftHullPatch({
  s0,
  s1,
  a0,
  a1,
  stepS = 0.05,
  radialSteps = 26,
  measureFrom = 'start',
  vOffset = 0,
  lift = 0,
  cutout,
}: HullPatch): THREE.BufferGeometry {
  const rows = Math.max(2, Math.ceil((s1 - s0) / stepS));
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const evaluate = (s: number, angle: number): THREE.Vector3 => {
    const [x, y] = hullPoint(s, angle);
    return new THREE.Vector3(x, y, stationToZ(s));
  };
  const emit = ({ s, angle, v }: LoftVertex): number => {
    const p = evaluate(s, angle);
    const ds = evaluate(Math.min(SPEC.length, s + 0.001), angle).sub(evaluate(Math.max(SPEC.noseS, s - 0.001), angle));
    const da = evaluate(s, angle + 0.001).sub(evaluate(s, angle - 0.001));
    const n = ds.cross(da).normalize();
    p.addScaledVector(n, lift);
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    uvs.push(s, v);
    return positions.length / 3 - 1;
  };
  const isCut = ({ s, angle }: LoftVertex): boolean => cutout?.(s, ...hullPoint(s, angle)) ?? false;

  const grid: LoftVertex[] = [];
  for (let r = 0; r <= rows; r++) {
    const s = s0 + ((s1 - s0) * r) / rows;
    const { angles, length } = equalArcAngles(s, a0, a1, radialSteps);
    angles.forEach((angle, c) => {
      const fraction = measureFrom === 'start' ? c / radialSteps : 1 - c / radialSteps;
      grid.push({ s, angle, v: vOffset + length * fraction });
    });
  }
  const cut = grid.map(isCut);
  grid.forEach(emit);

  /** Where the edge from a kept vertex to a removed one meets the cutout boundary. */
  const boundaryBetween = (kept: number, removed: number): number => {
    let inside = grid[kept];
    let outside = grid[removed];
    for (let i = 0; i < 12; i++) {
      const mid = midpoint(inside, outside);
      if (isCut(mid)) outside = mid;
      else inside = mid;
    }
    return emit(inside);
  };

  const emitTriangle = (tri: readonly [number, number, number]): void => {
    const removed = tri.filter((i) => cut[i]).length;
    if (removed === 3) return;
    if (removed === 0) {
      indices.push(...tri);
      return;
    }
    const polygon: number[] = [];
    tri.forEach((current, k) => {
      const next = tri[(k + 1) % 3];
      if (!cut[current]) polygon.push(current);
      if (cut[current] !== cut[next]) {
        polygon.push(cut[current] ? boundaryBetween(next, current) : boundaryBetween(current, next));
      }
    });
    for (let k = 1; k < polygon.length - 1; k++) indices.push(polygon[0], polygon[k], polygon[k + 1]);
  };

  const stride = radialSteps + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < radialSteps; c++) {
      const v00 = r * stride + c;
      const v10 = v00 + stride;
      emitTriangle([v00, v10, v10 + 1]);
      emitTriangle([v00, v10 + 1, v00 + 1]);
    }
  }
  return indexedGeometry(positions, normals, uvs, indices);
}

/**
 * Seat a shape on the hull skin at station s. The shape is modelled with +Y pointing away from the
 * surface and +Z towards the nose.
 */
export function placeOnHull(geo: THREE.BufferGeometry, s: number, angle: number, lift = 0): THREE.BufferGeometry {
  const at = (station: number, a: number): THREE.Vector3 => {
    const [x, y] = hullPoint(station, a);
    return new THREE.Vector3(x, y, stationToZ(station));
  };
  const forward = at(s - 0.01, angle).sub(at(s + 0.01, angle)).normalize();
  const around = at(s, angle - 0.01).sub(at(s, angle + 0.01)).normalize();
  const outward = forward.clone().cross(around).normalize();
  const origin = at(s, angle).addScaledVector(outward, lift);
  const across = outward.clone().cross(forward);
  return geo.applyMatrix4(new THREE.Matrix4().makeBasis(across, outward, forward).setPosition(origin));
}

/** Closed loop around the hull at station s, scaled about the section centre. */
export function hullRing(s: number, scale: number, steps = 64): SurfacePoint[] {
  const { c } = hullSection(s);
  return Array.from({ length: steps }, (_, i) => {
    const [x, y] = hullPoint(s, -Math.PI + (i / steps) * Math.PI * 2);
    return [x * scale, c + (y - c) * scale, stationToZ(s)];
  });
}

export function parametricSurface(
  fn: (u: number, v: number) => SurfacePoint,
  uSegs: number,
  vSegs: number,
  { flip = false, surfaceUv = (u: number, v: number): [number, number] => [u, v] } = {},
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= uSegs; i++) {
    for (let j = 0; j <= vSegs; j++) {
      const u = i / uSegs;
      const v = j / vSegs;
      const du = vec(fn(Math.min(1, u + 0.001), v)).sub(vec(fn(Math.max(0, u - 0.001), v)));
      const dv = vec(fn(u, Math.min(1, v + 0.001))).sub(vec(fn(u, Math.max(0, v - 0.001))));
      const n = du.cross(dv).normalize();
      if (flip) n.negate();
      positions.push(...fn(u, v));
      normals.push(n.x || 0, n.y || 1, n.z || 0);
      uvs.push(...surfaceUv(u, v));
    }
  }

  for (let i = 0; i < uSegs; i++) {
    for (let j = 0; j < vSegs; j++) {
      const a = i * (vSegs + 1) + j;
      const b = a + vSegs + 1;
      if (flip) indices.push(a, b + 1, b, a, a + 1, b + 1);
      else indices.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  return indexedGeometry(positions, normals, uvs, indices);
}

function indexedGeometry(positions: number[], normals: number[], uvs: number[], indices: number[]) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}
