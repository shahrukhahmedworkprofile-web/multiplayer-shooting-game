// flower gardens: planted rows with paths, mixed flowers, tall spikes and shrubs that still hide a crouching player
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, add, paint } from '../helpers.js';
import { leaf_card, crown, ball } from './nature.js';

const time = { value: 0 }, dummy = new THREE.Object3D();
// the tops move a little, the roots stay
function sway(material) {
  material.onBeforeCompile = shader => {
    shader.uniforms.time = time;
    shader.vertexShader = 'uniform float time;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ntransformed.x += sin(time * 1.6 + instanceMatrix[3].x + instanceMatrix[3].z) * 0.07 * max(position.y, 0.0);');
  };
  return material;
}
function plant(geometry, material, spots) {
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  spots.forEach((p, i) => {
    dummy.position.set(p.x, 0, p.z);
    dummy.rotation.set(0, i * 2.4, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.receiveShadow = true;
  mesh.onBeforeRender = () => time.value = performance.now() / 1000;
  scene.add(mesh);
}
const stem = height => new THREE.CylinderGeometry(0.018, 0.03, height, 4).translate(0, height / 2, 0);
// five petals round a centre
const bloom = (height, size) => mergeGeometries(Array.from({ length: 5 }, (_, i) =>
  new THREE.CircleGeometry(size, 6).scale(1, 0.62, 1).translate(size * 0.85, 0, 0).rotateZ(i * 1.2566).rotateX(-1.25).translate(0, height, 0)));
const centre = (height, size) => new THREE.SphereGeometry(size, 6, 4).translate(0, height + 0.02, 0);
const spike = () => mergeGeometries(Array.from({ length: 14 }, (_, i) =>
  new THREE.IcosahedronGeometry(0.1 - i * 0.004, 0).translate(Math.cos(i * 2.4) * 0.07, 0.8 + i * 0.055, Math.sin(i * 2.4) * 0.07)));
const solid = color => sway(new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide }));

export function flower_gardens(world) {
  if (!world.fields.length) return;
  const colours = [0xe8455a, 0xf7a1c4, 0xffd23f, 0xffffff, 0x8e6ad8, 0xff8a34];
  const flowers = colours.map(() => []), spikes = [[], []], shrubs = [];
  for (const f of world.fields) {
    add(new THREE.PlaneGeometry(f.r * 2, f.r * 2), paint(0x6f9a45), f.x, 0.05, f.z).rotation.x = -Math.PI / 2;
    for (const along of [true, false]) add(new THREE.PlaneGeometry(along ? f.r * 2 : 1.4, along ? 1.4 : f.r * 2), paint(0xc2a878), f.x, along ? 0.08 : 0.09, f.z).rotation.x = -Math.PI / 2;
    for (let i = 0; i < 900; i++) {
      const x = (Math.random() * 2 - 1) * f.r, z = (Math.random() * 2 - 1) * f.r;
      if (Math.abs(x) < 0.9 || Math.abs(z) < 0.9) continue;
      // one colour per row, so the beds read as planted
      const row = Math.floor((z + f.r) / 1.5);
      flowers[(row + (x > 0 ? 3 : 0)) % colours.length].push({ x: f.x + x, z: f.z + z, s: 0.75 + Math.random() * 0.6 });
    }
    for (let i = 0; i < 130; i++) {
      const x = (Math.random() * 2 - 1) * f.r, z = (Math.random() * 2 - 1) * f.r;
      if (Math.abs(x) > 1.2 && Math.abs(z) > 1.2) spikes[i % 2].push({ x: f.x + x, z: f.z + z, s: 0.8 + Math.random() * 0.4 });
    }
    for (let i = 0; i < 44; i++) {
      const t = (i % 11) / 5 - 1, side = i % 4;
      const [x, z] = side < 2 ? [t * f.r, (side ? 1 : -1) * f.r] : [(side === 2 ? 1 : -1) * f.r, t * f.r];
      if (Math.abs(x) > 1.6 && Math.abs(z) > 1.6) shrubs.push({ x: f.x + x, z: f.z + z, s: 0.7 + Math.random() * 0.4 });
    }
  }
  const all = flowers.flat();
  plant(stem(0.62), solid(0x3f7a2c), all);
  plant(crown(5, () => [(Math.random() - 0.5) * 0.4, 0.2 + Math.random() * 0.15, (Math.random() - 0.5) * 0.4], 0.5), leaf_card([102, 48, 32]), all);
  flowers.forEach((spots, i) => plant(bloom(0.63, 0.13), solid(colours[i]), spots));
  plant(centre(0.63, 0.05), solid(0x8a5a12), all);
  plant(stem(0.85), solid(0x3f7a2c), spikes.flat());
  [0x7b5bd0, 0xe75a93].forEach((color, i) => plant(spike(), solid(color), spikes[i]));
  plant(crown(26, ball(0.7), 0.7).translate(0, 0.55, 0), leaf_card([112, 45, 30]), shrubs);
}
