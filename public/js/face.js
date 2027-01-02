// lips for every character, and matte materials so nobody looks like plastic
import * as THREE from 'three';
export function face(model, head) {
  model.updateMatrixWorld(true);
  const eyes = new THREE.Box3(), point = new THREE.Vector3();
  model.traverse(o => {
    if (!o.isMesh) return;
    for (const m of [o.material].flat()) {
      Object.assign(m, { roughness: 1, metalness: 0, envMapIntensity: 0.3 });
      if (!/eye/i.test(m.name) || /brow/i.test(m.name)) continue;
      for (let i = 0; i < o.geometry.attributes.position.count; i++) eyes.expandByPoint(o.getVertexPosition(i, point).applyMatrix4(o.matrixWorld));
    }
  });
  const at = eyes.isEmpty() ? head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.05, 0.16)) : new THREE.Vector3((eyes.min.x + eyes.max.x) / 2, eyes.min.y - (model.userData.female ? 0.085 : 0.075), eyes.max.z);
  const lips = new THREE.Group(), red = new THREE.MeshStandardMaterial({ color: 0x9e6258, roughness: 0.8 });
  for (const [y, h] of [[0.0038, 0.0035], [-0.0042, 0.0048]]) {
    const lip = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), red);
    lip.scale.set(0.028, h, 0.009);
    lip.position.y = y;
    lips.add(lip);
  }
  model.add(lips);
  lips.position.copy(model.worldToLocal(at));
  lips.scale.divide(model.scale);
  lips.updateMatrixWorld(true);
  head.attach(lips);
}
