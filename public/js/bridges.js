// three wooden bridges, flush with the ground on both banks
import * as THREE from 'three';
export function build_bridges(group, world) {
  const wood = new THREE.TextureLoader().load('/assets/env/hardwood2_diffuse.jpg', t => t.colorSpace = THREE.SRGBColorSpace);
  const plank = new THREE.MeshStandardMaterial({ map: wood, color: 0xb98a5c, roughness: 0.9 }), dark = new THREE.MeshStandardMaterial({ color: 0x5a3b22, roughness: 0.95 });
  for (const bridge of world.bridges) {
    const part = (w, h, d, x, y, z, material = dark) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(bridge.x + x, y, bridge.z + z);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    };
    const { width, length } = bridge;
    for (let z = -length / 2; z < length / 2; z += 0.62) part(width, 0.14, 0.56, 0, -0.01, z + 0.31, plank);
    for (const x of [-width / 2 + 0.3, 0, width / 2 - 0.3]) part(0.4, 0.4, length, x, -0.28, 0);
    for (const x of [-width / 2 + 0.12, width / 2 - 0.12]) {
      for (let z = -length / 2 + 0.5; z <= length / 2; z += 3) part(0.22, 1.1, 0.22, x, 0.6, z);
      part(0.16, 0.16, length, x, 1.15, 0);
      for (const z of [-4.5, 0, 4.5]) part(0.45, 3.2, 0.45, x, -1.8, z);
    }
  }
}
