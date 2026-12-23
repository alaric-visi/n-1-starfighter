import * as THREE from 'three';
import { mulberry32, wrap } from '../math';

const COUNT = 72;
const TRAVEL = 26;

export interface Streaks {
  mesh: THREE.InstancedMesh;
  update: (speed: number, distance: number, shipY: number) => void;
}

/** Airflow streaks past the ship; `speed` runs from 0 to 1. */
export function createStreaks(): Streaks {
  const rand = mulberry32(9);
  const seeds = Array.from({ length: COUNT }, () => {
    const angle = rand() * Math.PI * 2;
    const radius = 1.2 + rand() * 3.6;
    return {
      x: Math.cos(angle) * radius * 1.4,
      y: 0.4 + Math.sin(angle) * radius * 0.55,
      z: rand() * TRAVEL,
      length: 1.2 + rand() * 2.6,
    };
  });

  const material = new THREE.MeshBasicMaterial({
    color: '#b9cfe6',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.006, 0.006, 1), material, COUNT);
  mesh.frustumCulled = false;
  mesh.renderOrder = 31;
  const matrix = new THREE.Matrix4();

  return {
    mesh,
    update(speed, distance, shipY) {
      mesh.visible = speed > 0.01;
      if (!mesh.visible) return;
      material.opacity = 0.34 * speed;
      seeds.forEach(({ x, y, z, length }, i) => {
        matrix.makeScale(1, 1, length * (0.3 + 0.9 * speed));
        matrix.setPosition(x, shipY + y, wrap(z - distance, TRAVEL) - TRAVEL / 2);
        mesh.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
