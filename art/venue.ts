// Studio render of the venue. Instancing keeps a few thousand upholstered chairs manageable.
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
const w = 2240,
  h = 1400,
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(40, w / h, 0.1, 145);
const renderer = new T.WebGLRenderer({
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setSize(w, h);
document.body.appendChild(renderer.domElement);
scene.background = new T.Color("#080a10");
scene.fog = new T.FogExp2(0x0d101c, 0.008);
camera.position.set(0, 31, 47);
camera.lookAt(0, 1.85, 15.65);
camera.updateMatrixWorld();
const pi = Math.PI;
function add(
  g: T.BufferGeometry,
  m: T.Material,
  x: number,
  y: number,
  z: number,
) {
  const a = new T.Mesh(g, m);
  a.position.set(x, y, z);
  scene.add(a);
  return a;
}
const basic = (color: string) => new T.MeshBasicMaterial({ color });
const paint = (color: string) =>
  new T.MeshStandardMaterial({ color, roughness: 0.61, metalness: 0.16 });
const box = (
  x: number,
  y: number,
  z: number,
  a: number,
  b: number,
  d: number,
  m: T.Material,
) => add(new T.BoxGeometry(a, b, d), m, x, y, z);
const glow = basic("#ffb077"),
  orange = basic("#fc6724"),
  trim = paint("#424555"),
  base = paint("#1d2028"),
  black = paint("#08090f");
function point(
  x: number,
  y: number,
  z: number,
  col: string,
  intensity: number,
  range: number,
) {
  const l = new T.PointLight(col, intensity, range, 1.75);
  l.position.set(x, y, z);
  scene.add(l);
}
function spot(x: number, y: number, z: number, col: string, intensity: number) {
  const l = new T.DirectionalLight(col, intensity);
  l.position.set(x, y, z);
  scene.add(l);
}
spot(3, 8, -9, "#d2d6e3", 2.7);
spot(-12, 4, 2, "#868da0", 1.0);
scene.add(new T.HemisphereLight("#c2c8d9", "#27212a", 0.9));
point(0, 6, 6, "#ff682a", 220, 22);
point(-12, 6, 3, "#ff6520", 100, 21);
point(12, 6, 3, "#ff6520", 100, 21);
const floor = paint("#14151a");
box(0, -0.52, 5, 110, 1, 110, floor);
const rib = paint("#101218");
const theta = 0.61,
  step = 1.5;
const centers: T.Vector3[] = [];
const chair = mergeGeometries([
  new RoundedBoxGeometry(0.87, 0.99, 0.23, 2, 0.106)
    .rotateX(0.13)
    .translate(0, 0.94, 0.4),
  new RoundedBoxGeometry(0.82, 0.2, 0.73, 1, 0.09).translate(0, 0.55, -0.016),
  new RoundedBoxGeometry(0.65, 0.52, 0.15, 1, 0.06).translate(0, 0.28, 0.12),
]);
const arm = mergeGeometries(
  [-1, 1].map((sign) =>
    new RoundedBoxGeometry(0.085, 0.1, 0.69, 1, 0.036).translate(
      0.48 * sign,
      0.73,
      0.02,
    ),
  ),
);
const matrix = new T.Matrix4();
let seed = 803;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
function batch(geo: T.BufferGeometry, m: T.Material) {
  const mesh = new T.InstancedMesh(geo, m, 5000);
  mesh.count = 0;
  scene.add(mesh);
  return (a: number, r: number, y: number, col?: T.Color) => {
    matrix.makeRotationY(a);
    matrix.setPosition(Math.sin(a) * r, y, Math.cos(a) * r);
    mesh.setMatrixAt(mesh.count, matrix);
    if (col) mesh.setColorAt(mesh.count, col);
    mesh.count++;
  };
}
const seat = batch(chair, paint("#ffffff")),
  armrest = batch(arm, paint("#454754"));
const lamp = batch(new T.BoxGeometry(0.68, 0.032, 0.071), basic("#ffa35c"));
const tick = batch(new T.BoxGeometry(0.92, 0.022, 0.045), paint("#767985"));
const edges = batch(new T.BoxGeometry(0.074, 0.031, 1.41), trim);
const numbers = batch(new T.BoxGeometry(0.138, 0.054, 0.027), paint("#8e8c84"));
const aisleFloor = batch(
  new T.BoxGeometry(1.44, 0.027, 1.55),
  paint("#303138"),
);
const foot = batch(new T.BoxGeometry(0.8, 0.05, 0.7), rib);
function arc(
  r: number,
  y: number,
  width: number,
  mat: T.Material,
  from = -2.29,
  to = 2.29,
) {
  const g = new T.RingGeometry(
    r - width / 2,
    r + width / 2,
    200,
    1,
    from + pi / 2,
    to - from,
  );
  return add(g.rotateX(pi / 2), mat, 0, y, 0);
}
function wall(r: number, y: number, height: number, mat: T.Material) {
  mat.side = T.DoubleSide;
  add(
    new T.CylinderGeometry(r, r, height, 250, 1, true, -2.29, 4.58),
    mat,
    0,
    y,
    0,
  );
}
for (let j = 0; j < 26; j++) {
  const r = 14.5 + j * step,
    y = 0.08 + j * 0.515;
  arc(r, y, 1.515, base);
  wall(r - 0.75, y - 0.263, 0.53, rib);
  arc(r - 0.73, y + 0.012, 0.04, trim);
  for (let k = -3; k < 4; k++) {
    const a0 = (k - 0.5) * theta,
      a1 = (k + 0.5) * theta;
    const count = Math.floor((r * theta - 1.55) / 1.02) - (j === 6 ? 1 : 0);
    for (let n = 0; n < count; n++) {
      const a = a0 + 0.78 / r + ((n + 0.5) / count) * (theta - 1.56 / r);
      const special = j === 6 && k === 0 && n === Math.floor(count / 2);
      const col = new T.Color("#414657").multiplyScalar(0.64 + rnd() * 0.48);
      if (special) {
        const p = new T.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
        const m = new T.MeshStandardMaterial({
          color: "#ff691f",
          emissive: "#fb4d05",
          emissiveIntensity: 1.25,
        });
        add(chair, m, p.x, p.y, p.z).rotation.y = a;
        point(p.x, p.y + 1.65, p.z + 0.28, "#ff590e", 9, 3.7);
        centers.push(p.add(new T.Vector3(0, 0.82, 0)));
      } else seat(a, r, y, col);
      armrest(a, r, y);
      foot(a, r, y + 0.024);
      numbers(a, r + 0.571, y + 1.146);
    }
    for (const a of [a0]) {
      aisleFloor(a, r, y + 0.02);
      lamp(a, r - 0.61, y + 0.04);
      tick(a, r + 0.066, y + 0.04);
      edges(a + 0.69 / r, r, y + 0.04);
      edges(a - 0.69 / r, r, y + 0.04);
    }
  }
}
arc(13.43, 0.028, 0.072, orange);
arc(12.97, 0.029, 0.04, trim);
arc(10.9, 0.031, 0.028, trim);
for (let j = -3; j <= 3; j++) {
  const a = (j + 0.5) * theta;
  const rail = box(
    Math.sin(a) * 13.68,
    0.42,
    Math.cos(a) * 13.68,
    1.21,
    0.68,
    0.11,
    black,
  );
  rail.rotation.y = a;
}
function canvasMat(
  f: (ctx: CanvasRenderingContext2D) => void,
  W = 2048,
  H = 512,
) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  f(ctx);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  return new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
}
function halo(
  x: number,
  y: number,
  z: number,
  size: number,
  col: string,
  alpha: number,
) {
  const m = canvasMat(
    (ctx) => {
      const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
      grad.addColorStop(0, col);
      grad.addColorStop(0.15, col + "68");
      grad.addColorStop(0.42, col + "27");
      grad.addColorStop(1, col + "00");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
    },
    256,
    256,
  );
  m.blending = T.AdditiveBlending;
  m.opacity = alpha;
  const plane = add(new T.PlaneGeometry(size, size), m, x, y, z);
  plane.quaternion.copy(camera.quaternion);
}
const stage = paint("#16161c");
box(0, 0.79, 0.1, 21.8, 1.6, 10.6, black);
box(0, 1.64, 0.1, 21.8, 0.13, 10.6, stage);
box(0, 1.668, 5.444, 21.78, 0.067, 0.06, orange);
box(0, 1.22, 5.445, 21.78, 0.038, 0.061, glow);
for (let k = -7; k <= 7; k++) box(k * 1.5, 0.6, 5.446, 0.021, 1.16, 0.03, trim);
box(0, 4.24, -4.7, 19.4, 5.19, 0.38, black);
const led = canvasMat((c) => {
  c.fillStyle = "#170e10";
  c.fillRect(0, 0, 2048, 512);
  const gr = c.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, "#250f09");
  gr.addColorStop(0.7, "#882805");
  gr.addColorStop(1, "#ff6318");
  c.fillStyle = gr;
  for (let x = 0; x < 2048; x += 8) {
    const k = 60 + Math.pow(Math.abs(x - 1024) / 1024, 2) * 255;
    const hh = k * (0.7 + 0.28 * Math.sin(x * 0.023) + 0.78 * rnd());
    c.fillRect(x, 512 - hh, 4, hh);
  }
});
add(new T.PlaneGeometry(19, 5.05), led, 0, 4.24, -4.49);
const stageText = canvasMat((ctx) => {
  ctx.font = "bold 127px Arial";
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffdeba";
  ctx.fillText("S   T   A   G   E", 1024, 309);
});
add(new T.PlaneGeometry(15.2, 4), stageText, 0, 4.22, -4.45);
for (const side of [-1, 1]) {
  for (let k = 0; k < 6; k++) {
    const x = side * (11.45 + k * 1.22),
      z = -3.6 + k * 0.72;
    box(x, 3, z, 1.02, 6.4, 0.68, black);
    box(x, 3.2, z + 0.35, 0.095, 5.8, 0.09, k % 2 === 0 ? orange : glow);
    box(x, 2.22, z + 0.45, 0.72, 0.08, 0.09, trim);
    halo(x, 3, z + 0.75, 4, "#fa490e", 0.38);
  }
  for (let k = 0; k < 5; k++) {
    box(side * 9.72, 2.29 + k * 0.62, -1.53, 1.12, 0.57, 0.95, rib);
    box(side * 9.72, 2.31 + k * 0.62, -1.01, 1, 0.38, 0.12, black);
  }
  for (let k = 0; k < 5; k++)
    box(
      side * (9 + k * 0.45),
      0.12 + k * 0.35,
      6.3,
      2.2 - k * 0.28,
      0.22,
      1,
      base,
    );
  for (let j = 0; j < 3; j++) {
    const x = side * (6.9 + j * 1.34);
    box(x, 1.92, 4.78, 0.72, 0.41, 0.5, black);
    box(x, 2.11, 4.84, 0.384, 0.08, 0.37, glow);
    halo(x, 2.24, 4.81, 4.85, "#ff7726", 0.55);
  }
}
for (let k = 0; k <= 16; k++) {
  const x = k * 1.42 - 11.36;
  box(x, 1.88, -3.97, 0.45, 0.39, 0.29, black);
  box(x, 2.13, -3.97, 0.29, 0.1, 0.21, glow);
  halo(x, 2.3, -3.55, 5.4, "#ff580c", 0.57);
}
const cone = canvasMat(
  (ctx) => {
    for (let i = 0; i < 512; i++) {
      const g = ctx.createLinearGradient(0, 0, 512, 0),
        t = i / 512;
      const width = 0.037 + t * 0.455;
      for (let j = 0; j <= 40; j++) {
        const x = j / 40;
        const opacity =
          Math.exp(-3 * Math.pow((x - 0.5) / width, 2)) * (1 - 0.97 * t) ** 1.8;
        g.addColorStop(x, "rgba(255,114,42," + opacity + ")");
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, i, 512, 1);
    }
  },
  512,
  512,
);
cone.blending = T.AdditiveBlending;
cone.opacity = 0.64;
for (const side of [-1, 1])
  for (let j = 0; j < 4; j++) {
    const a = side * (5.85 + j * 1.35);
    const pos = new T.Vector3(a, 2.17, -3.4);
    const tilt = side * (0.46 + j * 0.24);
    const dir = new T.Vector3(
      Math.sin(tilt),
      Math.cos(tilt) * 0.68,
      -Math.cos(tilt) * 0.72,
    );
    const b = add(new T.PlaneGeometry(5, 15), cone, 0, 0, 0);
    b.quaternion.copy(camera.quaternion);
    b.rotateZ(-tilt);
    b.position.copy(pos.addScaledVector(dir, 7.5));
  }
halo(0, 2, -3, 43, "#f44b0a", 0.24);
const selected = centers[0];
halo(selected.x, selected.y + 1, selected.z + 0.55, 5.3, "#ff5300", 0.77);
for (let k = -4; k <= 4; k++)
  box(k * 2.4, 1.712, 0.17, 0.023, 0.01, 10.34, rib);
for (let k = 0; k <= 3; k++)
  box(0, 1.711, 4.8 - k * 2.48, 21.63, 0.01, 0.022, rib);
for (const side of [-1, 1]) {
  for (let k = 0; k < 3; k++) {
    const x = side * (4.05 + 2.05 * k);
    const beam = cone.clone();
    beam.opacity = 0.17;
    const a = add(new T.PlaneGeometry(5.5, 24), beam, x, 1, 6);
    a.quaternion.copy(camera.quaternion);
    a.rotateZ(Math.PI + side * (0.52 + k * 0.21));
    const dir = new T.Vector3(0, 12, 0).applyQuaternion(a.quaternion);
    a.position.set(x, 0.6, -3.1).sub(dir);
  }
}
renderer.render(scene, camera);
(window as any).ready = true;
