import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, paint, add } from '../helpers.js';
import town from './town/view.js';
import desert from './desert/view.js';
import snow from './snow/view.js';
import forest from './forest/view.js';
import { detail, surfaced } from '../graphics.js';
const views = { town, desert, snow, forest };
export function build(world) {
  const first = scene.children.length, view = views[world.name];
  add(new THREE.PlaneGeometry(500, 500), view.ground(), 0, 0, 0).rotation.x = -Math.PI / 2;
  if (view.roads) for (const along of [true, false]) add(new THREE.PlaneGeometry(along ? 230 : 6, along ? 6 : 230), paint(0x55565a), 0, along ? 0.03 : 0.04, along ? 22 : -22).rotation.x = -Math.PI / 2;
  const materials = surfaced(view.materials());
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
  detail(world, materials);
  for (let i = 0; i < 30; i++) add(new THREE.SphereGeometry(1, 20, 12), paint(view.hills[i % view.hills.length]), Math.cos(i / 30 * 6.283) * 280, -2, Math.sin(i / 30 * 6.283) * 280).scale.set(40, 20 + i % 4 * 8, 40);
  return scene.children.slice(first);
}
