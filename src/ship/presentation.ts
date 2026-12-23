import * as THREE from 'three';
import { GHOST_MATERIAL, HIGHLIGHT_MATERIAL } from '../materials';
import { smootherstep } from '../math';
import type { MeshRecord, PartRecord, PresentationState } from './kit';

const scratchAxis = new THREE.Vector3();
const scratchPush = new THREE.Vector3();

/** Position a part for the current exploded view and cutaway. */
export function placePart(part: PartRecord, { explode, cut }: PresentationState): void {
  const { group, base, peel } = part;
  group.position.copy(base).addScaledVector(part.explode, smootherstep((explode - part.delay * 0.6) / 0.6));
  group.quaternion.identity();
  part.peelK = peel ? smootherstep(((cut[part.sys] ?? 0) - peel.delay * 0.5) / 0.6) : 0;
  if (!peel || part.peelK === 0) return;

  group.position.addScaledVector(scratchPush.set(...peel.push), part.peelK);
  if (peel.axis && peel.angle) {
    group.quaternion.setFromAxisAngle(scratchAxis.set(...peel.axis), peel.angle * part.peelK);
  }
}

const peelOpacity = (part: PartRecord): number =>
  part.peel ? 1 - smootherstep((part.peelK - 0.45) / 0.5) : 1;

function isHidden({ wanted, part }: MeshRecord, ghosted: boolean, opacity: number, { focus }: PresentationState): boolean {
  if (!wanted || opacity < 0.02) return true;
  return ghosted && focus?.mode === 'solo' && focus.k > 0.98 && focus.sys !== part.sys;
}

/** Choose what a mesh looks like: hidden, ghosted behind an isolated system, fading, or solid. */
export function presentMesh(record: MeshRecord, pres: PresentationState): void {
  const { mesh, base, part, highlight } = record;
  const { focus } = pres;
  const ghosted = focus !== null && focus.sys !== part.sys && focus.k > 0.02;
  const opacity = peelOpacity(part);

  mesh.visible = !isHidden(record, ghosted, opacity, pres);
  if (!mesh.visible) return;

  const solid = !ghosted && opacity > 0.98;
  mesh.material = ghosted ? GHOST_MATERIAL : base;
  mesh.castShadow = record.casts && solid;
  if (highlight) highlight.visible = solid && pres.active.includes(part.sys);

  if (!ghosted && record.fadable) {
    base.opacity = opacity;
    base.transparent = !solid;
    base.depthWrite = solid;
  }
}

export function presentSharedMaterials({ focus }: PresentationState, resolution: THREE.Vector2): void {
  const { uA, uSolid } = GHOST_MATERIAL.uniforms;
  uA.value = !focus ? 0 : focus.mode === 'solo' ? 0.55 * (1 - focus.k) : 0.6;
  uSolid.value = focus?.mode === 'iso' ? Math.max(0, 1 - focus.k * 2.5) : 0;
  HIGHLIGHT_MATERIAL.uniforms.uRes.value.copy(resolution);
}

/** Dashed lines tying each exploded part back to where it belongs. */
export function createGuides(parts: readonly PartRecord[]): {
  group: THREE.Group;
  update: (pres: PresentationState) => void;
} {
  const group = new THREE.Group();
  const material = new THREE.LineDashedMaterial({
    color: '#7f93ab',
    dashSize: 0.07,
    gapSize: 0.06,
    transparent: true,
    opacity: 0,
  });

  const guides = parts.flatMap((part) => {
    const box = new THREE.Box3().setFromObject(part.inner);
    if (part.explode.lengthSq() < 1e-6 || box.isEmpty()) return [];
    const centre = box.getCenter(new THREE.Vector3());
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([centre, centre.clone().add(part.explode)]),
      material,
    );
    line.computeLineDistances();
    group.add(line);
    return [{ line, sys: part.sys }];
  });

  return {
    group,
    update({ explode, focus }) {
      material.opacity = 0.55 * Math.min(1, explode * 3);
      group.visible = explode > 0.01;
      const soloSystem = focus?.mode === 'solo' && focus.k > 0.5 ? focus.sys : null;
      for (const { line, sys } of guides) line.visible = !soloSystem || soloSystem === sys;
    },
  };
}
