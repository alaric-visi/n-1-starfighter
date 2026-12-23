import * as THREE from 'three';
import { buildOutlineGeometry } from '../geometry';
import { HIGHLIGHT_MATERIAL } from '../materials';
import { cloneFadable } from '../render/paint';
import { BEATS, type FlightSimulationState } from '../simulation';
import type { SystemId } from '../spec';

type Triple = readonly [number, number, number];

/** How a panel swings and slides away when its system is cut open. */
export interface PeelConfig {
  pivot: Triple;
  push: Triple;
  delay: number;
  axis?: Triple;
  angle?: number;
}

export interface FocusState {
  sys: SystemId;
  mode: 'iso' | 'solo';
  k: number;
}

export interface PresentationState {
  explode: number;
  cut: Partial<Record<SystemId, number>>;
  focus: FocusState | null;
  /** Systems to outline in gold. */
  active: readonly SystemId[];
  spinS: number;
  spinP: number;
  /** Streak travel and true ground distance, in metres. */
  dist: number;
  distTrue: number;
}

/** Moves one system's mechanisms; runs after parts are placed and before meshes are shown. */
export type Animator = (sim: FlightSimulationState, pres: PresentationState) => void;

export interface PartRecord {
  readonly id: string;
  readonly sys: SystemId;
  readonly group: THREE.Group;
  /** Holds the part's contents in ship coordinates, whatever its pivot. */
  readonly inner: THREE.Group;
  readonly base: THREE.Vector3;
  readonly explode: THREE.Vector3;
  readonly delay: number;
  readonly peel?: PeelConfig;
  peelK: number;
}

export interface MeshRecord {
  readonly mesh: THREE.Mesh;
  readonly base: THREE.Material;
  readonly part: PartRecord;
  readonly fadable: boolean;
  readonly casts: boolean;
  readonly highlight?: THREE.Mesh;
  /** False while a mechanism has retracted the mesh out of sight. */
  wanted: boolean;
}

interface MeshOptions {
  /** Give the mesh its own material so it can fade when its part peels away. */
  shell?: boolean;
  cast?: boolean;
  receive?: boolean;
  outline?: boolean;
}

interface PartOptions {
  explode?: Triple;
  delay?: number;
  peel?: PeelConfig;
}

const HIGHLIGHTED_SYSTEMS: ReadonlySet<SystemId> = new Set(BEATS.map((beat) => beat.sys));

/** Collects the meshes and parts of the ship as each system is built. */
export class ShipKit {
  readonly root = new THREE.Group();
  readonly parts: PartRecord[] = [];
  readonly records = new Map<THREE.Mesh, MeshRecord>();
  private readonly options = new WeakMap<THREE.Mesh, MeshOptions>();

  mesh(geometry: THREE.BufferGeometry, material: THREE.Material, options: MeshOptions = {}): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, options.shell ? cloneFadable(material) : material);
    mesh.receiveShadow = options.receive !== false;
    this.options.set(mesh, options);
    return mesh;
  }

  /** Small fittings: same as `mesh`, but never outlined. */
  detail(geometry: THREE.BufferGeometry, material: THREE.Material, options: MeshOptions = {}): THREE.Mesh {
    return this.mesh(geometry, material, { ...options, outline: false });
  }

  /** Register a part. `contents` may be meshes or groups of meshes that move together. */
  part(id: string, sys: SystemId, contents: readonly THREE.Object3D[], options: PartOptions = {}): PartRecord {
    const pivot = new THREE.Vector3(...(options.peel?.pivot ?? [0, 0, 0]));
    const group = new THREE.Group();
    const inner = new THREE.Group();
    inner.position.copy(pivot).negate();
    inner.add(...contents);
    group.add(inner);
    group.position.copy(pivot);
    this.root.add(group);

    const part: PartRecord = {
      id,
      sys,
      group,
      inner,
      base: pivot,
      explode: new THREE.Vector3(...(options.explode ?? [0, 0, 0])),
      delay: options.delay ?? 0,
      peel: options.peel,
      peelK: 0,
    };
    this.parts.push(part);

    const meshes: THREE.Mesh[] = [];
    inner.traverse((object) => {
      if (object instanceof THREE.Mesh) meshes.push(object);
    });
    for (const mesh of meshes) this.record(mesh, part);
    return part;
  }

  setWanted(mesh: THREE.Mesh, wanted: boolean): void {
    const record = this.records.get(mesh);
    if (record) record.wanted = wanted;
  }

  private record(mesh: THREE.Mesh, part: PartRecord): void {
    const { shell = false, cast = true, outline = true } = this.options.get(mesh) ?? {};
    const base = mesh.material as THREE.Material;
    this.records.set(mesh, {
      mesh,
      base,
      part,
      fadable: shell,
      casts: cast && !base.transparent,
      highlight: outline && HIGHLIGHTED_SYSTEMS.has(part.sys) ? addHighlight(mesh) : undefined,
      wanted: true,
    });
  }
}

function addHighlight(mesh: THREE.Mesh): THREE.Mesh {
  const highlight = new THREE.Mesh(buildOutlineGeometry(mesh.geometry), HIGHLIGHT_MATERIAL);
  highlight.visible = false;
  highlight.renderOrder = -1;
  mesh.add(highlight);
  return highlight;
}
