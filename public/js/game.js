import * as THREE from 'three';
import { draw, pond, pond_dip } from './graphics.js';
import { load_sky, set_storm, weather, strike, raining } from './weather.js';
import { build_scenery, move_scenery, break_glass, soften, in_river, river_distance } from './scenery.js';
import { ambience, thunder, shatter } from './storm-sound.js';
import { build_ziplines, zip_ride, zip_handles, on_zip } from './zipline.js';
import { start_day, is_night, torches } from './night.js';
import { face } from './face.js';
import { footsteps } from './footsteps.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, paint, add, box, paint_canvas } from './helpers.js';
import { guns, kits, heights } from './config.js';
import { make_gun, make_grenade, text_sprite, item_mesh, make_armour, vest_colors } from './models.js';
import { dress } from './outfits.js';
import { v, point, reach } from './ik.js';
import { build } from './maps/build.js';
let world = window.make_world('town');
const cast = [['soldier', 'Soldier'], ['medic', 'Medic'], ['thug', 'Thug'], ['office', 'Office guy'], ['badgirl', 'Rebel'], ['goodgirl', 'Ranger'], ['builder', 'Builder']];
const loader = new GLTFLoader();
const assets = await Promise.all(cast.map(([file]) => loader.loadAsync(`/assets/chars/${file}.glb`)));
assets.forEach(a => soften(a.scene));
function make_body(index) {
  const body = clone(assets[index].scene), bones = {};
  body.traverse(o => {
    if (o.isBone) bones[o.name] = o;
    if (!o.isMesh) return;
    o.castShadow = true; o.frustumCulled = false;
  });
  body.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(body);
  body.scale.multiplyScalar(1.85 / (bounds.max.y - bounds.min.y));
  body.updateMatrixWorld(true);
  dress(index, body, bones);
  return { body, bones };
}
let deaths = [];
const stat = type => me?.kits?.includes(type) ? { ...guns[type], ...kits[type] } : guns[type];
const tints = [['Ranger', 0xffffff], ['Desert', 0xe0b878], ['Arctic', 0xa9c8ff], ['Crimson', 0xff8a7a]];
let avatar = 0, socket, me = null, snapshot = [], radius = 100, watch_id = null, mouse_down = false, zooming = false, muted = false, audio, last_shot = 0, last_send = 0, last_time = 0;
const keys = {}, soldiers = new Map(), items = new Map();
let charge = 0, marker = null, car_drivers = [], cars = [], drop = null, engine = null, effects = [], result_text = '', reload_until = 0, reload_gun = null, jump_at = 0, bloom = 0;
const ammo = {};

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
scene.fog = new THREE.Fog(0xcfe3ef, 90, 330);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
add_sky();
function add_sky() {
  const geometry = new THREE.SphereGeometry(450, 32, 16), at = geometry.attributes.position, colors = [];
  const low = new THREE.Color(0xdcebf2), high = new THREE.Color(0x3f86d6);
  for (let i = 0; i < at.count; i++) colors.push(...low.clone().lerp(high, Math.max(0, at.getY(i) / 450) ** 0.6).toArray());
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })));
}
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 600);
const sky_light = new THREE.HemisphereLight(0xffffff, 0x9a8f6a, 1.1);
scene.add(sky_light);
load_sky(scene);
const sun = new THREE.DirectionalLight(0xfff4d6, 1.8);
sun.position.set(90, 130, 50);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, far: 500 });
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 4;
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

let level = [];
function build_map() {
  level.forEach(o => scene.remove(o));
  level = build(world);
  const before = new Set(scene.children);
  build_scenery(scene, world, [...before]);
  build_ziplines(scene, world);
}
build_map();
const zone = add(new THREE.CylinderGeometry(1, 1, 30, 64, 1, true), new THREE.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }), 0, 15, 0);
zone.castShadow = false;

