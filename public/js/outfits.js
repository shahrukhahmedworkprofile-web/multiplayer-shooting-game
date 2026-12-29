// Outfit upgrades layered on the original rigs: palettes, fitted accessories and no headwear.
import * as THREE from 'three';

const palettes = [
  { Swat: 0x56633a },
  { Worker_Vest: 0xf4f4f4, Worker_Yellow: 0xd92b2b, Brown: 0x25566b, Brown2: 0x2d6a82, LightBrown: 0x3a86a0 },
  { LightBlue: 0x33465e },
  { Suit: 0x222329, Tie: 0x14151a },
  { Pink: 0x8e2f6b },
  { LightGreen: 0x5fbfa8, Green: 0x3d8c7a },
  { Worker_Vest: 0xf47a1f, Worker_Yellow: 0xf5d21f, White: 0x9a9da1, Brown_02: 0x6b5232, Brown2: 0x584228 },
];
// [anchor bone, x, height offset, front (1) or back (-1), width, height, color]
const belt = [['Abdomen', 0, 0, 1, 0.24, 0.05, 0x241c16], ['Abdomen', 0, 0, -1, 0.24, 0.05, 0x241c16], ['Abdomen', 0, 0, 1, 0.06, 0.055, 0x8a8f96]];
const kit = [
  [...belt, ['Abdomen', -0.09, -0.02, 1, 0.07, 0.09, 0x3d4729], ['Abdomen', 0.09, -0.02, 1, 0.07, 0.09, 0x3d4729], ['Chest', 0.08, 0.05, 1, 0.08, 0.035, 0x2a2f1d]],
  [...belt, ['Chest', 0.08, 0.03, 1, 0.075, 0.025, 0xd92b2b], ['Chest', 0.08, 0.03, 1, 0.025, 0.075, 0xd92b2b], ['Chest', 0, 0, -1, 0.16, 0.05, 0xd92b2b], ['Chest', 0, 0, -1, 0.05, 0.16, 0xd92b2b], ['Abdomen', 0.12, -0.05, 1, 0.09, 0.1, 0xd92b2b]],
  [...belt, ['Chest', -0.04, 0.08, 1, 0.015, 0.1, 0xd9ad45], ['Chest', 0.04, 0.08, 1, 0.015, 0.1, 0xd9ad45], ['Chest', 0, 0.02, 1, 0.07, 0.035, 0xd9ad45]],
  [['Abdomen', 0, 0.06, 1, 0.025, 0.025, 0x0c0c0e], ['Chest', 0.09, 0.05, 1, 0.06, 0.02, 0xf2f2f2]],
  [...belt, ['Abdomen', -0.07, 0, 1, 0.02, 0.02, 0xd7dbe0], ['Abdomen', 0.07, 0, 1, 0.02, 0.02, 0xd7dbe0], ['Chest', 0, 0.13, 1, 0.09, 0.018, 0x0c0c0e]],
  [...belt, ['Chest', 0, 0.1, 1, 0.03, 0.035, 0xe8c45a]],
  [...belt, ...[1, -1].flatMap(side => [['Abdomen', 0, 0.09, side, 0.25, 0.035, 0xe9f21f], ['Chest', -0.085, 0.04, side, 0.035, 0.2, 0xe9f21f], ['Chest', 0.085, 0.04, side, 0.035, 0.2, 0xe9f21f]])],
];
const cargo = { 0: 0x444f2d, 6: 0x4d3a22 }; // thigh pockets

const cube = new THREE.BoxGeometry(1, 1, 1);
const dome = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
const materials = new Map(), depths = new Map();
function material(color) {
  if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
  return materials.get(color);
}

export function dress(index, body, bones) {
  const skins = [], hats = [];
  body.traverse(o => {
    if (!o.isSkinnedMesh) return;
    const head = /Head/.test(o.name + o.parent.name);
    if (head && o.material.name === 'Worker_Yellow') return hats.push(o);
    skins.push(o);
    const color = palettes[index][o.material.name];
    if (color !== undefined) {
      const key = `${index}:${o.material.name}`;
      if (!materials.has(key)) materials.set(key, Object.assign(o.material.clone(), { color: new THREE.Color(color) }));
      o.material = materials.get(key);
    }
  });
  hats.forEach(hat => hat.removeFromParent());
  body.updateMatrixWorld(true);

  const wear = (mesh, bone, torso) => {
    mesh.userData.torso = torso;
    mesh.castShadow = false;
    body.add(body.worldToLocal(mesh.position) && mesh);
    mesh.scale.divide(body.scale);
    mesh.updateMatrixWorld(true);
    bone.attach(mesh);
  };
  const at = name => bones[name].getWorldPosition(new THREE.Vector3());
  // find the clothing surface once per character, so accessories sit on it
  const surface = (x, y, side) => {
    const key = [index, x, y.toFixed(3), side].join();
    if (!depths.has(key)) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, y, side), new THREE.Vector3(0, 0, -side));
      depths.set(key, ray.intersectObjects(skins, false)[0]?.point.z);
    }
    return depths.get(key);
  };
  const box = (bone, x, y, side, width, height, color, torso) => {
    const z = surface(x, y, side);
    if (z === undefined) return;
    const mesh = new THREE.Mesh(cube, material(color));
    mesh.position.set(x, y, z + side * 0.008);
    mesh.scale.set(width, height, 0.02);
    wear(mesh, bones[bone], torso);
  };
  for (const [bone, x, rise, side, width, height, color] of kit[index]) box(bone, x, at(bone).y + rise, side, width, height, color, true);
  if (index in cargo) for (const k of ['L', 'R']) {
    const knee = at(`LowerLeg${k}`), hip = at(`UpperLeg${k}`);
    box(`UpperLeg${k}`, (hip.x + knee.x) / 2, (hip.y + knee.y) / 2, 1, 0.09, 0.13, cargo[index], false);
  }

  if (!hats.length) return;
  // hard hats hid a bare scalp: give those heads hair
  const bounds = new THREE.Box3();
  for (const mesh of skins.filter(o => /Head/.test(o.name + o.parent.name))) {
    mesh.computeBoundingBox();
    bounds.union(mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
  }
  const size = bounds.getSize(new THREE.Vector3()), hair = new THREE.Mesh(dome, material(0x3b2618));
  bounds.getCenter(hair.position);
  hair.position.y = bounds.max.y - size.y * 0.3;
  hair.position.z -= size.z * 0.06;
  hair.scale.set(size.x * 0.52, size.y * 0.34, size.z * 0.52);
  hair.rotation.x = -0.3;
  wear(hair, bones.Head, false);
}
