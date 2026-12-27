import * as THREE from 'three';
import { photo, pixels, paint, add } from '../../helpers.js';
import { helper, scatter, set, leaf_card, crown, ball, pine, foliage } from '../nature.js';
export default {
  ground: () => paint(0xe3c27e), hills: [0xd9b06a, 0xcf9f58],
  materials: () => { const wall = pixels(['#d8b06a', '#cfa45c', '#e0bb78'], '#b48a48'); return { wall0: wall, wall1: wall, wall2: wall, floor: pixels(['#b98f4e', '#ad8244']), stair: pixels(['#b98f4e', '#ad8244']), roof: pixels(['#d8b06a', '#cfa45c', '#e0bb78'], '#b48a48') }; },
  decorate(world) {
    const trees = world.trees, rocks = world.rocks;
    const green = 0x3f7d3a;
    scatter(new THREE.CylinderGeometry(0.4, 0.45, 4, 10), green, trees, t => set(t.x, 2, t.z));
    for (const side of [-1, 1]) {
      scatter(new THREE.CylinderGeometry(0.22, 0.22, 1, 8).rotateZ(Math.PI / 2), green, trees, t => set(t.x + side * 0.7, 2 + side * 0.3, t.z, 1));
      scatter(new THREE.CapsuleGeometry(0.23, 1.2, 4, 8), green, trees, t => set(t.x + side * 1.15, 2.8 + side * 0.3, t.z, 1));
    }
    scatter(new THREE.DodecahedronGeometry(1.25), 0xb5804a, rocks, r => set(r.x, r.s * 0.7, r.z, r.s));
    for (const h of world.houses.filter(h => !h.roof)) add(new THREE.SphereGeometry(5, 24, 12, 0, 7, 0, Math.PI / 2), paint(0xd2a760), h.x, h.stories * world.floor_height, h.z);
  }
};