function make_soldier(data) {
  const index = data.avatar || 0, group = new THREE.Group(), model = new THREE.Group(), { body, bones } = make_body(index);
  face(body, bones.Head);
  model.add(body);
  model.updateMatrixWorld(true);
  // the model has no ankle joint at the end of the shin, so add one where each foot starts
  for (const k of ['L', 'R']) {
    const ankle = new THREE.Object3D();
    model.add(ankle);
    bones[`Foot${k}`].getWorldPosition(ankle.position);
    ankle.updateMatrixWorld(true);
    bones[`LowerLeg${k}`].attach(ankle);
    bones[`Ankle${k}`] = ankle;
  }
  const { gear, covered, shade } = make_armour(model, bones);
  const mixer = new THREE.AnimationMixer(body), actions = {};
  for (const c of assets[index].animations) actions[c.name.split('|').pop()] = mixer.clipAction(c);
  actions.Death.setLoop(THREE.LoopOnce); actions.Death.clampWhenFinished = true; actions.Death.timeScale = 0.8;
  const hand = new THREE.Group(), canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas) }));
  label.scale.set(1.6, 0.4, 1);
  model.scale.setScalar(1.3);
  hand.scale.setScalar(0.95);
  group.add(model, hand, label);
  group.position.set(data.x, data.y, data.z);
  scene.add(group);
  return { mixer, actions, group, model, bones, gear, covered, shade, saved: [], hand, label, canvas, phase: 0, land: 0, air: false, last: group.position.clone() };
}
function pose(s, data, dt) {
  const stance = data.alive ? data.stance || 0 : 0, gun = data.gun;
  const moved = Math.hypot(data.x - s.last.x, data.z - s.last.z);
  s.last.set(data.x, data.y, data.z);
  s.saved.forEach(([b, q, p]) => { b.quaternion.copy(q); b.position.copy(p); });
  s.saved = [];
  const driving = data.car != null;
  if (data.moving && !driving) s.phase += Math.min(moved, 0.3) * 2.6;
  const falling = data.y - world.ground(data.x, data.y, data.z) > 0.6;
  const name = !data.alive ? 'Death' : driving || stance === 2 || falling ? 'Idle_Neutral' : data.moving && stance === 1 ? 'Walk' : data.moving ? (data.sprint ? 'Run' : gun ? 'Run_Shoot' : 'Walk') : gun ? 'Idle_Gun_Pointing' : 'Idle_Neutral';
  if (s.clip !== name) { s.actions[s.clip]?.fadeOut(0.2); s.actions[name].reset().fadeIn(0.2).play(); s.clip = name; }
  if (data.alive) s.mixer.update(dt);
  else {
    // follow the clock, so the fall finishes in time even on a slow device
    s.mixer.stopAllAction();
    s.actions.Death.reset().play().time = Math.min(s.actions.Death.getClip().duration - 0.01, (performance.now() - s.died) / 1000);
    s.mixer.update(0);
  }
  s.model.rotation.x = stance === 2 ? Math.PI / 2 : 0;
  s.model.position.set(0, stance === 2 ? 0.28 : 0, stance === 2 ? -1.17 : 0);
  if (data.alive && !driving && stance === 0 && !falling && data.moving && s.bones.FootL && s.bones.FootR) {
    s.group.updateMatrixWorld(true);
    const minFoot = Math.min(s.bones.FootL.getWorldPosition(v()).y, s.bones.FootR.getWorldPosition(v()).y);
    s.model.position.y += Math.max(-0.8, Math.min(0.2, s.group.position.y - minFoot - 0.02));
  }
  s.hand.visible = !!gun && data.alive;
  if (!data.alive) return;
  if (s.dance) return dance(s);
  const b = s.bones, keep = (...list) => list.forEach(o => s.saved.push([o, o.quaternion.clone(), o.position.clone()]));
  const dir = (x, y, z) => v(x, y, z).applyQuaternion(s.group.quaternion);
  const spot = (x, y, z) => s.group.localToWorld(v(x, y, z));
  s.group.updateMatrixWorld(true);
  if (driving) return sit(s, keep, dir, spot);
  const high = !data.hang && data.y - world.ground(data.x, data.y, data.z) > 0.6;
  s.tuck = (s.tuck || 0) + ((high && !stance ? 1 : 0) - (s.tuck || 0)) * Math.min(1, dt * 7);
  s.squat = stance === 2 ? 0 : (s.squat || 0) + ((stance === 1 ? 1 : 0) - (s.squat || 0)) * Math.min(1, dt * 10);
  if (s.squat > 0.01 || s.tuck > 0.01) {
    const sides = ['L', 'R'].map(k => ({ leg: [b[`UpperLeg${k}`], b[`LowerLeg${k}`], b[`Ankle${k}`]], foot: b[`Foot${k}`] }));
    for (const side of sides) {
      side.ankle = side.leg[2].getWorldPosition(v());
      side.sole = side.foot.getWorldPosition(v());
    }
    s.model.position.set(0, -0.46 * s.squat, -0.1 * s.squat);
    s.group.updateMatrixWorld(true);
    sides.forEach(({ leg, foot, ankle, sole }, i) => {
      keep(leg[0], leg[1], foot);
      const move = dir(0, (i ? 0.08 : 0.2) * s.tuck, (i ? -0.12 : 0.14) * s.squat + (i ? -0.08 : 0.1) * s.tuck);
      reach(...leg, ankle.clone().add(move), dir(i ? -0.15 : 0.15, 0, 1));
      // the foot is a separate bone: move it exactly as far as the ankle really moved
      foot.position.copy(foot.parent.worldToLocal(sole.add(leg[2].getWorldPosition(v()).sub(ankle))));
    });
    keep(b.Abdomen);
    point(b.Abdomen, b.Torso, dir(0, 1, 0.28 * s.squat + 0.05 * s.tuck));
  }
  if (stance === 2) {
    keep(b.Chest, b.Neck);
    point(b.Chest, b.Neck, dir(0, 0.35, 1));
    point(b.Neck, b.Head, dir(0, 1, 0.5));
  }
  const arm = (k, target, side, drop = -0.3) => {
    const parts = [b[`UpperArm${k}`], b[`LowerArm${k}`], b[`Wrist${k}`]];
    keep(parts[0], parts[1]);
    reach(...parts, target, dir(side, drop, drop < -1 ? -0.4 : 0));
  };
  // crawl: only arms/hands move forward and backward
  const crawling = stance === 2 && data.moving && !data.firing, swing = crawling ? Math.sin(s.phase * 1.5) : 0;
  if (crawling) {
    ['L', 'R'].forEach((k, i) => {
      const side = i ? -1 : 1;
      arm(k, spot(side * 0.3, 0.1, 1.05 + 0.28 * swing * side), side);
    });
    s.hand.visible = false;
    return;
  }
  if (!gun) return;
  const two = gun !== 'SMG' && gun !== 'Pistol', length = guns[gun].length;
  const raised = two || stance === 2 || data.firing || gun === 'Pistol';
  s.hand.rotation.set(raised ? -(data.pitch || 0) : 0.35, 0, 0);
  s.hand.position.set(-0.18, raised ? [1.72, 1.24, 0.45][stance] : [1.36, 0.98, 0.45][stance], stance === 2 ? 1.48 : raised ? 0.52 : 0.34);
  const walking = data.moving && !data.firing && stance !== 2, stride = walking ? s.phase : 0;
  s.hand.position.x += Math.sin(stride) * 0.025;
  s.hand.position.y += Math.abs(Math.sin(stride)) * 0.035;
  s.hand.rotation.z = Math.sin(stride) * 0.05;
  s.hand.rotation.y = walking ? 0.1 : 0;
  s.hand.updateMatrixWorld(true);
  const toward = (x, y, z) => v(x, y, z).applyQuaternion(s.hand.getWorldQuaternion(new THREE.Quaternion()));
  const hold = (k, at, side, palm, first, second) => {
    const wrist = b[`Wrist${k}`];
    arm(k, s.hand.localToWorld(at), side, walking && k === 'R' ? -1.6 : -0.3);
    keep(wrist);
    const fingers = ['Index', 'Middle', 'Ring', 'Pinky'].map(n => [b[`${n}1${k}`], b[`${n}2${k}`]]).filter(f => f[0] && f[1]);
    if (!fingers.length) return;
    point(wrist, fingers[1][0], toward(...palm));
    for (const [root, tip] of fingers) {
      keep(root, tip);
      point(root, tip, toward(...first));
      if (tip.children[0]) point(tip, tip.children[0], toward(...second));
    }
  };
  // right hand on the pistol grip, left hand cupped under the front of the gun
  hold('R', v(-0.055, -0.14, -length * 0.15 - 0.075), -0.7, [0.3, 0.55, 0.8], [0.7, 0, 0.7], [1, 0.1, -0.5]);
  if (two) hold('L', v(0.075, -0.13, length * 0.2 - 0.04), 0.7, [-0.5, 0.55, 0.65], [-0.8, 0.5, 0.1], [-0.2, 1, 0]);
}
function sit(s, keep, dir, spot) {
  const b = s.bones;
  s.hand.visible = false;
  s.group.updateMatrixWorld(true);
  // lower the hips onto the seat, whatever the height of the character
  const hips = s.group.worldToLocal(b.UpperLegL.getWorldPosition(v()));
  s.model.position.set(0, 1 - hips.y, -0.36 - hips.z);
  s.group.updateMatrixWorld(true);
  keep(b.Abdomen);
  point(b.Abdomen, b.Torso, dir(0, 1, 0.16));
  for (const [k, side] of [['L', 1], ['R', -1]]) {
    const leg = [b[`UpperLeg${k}`], b[`LowerLeg${k}`], b[`Ankle${k}`]], foot = b[`Foot${k}`];
    const arm = [b[`UpperArm${k}`], b[`LowerArm${k}`], b[`Wrist${k}`]];
    keep(leg[0], leg[1], foot, arm[0], arm[1]);
    reach(...leg, spot(side * 0.2, 0.75, 0.32), dir(side * 0.1, 1, 0.3));
    foot.position.copy(foot.parent.worldToLocal(leg[2].getWorldPosition(v())));
    reach(...arm, spot(side * 0.17, 1.33, 0.21), dir(side, -0.5, 0));
  }
}
let kill_streak = 0, last_kill = 0, kill_cam = null, reveal = null;
const marker_cone = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.8, 12), new THREE.MeshBasicMaterial({ color: 0xff3b30, depthTest: false, transparent: true }));
marker_cone.rotation.x = Math.PI;
marker_cone.renderOrder = 99;
// red arrow over the killer, seen through walls
function mark_killer() {
  const target = reveal?.until > performance.now() && snapshot.find(p => p.id === reveal.id);
  marker_cone.visible = !!target;
  if (!target) return void $('#reveal_note').remove();
  scene.add(marker_cone);
  marker_cone.position.set(target.x, target.y + 3, target.z);
}
function update_soldier(data, dt) {
  if (data.hidden) { const gone = soldiers.get(data.id); if (gone) gone.group.visible = false; return; }
  let s = soldiers.get(data.id);
  if (!s) {
    soldiers.set(data.id, s = make_soldier(data));
    // a late spectator must not see old deaths replayed
    if (me.spectator && !data.alive) Object.assign(s, { died: -1e9, bled: true });
  }
  if (data.alive) { s.died = 0; s.thrown = null; s.falling = false; s.drop_speed = 0; }
  else if (!s.died) {
    // still in the air or in a car: get to the ground before the death animation starts
    const p = s.group.position;
    if (s.thrown) {
      const { from, x, z, start } = s.thrown, k = Math.min(1, (performance.now() - start) / 700);
      p.set(from.x + (x - from.x) * k, Math.sin(k * Math.PI) * 2 + (1 - k), from.z + (z - from.z) * k);
      if (k >= 1) { p.y = 0; s.thrown = null; }
    } else {
      s.drop_speed = (s.drop_speed || 0) + 18 * dt;
      p.y = Math.max(world.ground(p.x, p.y, p.z), p.y - s.drop_speed * dt);
    }
    s.falling = !!s.thrown || p.y - world.ground(p.x, p.y, p.z) > 0.1;
    if (data.id === me.id) Object.assign(me, { x: p.x, y: p.y, z: p.z, car: null });
    if (s.falling) {
      s.group.visible = true;
      s.label.visible = s.hand.visible = false;
      s.model.rotation.set(s.thrown ? (performance.now() - s.thrown.start) / 110 : -0.35, 0, 0);
      s.model.position.set(0, 0, 0);
      return;
    }
    s.died = performance.now();
  }
  s.group.visible = data.alive || performance.now() - s.died < 2600;
  if (data.alive && s.bled) stain(s, false);
  if (!data.alive && !s.bled) bleed(s);
  s.label.visible = data.alive;
  const k = data.id === me.id ? 1 : Math.min(1, dt * 15), p = s.group.position;
  if (!data.alive) data = { ...data, x: p.x, y: p.y, z: p.z, car: null };
  p.x += (data.x - p.x) * k; p.z += (data.z - p.z) * k;
  if (!data.alive) p.y = data.y;
  else if (data.id === me.id) {
    const change = data.y - (s.prev_y ?? data.y), grounded = data.y - world.ground(data.x, data.y, data.z) < 0.05;
    if (grounded && Math.abs(change) <= 0.5) s.step = Math.max(-0.7, Math.min(0.7, (s.step || 0) - change));
    s.step = (s.step || 0) * Math.exp(-dt * 11);
    s.prev_y = data.y;
    p.y = data.y + s.step;
  } else p.y += (data.y - p.y) * (Math.abs(data.y - p.y) > 4 ? 1 : Math.min(1, dt * 14));
  wade(s, data);
  s.group.rotation.y = data.angle || 0;
  if (data.alive && data.car != null) {
    s.group.rotation.y = cars[data.car].rotation.y;
    cars[data.car].position.set(p.x, 0, p.z);
  }
  s.shade.color.setHex(vest_colors[data.vest || 0]);
  s.shade.userData.accent?.color.setHex(vest_colors[data.vest || 0]).multiplyScalar(0.75);
  s.gear.forEach(g => g.visible = data.armour > 0);
  s.covered.forEach(g => g.visible = !(data.armour > 0));
  if (s.gun !== data.gun) {
    s.hand.clear();
    if (data.gun) make_gun(data.gun, s.hand);
    s.gun = data.gun;
  }
  if (data.id !== me.id) {
    const p = s.group.position, away = camera.position.distanceTo(p);
    body_area.center.set(p.x, p.y + 1, p.z);
    if (away > 22 && !view_area.intersectsSphere(body_area)) return void (s.group.visible = false);
    s.small ||= s.model.children.length && (() => { const list = []; s.model.traverse(o => o.userData.torso !== undefined && list.push(o)); return list; })();
    if ((away > 30) !== !!s.far) { s.far = away > 30; s.small.forEach(o => o.layers.set(s.far ? 1 : 0)); }
    s.wait = (s.wait || 0) + dt;
    if (data.alive && away > 40 && (frame_number + data.id) % 3) return;
    dt = s.wait;
    s.wait = 0;
  }
  const zip = !data.alive ? null : data.id === me.id ? (on_zip() ? me.zip_phase : null) : data.zip != null ? data.zp : null;
  s.zip_landed = zip === 4 ? s.zip_landed || performance.now() : 0;
  const crouching = zip === 1 || (zip === 4 && performance.now() - s.zip_landed < 380), hang = zip === 2 || zip === 3;
  const wet = data.car == null && world.swimming(s.group.position.x, s.group.position.y, s.group.position.z);
  pose(s, { ...data, ...(zip != null || wet ? { moving: false, sprint: false } : {}), stance: crouching ? 1 : data.stance, hang, firing: data.id === me.id ? mouse_down || zooming : performance.now() - (s.fired || 0) < 900 }, dt);
  special_pose(s, data, wet, zip, dt);
  // walking into the pond: the body follows the bowl (looks only)
  if (data.alive && data.car == null && s.group.position.y < 0.3) {
    const dip = pond_dip(s.group.position.x, s.group.position.z);
    s.model.position.y -= dip;
    if (s.hand.visible) s.hand.position.y -= dip;
  }
  if (is_night()) s.label.visible = false;
  s.label.visible = data.alive && data.id !== me.id && Math.hypot(data.x - me.x, data.z - me.z) < 14 && !world.hidden(data.x, data.z);
  s.label.position.y = [2.55, 2.0, 1.15][data.stance || 0];
  const health = Math.ceil(data.health);
  const bars = `${health}:${data.armour}`;
  if (s.health === bars) return;
  s.health = bars;
  const ctx = s.canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 64);
  ctx.font = 'bold 28px system-ui';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.fillText(data.name, 128, 28);
  ctx.fillStyle = '#000';
  ctx.fillRect(46, 38, 164, 20);
  ctx.fillStyle = health > 40 ? '#48d66a' : '#ff4a3d';
  ctx.fillRect(49, 41, 158 * health / 100, 14);
  if (data.armour > 0) { ctx.fillStyle = '#4db8ff'; ctx.fillRect(49, 57, 158 * Math.min(1, data.armour / 50), 7); }
  s.label.material.map.needsUpdate = true;
}

