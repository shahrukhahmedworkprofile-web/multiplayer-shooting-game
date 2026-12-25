import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, paint_canvas } from '../helpers.js';
export const helper = new THREE.Object3D();
export function scatter(geometry, color, spots, place) {
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true }), spots.length);
  spots.forEach((spot, i) => { helper.rotation.set(0, i * 2.4, 0); helper.scale.setScalar(1); place(spot, i); helper.updateMatrix(); mesh.setMatrixAt(i, helper.matrix); });
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}
export const set = (x, y, z, s = 1, sy = s) => { helper.position.set(x, y, z); helper.scale.set(s, sy, s); };
export function leaf_card(color) {
  const map = paint_canvas(128, ctx => {
    for (let i = 0; i < 230; i++) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 54;
      ctx.fillStyle = `hsl(${color[0] + Math.random() * 16 - 8},${color[1]}%,${color[2] + Math.random() * 18 - 9}%)`;
      ctx.beginPath();
      ctx.ellipse(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 9, 4, Math.random() * 3.14, 0, 6.29);
      ctx.fill();
    }
  });
  return new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
}
export function crown(count, shape, size) {
  return mergeGeometries(Array.from({ length: count }, (_, i) => {
    const [x, y, z, k = 1] = shape(i / count, i * 2.4);
    const card = new THREE.PlaneGeometry(size * k, size * k).rotateX(Math.random() * 2 - 1).rotateY(Math.random() * 6.28).translate(x, y, z);
    const n = card.attributes.normal, up = new THREE.Vector3(x, Math.abs(y) + 1, z).normalize();
    for (let j = 0; j < n.count; j++) n.setXYZ(j, up.x, up.y, up.z);
    return card;
  }));
}
export const ball = radius => () => { const p = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(radius * (0.5 + Math.random() * 0.5)); return [p.x, p.y * 0.7, p.z]; };
export const pine = (t, a) => [Math.cos(a) * 2.3 * (1 - t), t * 6 - 2.5, Math.sin(a) * 2.3 * (1 - t), 1.15 - t * 0.6];
export function foliage(geometry, material, spots, place) {
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  spots.forEach((spot, i) => { helper.rotation.set(0, i * 2.4, 0); place(spot); helper.updateMatrix(); mesh.setMatrixAt(i, helper.matrix); });
  mesh.castShadow = true;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: material.map, alphaTest: 0.5 });
  scene.add(mesh);
}
