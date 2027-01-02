// Forest river and far waterfall, breakable window glass, smoother shapes, stone textures, sun glow.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { build_bridges } from './bridges.js';

const RIVER_WIDTH = 14, WATER = -0.8;
import { pond, pond_dip } from './graphics.js';
let river = null, group = new THREE.Group(), panes = [], shards = [], sun_glow;
const waves = new THREE.TextureLoader().load('/assets/env/waternormals.jpg', t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; });
waves.wrapS = waves.wrapT = THREE.RepeatWrapping;

export const river_distance = (x, z) => river && x > river.from ? Math.abs(z - river.z(x)) : 1e9;
export const in_river = (x, z) => river_distance(x, z) < RIVER_WIDTH / 2;

// a height pattern turned into colour and a true normal map
function stone() {
  const size = 256, height = new Float32Array(size * size);
  for (let k = 0; k < 900; k++) {
    const cx = Math.random() * size, cy = Math.random() * size, r = 3 + Math.random() * 14, h = Math.random() - 0.4;
    for (let y = -r | 0; y < r; y++) for (let x = -r | 0; x < r; x++) if (x * x + y * y < r * r)
      height[((cy + y + size) % size | 0) * size + ((cx + x + size) % size | 0)] += h * (1 - (x * x + y * y) / (r * r)) * 0.35;
  }
  const make = pixel => {
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size }), ctx = canvas.getContext('2d'), image = ctx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) image.data.set([...pixel(i), 255], i * 4);
    ctx.putImageData(image, 0, 0);
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  const map = make(i => { const c = 108 + height[i] * 70; return [c, c - 3, c - 9]; });
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = make(i => [128 - (height[(i + 1) % height.length] - height[i]) * 500, 128 + (height[(i + size) % height.length] - height[i]) * 500, 255]);
  return new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.95 });
}
const rock = stone();
const round_rock = new THREE.IcosahedronGeometry(1, 3);
round_rock.setAttribute('normal', round_rock.attributes.position.clone());

export function smooth(objects) {
  for (const object of objects) object.traverse?.(o => {
    if (!o.isMesh) return;
    const p = o.geometry.parameters;
    if (o.geometry.type === 'DodecahedronGeometry' && p.radius > 0.5) { o.geometry = round_rock.clone().scale(p.radius, p.radius, p.radius); o.material = rock; }
    if (o.geometry.type === 'CylinderGeometry' && p.radialSegments > 4 && p.radialSegments < 12) o.geometry = new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, 18);
    for (const m of [o.material].flat()) if (m.flatShading) { m.flatShading = false; m.needsUpdate = true; }
  });
}

// average the normals of a character so its faces blend into each other
export function soften(model) {
  model.traverse(o => {
    if (!o.isMesh) return;
    const at = o.geometry.attributes.position, normal = o.geometry.attributes.normal, sums = new Map(), keys = [];
    for (let i = 0; i < at.count; i++) {
      const key = `${at.getX(i).toFixed(3)},${at.getY(i).toFixed(3)},${at.getZ(i).toFixed(3)}`;
      keys.push(key);
      if (!sums.has(key)) sums.set(key, new THREE.Vector3());
      sums.get(key).add(new THREE.Vector3().fromBufferAttribute(normal, i));
    }
    keys.forEach((key, i) => { const n = sums.get(key).clone().normalize(); normal.setXYZ(i, n.x, n.y, n.z); });
    normal.needsUpdate = true;
  });
}

function river_path(world) {
  let best = 0, room = -1;
  for (let z = -100; z <= 100; z += 4) {
    const gap = Math.min(...world.houses.map(h => Math.abs(h.z - z - 9 * Math.sin(h.x / 38))));
    if (gap > room) { room = gap; best = z; }
  }
  return x => best + 9 * Math.sin(x / 38);
}