let crack = null;
const played = {};
function play_sound(volume, pitch, pan = 0) {
  if (muted || !audio || volume <= 0.01) return;
  const key = `${pitch}`, now = performance.now();
  if (now - (played[key] || 0) < 45) return;
  played[key] = now;
  if (!crack) {
    crack = audio.createBuffer(1, audio.sampleRate * 0.25, audio.sampleRate);
    const samples = crack.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 4;
  }
  const buffer = crack;
  const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain(), stereo = audio.createStereoPanner();
  source.buffer = buffer;
  filter.frequency.value = pitch * 6;
  gain.gain.value = volume * Number($('#volume').val());
  stereo.pan.value = pan;
  source.connect(filter).connect(gain).connect(stereo).connect(audio.destination);
  source.start();
}
// side of the listener a sound or shot comes from
const side_of = (x, z) => me ? Math.sin(me.yaw - Math.atan2(x - me.x, z - me.z)) : 0;
const glow = new THREE.MeshBasicMaterial({ color: 0xffc36b, transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false });
const smoke = new THREE.MeshBasicMaterial({ color: 0xb9ac95, transparent: true, opacity: 0.6, depthWrite: false });
const blood = new THREE.MeshBasicMaterial({ color: 0x8c1010 });
const brass = new THREE.MeshStandardMaterial({ color: 0xd4a94a, metalness: 1, roughness: 0.3 });
const streak = new THREE.MeshBasicMaterial({ color: 0xfff1cf, transparent: true, opacity: 0.55, depthWrite: false });
const spark = new THREE.BoxGeometry(1.6, 1.6, 1.6);
function piece(geometry, material, position) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(position);
  scene.add(mesh);
  return mesh;
}
const bulletGeo = new THREE.CylinderGeometry(0.012, 0.012, 1.2, 5).rotateX(Math.PI / 2);
const shellGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.05, 8);
bulletGeo.userData.shared = shellGeo.userData.shared = true;
function tracer(from, end, yaw, flesh) {
  spark.userData.shared = true;
  const start = v(...from), stop = v(...end), path = stop.clone().sub(start), length = path.length();
  path.normalize();
  const bullet = piece(bulletGeo, streak, start);
  bullet.lookAt(stop);
  const flash = [0, 1, 2].map(i => {
    const mesh = piece(spark, glow, start.clone().addScaledVector(path, i * 0.08));
    mesh.scale.setScalar(0.09 - i * 0.025);
    return mesh;
  });
  const shell = piece(shellGeo, brass, start.clone().addScaledVector(path, -0.4));
  const fling = v(-Math.cos(yaw) * 1.8, 2, Math.sin(yaw) * 1.8);
  const puffs = [0, 1, 2, 3].map(() => {
    const mesh = piece(spark, flesh ? blood : smoke, stop);
    mesh.visible = false;
    mesh.userData.drift = v(Math.random() - 0.5, Math.random(), Math.random() - 0.5);
    return mesh;
  });
  let done = 0;
  effects.push({ time: 0, meshes: [bullet, shell, ...flash, ...puffs], step: t => {
    const delta = t - done;
    done = t;
    const travelled = t * (length > 90 ? 1200 : 380);
    bullet.position.copy(start).addScaledVector(path, Math.min(travelled, length));
    bullet.visible = travelled < length;
    flash.forEach(mesh => mesh.visible = t < 0.05);
    fling.y -= 12 * delta;
    shell.position.addScaledVector(fling, delta);
    shell.rotation.x += delta * 20;
    puffs.forEach(mesh => {
      mesh.visible = travelled >= length && t < length / 380 + 0.2;
      if (!mesh.visible) return;
      mesh.position.addScaledVector(mesh.userData.drift, delta);
      mesh.scale.setScalar(flesh ? 0.04 : 0.05 + (t - length / 380) * 0.3);
    });
    return t > 0.35;
  } });
}
function show_hit({ x, y, z, amount }) {
  const number = text_sprite(`-${amount}`, 1);
  number.position.set(x, y + 2, z);
  scene.add(number);
  effects.push({ time: 0, meshes: [number], step: t => { number.position.y = y + 2 + t; return t > 0.8; } });
  $('#aim').text('✖');
  setTimeout(() => $('#aim').text('+'), 150);
}
function add_car({ id, x, z, angle }) {
  const car = new THREE.Group(), colors = [0xd62828, 0x1d6fd6, 0xf2b705, 0x2a9d4b, 0xf26a1b, 0x8a3ffc];
  const body = paint(colors[id % colors.length], 0.6, 0.25), dark = paint(0x15171a, 0.2, 0.8), chrome = paint(0xcfd4da, 1, 0.2);
  const block = (w, h, d, material, px, py, pz) => box(w, h, d, material, px, py, pz, car);
  const round = (radius, width, material, px, py, pz) => {
    const mesh = add(new THREE.CylinderGeometry(radius, radius, width, 20), material, px, py, pz, car);
    mesh.rotation.z = Math.PI / 2;
    return mesh;
  };
  block(1.9, 0.25, 3.7, body, 0, 0.55, 0);
  block(1.9, 0.35, 1.15, body, 0, 0.82, 1.25);
  block(1.9, 0.4, 0.8, body, 0, 0.85, -1.45);
  for (const side of [-1, 1]) {
    block(0.16, 0.4, 1.75, body, side * 0.87, 0.85, -0.2);
    block(0.06, 0.5, 0.06, chrome, side * 0.8, 1.22, 0.7);
    block(0.3, 0.14, 0.06, paint(0xfff3b0, 0, 0.2), side * 0.62, 0.85, 1.84);
    block(0.3, 0.12, 0.06, paint(0xff2222, 0, 0.3), side * 0.65, 0.9, -1.86);
    for (const end of [-1.2, 1.2]) {
      round(0.45, 0.34, dark, side * 1, 0.45, end);
      round(0.22, 0.36, chrome, side * 1.01, 0.45, end);
      block(0.42, 0.1, 1.05, body, side * 1, 0.97, end);
    }
  }
  block(1.66, 0.06, 0.06, chrome, 0, 1.47, 0.7);
  for (const end of [-1.9, 1.9]) block(1.95, 0.2, 0.16, chrome, 0, 0.52, end);
  block(0.7, 0.7, 0.14, dark, 0, 0.95, -0.75);
  add(new THREE.TorusGeometry(0.19, 0.03, 8, 20), dark, 0, 1.33, 0.24, car).rotation.x = -0.4;
  block(0.06, 0.06, 0.5, dark, 0, 1.24, 0.47);
  block(0.7, 0.22, 0.5, dark, 0, 0.78, -0.45);
  car.position.set(x, 0, z);
  car.rotation.y = angle;
  scene.add(car);
  return car;
}
const car_data = skip => cars.map((c, i) => ({ id: i, x: c.position.x, z: c.position.z, angle: c.rotation.y })).filter(c => c.id !== skip);
function drive(dt) {
  const car = cars[me.car], others = car_data(me.car);
  me.drive_speed += ((performance.now() < car_ready ? 0 : !!keys.w - !!keys.s) * 22 - me.drive_speed) * Math.min(1, dt * 1.2);
  const turn = (!!keys.a - !!keys.d) * dt * 1.8 * Math.max(-1, Math.min(1, me.drive_speed / 8));
  const now = { x: me.x, z: me.z, angle: car.rotation.y }, angle = now.angle + turn;
  const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const blocked = next => (world.car_walls(next) && !world.car_walls(now)) || others.some(o => world.car_touches(next, o) && !(world.car_touches(now, o) && gap(next, o) > gap(now, o)));
  const next = [angle, now.angle].map(a => ({ x: me.x + Math.sin(a) * me.drive_speed * dt, z: me.z + Math.cos(a) * me.drive_speed * dt, angle: a })).find(n => !blocked(n));
  if (!next) me.drive_speed = 0;
  else {
    me.x = next.x; me.z = next.z;
    car.rotation.y = next.angle;
    me.yaw += next.angle - now.angle;
  }
  Object.assign(me, { y: 0, vy: 0, peak: 0 });
  car.position.set(me.x, 0, me.z);
}
// engine recording: the first 2 seconds are the start-up, the rest loops while the car moves
let car_sound = null, car_loading = false;
const engines = new Map();
// the first time a player gets into a car it has to start up; my car can't move for 1.7 seconds
const started_cars = new Set(), ignition = new Map();
let car_ready = 0;
function start_cars(now) {
  for (const p of me ? snapshot.filter(p => p.alive && p.car != null) : []) {
    const key = `${p.id}:${p.car}`;
    if (started_cars.has(key)) continue;
    started_cars.add(key);
    ignition.set(p.id, now + 2000);
    if (p.id === me.id) car_ready = now + 1700;
  }
}
function engine_sound() {
  start_cars(performance.now());
  if (!audio) return;
  if (!car_loading) { car_loading = true; fetch('/assets/car.mp3').then(r => r.arrayBuffer()).then(b => audio.decodeAudioData(b)).then(b => { car_sound = b; }); }
  const now = performance.now(), active = new Set();
  for (const p of me?.alive && car_sound ? snapshot.filter(p => p.alive && p.car != null) : []) {
    const mine = p.id === me.id, distance = mine ? 0 : Math.hypot(p.x - me.x, p.z - me.z);
    if (distance > 35) continue;
    let e = engines.get(p.id);
    if (!e) engines.set(p.id, e = { x: p.x, z: p.z, moved: 0, source: null });
    if (mine ? Math.abs(me.drive_speed || 0) > 0.5 : Math.hypot(p.x - e.x, p.z - e.z) > 0.02) e.moved = now;
    e.x = p.x; e.z = p.z;
    const starting = now < ignition.get(p.id);
    if (!starting && now - e.moved > 250) continue;
    active.add(p.id);
    if (!e.source) {
      e.gain = audio.createGain();
      e.gain.gain.value = 0;
      e.source = audio.createBufferSource();
      Object.assign(e.source, { buffer: car_sound, loop: true, loopStart: 2, loopEnd: car_sound.duration });
      e.source.connect(e.gain).connect(audio.destination);
      e.source.start(0, starting ? 0 : 2);
    }
    e.gain.gain.setTargetAtTime(muted ? 0 : 0.7 * (1 - distance / 35) * Number($('#volume').val()), audio.currentTime, 0.05);
  }
  engines.forEach((e, id) => { if (!active.has(id) && e.source) { e.source.stop(); e.source = null; } });
}
function show_drop({ x, z }) {
  const crate = add(new THREE.BoxGeometry(1.4, 1.4, 1.4), paint(0xd99a1e), x, 60, z);
  effects.push({ time: 0, meshes: [crate], step: t => { crate.position.y = Math.max(0.7, 60 - t * 10); return t > 6; } });
  const line = $('<div>').text('📦 Supply drop incoming! Check the map.').addClass('drop_note');
  $('#feed').empty().append(line);
  setTimeout(() => line.remove(), 1500);
  drop = { x, z };
}
function explode(message) {
  const grenade = make_grenade(scene), { from } = message;
  const blast = add(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0xff8a1e, transparent: true, depthWrite: false }), message.x, message.y, message.z);
  blast.visible = blast.castShadow = false;
  const { path } = world.throw_to(from.x, from.y, from.z, message.angle, message.pitch, message.power);
  let banged = false;
  effects.push({ time: 0, meshes: [grenade, blast], step: t => {
    grenade.position.copy(path[Math.min(path.length - 1, Math.floor(t * Math.max(1, (path.length - 1) * 0.05 / 2) / 0.05))]); // long lobs are sped up to land by the 2 s fuse
    grenade.rotation.x = Math.min(t, 2) * 9;
    if (t < 2) return false;
    if (!banged) play_sound(0.9, 70);
    banged = blast.visible = true;
    grenade.visible = false;
    blast.scale.setScalar(Math.min(8, 1 + (t - 2) * 28));
    blast.material.opacity = Math.max(0, 0.45 - (t - 2) * 1.5);
    return t > 2.6;
  } });
  billow(message);
}

const puff = new THREE.CanvasTexture(paint_puff());
function paint_puff() {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  canvas.width = canvas.height = 64;
  const fade = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(1, '#fff0');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  return canvas;
}
const pale = new THREE.Color(0xe8eef2);
// smoke cloud that stays within a building's width (radius 8)
function billow({ x, y, z }) {
  const count = document.body.classList.contains('mobile') ? 24 : 45;
  const puffs = Array.from({ length: count }, (_, i) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: i % 2 ? 0x6f7275 : 0x999ca0, depthWrite: false }));
    sprite.visible = false;
    sprite.userData = { shade: i % 2 ? 0x6f7275 : 0x999ca0, angle: Math.random() * 6.28, reach: Math.sqrt(Math.random()) * 5.5, rise: Math.random() * 3 };
    scene.add(sprite);
    return sprite;
  });
  effects.push({ time: 0, meshes: puffs, step: t => {
    const age = t - 2, left = Math.max(0, 1 - age);
    for (const p of puffs) {
      const { angle, reach, rise } = p.userData;
      p.visible = age >= 0;
      p.position.set(x + Math.cos(angle) * reach, y + 0.8 + rise, z + Math.sin(angle) * reach);
      p.scale.setScalar(5);
      p.material.opacity = 0.75 * left;
      p.material.color.set(p.userData.shade).lerp(pale, 1 - left);
    }
    return age > 1;
  } });
}

