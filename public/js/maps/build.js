import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, paint, add, paint_canvas } from '../helpers.js';
import town from './town/view.js';
import desert from './desert/view.js';
import snow from './snow/view.js';
import forest from './forest/view.js';
import { detail, surfaced } from '../graphics.js';
const views = { town, desert, snow, forest };
// broken tiles indoors
const tiles = paint_canvas(256, (ctx, size) => {
  ctx.fillStyle = '#6d655c';
  ctx.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 64) for (let y = 0; y < size; y += 64) {
    ctx.fillStyle = `hsl(32, 14%, ${50 + Math.random() * 14}%)`;
    ctx.fillRect(x + 2, y + 2, 60, 60);
    if (Math.random() > 0.55) continue;
    ctx.strokeStyle = '#5a5249';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + Math.random() * 60, y + 2);
    ctx.lineTo(x + 20 + Math.random() * 24, y + 20 + Math.random() * 24);
    ctx.lineTo(x + Math.random() * 60, y + 62);
    ctx.stroke();
  }
});
tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
tiles.repeat.set(2, 2);

function homes(world) {
  const floor = new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.9 });
  const slate = paint(0x8c3f30), brick = paint(0x6e4a3c), profile = new THREE.Shape();
  // two slopes that curve up to one ridge
  const slope = x => 4.2 * (1 - Math.abs(x) / 9) ** 1.5;
  profile.moveTo(-9, 0);
  for (let x = -9; x <= 9; x += 0.75) profile.lineTo(x, slope(x) + 0.25);
  profile.lineTo(9, 0);
  const roof = new THREE.ExtrudeGeometry(profile, { depth: 17.4, bevelEnabled: false }).translate(0, 0, -8.7);
  for (const h of world.houses) {
    add(new THREE.PlaneGeometry(15.6, 15.6), floor, h.x, 0.07, h.z).rotation.x = -Math.PI / 2;
    if (h.roof || h.igloo) continue;
    const top = h.stories * world.floor_height;
    add(roof, slate, h.x, top, h.z);
    add(new THREE.BoxGeometry(1.3, 3.4, 1.3), brick, h.x + 3.6, top + 2.4, h.z - 4);
    add(new THREE.BoxGeometry(1.6, 0.3, 1.6), slate, h.x + 3.6, top + 4.2, h.z - 4);
  }
}

const loader = new THREE.TextureLoader(), loaded = {};
function photo(file, colour) {
  return loaded[file] ||= loader.load(`/assets/env/${file}`, t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (colour) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; });
}
export function build(world) {
  const first = scene.children.length, view = views[world.name];
  add(new THREE.PlaneGeometry(500, 500), view.ground(), 0, 0, 0).rotation.x = -Math.PI / 2;
  if (view.roads) for (const along of [true, false]) add(new THREE.PlaneGeometry(along ? 230 : 6, along ? 6 : 230), paint(0x55565a), 0, along ? 0.03 : 0.04, along ? 22 : -22).rotation.x = -Math.PI / 2;
  const materials = surfaced(view.materials());
  // real wood on the upper floors, and bumps that catch the light on every wall
  if (materials.floor) Object.assign(materials.floor, { map: photo('hardwood2_diffuse.jpg', true), bumpMap: photo('hardwood2_bump.jpg'), bumpScale: 2, roughness: 0.55 });
  for (const [kind, m] of Object.entries(materials)) if (kind.startsWith('wall') && m.map && !m.normalMap) { m.bumpMap = m.map; m.bumpScale = 3; }
  // one merged mesh per material keeps draw calls low
  for (const kind in materials) {
    const parts = world.boxes.filter(b => b.kind === kind).map(b => {
      const geometry = new THREE.BoxGeometry(b.w, b.h, b.d), uv = geometry.attributes.uv, normal = geometry.attributes.normal;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (normal.getX(i) ? b.d : b.w) / 3, uv.getY(i) * (normal.getY(i) ? b.d : b.h) / 3);
      return geometry.translate(b.x, b.y + b.h / 2, b.z);
    });
    if (parts.length) add(mergeGeometries(parts), materials[kind], 0, 0, 0);
  }
  view.decorate(world);
  homes(world);
  detail(world, materials);
  for (let i = 0; i < 30; i++) add(new THREE.SphereGeometry(1, 20, 12), paint(view.hills[i % view.hills.length]), Math.cos(i / 30 * 6.283) * 280, -2, Math.sin(i / 30 * 6.283) * 280).scale.set(40, 20 + i % 4 * 8, 40);
  return scene.children.slice(first);
}
