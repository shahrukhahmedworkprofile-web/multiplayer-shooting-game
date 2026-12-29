import * as THREE from 'three';
import { paint, add, box, rod } from './helpers.js';
import { guns } from './config.js';
export function make_gun(type, parent) {
  const group = new THREE.Group(), { length } = guns[type];
  if (type === 'M16') return m16(group, parent, length);
  if (type === 'Rifle') return rifle(group, parent, length);
  if (type === 'SMG') return smg(group, parent, length);
  if (type === 'LMG') return lmg(group, parent, length);
  const steel = paint(0x3a3e44, 0.85, 0.35), dark = paint(0x1d1f22, 0.6, 0.5), stock = paint(type === 'Shotgun' ? 0x7a4a24 : type === 'Sniper' ? 0x55603f : 0x2e3128);
  box(0.07, 0.11, length * 0.5, steel, 0, 0, 0, group);
  rod(0.018, length * 0.55, dark, 0, 0.025, length * 0.5, group);
  rod(0.028, 0.08, steel, 0, 0.025, length * 0.77, group);
  box(0.05, 0.16, 0.07, dark, 0, -0.11, -length * 0.15, group).rotation.x = 0.35;
  box(0.02, 0.04, 0.02, dark, 0, 0.075, length * 0.2, group);
  if (type !== 'Pistol') {
    box(0.06, 0.09, length * 0.3, stock, 0, -0.02, -length * 0.4, group);
    box(0.065, 0.16, 0.05, dark, 0, -0.04, -length * 0.56, group);
    box(0.075, 0.07, length * 0.28, stock, 0, -0.015, length * 0.33, group);
  }
  if (type === 'Sniper') { rod(0.038, 0.32, dark, 0, 0.12, 0, group); rod(0.055, 0.07, dark, 0, 0.12, 0.18, group); }
  if (type === 'Shotgun') rod(0.022, length * 0.5, steel, 0, -0.025, length * 0.45, group);
  parent.add(group);
  return group;
}
function m16(group, parent, length) {
  const black = paint(0x1b1d20, 0.6, 0.45), grip = paint(0xb89a66, 0.2, 0.7), steel = paint(0x55595f, 0.85, 0.3);
  box(0.065, 0.085, length * 0.34, black, 0, 0, -length * 0.02, group); // receiver
  for (const z of [-0.14, 0.07]) box(0.022, 0.06, 0.03, black, 0, 0.07, length * z, group); // carry handle posts
  box(0.028, 0.022, length * 0.27, black, 0, 0.105, -length * 0.035, group);
  rod(0.042, length * 0.3, grip, 0, 0.005, length * 0.3, group); // round ribbed handguard
  for (let k = 0; k < 5; k++) rod(0.046, 0.012, black, 0, 0.005, length * (0.19 + k * 0.055), group);
  rod(0.015, length * 0.32, steel, 0, 0.015, length * 0.6, group); // barrel and flash hider
  rod(0.025, 0.07, black, 0, 0.015, length * 0.77, group);
  box(0.018, 0.1, 0.022, black, 0, 0.065, length * 0.48, group).rotation.x = -0.12; // front sight
  box(0.05, 0.15, 0.06, grip, 0, -0.11, -length * 0.15, group).rotation.x = 0.35; // pistol grip
  for (let k = 0; k < 3; k++) box(0.042, 0.07, 0.085, steel, 0, -0.075 - k * 0.055, length * 0.045 + k * k * 0.01, group).rotation.x = -k * 0.14;
  box(0.055, 0.09, length * 0.3, black, 0, -0.012, -length * 0.34, group).rotation.x = -0.06; // fixed stock
  box(0.065, 0.17, 0.045, grip, 0, -0.045, -length * 0.5, group);
  parent.add(group);
  return group;
}
// wooden furniture and a deep curved magazine
function rifle(group, parent, length) {
  const metal = paint(0x2c2f33, 0.8, 0.4), wood = paint(0x9a4f1f, 0.1, 0.55);
  box(0.07, 0.1, length * 0.36, metal, 0, 0, 0, group);
  box(0.078, 0.075, length * 0.24, wood, 0, -0.008, length * 0.3, group);
  rod(0.02, length * 0.26, wood, 0, 0.055, length * 0.3, group);
  rod(0.016, length * 0.34, metal, 0, 0.015, length * 0.59, group);
  box(0.02, 0.08, 0.025, metal, 0, 0.055, length * 0.7, group);
  box(0.05, 0.15, 0.06, wood, 0, -0.11, -length * 0.15, group).rotation.x = 0.35;
  box(0.058, 0.1, length * 0.3, wood, 0, -0.035, -length * 0.32, group).rotation.x = -0.16;
  for (let k = 0; k < 4; k++) box(0.045, 0.075, 0.08, metal, 0, -0.08 - k * 0.055, length * 0.09 + k * k * 0.018, group).rotation.x = -k * 0.24;
  parent.add(group);
  return group;
}
// short and boxy, blue body, long straight magazine and wire stock
function smg(group, parent, length) {
  const blue = paint(0x2f6f8f, 0.6, 0.4), dark = paint(0x15171a, 0.5, 0.5);
  box(0.085, 0.12, length * 0.55, blue, 0, 0, length * 0.05, group);
  rod(0.033, length * 0.34, dark, 0, 0.015, length * 0.48, group);
  box(0.05, 0.15, 0.065, dark, 0, -0.11, -length * 0.15, group).rotation.x = 0.3;
  box(0.042, 0.27, 0.06, dark, 0, -0.18, length * 0.14, group);
  for (const y of [0.035, -0.07]) rod(0.009, length * 0.4, dark, 0, y, -length * 0.4, group);
  box(0.05, 0.15, 0.025, dark, 0, -0.018, -length * 0.6, group);
  box(0.025, 0.04, 0.03, dark, 0, 0.078, length * 0.2, group);
  parent.add(group);
  return group;
}
// heavy olive machine gun with a box magazine, scope and bipod
function lmg(group, parent, length) {
  const olive = paint(0x55662f, 0.4, 0.55), dark = paint(0x1d1f22, 0.7, 0.45), brass = paint(0xc99a3b, 1, 0.35);
  box(0.1, 0.13, length * 0.4, olive, 0, 0, -length * 0.02, group);
  rod(0.03, length * 0.48, dark, 0, 0.025, length * 0.42, group);
  rod(0.045, 0.09, dark, 0, 0.025, length * 0.68, group);
  box(0.16, 0.16, 0.15, olive, 0, -0.14, length * 0.07, group);
  box(0.165, 0.025, 0.155, brass, 0, -0.07, length * 0.07, group);
  box(0.05, 0.15, 0.06, dark, 0, -0.11, -length * 0.15, group).rotation.x = 0.35;
  box(0.07, 0.12, length * 0.3, olive, 0, -0.02, -length * 0.36, group);
  rod(0.033, length * 0.24, dark, 0, 0.12, 0, group);
  for (const side of [-1, 1]) box(0.018, 0.2, 0.018, dark, side * 0.06, -0.08, length * 0.55, group).rotation.z = side * 0.45;
  parent.add(group);
  return group;
}
export function make_grenade(parent) {
  const group = new THREE.Group(), body = paint(0x46542c, 0.4, 0.6), metal = paint(0x8d9094, 0.9, 0.3);
  add(new THREE.SphereGeometry(0.13, 16, 12), body, 0, 0, 0, group);
  add(new THREE.TorusGeometry(0.13, 0.012, 6, 24), paint(0x2c361c), 0, 0, 0, group).rotation.x = Math.PI / 2;
  box(0.08, 0.07, 0.08, metal, 0, 0.17, 0, group);
  box(0.03, 0.17, 0.015, metal, 0.075, 0.13, 0, group).rotation.z = 0.45;
  parent.add(group);
  return group;
}
export function text_sprite(text, width) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.font = 'bold 34px system-ui';
  ctx.textAlign = 'center';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 6;
  ctx.strokeText(text, 128, 42);
  ctx.fillStyle = '#fff';
  ctx.fillText(text, 128, 42);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas) }));
  sprite.scale.set(width, width / 4, 1);
  return sprite;
}