// free what belongs only to this object. character meshes are shared and stay
const dispose = root => root.traverse(o => {
  if (o.isSprite) { o.material.map?.dispose(); o.material.dispose(); }
  else if (o.isMesh && !o.isSkinnedMesh && !o.geometry.userData.shared) o.geometry.dispose();
});
function remove_soldier(s) {
  dispose(s.group);
  s.gear.forEach(g => g.isSkinnedMesh && g.geometry.dispose());
  s.model.traverse(o => o.isSkinnedMesh && o.skeleton.dispose());
  scene.remove(s.group);
}
const send = data => socket?.readyState === 1 && socket.send(JSON.stringify(data));
function show_menu(title) {
  document.exitPointerLock();
  $('#message').text(title);
  $('#menu').show();
}
const glow_safe = new Map();
function over_glow(material) {
  if (!glow_safe.has(material)) {
    const copy = Object.assign(material.clone(), { transparent: true });
    if (copy.color.getHSL({}).l < 0.05) Object.assign(copy, { metalness: 0, roughness: 1 }).color.set(0x020203);
    glow_safe.set(material, copy);
  }
  return glow_safe.get(material);
}
function add_item(item) {
  setTimeout(() => {
    const loot = items.get(item.id);
    if (loot && item.rarity) loot.group.traverse(o => { if (o.isMesh && o.material.blending === THREE.AdditiveBlending) o.material.color.set(item.rarity === 2 ? 0xffc400 : 0x2f8bff); });
  });
  const group = new THREE.Group();
  const color = item_mesh(item.type, group);
  const bounds = new THREE.Box3().setFromObject(group), middle = bounds.getCenter(new THREE.Vector3());
  const radius = Math.max(0.55, bounds.getSize(new THREE.Vector3()).length() / 2 + 0.05);
  group.children.forEach(part => part.position.sub(middle));
  group.traverse(part => {
    if (part.isMesh) Object.assign(part, { material: over_glow(part.material), renderOrder: 1 });
  });
  const label = text_sprite(item.type === 'Bomb' ? 'Grenade' : item.type, 1.3);
  label.position.y = radius + 0.1;
  const glow_ball = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
  group.add(label, glow_ball);
  group.position.set(item.x, item.y + 0.5, item.z);
  scene.add(group);
  items.set(item.id, { ...item, group, label });
}
function on_message({ data }) {
  const message = JSON.parse(data);
  if (message.type === 'lobby') {
    $('#join').hide();
    $('#pick_player,#preview').toggle(!me);
    document.body.classList.add('joined');
    $('#entry').hide();
    $('#roster').text(`Group code: ${message.code}`);
    show_squad(message);
    $('#copy_button').show();
    $('#options').prop('hidden', !message.is_host);
    $('#start_button').prop('hidden', !message.is_host).prop('disabled', message.playing);
    if (!me) $('#message').text(result_text || (message.playing ? 'Match in progress. You join the next one.' : 'Ready. The host starts the match. Pick the map and bot level.'));
  }
  if (message.type === 'error') resume = null;
  if (message.type === 'over') { if (message.shown) record(message); else resume = null; }
  if (message.type === 'start') {
    set_storm(message.storm);
    start_day(message.passed);
    const start = message;
    setTimeout(() => { world.glass.forEach(g => g.broken = false); build_scenery(scene, world, [...scene.children]); build_ziplines(scene, world); (start.broken || []).forEach(i => break_glass(i, world, scene)); });
    resume = { code: new URLSearchParams(location.search).get('room'), token: message.token };
    tries = 0;
    if (message.y) setTimeout(() => me && (me.y = message.y));
    if (message.map !== world.name) { world = window.make_world(message.map); build_map(); }
    soldiers.forEach(remove_soldier);
    soldiers.clear();
    items.forEach(item => { scene.remove(item.group); dispose(item.group); });
    items.clear();
    message.items.forEach(add_item);
    cars.forEach(c => { scene.remove(c); dispose(c); });
    cars = message.cars.map(add_car);
    deaths = [];
    drop = null;
    me = { id: message.id, x: message.x, y: 0, z: message.z, vy: 0, stance: 0, yaw: Math.atan2(-message.x, -message.z), pitch: 0, health: 100, gun: null, owned: [], armour: 0, bombs: 0, meds: 0, kits: [], stamina: 100, alive: true, kills: 0, car: null, drive_speed: 0, seq: 0, down: false };
    if (message.spectator) Object.assign(me, { spectator: true, alive: false });
    snapshot = [];
    blips.clear();
    started_cars.clear();
    ignition.clear();
    document.body.classList.remove('over');
    watch_id = null;
    result_text = '';
    reload_gun = null;
    for (const key in ammo) delete ammo[key];
    $('#feed').empty();
    $('#menu,#drawer,#preview').hide();
    $('#aim').prop('hidden', false);
    $('#hud,#kits,#meds,#score,#zone,#map').show();
    $('#banner').prop('hidden', true);
    if (message.spectator) { $('#hud,#kits,#meds').hide(); $('#aim').prop('hidden', true); }
  }
  if (message.type === 'snapshot' && me) {
    snapshot = message.players;
    car_drivers = message.cars.map(c => c.driver);
    message.cars.forEach(c => { if (c.driver !== me.id) { cars[c.id].position.set(c.x, 0, c.z); cars[c.id].rotation.y = c.angle; } });
    radius = message.radius;
    footsteps(me, snapshot, audio, muted ? 0 : Number($('#volume').val()), id => blips.set(id, performance.now() + 500));
    $('#zone').text(message.zone);
    const mine = snapshot.find(p => p.id === me.id);
    if (mine) Object.assign(me, { health: mine.health, alive: mine.alive, kills: mine.kills, owned: mine.owned, kits: mine.kits, armour: mine.armour, vest: mine.vest, bombs: mine.bombs, meds: mine.meds, gun: me.owned.includes(me.gun) ? me.gun : mine.gun, car: mine.car });
    if (mine && !me.owned.includes(me.gun)) me.gun = mine.gun;
    me.gun = me.owned.includes(me.gun) ? me.gun : me.owned[0] || null;
  }
  if (message.type === 'correct' && me) {
    Object.assign(me, { x: message.x, y: message.y, z: message.z, vy: 0, peak: 0, seq: message.seq, car: message.car, down: message.down });
    if (message.down) { me.stance = 2; jump_at = 0; }
    if (message.car === null) me.drive_speed = 0;
  }
  if (message.type === 'thrown') {
    const body = soldiers.get(message.id);
    if (body) body.thrown = { from: message.from, x: message.x, z: message.z, start: performance.now() };
  }
  if (message.type === 'added') {
    add_item(message.item);
    if (message.death) {
      const near = snapshot.find(p => Math.hypot(p.x - message.item.x, p.z - message.item.z) < 2.5);
      items.get(message.item.id).show_at = performance.now() + 2700 + Math.sqrt(Math.max(0, (near?.y || 0) - message.item.y) / 9) * 1000;
    }
  }
  if (message.type === 'picked') {
    if (message.id === me?.id && message.swapped && !message.swapped.endsWith('Kit')) { me.owned = me.owned.map(g => g === me.gun ? message.swapped : g); me.gun = message.swapped; }
    const got = items.get(message.item_id);
    if (got) {
      const burst = piece(new THREE.SphereGeometry(0.5, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff1a0, transparent: true, depthWrite: false }), got.group.position);
      effects.push({ time: 0, meshes: [burst], step: t => { burst.scale.setScalar(1 + t * 4); burst.material.opacity = Math.max(0, 0.7 - t * 1.75); return t > 0.4; } });
      scene.remove(got.group);
      dispose(got.group);
    }
    items.delete(message.item_id);
  }
  if (message.type === 'shot' && me && message.id !== me.id) {
    blip(snapshot.find(p => p.id === message.id));
    const shooter = snapshot.find(p => p.id === message.id);
    if (!shooter) return;
    if (soldiers.has(shooter.id)) soldiers.get(shooter.id).fired = performance.now();
    message.ends.forEach(end => tracer([shooter.x + Math.sin(shooter.angle) * 0.7, shooter.y + heights[shooter.stance] - 0.4, shooter.z + Math.cos(shooter.angle) * 0.7], end, shooter.angle, message.flesh));
    if (!shooter.bot && Math.hypot(shooter.x - me.x, shooter.z - me.z) < 12) play_sound(0.5, guns[message.gun].pitch, side_of(shooter.x, shooter.z));
  }
  if (message.type === 'bomb') explode(message);
  if (message.type === 'drop' && me) show_drop(message);
  if (message.type === 'error') $('#message').text(message.text);
  if (message.type === 'hit' && me) { show_hit(message); if ($('#hit_sound').prop('checked')) play_sound(0.2, 1300); }
  if (message.type === 'feed') {
    deaths.push(message.text);
    const line = $('<div>').addClass('kill_card').toggleClass('headshot', !!message.headshot);
    if (message.killer) line.append($('<b>').text(message.killer), $('<span>').text(message.headshot ? '🎯 head shot' : '⚔ killed'), $('<em>').text(message.victim));
    else line.text(message.text);
    $('#feed').empty().append(line);
    clearTimeout(window.feed_timer);
    window.feed_timer = setTimeout(() => line.remove(), message.headshot ? 2500 : 2000);
    if (message.headshot) {
      $('#praise').text('Nice! Head Shot!').show();
      clearTimeout(window.praise_timer);
      window.praise_timer = setTimeout(() => $('#praise').hide(), 2000);
    }
  }
  if (message.type === 'hurt' && me) {
    const angle = me.yaw - Math.atan2(message.x - me.x, message.z - me.z);
    play_sound(0.6, 200, side_of(message.x, message.z));
    $('#danger').stop(true).css({ opacity: 1, transform: `rotate(${angle}rad)` }).animate({ opacity: 0 }, 900);
  }
  if (message.type === 'glass' && break_glass(message.index, world, scene)) {
    const g = world.glass[message.index], far = me ? Math.hypot(g.x - me.x, g.z - me.z) : 0;
    if (far < 45) shatter(audio, muted ? 0 : (1 - far / 45) * Number($('#volume').val()));
  }
  if (message.type === 'thunder') { strike(); thunder(audio, muted ? 0 : Number($('#volume').val())); }
  if (message.type === 'feed' && me && message.by === me.id) {
    kill_streak = performance.now() - last_kill < 12000 ? kill_streak + 1 : 1;
    last_kill = performance.now();
    if (kill_streak > 1) setTimeout(() => {
      $('#praise').text(['Double Kill!', 'Triple Kill!', 'Rampage!'][Math.min(kill_streak, 4) - 2]).show();
      clearTimeout(window.praise_timer);
      window.praise_timer = setTimeout(() => $('#praise').hide(), 2000);
    }, message.headshot ? 900 : 0);
  }
  if (message.type === 'reveal') {
    reveal = { id: message.id, until: performance.now() + 8000 };
    kill_cam = reveal;
    $('#reveal_note').remove();
    $('<div id="reveal_note">').text(`${message.direct ? 'Killed by' : 'Still hiding:'} ${message.name}`)
      .css({ position: 'fixed', top: '18%', left: 0, right: 0, textAlign: 'center', font: 'bold 28px sans-serif', color: '#ff5a4f', textShadow: '0 2px 4px #000', zIndex: 7, pointerEvents: 'none' }).appendTo('body');
  }
  if (message.type === 'killed' && me) {
    kill_streak = 0;
    kill_cam = { id: message.by_id, until: performance.now() + 6500 };
    me.alive = false;
    watch_id = message.by_id;
    $('#aim').prop('hidden', true);
    $('#banner').prop('hidden', false).text(message.by ? `You were killed by ${message.by}` : 'You were eliminated');
    $('#praise').hide();
    $('#danger').stop(true).css({ opacity: 0 });
  }
  if (message.type === 'over' && !message.shown) {
    for (const p of snapshot) p.alive = p.id === message.winner_id || !!message.survivors?.includes(p.id);
    if (me) me.alive = me.dancing = me.id === message.winner_id;
    const winner = soldiers.get(message.winner_id);
    if (winner) winner.dance = performance.now();
    const match = socket, height = Math.max(0, ...snapshot.filter(p => !p.alive && soldiers.has(p.id) && !soldiers.get(p.id).died).map(p => p.y));
    return void setTimeout(() => { if (socket === match) on_message({ data: JSON.stringify({ ...message, shown: true }) }); }, 2800 + Math.sqrt(height / 9) * 1000);
  }
  if (message.type === 'over') {
    const my_id = me?.id, my_kills = message.kills[my_id] ?? 0;
    me = null;
    $('#aim,#banner,#scope').prop('hidden', true);
    $('#hud,#kits').hide();
    const won = message.winner_id === my_id, mine = message.victims[my_id] || [];
    const sole = message.board.some(([name]) => name === message.winner);
    result_text = 'Match over';
    $('#start_button').text('Play again');
    show_menu(result_text);
    $('#drawer').show();
    $('#roster').empty();
    document.body.classList.add('over');
    $('#winner').toggleClass('me', won).text(won ? '🍗 Winner Winner Chicken Dinner!' : sole ? `🍗 The Chicken Dinner winner is ${message.winner}` : 'No winner this time');
    $('#mykills').empty().append($('<h3>').text(`Your total kills: ${my_kills}`), $('<p>').text('Your kill list'), $('<ol>').append(mine.map(name => $('<li>').text(name))));
    if (!mine.length) $('#mykills').append($('<p>').text('No kills this match'));
    $('#kits,#meds,#score,#zone,#danger_text,#map').hide();
    $('#feed').empty();
  }
}

