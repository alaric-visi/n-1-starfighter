import * as THREE from 'three';
import { mulberry32 } from '../math';

const SIZE = 512;
const CYAN = '#6fe3ff';
const AMBER = '#ffb347';
const GREEN = '#7dff9a';
const RED = '#ff5a48';

/** The four displays drawn on one texture, as [column, row] of a 2×2 sheet. */
const DISPLAYS = { attitude: [0, 0], radar: [1, 0], engines: [0, 1], systems: [1, 1] } as const;
type DisplayName = keyof typeof DISPLAYS;

type Painter = (ctx: CanvasRenderingContext2D) => void;

const line = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void => {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
};

const drawAttitude: Painter = (ctx) => {
  ctx.fillStyle = '#0d3a5c';
  ctx.fillRect(12, 12, 232, 122);
  ctx.fillStyle = '#4a2f14';
  ctx.fillRect(12, 134, 232, 110);
  ctx.strokeStyle = CYAN;
  for (let i = -4; i <= 4; i++) {
    const half = i % 2 ? 22 : 46;
    if (i) line(ctx, 128 - half, 134 + i * 22, 128 + half, 134 + i * 22);
  }
  ctx.lineWidth = 5;
  ctx.strokeStyle = AMBER;
  line(ctx, 58, 134, 104, 134);
  line(ctx, 152, 134, 198, 134);
  ctx.beginPath();
  ctx.arc(128, 134, 12, 0, Math.PI * 2);
  ctx.stroke();
};

const drawRadar: Painter = (ctx) => {
  ctx.strokeStyle = GREEN;
  for (const r of [32, 64, 98]) {
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  line(ctx, 30, 128, 226, 128);
  line(ctx, 128, 30, 128, 226);
  ctx.fillStyle = 'rgba(125,255,154,0.28)';
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.arc(128, 128, 98, -1.2, -0.55);
  ctx.fill();
  ctx.fillStyle = RED;
  for (const [x, y] of [[166, 74], [92, 96], [150, 170]]) ctx.fillRect(x, y, 9, 9);
};

const drawEngines: Painter = (ctx) => {
  [72, 184].forEach((x, i) => {
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#17343f';
    ctx.beginPath();
    ctx.arc(x, 92, 40, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();
    ctx.strokeStyle = i ? CYAN : AMBER;
    ctx.beginPath();
    ctx.arc(x, 92, 40, Math.PI * 0.75, Math.PI * (1.75 + i * 0.1));
    ctx.stroke();
  });
  const heights = [44, 58, 50, 62, 36, 54, 48, 60];
  heights.forEach((h, i) => {
    ctx.fillStyle = h > 58 ? AMBER : CYAN;
    ctx.fillRect(26 + i * 26, 232 - h, 16, h);
  });
};

const drawSystems: Painter = (ctx) => {
  const rand = mulberry32(3);
  for (let row = 0; row < 11; row++) {
    ctx.fillStyle = row === 7 ? AMBER : CYAN;
    ctx.fillRect(22, 24 + row * 19, 8, 9);
    ctx.fillRect(40, 25 + row * 19, 40 + rand() * 90, 6);
    ctx.fillRect(198, 25 + row * 19, 14 + rand() * 26, 6);
  }
};

const PAINTERS: Record<DisplayName, Painter> = {
  attitude: drawAttitude,
  radar: drawRadar,
  engines: drawEngines,
  systems: drawSystems,
};

function paintSheet(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  ctx.fillStyle = '#04090d';
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (const name of Object.keys(DISPLAYS) as DisplayName[]) {
    const [col, row] = DISPLAYS[name];
    ctx.save();
    ctx.translate((col * SIZE) / 2, (row * SIZE) / 2);
    ctx.lineWidth = 3;
    PAINTERS[name](ctx);
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export const createDisplayMaterial = (): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ map: paintSheet(), color: new THREE.Color(1.7, 1.7, 1.7) });

/** Flat screen showing one display, facing +Z. */
export function displayQuad(name: DisplayName, width: number, height: number): THREE.BufferGeometry {
  const [col, row] = DISPLAYS[name];
  const geo = new THREE.PlaneGeometry(width, height);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (col + uv.getX(i)) / 2, (1 - row + uv.getY(i)) / 2);
  }
  return geo;
}