export function item_mesh(type, group) {
  const item = { type };
  const olive = paint(0x4b5d34), black = paint(0x1c1e1c), white = paint(0xf2f2f2), red = paint(0xc81e1e);
  if (item.type === 'Medkit') {
    box(0.5, 0.32, 0.2, white, 0, 0, 0, group);
    box(0.2, 0.05, 0.05, black, 0, 0.19, 0, group);
    for (const z of [0.11, -0.11]) { box(0.2, 0.06, 0.01, red, 0, 0, z, group); box(0.06, 0.2, 0.01, red, 0, 0, z, group); }
  } else if (item.type === 'Armour') {
    const olive = paint(vest_colors[item.vest ?? item.id % vest_colors.length]);
    box(0.42, 0.34, 0.16, olive, 0, -0.06, 0, group);
    for (const x of [-0.14, 0.14]) box(0.1, 0.2, 0.14, olive, x, 0.2, 0, group);
    for (const x of [-0.12, 0, 0.12]) box(0.1, 0.13, 0.05, black, x, -0.13, 0.1, group);
  } else if (item.type === 'Bomb') make_grenade(group).scale.setScalar(1.3);
  else if (item.type.endsWith('Kit')) {
    box(0.48, 0.26, 0.28, olive, 0, 0, 0, group);
    box(0.5, 0.05, 0.3, black, 0, 0.1, 0, group);
    for (const x of [-0.12, 0, 0.12]) box(0.05, 0.14, 0.05, paint(0xd4a94a, 1, 0.3), x, 0.2, 0, group);
  } else { const gun = make_gun(item.type, group); gun.rotation.y = Math.PI / 2; gun.scale.setScalar(1.4); }
  const color = item.type.endsWith('Kit') ? 0xc04dff : { Medkit: 0x4dff6a, Armour: 0x4db8ff, Bomb: 0xff5a3d, SMG: 0x3fd0ff, Rifle: 0xff8c2e, M16: 0xf0dcae, LMG: 0x9fd63a }[item.type] || 0xffd23d;
  return color;
}
export const vest_colors = [0x3a414b, 0x3f7478, 0xa4865e, 0x5d6e45, 0x5c6292];
// lighter at the top, darker at the bottom
function shade(geometry) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox, at = geometry.attributes.position, colors = [];
  const up = max.y - min.y > (max.z - min.z) * 0.8 ? 'getY' : 'getZ';
  const [low, high] = up === 'getY' ? [min.y, max.y] : [min.z, max.z];
  for (let i = 0; i < at.count; i++) {
    const light = 0.72 + 0.48 * (at[up](i) - low) / (high - low || 1);
    colors.push(light, light, light);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}
