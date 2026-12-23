import * as THREE from 'three';
import { applyCameraPose, type CameraPose } from './camera';
import { clamp01, smoothstep } from './math';
import type { QualityTier } from './quality';
import { RenderPipeline } from './render/pipeline';
import { createReflections } from './render/reflections';
import { buildStarfighter } from './ship';
import type { PresentationState } from './ship/kit';
import type { FlightSimulationState } from './simulation';
import { SPEC } from './spec';
import { createClouds } from './world/clouds';
import { createDeck } from './world/deck';
import { createKeyLight } from './world/keylight';
import { createSky } from './world/sky';
import { createStreaks } from './world/streaks';
import { createTerrain } from './world/terrain';

export interface StageController {
  readonly renderer: THREE.WebGLRenderer;
  resize: (width: number, height: number, pixelRatio: number) => void;
  setQuality: (tier: QualityTier) => void;
  frame: (sim: FlightSimulationState, pres: PresentationState, pose: CameraPose) => void;
}

/** The landscape fades in as the ship climbs away from the deck, which fades out behind it. */
const landAlphaAt = (altitude: number): number => smoothstep((altitude - 1.5) / 12.5);
const deckAlphaAt = (altitude: number): number => 1 - clamp01((altitude - 1.5) / 10);

export function createStage(canvas: HTMLCanvasElement): StageController {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(0x000000, 0);
  // Nearest first. Three.js groups by material instead, which shades interiors the hull then hides.
  renderer.setOpaqueSort((a, b) => a.renderOrder - b.renderOrder || a.z - b.z);

  const scene = new THREE.Scene();
  // Positions are settled once per frame, not again for each pass.
  scene.matrixWorldAutoUpdate = false;
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.08, 5000);
  const reflections = createReflections(renderer);
  scene.environment = reflections.texture;

  const key = createKeyLight();
  const fill = new THREE.HemisphereLight('#c9dcff', '#2c2620', 0.3);
  const ship = buildStarfighter();
  const deck = createDeck(renderer);
  const terrain = createTerrain();
  const sky = createSky();
  const clouds = createClouds();
  const streaks = createStreaks();
  const scenery = [terrain.mesh, sky.mesh, clouds.mesh, streaks.mesh];
  scene.add(key.light, key.light.target, fill, ship.root, deck.mesh, ...scenery);

  const pipeline = new RenderPipeline(renderer, scene, camera);
  const resolution = new THREE.Vector2(1, 1);

  return {
    renderer,
    resize(width, height, pixelRatio) {
      resolution.set(width, height);
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      const physical = renderer.getDrawingBufferSize(new THREE.Vector2());
      pipeline.resize(physical.x, physical.y);
      deck.resize(physical.x, physical.y);
      camera.aspect = width / height;
    },
    setQuality(tier) {
      pipeline.setQuality(tier);
      deck.setReflections(tier.reflections);
      key.setShadowSize(tier.shadow);
    },
    frame(sim, pres, pose) {
      ship.update(sim, pres, resolution);
      const shipY = ship.root.position.y;
      applyCameraPose(camera, pose, shipY);

      const land = landAlphaAt(sim.flight.alt);
      deck.setAlpha(deckAlphaAt(sim.flight.alt));
      terrain.update(land, pres.distTrue, ship.root.position);
      sky.update(camera, land);
      clouds.update(land, pres.distTrue);
      streaks.update(sim.flight.v / SPEC.vTop, pres.dist, shipY);
      key.update(shipY, land);
      reflections.setDusk(land);
      scene.updateMatrixWorld();

      // One shadow map serves both the deck reflection and the main view.
      renderer.shadowMap.needsUpdate = true;
      deck.renderReflection(scene, camera, scenery);
      pipeline.render();
    },
  };
}
