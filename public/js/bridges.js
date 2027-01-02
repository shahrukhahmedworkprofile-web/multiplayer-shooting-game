// three wooden bridges, flush with the ground on both banks
import * as THREE from 'three';
export function build_bridges(group, world) {
  const wood = new THREE.TextureLoader().load('/assets/env/hardwood2_diffuse.jpg', t => t.colorSpace = THREE.SRGBColorSpace);
  const plank = new THREE.MeshStandardMaterial({ map: wood, color: 0xb98a5c, roughness: 0.9 }), dark = new THREE.MeshStandardMaterial({ color: 0x5a3b22, roughness: 0.95 });
  for (const bridge of world.bridges) {
    const { width, length } = bridge, rise = z => world.lift(bridge.x, bridge.z + Math.max(-length / 2 + 0.01, Math.min(length / 2 - 0.01, z)));
    const part = (w, h, d, x, y, z, material = dark) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(bridge.x + x, y + rise(z), bridge.z + z);
      mesh.rotation.x = -Math.atan2(rise(z + d / 2) - rise(z - d / 2), d);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    };
    for (let z = -length / 2; z < length / 2 - 0.1; z += 0.5) {
      part(width, 0.14, 0.52, 0, -0.07, z + 0.25, plank);
      for (const x of [-width / 2 + 0.3, 0, width / 2 - 0.3]) part(0.4, 0.3, 0.52, x, -0.28, z + 0.25);
      for (const x of [-width / 2 + 0.12, width / 2 - 0.12]) { part(0.18, 0.14, 0.52, x, 0.93, z + 0.25); part(0.1, 0.1, 0.52, x, 0.52, z + 0.25); }
    }
    for (const x of [-width / 2 + 0.12, width / 2 - 0.12]) {
      for (let z = -length / 2 + 0.5; z <= length / 2; z += 3) part(0.22, 0.95, 0.22, x, 0.48, z);
      for (const z of [-7.4, 7.4]) part(0.45, 3.2, 0.45, x, -1.9, z);
    }
  }
}