// a flat plate with soft corners and edges
function rounded(w, h, d) {
  const shape = new THREE.Shape(), r = Math.min(w, h) * 0.28, x = w / 2 - 0.006, y = h / 2 - 0.006;
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y); shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r); shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y); shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r); shape.quadraticCurveTo(-x, -y, -x + r, -y);
  const depth = Math.max(0.004, d - 0.012);
  return new THREE.ExtrudeGeometry(shape, { depth, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 3 }).translate(0, 0, -depth / 2);
}
export function make_armour(model, bones) {
  const black = paint(vest_colors[0], 0.25, 0.55).clone(), accent = black.clone(), gear = [], skins = [], eyes = new THREE.Box3(), torso = new THREE.Box3(), heads = [], covered = [];
  black.side = THREE.DoubleSide;
  black.vertexColors = true;
  accent.color.copy(black.color).multiplyScalar(0.75);
  black.userData.accent = accent;
  model.traverse(o => o.isSkinnedMesh && skins.push(o));
  model.updateMatrixWorld(true);
  for (const mesh of skins) {
    mesh.skeleton.update();
    const { position, normal, skinIndex, skinWeight } = mesh.geometry.attributes;
    const names = Array.from({ length: position.count }, (_, i) => {
      let best = 0;
      for (let j = 1; j < 4; j++) if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, best)) best = j;
      return mesh.skeleton.bones[skinIndex.getComponent(i, best)].name;
    });
    const raw = i => new THREE.Vector3().fromBufferAttribute(position, i);
    const posed = i => mesh.localToWorld(mesh.applyBoneTransform(i, raw(i)));
    if (names.filter(n => n === 'Head').length > names.length * 0.6) {
      const eye = /^(Eye|Brown)$/.test(mesh.material.name);
      if (eye) names.forEach((_, i) => eyes.expandByPoint(posed(i)));
      else if (!/Eyebrows/.test(mesh.material.name)) heads.push({ mesh, names, posed, raw });
    }
    const index = mesh.geometry.index?.array || [...names.keys()], kept = [];
    for (let t = 0; t < index.length; t += 3) {
      const face = [index[t], index[t + 1], index[t + 2]];
      if (face.every(i => /^(Abdomen|Torso|Chest)/.test(names[i]))) kept.push(...face);
    }
    if (!kept.length) continue;
    // inflate along smoothed normals so hard edges do not split open
    const unit = raw(kept[0]).distanceTo(raw(kept[1])) / posed(kept[0]).distanceTo(posed(kept[1])), smooth = new Map();
    const key = i => raw(i).toArray().join();
    for (let i = 0; i < position.count; i++) smooth.set(key(i), (smooth.get(key(i)) || new THREE.Vector3()).add(new THREE.Vector3().fromBufferAttribute(normal, i)));
    const shell = mesh.geometry.clone();
    for (let i = 0; i < position.count; i++) shell.attributes.position.setXYZ(i, ...raw(i).addScaledVector(smooth.get(key(i)).clone().normalize(), 0.03 * unit).toArray());
    shell.setIndex(kept);
    for (const i of kept) torso.expandByPoint(posed(i));
    shell.clearGroups();
    shade(shell);
    const coat = new THREE.SkinnedMesh(shell, black);
    coat.position.copy(mesh.position); coat.quaternion.copy(mesh.quaternion); coat.scale.copy(mesh.scale);
    mesh.parent.add(coat);
    coat.bind(mesh.skeleton, mesh.bindMatrix);
    coat.castShadow = true; coat.frustumCulled = false;
    gear.push(coat);
  }
  // one helmet size for everybody, seated from the eyes so hats and hair don't change it
  const radius = 0.142, helmet = new THREE.Group();
  eyes.getCenter(helmet.position);
  helmet.position.y += 0.04;
  helmet.position.z -= 0.09;
  add(shade(new THREE.SphereGeometry(radius, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.53)), black, 0, 0, 0, helmet);
  // ear, cheek and neck guard, open at the face
  add(shade(new THREE.SphereGeometry(radius * 1.02, 32, 14, Math.PI / 2 + 0.7, Math.PI * 2 - 1.4, Math.PI * 0.5, Math.PI * 0.3)), black, 0, 0, 0, helmet);
  const trim = accent;
  add(new THREE.TorusGeometry(radius * 0.99, 0.011, 10, 40), accent, 0, -0.012, 0, helmet).rotation.x = Math.PI / 2;
  add(new THREE.BoxGeometry(radius * 1.5, 0.022, 0.03), trim, 0, 0.012, radius * 0.96, helmet);
  for (const side of [-1, 1]) add(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), trim, side * radius, -0.03, 0, helmet).rotation.z = Math.PI / 2;
  // while the helmet is on, hair and skin above the rim are pressed under it and hard hats come off
  for (const { mesh, names, posed, raw } of heads) {
    covered.push(mesh);
    if (mesh.material.name === 'Worker_Yellow') continue;
    const shell = mesh.geometry.clone(), bone = mesh.skeleton.bones.findIndex(b => b.name === 'Head');
    const to_world = new THREE.Matrix4().multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse)
      .multiply(new THREE.Matrix4().multiplyMatrices(mesh.skeleton.bones[bone].matrixWorld, mesh.skeleton.boneInverses[bone])).multiply(mesh.bindMatrix);
    const back = to_world.invert();
    for (let i = 0; i < names.length; i++) {
      const at = posed(i), from = at.clone().sub(helmet.position);
      if ((from.y < 0.005 && !(from.y > -0.09 && from.z < 0.07)) || from.length() < radius * 0.93) continue;
      const moved = helmet.position.clone().add(from.setLength(radius * 0.93));
      shell.attributes.position.setXYZ(i, ...raw(i).add(moved.applyMatrix4(back).sub(at.applyMatrix4(back))).toArray());
    }
    shell.computeVertexNormals();
    const pressed = new THREE.SkinnedMesh(shell, mesh.material);
    pressed.position.copy(mesh.position); pressed.quaternion.copy(mesh.quaternion); pressed.scale.copy(mesh.scale);
    mesh.parent.add(pressed);
    pressed.bind(mesh.skeleton, mesh.bindMatrix);
    pressed.castShadow = true; pressed.frustumCulled = false;
    gear.push(pressed);
  }
  model.add(helmet);
  helmet.updateMatrixWorld(true);
  bones.Head.attach(helmet);
  model.traverse(o => o.userData.torso && covered.push(o));
  if (!torso.isEmpty()) {
    const plates = new THREE.Group(), size = torso.getSize(new THREE.Vector3()), mid = torso.getCenter(new THREE.Vector3());
    const wide = Math.min(size.x, 0.42);
    const part = (w, h, d, x, y, z, material = accent) => add(rounded(w, h, d), material, mid.x + x, mid.y + y, z, plates);
    part(wide * 0.72, size.y * 0.42, 0.035, 0, size.y * 0.1, torso.max.z);
    part(wide * 0.72, size.y * 0.55, 0.035, 0, size.y * 0.05, torso.min.z);
    for (const x of [-1, 0, 1]) part(wide * 0.2, size.y * 0.17, 0.055, x * wide * 0.24, -size.y * 0.23, torso.max.z + 0.01);
    for (const x of [-1, 1]) part(wide * 0.14, 0.03, size.z * 0.95, x * wide * 0.27, size.y * 0.47, mid.z);
    model.add(plates);
    plates.updateMatrixWorld(true);
    bones.Chest.attach(plates);
    gear.push(plates);
  }
  return { gear: [...gear, helmet], covered, shade: black };
}