// long soft streaks that show which way water runs
function streaks(across) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), ctx = canvas.getContext('2d');
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.5})`;
    const x = Math.random() * 256, y = Math.random() * 256, long = 14 + Math.random() * 60;
    for (const wrap of [-256, 0]) across ? ctx.fillRect(x + wrap, y, long, 1.5) : ctx.fillRect(x, y + wrap, 2, long);
  }
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// a flat strip that follows the river
function ribbon(world, width, height, material, tile = 9) {
  const z = x => world.river(x), from = -world.half_size - 30, to = world.half_size + 20, steps = 220, points = [], uv = [], index = [];
  for (let i = 0; i <= steps; i++) {
    const x = from + (to - from) * i / steps;
    for (const side of [-1, 1]) { points.push(x, height, z(x) + side * width / 2); uv.push(x / tile, side * 0.5); }
    if (i < steps) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  group.add(new THREE.Mesh(geometry, material));
}

// bend the flat ground and roads down into the river bed, and clear grass out of it
function drape(world, objects) {
  const bank = [];
  for (let x = -world.half_size - 40; world.river && x <= world.half_size + 20; x += 3) bank.push(world.river(x));
  const middle = world.river ? (Math.min(...bank) + Math.max(...bank)) / 2 : 0, low = Math.min(...bank) - 6, high = Math.max(...bank) + 6, matrix = new THREE.Matrix4(), spot = new THREE.Vector3();
  for (const o of objects) {
    if (o.isInstancedMesh) {
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, matrix);
        spot.setFromMatrixPosition(matrix);
        if (spot.y < 2 && world.river_gap(spot.x, spot.z) < 9) o.setMatrixAt(i, matrix.makeScale(0, 0, 0));
        else if (spot.y < 1 && !o.userData.dipped && pond_dip(spot.x, spot.z)) o.setMatrixAt(i, matrix.setPosition(spot.x, spot.y - pond_dip(spot.x, spot.z), spot.z));
      }
      o.instanceMatrix.needsUpdate = true;
      o.userData.dipped = true;
      continue;
    }
    const p = o.geometry?.parameters;
    if (o.geometry?.type !== 'PlaneGeometry' || Math.max(p.width, p.height) < 50) continue;
    const c = o.position.clone(), points = [], uv = [], index = [], xs = [], zs = [];
    // finer squares around the pond so its edge is smooth
    for (let x = -p.width / 2; x < p.width / 2; x += Math.abs(c.x + x - pond.x) < 11 ? 0.5 : 3) xs.push(x);
    xs.push(p.width / 2);
    for (let z = c.z - p.height / 2; z < c.z + p.height / 2; z += Math.abs(z - pond.z) < 16 ? 0.5 : z > low - 8 && z < high ? 0.7 : 8) zs.push(z);
    zs.push(c.z + p.height / 2);
    if (world.river) for (const gap of [-8.5, -8, -5, 5, 8, 8.5]) zs.push(middle + gap);
    zs.sort((a, b) => a - b);
    // rows near the river curve with it, so ground and bank share the same edges
    const curve = (x, z) => world.river ? z + (world.river(x) - middle) * Math.max(0, Math.min(1, (30 - Math.abs(z - middle)) / 16)) : z;
    for (const row of zs) for (const x of xs) {
      const z = curve(c.x + x, row);
      points.push(x, world.terrain(c.x + x, z) - pond_dip(c.x + x, z), z - c.z);
      uv.push((x + p.width / 2) / p.width, 1 - (z - c.z + p.height / 2) / p.height);
    }
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
      const k = j * xs.length + i;
      index.push(k, k + xs.length, k + 1, k + 1, k + xs.length, k + xs.length + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    o.geometry = geometry;
    o.rotation.x = 0;
  }
}

// earth banks from the grass down into the water, with stones along the waterline
function add_banks(world) {
  const from = -world.half_size - 30, to = world.half_size + 20, steps = 220, gaps = [5, 6, 7.2, 7.7, 8.05, 8.5];
  const shades = [0x5b4a32, 0x6b5636, 0x7d6540, 0x9a7f52, 0x7a6a3c, 0x5f7a35].map(c => new THREE.Color(c));
  const earth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), stones = [];
  for (const side of [-1, 1]) {
    const points = [], colours = [], index = [];
    for (let i = 0; i <= steps; i++) {
      const x = from + (to - from) * i / steps;
      gaps.forEach((gap, k) => {
        const z = world.river(x) + side * gap;
        points.push(x, world.terrain(x, z) + 0.012, z);
        const shade = 0.9 + Math.random() * 0.2;
        colours.push(shades[k].r * shade, shades[k].g * shade, shades[k].b * shade);
      });
      if (i < steps) for (let k = 0; k < gaps.length - 1; k++) {
        const a = i * gaps.length + k, b = a + gaps.length;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
      for (let n = 0; n < 2; n++) {
        const sx = x + Math.random() * 2, gap = 6.9 + Math.random() * 1.2;
        if (!world.on_bridge(sx, world.river(sx))) stones.push([sx, world.river(sx) + side * gap]);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, earth);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  const pebbles = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.22), new THREE.MeshStandardMaterial({ color: 0x8b8578, roughness: 1, flatShading: true }), stones.length), dummy = new THREE.Object3D();
  stones.forEach(([x, z], i) => {
    dummy.position.set(x, world.terrain(x, z) + 0.08, z);
    dummy.rotation.set(i, i * 2.4, 0);
    dummy.scale.set(0.5 + Math.random(), 0.4 + Math.random() * 0.5, 0.5 + Math.random());
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
  });
  group.add(pebbles);
}

function add_river(world, built) {
  build_bridges(group, world);
  river = { z: world.river, from: -world.half_size - 30 };
  add_banks(world);
  const bed = rock.clone();
  bed.color.set(0x8a7a58);
  ribbon(world, 10, -2.96, bed, 3);
  ribbon(world, 14.9, WATER, new THREE.MeshStandardMaterial({ color: 0x1f6f78, roughness: 0.06, metalness: 0.5, transparent: true, opacity: 0.82, normalMap: waves, depthWrite: false }));
  const flow = streaks(true), falling = streaks(false);
  ribbon(world, 14.7, WATER + 0.02, new THREE.MeshBasicMaterial({ map: flow, transparent: true, opacity: 0.45, depthWrite: false }), 14);
  // a green hill with a steep face, and water pouring over it into the river
  const from = river.from, mid = world.river(from), top = 36;
  const hill = new THREE.PlaneGeometry(130, 260, 90, 130).rotateX(-Math.PI / 2);
  const at = hill.attributes.position, colours = [], dark = new THREE.Color(0x2f5d27), light = new THREE.Color(0x6f9c3d), shade = new THREE.Color();
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i) + from - 66, z = at.getZ(i) + mid;
    const face = THREE.MathUtils.smoothstep(from - 1 - x, 0, 11), side = Math.exp(-(((z - mid) / 75) ** 2));
    const bumps = Math.sin(x * 0.19) * Math.cos(z * 0.13) * 2.5 + Math.sin(x * 0.07 + z * 0.09) * 4;
    const gully = Math.abs(z - mid) < 5 ? 2 * (1 - Math.abs(z - mid) / 5) : 0;
    const height = face * Math.max(0, top * side + bumps * Math.min(1, Math.abs(z - mid) / 14) - gully) - (1 - face) * 0.6;
    at.setXYZ(i, x, height, z);
    shade.copy(dark).lerp(light, THREE.MathUtils.clamp(height / top + bumps * 0.07 + Math.random() * 0.15, 0, 1));
    colours.push(shade.r, shade.g, shade.b);
  }
  hill.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  hill.computeVertexNormals();
  group.add(new THREE.Mesh(hill, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.3 })));
  const sheet = (width, lift, opacity) => {
    const geometry = new THREE.PlaneGeometry(1, 1, 8, 30), p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const across = p.getX(i), t = 0.5 - p.getY(i), spread = width * (1 + t * 0.5);
      p.setXYZ(i, from - 12 + 13 * t + lift, (top - 1.5) * (1 - t * t) - 0.3, mid + across * spread);
    }
    geometry.computeVertexNormals();
    group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xdff4ff, map: falling, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide })));
  };
  sheet(13, 0, 0.95);
  sheet(10, 0.8, 0.8);
  sheet(15, -0.5, 0.45);
  const puff = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), ctx = puff.getContext('2d');
  const soft = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  soft.addColorStop(0, 'rgba(255,255,255,0.7)');
  soft.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = soft;
  ctx.fillRect(0, 0, 64, 64);
  const mist = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(puff), transparent: true, depthWrite: false });
  for (let i = 0; i < 26; i++) {
    const cloud = new THREE.Sprite(mist);
    cloud.position.set(from + Math.random() * 6, Math.random() * 3, mid + (Math.random() - 0.5) * 14);
    cloud.scale.setScalar(3 + Math.random() * 6);
    group.add(cloud);
  }
  group.userData = { flow, falling };
}

// domes of ice blocks over the small snow houses
function add_igloos(world) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 256 }), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e9f4fb';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#9fbdd1';
  ctx.lineWidth = 3;
  for (let row = 0; row < 8; row++) for (let col = 0; col < 17; col++) ctx.strokeRect(col * 32 - (row % 2) * 16, row * 32, 32, 32);
  const ice = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(canvas), roughness: 0.8, side: THREE.DoubleSide });
  ice.map.colorSpace = THREE.SRGBColorSpace;
  for (const h of world.houses.filter(h => h.igloo)) {
    // closed rounded top; the doorway is cut only from the lower part
    const lower = new THREE.Mesh(new THREE.SphereGeometry(7.6, 48, 6, Math.PI / 2 + 0.28, Math.PI * 2 - 0.56, Math.PI * 0.35, Math.PI * 0.15), ice);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(7.6, 48, 16, 0, Math.PI * 2, 0, Math.PI * 0.35), ice);
    for (const dome of [lower, cap]) { dome.scale.y = 1.2; dome.position.set(h.x, 0, h.z); dome.castShadow = dome.receiveShadow = true; group.add(dome); }
    const lintel = 1.2 * 7.6 * Math.cos(Math.PI * 0.35), tunnel = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.25, 2.4, 24, 1, true, Math.PI / 2, Math.PI), ice);
    tunnel.rotation.x = Math.PI / 2;
    tunnel.scale.z = (lintel - 0.4) / 2.25;
    tunnel.position.set(h.x, 0.4, h.z + 7.9);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.28, 10, 24, Math.PI), ice);
    arch.scale.y = tunnel.scale.z;
    arch.position.set(h.x, 0.4, h.z + 9.1);
    group.add(tunnel, arch);
    for (const side of [-1, 1]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.6, 2.7), ice);
      jamb.position.set(h.x + side * 2.25, 0.25, h.z + 7.9);
      group.add(jamb);
    }
    const step = new THREE.Mesh(new THREE.BoxGeometry(5, 0.12, 3.4), new THREE.MeshStandardMaterial({ color: 0xc9dbe8, roughness: 0.9 }));
    step.position.set(h.x, 0.05, h.z + 8);
    group.add(step);
  }
}

export function build_scenery(scene, world, built) {
  scene.remove(group);
  group = new THREE.Group();
  scene.add(group);
  river = null;
  smooth(built);
  drape(world, built);
  if (world.river) add_river(world, built);
  add_igloos(world);
  const clear_glass = new THREE.MeshStandardMaterial({ color: 0xbfe4ff, roughness: 0.04, metalness: 0.9, transparent: true, opacity: 0.2, depthWrite: false });
  panes = world.glass.map(g => {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(g.w, g.h), clear_glass);
    pane.position.set(g.x, g.y + g.h / 2, g.z);
    group.add(pane);
    return pane;
  });
  make_mirrors();
  sun_glow = new THREE.Group();
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), ctx = canvas.getContext('2d');
  const fade = ctx.createRadialGradient(128, 128, 4, 128, 128, 128);
  fade.addColorStop(0, 'rgba(255,246,214,0.9)');
  fade.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 12; i++) { ctx.save(); ctx.translate(128, 128); ctx.rotate(i * 0.52 + Math.random() * 0.2); ctx.fillStyle = 'rgba(255,240,200,0.07)'; ctx.fillRect(0, -3, 128, 6); ctx.restore(); }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
  glow.scale.setScalar(150);
  sun_glow.add(glow);
  group.add(sun_glow);
}

export function break_glass(index, world, scene) {
  const g = world.glass[index], pane = panes[index];
  if (!g || !pane?.visible) return false;
  g.broken = true;
  pane.visible = false;
  // jagged pieces stay in the frame
  const points = [];
  for (let i = 0; i < 22; i++) {
    const along = Math.random() - 0.5, edge = i % 4, deep = 0.25 + Math.random() * 0.8;
    const a = edge < 2 ? [along * g.w, edge ? g.h / 2 : -g.h / 2] : [edge === 2 ? g.w / 2 : -g.w / 2, along * g.h];
    const b = edge < 2 ? [a[0] + 0.4, a[1]] : [a[0], a[1] + 0.5];
    const c = [a[0] * (1 - deep / g.w), a[1] * (1 - deep / g.h)];
    for (const [x, y] of [a, b, c]) points.push(Math.max(-g.w / 2, Math.min(g.w / 2, x)), Math.max(-g.h / 2, Math.min(g.h / 2, y)), 0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const jagged = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.45, side: THREE.DoubleSide }));
  jagged.position.copy(pane.position);
  group.add(jagged);
  return true;
}

let mirrors = [];
function make_mirrors() {
  mirrors.forEach(m => m.dispose());
  mirrors = [0, 1].map(() => {
    const mirror = new Reflector(new THREE.PlaneGeometry(1, 1), { textureWidth: 384, textureHeight: 384, color: 0x9fc4dd });
    mirror.material.fragmentShader = mirror.material.fragmentShader.replace(/,\s*1\.0\s*\);/, ', 0.3 );');
    mirror.material.transparent = true;
    mirror.material.depthWrite = false;
    mirror.visible = false;
    group.add(mirror);
    return mirror;
  });
}
function move_mirrors(camera) {
  const on = document.querySelector('#quality')?.value !== 'low' && !document.body.classList.contains('mobile');
  const near = on ? panes.filter(p => p.visible && p.position.distanceTo(camera.position) < 16).sort((a, b) => a.position.distanceTo(camera.position) - b.position.distanceTo(camera.position)) : [];
  mirrors.forEach((mirror, i) => {
    const pane = near[i];
    mirror.visible = !!pane;
    if (!pane) return;
    const side = camera.position.z > pane.position.z ? 1 : -1;
    mirror.position.copy(pane.position);
    mirror.position.z += side * 0.03;
    mirror.rotation.y = side > 0 ? 0 : Math.PI;
    mirror.scale.set(pane.geometry.parameters.width, pane.geometry.parameters.height, 1);
  });
}

export function move_scenery(camera, sun, dt) {
  move_mirrors(camera);
  waves.offset.x -= dt * 0.05;
  const { flow, falling } = group.userData;
  if (flow) {
    flow.offset.x -= dt * 0.3; // downstream, away from the fall
    falling.offset.y += dt * 1.4;
  }
  if (!sun_glow) return;
  sun_glow.position.copy(sun.position).sub(sun.target.position).normalize().multiplyScalar(420).add(camera.position);
  sun_glow.visible = sun.intensity > 0.9;
}
