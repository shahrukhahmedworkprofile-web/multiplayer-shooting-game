// Corner zip lines: walk over, sit on the edge, grab the handle, ride, let go. The handle then travels back.
import * as THREE from 'three';
const HANG = 2.82, group = new THREE.Group();
let ride = null, wanted = false, handles = [];
const hint = document.createElement('button');
hint.id = 'zip_hint';
hint.textContent = 'Press X to ride the zip line';
hint.style.cssText = 'position:fixed;left:50%;top:68%;transform:translateX(-50%);z-index:6;width:auto;padding:10px 18px;background:#000c;color:#fff;border:2px solid #ffc53d;border-radius:8px;display:none';
document.body.append(hint);
hint.addEventListener('pointerdown', () => wanted = true);
addEventListener('keydown', e => {
  if (e.code === 'KeyX') wanted = true;
  if (e.code === 'Space' && ride?.phase === 'ride') ride.phase = 'release', ride.clock = 0;
});

// where the handle is when the rider's feet are at fraction t of the line
const handle_at = ({ a, b }, t) => new THREE.Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + HANG, a.z + (b.z - a.z) * t);
export const on_zip = () => !!ride;

export function build_ziplines(scene, world) {
  group.clear();
  scene.add(group);
  ride = null;
  const steel = new THREE.MeshStandardMaterial({ color: 0x2b3037, metalness: 0.6, roughness: 0.5 }), grip = new THREE.MeshStandardMaterial({ color: 0xe0902a, roughness: 0.7 });
  const bar = (parent, a, b, r, material = steel) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 8), material);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    parent.add(mesh);
  };
  handles = world.ziplines.map(line => {
    const top = handle_at(line, 0), end = handle_at(line, 1);
    bar(group, top, end, 0.045);
    const length = Math.hypot(line.b.x - line.a.x, line.b.z - line.a.z), sx = (line.b.z - line.a.z) / length * 0.9, sz = -(line.b.x - line.a.x) / length * 0.9;
    // top posts stand on the two roof railings, bottom posts on the ground
    const end_posts = [-1, 1].map(k => [end.x + sx * k, end.z + sz * k]);
    for (const [point, floor, posts] of [[top, line.roof + 1, line.posts], [end, 0, end_posts]]) {
      const [first, second] = posts.map(([x, z]) => new THREE.Vector3(x, point.y + 0.12, z));
      for (const [x, z] of posts) bar(group, new THREE.Vector3(x, floor, z), new THREE.Vector3(x, point.y + 0.2, z), 0.11);
      bar(group, first, second, 0.09);
    }
    const handle = new THREE.Group(), v = (x, y) => new THREE.Vector3(x, y, 0);
    bar(handle, v(0, 0.08), v(0, -0.22), 0.045);
    bar(handle, v(-0.32, -0.22), v(0.32, -0.22), 0.045, grip);
    handle.rotation.y = Math.atan2(line.b.x - line.a.x, line.b.z - line.a.z);
    handle.position.copy(top);
    handle.userData.t = 0;
    group.add(handle);
    return handle;
  });
}

// move every handle: under its rider, otherwise slowly back to the top
export function zip_handles(world, players, me, dt) {
  world.ziplines.forEach((line, i) => {
    const handle = handles[i];
    if (!handle) return;
    const rider = players.find(p => p.alive && (p.id === me?.id ? ride?.index === i && ride.phase === 'ride' && me : p.zip === i && p.zp === 3));
    if (rider) {
      const at = rider.id === me?.id ? me : rider;
      const length = (line.b.x - line.a.x) ** 2 + (line.b.z - line.a.z) ** 2;
      handle.userData.t = Math.max(0, Math.min(1, ((at.x - line.a.x) * (line.b.x - line.a.x) + (at.z - line.a.z) * (line.b.z - line.a.z)) / length));
    } else handle.userData.t = Math.max(0, handle.userData.t - dt * 7 / handle_at(line, 0).distanceTo(handle_at(line, 1)));
    handle.position.copy(handle_at(line, handle.userData.t));
  });
}

// runs my ride; returns { index, phase number } while it controls the player
export function zip_ride(world, me, dt, players) {
  let near = -1;
  if (!ride && me.alive && me.car == null) near = world.ziplines.findIndex((z, i) => Math.hypot(me.x - z.a.x, me.z - z.a.z) < 3.2 && Math.abs(me.y - z.roof) < 1.5 &&
    handles[i]?.userData.t < 0.01 && !players.some(p => p.id !== me.id && p.alive && p.zip === i));
  hint.style.display = near >= 0 ? 'block' : 'none';
  if (near >= 0 && wanted) ride = { index: near, phase: 'walk', clock: 0, t: 0, from: { x: me.x, y: me.y, z: me.z } };
  wanted = false;
  if (!ride) return null;
  if (!me.alive) return void (ride = null) || null;
  const line = world.ziplines[ride.index], { a, b } = line, stand = { x: a.x, y: line.roof, z: a.z };
  const slide = (p, q, k) => Object.assign(me, { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, z: p.z + (q.z - p.z) * k });
  me.yaw = Math.atan2(b.x - a.x, b.z - a.z);
  me.vy = 0;
  ride.clock += dt;
  const next = phase => { ride.phase = phase; ride.clock = 0; };
  // walk under the handle, crouch, jump up to it, ride, drop and land
  if (ride.phase === 'walk') { const k = Math.min(1, ride.clock / 0.6); slide(ride.from, stand, k); if (k === 1) next('sit'); }
  else if (ride.phase === 'sit') { slide(stand, stand, 0); if (ride.clock > 0.35) next('grab'); }
  else if (ride.phase === 'grab') { const k = Math.min(1, ride.clock / 0.4); slide(stand, a, k); if (k === 1) next('ride'); }
  else if (ride.phase === 'ride') {
    ride.t = Math.min(1, ride.t + dt * Math.min(11, 3 + ride.clock * 6) / Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
    slide(a, b, ride.t);
    if (ride.t === 1) next('release');
  } else {
    const floor = world.ground(me.x, me.y, me.z);
    ride.fall = (ride.fall || 0) + 14 * dt;
    me.y = Math.max(floor, me.y - ride.fall * dt);
    if (me.y > floor) {
      // let go high up: normal falling takes over, fall damage included
      if (ride.clock > 0.35 && me.y - floor > 1.5) { ride = null; return null; }
      const x = me.x + Math.sin(me.yaw) * 2.5 * dt, z = me.z + Math.cos(me.yaw) * 2.5 * dt;
      if (!world.hit(x, me.y + 0.4, z, 0.35, 1.2)) Object.assign(me, { x, z });
    } else if (ride.clock - (ride.landed ||= ride.clock) > 0.45) { ride = null; return null; }
  }
  return { index: ride.index, phase: ['walk', 'sit', 'grab', 'ride', 'release'].indexOf(ride.phase) };
}
