import * as THREE from 'three';
import { photo, pixels, paint, add } from '../../helpers.js';
import { helper, scatter, set, leaf_card, crown, ball, pine, foliage } from '../nature.js';
export default {
  ground: () => paint(0xf1f6fb), hills: [0xe8f0f8, 0xc9d8e8],
  materials: () => { const wall = pixels(['#f4f8fc', '#e6eef6'], '#b9cbdc'); return { wall0: wall, wall1: wall, wall2: wall, floor: pixels(['#9fb6c9', '#93abc0']), stair: pixels(['#9fb6c9', '#93abc0']), roof: pixels(['#f4f8fc', '#e6eef6'], '#b9cbdc') }; },
  decorate(world) {
    const trees = world.trees, rocks = world.rocks;
    scatter(new THREE.CylinderGeometry(0.55, 0.75, 6, 8), 0x4a382a, trees, t => set(t.x, 3, t.z));
    [[3.3, 4.2, 0x2f5a52], [2.5, 6.2, 0x4d7d78], [1.7, 8.1, 0xeef6fb]].forEach(([r, y, color]) => scatter(new THREE.ConeGeometry(r, 3.6, 9), color, trees, t => set(t.x, y, t.z)));
    scatter(new THREE.IcosahedronGeometry(1.25), 0xcfe3f5, rocks, r => set(r.x, r.s * 0.7, r.z, r.s));
    for (const h of world.houses.filter(h => !h.roof && !h.igloo)) add(new THREE.ConeGeometry(12, 5, 4).rotateY(Math.PI / 4), paint(0xffffff), h.x, h.stories * world.floor_height + 2.5, h.z);
  }
};