function reload(now) {
  if (!me.gun || reload_gun === me.gun || (ammo[me.gun] ?? stat(me.gun).mag) === stat(me.gun).mag) return;
  reload_gun = me.gun;
  send({ type: 'reload', gun: me.gun });
  reload_until = now + stat(me.gun).reload;
  reload_sound(stat(me.gun).reload / 1000);
}
const reload_clips = {};
let reload_source = null;
let water_sound = null, water_loading = false, water_source = null, water_gain = null;
function water_step(on_water, sprinting = false) {
  if (!audio) return;
  if (!water_loading) { water_loading = true; fetch('/assets/water-walk.mp3').then(r => r.arrayBuffer()).then(b => audio.decodeAudioData(b)).then(b => { water_sound = b; }).catch(() => {}); }
  if (on_water && water_sound && !muted) {
    if (!water_source) {
      water_gain = audio.createGain(); water_gain.gain.value = 0;
      water_source = audio.createBufferSource(); water_source.buffer = water_sound; water_source.loop = true;
      water_source.loopStart = 0.05; water_source.loopEnd = water_sound.duration - 0.05;
      water_source.connect(water_gain).connect(audio.destination); water_source.start();
    }
    water_source.playbackRate.setTargetAtTime(sprinting ? 1.55 : 1, audio.currentTime, 0.08);
    water_gain.gain.setTargetAtTime(0.65 * Number($('#volume').val()), audio.currentTime, 0.08);
  } else if (water_gain) {
    water_gain.gain.setTargetAtTime(0, audio.currentTime, 0.08);
  }
}
function reload_sound(seconds) {
  const name = reload_gun === 'M16' ? 'marksman' : seconds <= 1.1 ? 'short' : 'long';
  reload_clips[name] ||= fetch(`/assets/reload-${name}.mp3`).then(r => r.arrayBuffer()).then(b => audio.decodeAudioData(b));
  const gun = reload_gun;
  reload_clips[name].then(buffer => {
    if (muted || reload_gun !== gun) return;
    const volume = audio.createGain();
    volume.gain.value = 0.8 * Number($('#volume').val());
    reload_source = audio.createBufferSource();
    reload_source.buffer = buffer;
    reload_source.playbackRate.value = Math.min(1.6, Math.max(0.8, buffer.duration / seconds));
    reload_source.connect(volume).connect(audio.destination);
    reload_source.start();
    reload_source.stop(audio.currentTime + seconds);
  });
}
function shoot(now) {
  if (!me.gun || me.car !== null || me.down || on_zip() || world.swimming(me.x, me.y, me.z)) return;
  const gun = stat(me.gun);
  if ( now - last_shot < gun.delay || reload_gun === me.gun) return;
  if (ammo[me.gun] === 0) return reload(now);
  ammo[me.gun] = (ammo[me.gun] ?? gun.mag) - 1;
  last_shot = now - last_shot < gun.delay * 2 ? last_shot + gun.delay : now;
  const aim = camera.getWorldDirection(new THREE.Vector3()), eye = camera.position;
  const muzzle = [me.x + Math.sin(me.yaw) * 0.6, me.y + heights[me.stance] - 0.4, me.z + Math.cos(me.yaw) * 0.6];
  const spread = me.gun === 'Sniper' && zooming ? 0 : (gun.spread + bloom) * (zooming ? 0.15 : 1) * (me.stance ? 0.6 : 1);
  const hits = [], ends = [];
  const solid = car_data().filter(c => !world.in_car(c, me.x, me.z));
  for (let i = 0; i < gun.pellets; i++) {
    const direction = aim.clone();
    for (const axis of ['x', 'y', 'z']) direction[axis] += (Math.random() - 0.5) * spread;
    direction.normalize();
    // find what the crosshair points at, then fire from the soldier towards it
    const target = eye.clone();
    let victim = null;
    for (let distance = eye.distanceTo(new THREE.Vector3(...muzzle)); distance < gun.range && !victim; distance += 0.2) {
      target.copy(eye).addScaledVector(direction, distance);
      if (target.y < 0 || world.hit(target.x, target.y, target.z, 0, 0.01) || world.car_at(solid, target.x, target.y, target.z, 0, 1.15)) break;
      victim = snapshot.find(p => {
        if (p.hidden) return false;
        if (p.id === me.id || !p.alive) return false;
        const at = soldiers.get(p.id)?.group.position || p;
        return Math.hypot(at.x - target.x, at.z - target.z) < (p.stance === 2 ? 0.8 : 0.45) && target.y > at.y + (p.car === null ? 0 : 1) && target.y < at.y + heights[p.stance];
      });
    }
    if (victim) hits.push({ id: victim.id, head: target.y > (soldiers.get(victim.id)?.group.position.y ?? victim.y) + heights[victim.stance] - 0.35 });
    ends.push(target.toArray().map(v => Math.round(v * 10) / 10));
    tracer(muzzle, ends[i], me.yaw, !!victim);
  }
  play_sound(0.7, gun.pitch);
  me.pitch += gun.kick;
  bloom = Math.min(0.05, bloom + gun.kick * 0.6);
  if (hits.length) $('#aim').css('color', hits.some(h => h.head) ? '#ff2b2b' : '#ffb02b');
  setTimeout(() => $('#aim').css('color', ''), 180);
  send({ type: 'shot', gun: me.gun, hits, ends });
}
function move(dt, now) {
  if (me.car !== null) {
    drive(dt);
    if (now - last_send < 50) return;
    last_send = now;
    return send({ type: 'move', seq: me.seq, gun: me.gun, x: me.x, y: 0, z: me.z, angle: me.yaw, heading: cars[me.car].rotation.y });
  }
  me.drive_speed = 0;
  const forward = me.down ? 0 : !!keys.w - !!keys.s, side = me.down ? 0 : !!keys.d - !!keys.a;
  const speed = (zooming && me.gun === 'Sniper' ? 0 : 7) * (guns[me.gun]?.speed || 1.1) * [1, 0.45, 0.14][me.stance] ;
  const moving = !!(forward || side);
  if (me.stamina <= 0) me.tired = true; else if (me.stamina > 25) me.tired = false;
  me.sprint = moving && !me.stance && !zooming && !me.tired && !!(keys.shiftleft || keys.shiftright);
  me.stamina = Math.max(0, Math.min(100, me.stamina + (me.sprint ? -22 : 14) * dt))
  const step = (world.swimming(me.x, me.y, me.z) ? 0.45 : 1) * speed * (me.sprint ? 1.55 : 1) * dt / (Math.hypot(forward, side) || 1);
  const x = me.x + (Math.sin(me.yaw) * forward - Math.cos(me.yaw) * side) * step, z = me.z + (Math.cos(me.yaw) * forward + Math.sin(me.yaw) * side) * step;
  const parked = car_data();
  const free = (px, pz) => !world.walk_blocked(parked, me.x, me.z, px, me.y, pz) && Math.abs(px) < world.half_size && Math.abs(pz) < world.half_size && !world.hit(px, me.y + 0.44, pz, 0.35, heights[me.stance] - 0.44);
  if (free(x, me.z)) me.x = x;
  if (free(me.x, z)) me.z = z;
  if (world.hit(me.x, me.y + 0.44, me.z, 0.35, 0.5)) me.y = world.surface(me.x, me.y, me.z);
  const zip = zip_ride(world, me, dt, snapshot);
  me.zip_phase = zip?.phase;
  if (zip) return send({ type: 'move', seq: me.seq, gun: me.gun, x: me.x, y: me.y, z: me.z, stance: 0, angle: me.yaw, pitch: me.pitch, zip: zip.index, zp: zip.phase });
  if (world.swimming(me.x, me.y, me.z)) me.stance = 0;
  const floor = world.ground(me.x, me.y, me.z);
  if (me.vy <= 0 && !jump_at && me.y > floor && me.y - floor <= 0.45) me.y = floor;
  me.vy -= 18 * dt;
  if (me.vy > 0 && world.hit(me.x, me.y + me.vy * dt, me.z, 0.2, heights[me.stance])) me.vy = 0;
  me.y += me.vy * dt;
  if (me.y <= floor) { me.y = floor; me.vy = 0; }
  // bend the knees briefly before leaving the ground
  if (keys.space && !me.down && !me.stance && !jump_at && me.y <= floor) jump_at = now + 120;
  if (jump_at && now >= jump_at) { if (me.y <= floor + 0.1) me.vy = 6.8; jump_at = 0; }
  if (reload_gun && (now >= reload_until || reload_gun !== me.gun)) {
    if (reload_gun === me.gun) ammo[me.gun] = stat(me.gun).mag;
    else reload_source?.stop();
    reload_gun = null;
  }
  bloom = Math.max(0, bloom - dt * 0.08);
  if (mouse_down) shoot(now);
  if (now - last_send < 50) return;
  last_send = now;
  send({ type: 'move', seq: me.seq, x: me.x, y: me.y, z: me.z, stance: me.stance, angle: me.yaw, pitch: me.pitch, gun: me.gun, moving, sprint: me.sprint, ready: !!jump_at });
  items.forEach(item => { if (!(item.show_at > now) && Math.hypot(item.x - me.x, item.z - me.z) < 1.3 && Math.abs(item.y - me.y) < 1) send({ type: 'pick', item_id: item.id }); });
}
function needs_swap({ type, x, y, z }) {
  if (Math.hypot(x - me.x, z - me.z) >= 1.6 || Math.abs(y - me.y) >= 1) return false;
  if (type.endsWith('Kit')) return me.kits.length >= 2 && !me.kits.includes(type.slice(0, -3));
  return type in guns && me.owned.length >= 4 && !me.owned.includes(type);
}
function prompt_text() {
  if (!me?.alive) return '';
  if (me.down) return 'You were knocked down. Press Z to stand';
  if (me.car !== null) return 'Press G to get out';
  if (me.y < 1 && cars.some((c, i) => car_drivers[i] === null && Math.hypot(c.position.x - me.x, c.position.z - me.z) < 4)) return 'Press G to drive';
  return [...items.values()].some(needs_swap) ? 'Press E to switch' : '';
}
// a tap is a normal throw, holding for a second adds distance
const throw_power = () => 1 + 0.35 * Math.min(1, (performance.now() - charge) / 1000);
function aim_marker() {
  if (!marker) {
    marker = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.9, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc53d, depthTest: false }));
    marker.renderOrder = 10;
  }
  if (!marker.parent) scene.add(marker);
  if (!me?.alive || me.down) charge = 0;
  marker.visible = !!charge;
  if (!charge) return;
  const land = world.throw_to(me.x, me.y + 1.5, me.z, me.yaw, me.pitch, throw_power());
  marker.position.set(land.x, land.y + 0.08, land.z);
}
function draw_map() {
  const ctx = $('#map')[0].getContext('2d'), scale = 170 / (world.half_size * 2 + 4);
  ctx.fillStyle = '#33442a';
  ctx.fillRect(0, 0, 170, 170);
  ctx.fillStyle = '#8d5f4c';
  world.houses.forEach(h => ctx.fillRect(85 - (h.x + 8) * scale, 85 - (h.z + 8) * scale, 16 * scale, 16 * scale));
  ctx.strokeStyle = '#c99bff';
  ctx.beginPath();
  ctx.arc(85, 85, radius * scale, 0, 7);
  ctx.stroke();
  if (drop) { ctx.fillStyle = '#ffc53d'; ctx.fillRect(81 - drop.x * scale, 81 - drop.z * scale, 8, 8); }
  snapshot.filter(p => p.alive && me && (p.id === me.id || (!is_night() && blips.get(p.id) > performance.now()))).sort(a => a.id === me.id ? 1 : -1).forEach(p => {
    ctx.fillStyle = me && p.id === me.id ? '#4da3ff' : '#ff4d4d';
    ctx.beginPath();
    const x = 85 - p.x * scale, y = 85 - p.z * scale, facing = p.id === me.id ? me.yaw : p.angle || 0;
    const dx = -Math.sin(facing), dy = -Math.cos(facing);
    ctx.arc(x, y, 3.5, 0, 7);
    if (p.id === me.id) {
      ctx.moveTo(x + dx * 10, y + dy * 10);
      ctx.lineTo(x + dx * 2 - dy * 4, y + dy * 2 + dx * 4);
      ctx.lineTo(x + dx * 2 + dy * 4, y + dy * 2 - dx * 4);
    }
    ctx.fill();
  });
}
const view_area = new THREE.Frustum(), view_matrix = new THREE.Matrix4(), body_area = new THREE.Sphere(new THREE.Vector3(), 2);
let max_ratio = 1, frame_number = 0, slowness = 16, scale_checked = 0, weapons_html = '';
// lower the resolution when frames are slow, and raise it again when there is room
function keep_slots(html) { if (html !== weapons_html) $('#weapons').html(weapons_html = html); }
function keep_smooth(now) {
  slowness += (Math.min(100, now - last_time) - slowness) * 0.05;
  if (now - scale_checked < 2000) return;
  scale_checked = now;
  const ratio = renderer.getPixelRatio(), next = slowness > 24 ? Math.max(0.85, ratio - 0.1) : slowness < 18 ? Math.min(max_ratio, ratio + 0.1) : ratio;
  if (next !== ratio) renderer.setPixelRatio(next);
}
function render(now) {
  keep_smooth(now);
  frame_number++;
  view_area.setFromProjectionMatrix(view_matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  // up to 0.1s of game time per frame, so slow devices don't go into slow motion
  const dt = Math.min(0.1, (now - last_time) / 1000);
  last_time = now;
  let view = null;
  if (me) {
    if (me.alive) { if (!me.dancing) for (let step = Math.ceil(dt / 0.034), i = 0; i < step; i++) move(dt / step, now); view = me; }
    else if (soldiers.get(me.id)?.falling || performance.now() - (soldiers.get(me.id)?.died || 0) < 2600) view = me;
    else if (kill_cam?.until > performance.now() && snapshot.some(p => p.id === kill_cam.id && p.alive && !p.hidden)) {
      // kill camera: a few seconds behind whoever got you
      const by = snapshot.find(p => p.id === kill_cam.id);
      view = { ...by, yaw: by.angle || 0, pitch: by.pitch || 0 };
    } else {
      const target = snapshot.find(p => p.id === watch_id && p.alive && !p.bot) || snapshot.find(p => p.alive && !p.bot);
      if (target) { watch_id = target.id; view = { ...target, yaw: target.angle || 0, pitch: target.pitch || 0 }; }
    }
    snapshot.forEach(p => update_soldier(p.id === me.id ? { ...p, x: me.x, y: me.y, z: me.z, angle: me.yaw, stance: me.stance, gun: me.gun, sprint: me.sprint, pitch: me.pitch, ready: !!jump_at, moving: !me.down && !!(keys.w || keys.a || keys.s || keys.d), car: me.car } : p, dt));
    $('#stats').text('');
    $('.kit').each((i, el) => $(el).text(me.kits[i] ? `${me.kits[i]} kit` : 'Empty kit'));
    $('#score').text(`Alive ${snapshot.filter(p => p.alive).length}/${snapshot.length}  |  Your kills ${me.kills}`);
    $('.med b').text(me.meds);
    if (me.gun) $('#stats').append(`${reload_gun ? 'Reloading...' : `Ammo ${ammo[me.gun] ?? stat(me.gun).mag}${me.kits?.includes(me.gun) ? ' (kit)' : ''}`}`);
    $('#aim').css('font-size', `${26 + bloom * 500}px`);
    soldiers.forEach((other, id) => {
      if (id === me.id || !other.group.visible) return;
      const beat = Math.floor(other.phase / Math.PI), far = Math.hypot(other.group.position.x - me.x, other.group.position.z - me.z);
      if (beat !== other.beat && far < 22) play_sound(0.25 * (1 - far / 22), 90, side_of(other.group.position.x, other.group.position.z));
      other.beat = beat;
    });
    $('#danger_text').toggle(me.alive && Math.hypot(me.x, me.z) > radius);
    $('#stamina div').css('width', `${me.stamina}%`);
    $('#fill').css('width', `${me.health}%`);
    $('#armour_fill').css('width', `${me.armour * 2}%`);
    keep_slots([0, 1, 2, 3].map(i => `<div class="slot${me.owned[i] && me.owned[i] === me.gun ? ' active' : ''}"><b>${i + 1}</b>${me.owned[i] || ''}${me.kits.includes(me.owned[i]) ? '<small style="color:#d58bff">KIT</small>' : ''}</div>`).join('') + `<div class="slot"><b>F</b>Grenade ${me.bombs}</div>`);
  }
  if (me?.spectator && view && view !== me) Object.assign(me, { x: view.x, z: view.z, yaw: view.yaw });
  const own_death = me && soldiers.get(me.id)?.died;
  $('#spectator_note').toggle(!!me?.spectator);
  // after death only the kill feed and the killed message stay on screen
  document.body.classList.toggle('dead', !!me && !me.alive);
  const scoped = !!(zooming && me?.alive && ['Sniper', 'Rifle', 'LMG'].includes(me.gun));
  const is_moving = !!(me && !me.down && (keys.w || keys.a || keys.s || keys.d));
  const on_water = !!(me?.alive && me.car == null && is_moving && me.y <= 0.3 && (Math.hypot(me.x - pond.x, me.z - pond.z) <= 6 || in_river(me.x, me.z)));
  water_step(on_water, !!me?.sprint);
  if (view) {
    const flat = Math.cos(view.pitch), forward = new THREE.Vector3(Math.sin(view.yaw) * flat, Math.sin(view.pitch), Math.cos(view.yaw) * flat);
    const body = soldiers.get(view.id ?? me.id);
    me.cam_y = body && (view.id ?? me.id) === me.id && me.alive ? body.group.position.y : (me.cam_y ?? view.y) + (view.y - (me.cam_y ?? view.y)) * (Math.abs(view.y - (me.cam_y ?? view.y)) > 4 ? 1 : Math.min(1, dt * 12));
    const prone = (view.stance || 0) === 2;
    const eye = new THREE.Vector3(view.x, me.cam_y + heights[view.stance || 0] - 0.1, view.z);
    const shoulder = new THREE.Vector3(-Math.cos(view.yaw), 0, Math.sin(view.yaw)).multiplyScalar(prone ? 0.42 : 0.7);
    const wanted = scoped ? eye.clone().addScaledVector(forward, 0.5) : prone ? eye.clone().addScaledVector(forward, -0.45).add(shoulder).setY(eye.y + 0.52 - forward.y * 0.8) : eye.clone().addScaledVector(forward, -3.8).add(shoulder).setY(eye.y + 0.6 - forward.y * 3);
    $('#aim').css('top', prone && !scoped ? '56%' : '50%');
    let reach_to = eye.clone();
    for (let k = 1; k <= 16; k++) {
      const point = eye.clone().lerp(wanted, k / 16);
      if (point.y < 0.2 || world.hit(point.x, point.y - 0.15, point.z, 0.2, 0.3)) break;
      reach_to = point;
    }
    const far = reach_to.distanceTo(eye);
    me.cam_far = scoped || far < (me.cam_far ?? far) ? far : me.cam_far + (far - me.cam_far) * Math.min(1, dt * 4) || far;
    camera.position.copy(eye).add(reach_to.sub(eye).setLength(me.cam_far));
    if (world.swimming(me.x, me.y, me.z) && world.on_bridge(camera.position.x, camera.position.z)) camera.position.y = Math.min(camera.position.y, world.lift(camera.position.x, camera.position.z) - 0.65);
    camera.lookAt(forward.multiplyScalar(30).add(eye));
  } else {
    camera.position.set(Math.sin(now / 12000) * 70, 30, Math.cos(now / 12000) * 70);
    camera.lookAt(0, 2, 0);
  }
  const own = me && soldiers.get(me.id);
  if (own) {
    own.model.visible = !scoped;
    if (scoped) own.hand.visible = false;
  }
  $('#scope').prop('hidden', !scoped);
  camera.fov = zooming && me?.alive ? guns[me.gun]?.fov || 50 : window.base_fov || 70;
  camera.updateProjectionMatrix();
  // keep the shadow area around the player, in whole steps so shadow edges don't shimmer
  sun.target.position.set(Math.round((view?.x || 0) / 4) * 4, 0, Math.round((view?.z || 0) / 4) * 4);
  sun.position.set(90, 130, 50).add(sun.target.position);
  zone.scale.set(radius, 1, radius);
  items.forEach(item => item.group.position.y = item.y + 0.55 + Math.sin(now / 350 + item.id) * 0.12);
  items.forEach(item => { const far = camera.position.distanceTo(item.group.position); if (!item.flat) item.group.traverse(o => o.castShadow = false), item.flat = true; item.group.visible = (!is_night() || far < 14) && far < 45 && !(item.show_at > performance.now()); item.label.visible = far < 18; });
  effects = effects.filter(effect => {
    if (!effect.step(effect.time += dt)) return true;
    effect.meshes.forEach(mesh => { scene.remove(mesh); dispose(mesh); });
    return false;
  });
  const hint = prompt_text();
  $('#prompt').text(hint).toggle(!!hint);
  engine_sound();
  const loading = !!(me?.alive && reload_gun);
  $('#reload').toggle(loading);
  if (loading) $('#reload_arc').css('stroke-dashoffset', Math.max(0, (reload_until - now) / stat(reload_gun).reload) * 100);
  aim_marker();
  $('#outside').toggle(!!me?.alive && Math.hypot(me.x, me.z) > radius);
  draw_map();
  weather(scene, sun, sky_light, camera, pond, $('#quality').val() === 'low');
  move_scenery(camera, sun, dt);
  torches(scene, camera, me, snapshot, soldiers, heights, !!me);
  for (const car of cars) {
    const { x, z } = car.position, dx = Math.sin(car.rotation.y) * 1.5, dz = Math.cos(car.rotation.y) * 1.5;
    car.position.y = world.lift(x, z);
    car.rotation.order = 'YXZ';
    car.rotation.x = -Math.atan2(world.lift(x + dx, z + dz) - world.lift(x - dx, z - dz), 3);
  }
  mark_killer();
  zip_handles(world, snapshot, me?.alive ? me : null, dt);
  ambience(audio, muted ? 0 : Number($('#volume').val()), raining(), me?.alive ? river_distance(me.x, me.z) : 1e9);
  draw(renderer, scene, camera, world?.name, $('#fx').prop('checked') && !document.body.classList.contains('mobile'));
}

const invite = new URLSearchParams(location.search).get('room')?.toUpperCase().slice(0, 8);
$('#room_code').val(invite);
function portraits() {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(320, 400);
  const stage = new THREE.Scene(), eye = new THREE.PerspectiveCamera(30, 0.8, 0.1, 20);
  stage.add(new THREE.HemisphereLight(0xffffff, 0x556070, 2.6));
  eye.position.set(0.7, 1.3, 3.8); eye.lookAt(0, 0.95, 0);
  const shots = cast.map((_, i) => {
    const { body, bones } = make_body(i);
    face(body, bones.Head);
    const mixer = new THREE.AnimationMixer(body);
    mixer.clipAction(assets[i].animations.find(c => c.name.endsWith('|Idle_Neutral'))).play(); mixer.update(0.1);
    stage.add(body); r.render(stage, eye); stage.remove(body);
    return r.domElement.toDataURL();
  });
  r.dispose(); r.forceContextLoss();
  return shots;
}
const shots = portraits();
cast.forEach(([, name], i) => $('<option>').val(i).text(name).appendTo('#avatars'));
$('#preview').attr('src', shots[0]);
$('#avatars').on('change', function () { avatar = Number(this.value); $('#preview').attr('src', shots[avatar]); send({ type: 'avatar', avatar }); });
$('#tab').on('click', () => { const open = $('#drawer').toggleClass('open').hasClass('open'); $('#tab').text(`${open ? '▶' : '◀'} How to play`); });
$('#message').text('Create a group or enter a code');
$('#copy_button').hide().on('click', () => navigator.clipboard ? navigator.clipboard.writeText(location.href) : prompt('Copy this link', location.href));
function join(code, create) {
  const name = $('#player_name').val().trim();
  if (!name) return $('#player_name').trigger('focus');
  if (!code) return $('#room_code').trigger('focus');
  audio = audio || new AudioContext();
  history.replaceState(null, '', `?room=${code}`);
  if (socket) socket.onclose = null, socket.close();
  socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  socket.onopen = () => send({ type: 'join', name, avatar, code, create });
  socket.onmessage = on_message;
  resume = null;
  socket.onclose = lost;
}
let resume = null, tries = 0;
function lost() {
  if (me && resume && tries++ < 10) {
    $('#score').text('Connection lost. Rejoining...');
    return void setTimeout(() => {
      socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
      socket.onopen = () => send({ type: 'rejoin', ...resume });
      socket.onmessage = on_message;
      socket.onclose = lost;
    }, 2000);
  }
  { me = null; $('#join,#pick_player,#preview').show(); document.body.classList.remove('joined'); $('#entry').show(); $('#squad').prop('hidden', true); show_menu('Disconnected from server'); }
}
$('#join_button').prop('disabled', false).on('click', () => join($('#room_code').val().trim().toUpperCase()));
$('#create_button').on('click', () => join(Math.random().toString(36).slice(2, 8).toUpperCase(), true));
$('.med').on('click', function () { this.blur(); send({ type: 'heal' }); });
$('#start_button').on('click', function () { this.blur(); send({ type: 'start', map: $('#map_name').val(), bots: $('#bots').val() }); });
const arrow_keys = { ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd' };
addEventListener('keydown', e => {
  if (!me) return;
  e.preventDefault();
  const key = arrow_keys[e.code] || e.code.replace('Key', '').toLowerCase();
  keys[key] = true;
  if (e.repeat) return;
  const slot = Number(e.code.replace(/Digit|Numpad/, ''));
  if (me.owned[slot - 1]) me.gun = me.owned[slot - 1];
  if (me.down && key === 'z') {
    me.down = false;
    me.stance = 0;
    send({ type: 'stand' });
  } else if (!me.down && me.car === null && (key === 'c' || key === 'z')) {
    const next = me.stance === (key === 'c' ? 1 : 2) ? 0 : key === 'c' ? 1 : 2;
    if (!world.hit(me.x, me.y + 0.4, me.z, 0.3, heights[next] - 0.4)) me.stance = next;
  }
  if (key === 'f' && me.alive && me.bombs && !me.down) charge = charge || performance.now();
  if (key === 'q') send({ type: 'heal' });
  if (key === 'e') items.forEach(item => { if (Math.hypot(item.x - me.x, item.z - me.z) < 1.6 && Math.abs(item.y - me.y) < 1) send({ type: 'pick', item_id: item.id, swap: true }); });
  if (key === 'r') reload(performance.now());
  if (key === 'g' && me.alive && !me.down) { me.stance = 0; send({ type: 'drive' }); }
  if (key === 'n') $('#map').toggleClass('full');
  if (key === 'm') muted = !muted;
});
addEventListener('keyup', e => {
  keys[arrow_keys[e.code] || e.code.replace('Key', '').toLowerCase()] = false;
  if (e.code !== 'KeyF' || !charge) return;
  if (me?.alive && !me.down) send({ type: 'bomb', power: throw_power() });
  charge = 0;
});
renderer.domElement.addEventListener('mousedown', e => {
  if (!me?.alive) return;
  renderer.domElement.requestPointerLock();
  if (e.button === 0) mouse_down = true;
  if (e.button === 2) zooming = true;
});
addEventListener('mouseup', e => { if (e.button === 0) mouse_down = false; if (e.button === 2) zooming = false; });
addEventListener('blur', () => { mouse_down = zooming = false; charge = 0; for (const key in keys) keys[key] = false; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  if (!document.pointerLockElement || !me) return;
  const speed = 0.0022 * Number($('#sensitivity').val()) * (zooming ? (guns[me.gun]?.fov || 50) / 90 : 1);
  me.yaw -= e.movementX * speed;
  me.pitch = Math.max(-1.2, Math.min(1.2, me.pitch - e.movementY * speed));
});
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; renderer.setSize(innerWidth, innerHeight); });
renderer.setAnimationLoop(render);

