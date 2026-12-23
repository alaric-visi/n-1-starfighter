import * as THREE from 'three';
import { SPEC } from '../spec';
import type { FlightSimulationState } from '../simulation';
import { buildBays } from './bays';
import { buildCockpit } from './cockpit';
import { buildDroid } from './droid';
import { buildEngines } from './engines';
import { buildGear } from './gear';
import { buildHull } from './hull';
import { ShipKit, type Animator, type PresentationState } from './kit';
import { createGuides, placePart, presentMesh, presentSharedMaterials } from './presentation';
import { buildWeapons } from './weapons';

/** Height gained when exploded, so the landing gear hangs above the deck instead of inside it. */
const EXPLODED_LIFT = 1.55;

export interface Starfighter {
  readonly root: THREE.Group;
  update: (sim: FlightSimulationState, pres: PresentationState, resolution: THREE.Vector2) => void;
}

export function buildStarfighter(): Starfighter {
  const kit = new ShipKit();
  buildHull(kit);
  buildWeapons(kit);
  buildBays(kit);
  const animators: readonly Animator[] = [...buildCockpit(kit), ...buildDroid(kit), ...buildEngines(kit), ...buildGear(kit)];

  const { root, parts, records } = kit;
  root.updateMatrixWorld(true);
  const guides = createGuides(parts);
  root.add(guides.group);

  return {
    root,
    update(sim, pres, resolution) {
      root.position.y = SPEC.parkH + sim.flight.alt + EXPLODED_LIFT * pres.explode;
      root.rotation.x = THREE.MathUtils.degToRad(-sim.flight.pitch);

      for (const part of parts) placePart(part, pres);
      for (const animate of animators) animate(sim, pres);
      for (const record of records.values()) presentMesh(record, pres);
      presentSharedMaterials(pres, resolution);
      guides.update(pres);
    },
  };
}
