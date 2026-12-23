import * as THREE from 'three';
import { DUSK_SUN } from './sky';

const EXTENT = 8;
const DISTANCE = 18;
const STUDIO_DIRECTION = new THREE.Vector3(-0.42, 0.82, 0.3).normalize();
const STUDIO_COLOR = new THREE.Color('#fff4e6');
const DUSK_COLOR = new THREE.Color('#ffb679');
const UP = new THREE.Vector3(0, 1, 0);

export interface KeyLight {
  light: THREE.DirectionalLight;
  /** Follow the ship, turning from studio lamp to evening sun as `dusk` goes from 0 to 1. */
  update: (shipY: number, dusk: number) => void;
  setShadowSize: (pixels: number) => void;
}

export function createKeyLight(): KeyLight {
  const light = new THREE.DirectionalLight(STUDIO_COLOR, 2.6);
  const { shadow } = light;
  light.castShadow = true;
  Object.assign(shadow.camera, { left: -EXTENT, right: EXTENT, top: EXTENT, bottom: -EXTENT, near: 0.5, far: 42 });
  shadow.radius = 2.2;
  shadow.bias = -0.0005;
  shadow.normalBias = 0.012;

  const direction = new THREE.Vector3();
  const axisU = new THREE.Vector3();
  const axisV = new THREE.Vector3();
  const focus = new THREE.Vector3();

  return {
    light,
    update(shipY, dusk) {
      direction.copy(STUDIO_DIRECTION).lerp(DUSK_SUN, dusk).normalize();
      light.color.copy(STUDIO_COLOR).lerp(DUSK_COLOR, dusk);
      light.intensity = 2.6 + 0.9 * dusk;

      // Move the shadow camera in whole texels so shadow edges hold still.
      axisU.crossVectors(UP, direction).normalize();
      axisV.crossVectors(direction, axisU);
      focus.set(0, shipY - Math.min(shipY, 3) * 0.5, 0);
      const texel = (2 * EXTENT) / shadow.mapSize.x;
      const snap = (v: number): number => Math.round(v / texel) * texel;
      const { target } = light;
      const along = focus.dot(direction);
      const u = snap(focus.dot(axisU));
      const v = snap(focus.dot(axisV));
      target.position.copy(axisU).multiplyScalar(u).addScaledVector(axisV, v).addScaledVector(direction, along);
      light.position.copy(target.position).addScaledVector(direction, DISTANCE);
      target.updateMatrixWorld();
    },
    setShadowSize(pixels) {
      shadow.mapSize.set(pixels, pixels);
      shadow.map?.dispose();
      shadow.map = null;
    },
  };
}