// an enemy shows on the map only while their current gun can reach me, for 0.8s after they move or shoot
const blips = new Map();
function in_their_range(p) {
  if (!me || !guns[p.gun]) return false;
  const range = p.kits?.includes(p.gun) && kits[p.gun].range || guns[p.gun].range;
  return Math.hypot(p.x - me.x, p.z - me.z) <= range;
}
function blip(p) { if (p && p.id !== me?.id && in_their_range(p)) blips.set(p.id, performance.now() + 800); }

function place_results() {
  if (!document.body.classList.contains('over')) return;
  const form = $('#menu')[0].getBoundingClientRect();
  $('#winner').css({ left: form.left + form.width / 2, top: Math.max(6, form.top - $('#winner').outerHeight() - 10) });
  $('#mykills').css({ left: Math.max(6, form.left - $('#mykills').outerWidth() - 12), top: form.top, width: Math.max(110, Math.min(230, form.left - 20)) });
}
setInterval(place_results, 100);

// walking through the pond: a splash and a spreading ring for every step
const ripples = [];
function wade(s, data) {
  const p = s.group.position;
  if (!data.alive || data.car != null || p.y > 0.3 || (Math.hypot(p.x - pond.x, p.z - pond.z) > 6 && !in_river(p.x, p.z))) return void (s.wet = null);
  s.wet ||= { x: p.x, z: p.z };
  if (Math.hypot(p.x - s.wet.x, p.z - s.wet.z) < 1.3) return;
  s.wet = { x: p.x, z: p.z };
  const far = Math.hypot(p.x - me.x, p.z - me.z);
  if (far < 20 && data.id !== me.id) splash(0.6 * (1 - far / 20), side_of(p.x, p.z));
  if (world.on_bridge(p.x, p.z) && p.y > -0.8) return;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.38, 28), new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(p.x, pond_dip(p.x, p.z) ? -0.09 : -0.76, p.z);
  scene.add(ring);
  ripples.push({ ring, born: performance.now() });
}
function splash(volume, pan) {
  if (muted || !audio) return;
  const buffer = audio.createBuffer(1, audio.sampleRate * 0.4, audio.sampleRate), samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * Math.min(1, i / 600) * (1 - i / samples.length) ** 2 * (0.6 + 0.4 * Math.sin(i / 170));
  const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain(), stereo = audio.createStereoPanner();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(2200, audio.currentTime);
  filter.frequency.exponentialRampToValueAtTime(500, audio.currentTime + 0.35);
  gain.gain.value = volume * Number($('#volume').val());
  stereo.pan.value = pan;
  source.connect(filter).connect(gain).connect(stereo).connect(audio.destination);
  source.start();
}
setInterval(() => {
  for (let i = ripples.length - 1; i >= 0; i--) {
    const { ring, born } = ripples[i], age = (performance.now() - born) / 900;
    ring.scale.setScalar(1 + age * 3);
    ring.material.opacity = Math.max(0, 0.7 * (1 - age));
    if (age >= 1) { scene.remove(ring); ring.geometry.dispose(); ring.material.dispose(); ripples.splice(i, 1); }
  }
}, 33);

