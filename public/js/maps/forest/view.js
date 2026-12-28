import * as THREE from 'three';
import { photo, pixels, paint, add } from '../../helpers.js';
import { helper, scatter, set, leaf_card, crown, ball, pine, foliage } from '../nature.js';
export default {
  ground: () => paint(0x3f5a2a), hills: [0x24472a, 0x2f5530],
  materials: () => { const wall = pixels(['#6b4a2e', '#5d3f26'], '#3b2716'); return { wall0: wall, wall1: wall, wall2: wall, floor: pixels(['#8a6a44', '#7c5e3a']), stair: pixels(['#8a6a44', '#7c5e3a']), roof: pixels(['#3f5b33', '#355029']) }; },
  decorate(world) {
    const trees = world.trees, rocks = world.rocks;
    scatter(new THREE.CylinderGeometry(0.65, 0.95, 12, 8), 0x4d3521, trees, t => set(t.x, 6, t.z));
    foliage(crown(110, ball(3), 2), leaf_card([125, 45, 24]), trees, t => set(t.x, 12, t.z, t.s * 1.35));
    foliage(crown(45, ball(1.25), 1), leaf_card([95, 50, 26]), world.bushes, b => set(b.x, b.s * 0.75, b.z, b.s));
    scatter(new THREE.DodecahedronGeometry(1.25), 0x5f6b55, rocks, r => set(r.x, r.s * 0.7, r.z, r.s));
    for (const h of world.houses.filter(h => !h.roof)) add(new THREE.ConeGeometry(12, 4, 4).rotateY(Math.PI / 4), paint(0x5a2f22), h.x, h.stories * world.floor_height + 2, h.z);
  }
};
