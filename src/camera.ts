import * as THREE from 'three';

/** Orbit camera: target, azimuth and elevation in degrees, distance in metres. */
export interface CameraPose {
  tx: number;
  ty: number;
  tz: number;
  az: number;
  el: number;
  d: number;
  fov: number;
}

/** Field of view is authored for 16:9; narrower windows widen it to keep the ship in frame. */
const fitFov = (fov: number, aspect: number): number => {
  const authored = 16 / 9;
  if (aspect >= authored) return fov;
  const halfWidth = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * authored;
  return Math.min(75, 2 * THREE.MathUtils.radToDeg(Math.atan(halfWidth / aspect)));
};

export function applyCameraPose(camera: THREE.PerspectiveCamera, pose: CameraPose, shipY: number): void {
  const az = THREE.MathUtils.degToRad(pose.az);
  const el = THREE.MathUtils.degToRad(pose.el);
  const y = pose.ty + shipY;
  camera.position.set(
    pose.tx + pose.d * Math.cos(el) * Math.sin(az),
    y + pose.d * Math.sin(el),
    pose.tz + pose.d * Math.cos(el) * Math.cos(az),
  );
  const overhead = el > 1.5;
  if (overhead) camera.up.set(-Math.sin(az), 0, -Math.cos(az));
  else camera.up.set(0, 1, 0);
  camera.lookAt(pose.tx, y, pose.tz);
  camera.fov = fitFov(pose.fov, camera.aspect);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