function dance(s) {
  const t = (performance.now() - s.dance) / 1000, b = s.bones, beat = Math.sin(t * 9);
  s.hand.visible = false;
  s.model.position.set(beat * 0.08, Math.abs(beat) * 0.18, 0);
  s.model.rotation.set(0, Math.sin(t * 4.5) * 0.7, beat * 0.08);
  s.group.updateMatrixWorld(true);
  for (const [k, side] of [['L', 1], ['R', -1]]) {
    const parts = [b[`UpperArm${k}`], b[`LowerArm${k}`], b[`Wrist${k}`]];
    s.saved.push(...parts.slice(0, 2).map(o => [o, o.quaternion.clone(), o.position.clone()]));
    reach(...parts, s.model.localToWorld(v(side * 0.55, 1.75 + beat * side * 0.3, 0.15)), v(side, -0.3, 0).applyQuaternion(s.group.quaternion));
  }
}

// blood: a burst from the chest, a pool on the floor and a red stain over the body
const drop_shape = new THREE.SphereGeometry(0.045, 6, 5), bleeds = [];
function stain(s, on) {
  s.bled = on;
  s.model.traverse(o => {
    if (!o.isMesh) return;
    if (on) {
      o.userData.clean = o.material;
      o.userData.stained = o.material = o.material.clone();
    } else if (o.userData.clean) {
      o.material = o.userData.clean;
      o.userData.stained.dispose();
      o.userData.clean = null;
    }
  });
}
function bleed(s) {
  stain(s, true);
  const at = s.group.position, red = new THREE.MeshBasicMaterial({ color: 0xb00000, transparent: true });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshBasicMaterial({ color: 0x7c0000, transparent: true, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(at.x, at.y + 0.09, at.z);
  const drops = Array.from({ length: 70 }, () => {
    const drop = new THREE.Mesh(drop_shape, red);
    drop.position.set(at.x, at.y + 1.25, at.z);
    drop.speed = new THREE.Vector3((Math.random() - 0.5) * 3.5, 1 + Math.random() * 3, (Math.random() - 0.5) * 3.5);
    scene.add(drop);
    return drop;
  });
  scene.add(pool);
  bleeds.push({ s, pool, drops, red, floor: at.y + 0.1, age: 0, last: performance.now() });
}
setInterval(() => {
  for (let i = bleeds.length - 1; i >= 0; i--) {
    const fx = bleeds[i], now = performance.now(), dt = Math.min(0.1, (now - fx.last) / 1000);
    fx.last = now;
    fx.age += dt;
    for (const drop of fx.drops) {
      if (drop.position.y <= fx.floor) continue;
      drop.speed.y -= 11 * dt;
      drop.position.addScaledVector(drop.speed, dt);
      if (drop.position.y < fx.floor) drop.position.y = fx.floor;
    }
    fx.pool.scale.setScalar(0.1 + Math.min(1, Math.max(0, fx.age - 0.5) / 1.8) * 1.1);
    fx.pool.material.opacity = fx.red.opacity = 0.85 * Math.min(1, Math.max(0, 3.2 - fx.age) / 0.6);
    if (fx.s.bled) fx.s.model.traverse(o => o.userData.stained?.color.lerp(new THREE.Color(0x6a0000), dt * 0.9));
    if (fx.age < 3.2) continue;
    scene.remove(fx.pool, ...fx.drops);
    fx.pool.geometry.dispose(); fx.pool.material.dispose(); fx.red.dispose();
    bleeds.splice(i, 1);
  }
}, 33);

let im_ready = false;
function show_squad({ members, my_id, playing }) {
  im_ready = !!members.find(m => m.id === my_id)?.ready;
  $('#squad').prop('hidden', false);
  $('#squad h3').text(`Joined the group (${members.length})`);
  $('#squad ul').empty().append(members.map(m => $('<li>').toggleClass('ready', m.ready)
    .append($('<i>'), $('<span>').text(m.id === my_id ? `${m.name} (you)` : m.name), $('<small>').text(m.ready ? 'Ready' : 'Not ready'))));
  $('#ready_button').toggleClass('ready', im_ready).text(im_ready ? 'Ready ✓ (press to cancel)' : 'Ready').prop('disabled', playing);
}
$('#ready_button').on('click', function () { this.blur(); send({ type: 'ready', ready: !im_ready }); });
// the box sits beside the form, only while the form is showing
setInterval(() => {
  const form = $('#menu')[0].getBoundingClientRect(), box = $('#squad');
  const show = !!form.width && !box.prop('hidden');
  document.body.classList.toggle('grouped', show);
  box.css({ visibility: show ? 'visible' : 'hidden', left: Math.max(6, Math.min(form.right + 12, innerWidth - box.outerWidth() - 6)), top: Math.max(56, form.top) });
}, 100);

// settings are remembered in this browser
const saved = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const keep_value = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
function apply_quality(level) {
  max_ratio = { low: 0.7, medium: 1, high: 1.5 }[level];
  renderer.setPixelRatio(Math.min(devicePixelRatio, max_ratio));
  sun.castShadow = level !== 'low';
  $('#fx').prop('checked', level === 'high');
}
$('#quality').val(saved('quality', 'medium')).on('change', function () { keep_value('quality', this.value); apply_quality(this.value); this.blur(); });
apply_quality($('#quality').val());
$('#cross_colour').val(saved('cross', '#ffffff')).on('input', function () { keep_value('cross', this.value); aim_style(); });
$('#cross_shape').val(saved('shape', '+')).on('change', function () { keep_value('shape', this.value); aim_style(); this.blur(); });
function aim_style() {
  const aim = document.querySelector('#aim'), mark = $('#cross_shape').val();
  aim.childNodes[0].nodeValue = mark;
  $('#cross_css').text(`#aim { color: ${$('#cross_colour').val()} }`);
}
$('head').append('<style id="cross_css"></style>');
aim_style();
$('#hit_sound').prop('checked', saved('hit_sound', true)).on('change', function () { keep_value('hit_sound', this.checked); });

function watch_next(step) {
  const live = snapshot.filter(p => p.alive && !p.bot);
  if (!me || me.alive || !live.length) return;
  watch_id = live[(live.findIndex(p => p.id === watch_id) + step + live.length) % live.length].id;
}
$('#watch_back').on('click', () => watch_next(-1));
$('#watch_on').on('click', () => watch_next(1));
addEventListener('keydown', e => { if (e.code === 'ArrowLeft') watch_next(-1); if (e.code === 'ArrowRight') watch_next(1); });
setInterval(() => $('#spectate').prop('hidden', !me || me.alive || snapshot.filter(p => p.alive && !p.bot).length < 2), 250);

function show_stats() {
  const s = saved('stats', { matches: 0, wins: 0, kills: 0, best: 0 });
  $('#my_stats').text(`Matches ${s.matches} · Wins ${s.wins} · Kills ${s.kills} · Best match ${s.best}`);
}
function record(message) {
  if (!me || me.spectator) return;
  const s = saved('stats', { matches: 0, wins: 0, kills: 0, best: 0 }), kills = message.kills[me.id] || 0;
  s.matches++;
  s.wins += message.winner_id === me.id ? 1 : 0;
  s.kills += kills;
  s.best = Math.max(s.best, kills);
  keep_value('stats', s);
  show_stats();
}
show_stats();

// overhand grip: backs of the hands towards the camera behind, thumbs inwards, fingers wrapped over the bar
function grip(s, k, side, arm, at, turn, keep) {
  const b = s.bones, wrist = arm[2];
  keep(arm[0], arm[1], wrist);
  const target = at(side * 0.22, 2.48, -0.07), pole = turn(side, -0.2, 0.4);
  reach(...arm, target, pole);
  const where = name => b[name + k].getWorldPosition(v());
  const basis = (along, across) => {
    const y = along.clone().normalize(), x = across.clone().addScaledVector(y, -across.dot(y)).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
  };
  const now = basis(where('Middle2').sub(where('Wrist')), where('Index2').sub(where('Pinky2')));
  const want = basis(turn(0, 1, 0.3), turn(-side, 0, 0));
  const world_turn = want.multiply(now.invert()).multiply(wrist.getWorldQuaternion(new THREE.Quaternion()));
  wrist.quaternion.copy(wrist.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world_turn));
  wrist.updateMatrixWorld(true);
  // move the arm so the knuckles sit just above and behind the bar (HANG - 0.22)
  reach(...arm, target.add(at(side * 0.22, 2.65, -0.05)).sub(where('Middle1')), pole);
  wrist.quaternion.copy(wrist.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world_turn));
  wrist.updateMatrixWorld(true);
  const bend = (finger, directions) => directions.forEach((d, i) => {
    const bone = b[finger + (i + 1) + k], next = b[finger + (i + 2) + k];
    if (!d || !bone || !next) return;
    keep(bone);
    point(bone, next, turn(...d));
  });
  for (const finger of ['Index', 'Middle', 'Ring', 'Pinky']) bend(finger, [[0, 0.35, 1], [0, -1, 0.35], [0, -0.35, -1]]);
  bend('Thumb', [[-side, -0.4, 0.6], [-side, -0.2, 0.5]]);
}

// swimming, treading water and hanging from a zip handle with both hands
function special_pose(s, data, wet, zip, dt) {
  const hang = zip === 2 || zip === 3;
  if (!data.alive || (!hang && !wet)) return void (s.swim = null);
  const b = s.bones, t = performance.now() / 1000;
  const turn = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(s.group.quaternion);
  const at = (x, y, z) => turn(x, y, z).add(s.group.position);
  const keep = (...list) => list.forEach(o => s.saved.push([o, o.quaternion.clone(), o.position.clone()]));
  const limb = (parts, target, pole) => { keep(parts[0], parts[1]); reach(...parts, target, pole); };
  s.hand.visible = false;
  // 0 is treading water, 1 is swimming flat
  const goal = data.moving ? 1 : 0;
  s.swim = s.swim == null ? goal : s.swim + (goal - s.swim) * Math.min(1, dt * 5);
  const flat = s.swim, mix = (from, to) => from + (to - from) * flat;
  if (wet) {
    s.model.rotation.x = mix(0.35, 1.42);
    s.model.position.set(0, mix(-0.15, 1.2) + Math.sin(t * 3) * 0.05, mix(-0.2, -1.2));
  } else s.model.rotation.x = 0.07 + Math.sin(t * 3) * 0.03;
  s.group.updateMatrixWorld(true);
  for (const [k, side] of [['L', 1], ['R', -1]]) {
    const arm = [b[`UpperArm${k}`], b[`LowerArm${k}`], b[`Wrist${k}`]];
    if (!wet) { grip(s, k, side, arm, at, turn, keep); continue; }
    const leg = [b[`UpperLeg${k}`], b[`LowerLeg${k}`], b[`Ankle${k}`]], foot = b[`Foot${k}`];
    const phase = t * 4.2 + (side > 0 ? Math.PI : 0), shoulder = arm[0].getWorldPosition(v());
    // flat: over-arm strokes. still: hands sweep out and back
    const target = flat > 0.5
      ? turn(side * 0.18, -Math.sin(phase) * 0.38, Math.cos(phase) * 0.62 + 0.1)
      : turn(side * (0.48 + Math.sin(t * 3) * 0.25), -0.28, 0.3);
    limb(arm, shoulder.add(target), turn(side, flat > 0.5 ? 0.3 : -1, 0));
    const ankle = leg[2].getWorldPosition(v()), sole = foot.getWorldPosition(v()), kick = Math.sin(t * mix(4, 9) + (side > 0 ? Math.PI : 0));
    keep(foot);
    limb(leg, ankle.clone().add(turn(0, kick * mix(0.1, 0.24), mix(kick * 0.22, 0))), turn(side * 0.1, mix(0, -1), mix(1, 0.2)));
    foot.position.copy(foot.parent.worldToLocal(sole.add(leg[2].getWorldPosition(v()).sub(ankle))));
  }
  if (wet && flat > 0.5) {
    keep(b.Neck);
    point(b.Neck, b.Head, turn(0, 0.9, 0.5));
  }
}

// hide the loading screen once every model and texture has arrived and a few frames are drawn
let busy = false;
THREE.DefaultLoadingManager.onStart = () => busy = true;
THREE.DefaultLoadingManager.onLoad = () => busy = false;
const ready = setInterval(() => {
  if (busy || frame_number < 5 || !document.fonts || document.readyState !== 'complete') return;
  clearInterval(ready);
  $('#loader').fadeOut(300);
}, 400);
