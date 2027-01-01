// morning to night over three minutes; torches on the guns after dark
import * as THREE from 'three';
export const NIGHT_AT = 180;
let started = performance.now();
export const start_day = passed => { started = performance.now() - (passed || 0) * 1000; };
export const elapsed = () => (performance.now() - started) / 1000;
export const darkness = () => Math.min(1, Math.max(0, (elapsed() - 30) / (NIGHT_AT - 30)));
export const is_night = () => elapsed() >= NIGHT_AT;

const beam_shape = new THREE.ConeGeometry(2.2, 12, 20, 1, true).translate(0, -6, 0).rotateX(-Math.PI / 2);
const beam_look = new THREE.MeshBasicMaterial({ color: 0xffedb0, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
const bulb_look = new THREE.MeshBasicMaterial({ color: 0xfff6cc, fog: false });
const lights = [], glows = new Map();
const clock = Object.assign(document.createElement('div'), { id: 'night_clock' });
clock.style.cssText = 'position:fixed;left:50%;top:82px;transform:translateX(-50%);color:#fff;font:600 13px system-ui;text-shadow:0 0 4px #000;pointer-events:none';
document.body.append(clock);

// one real light for me and a few for the nearest others; everyone else shows as a glowing beam
export function torches(scene, camera, me, players, soldiers, heights, playing) {
  const left = Math.ceil(NIGHT_AT - elapsed());
  clock.textContent = !playing ? '' : left > 0 ? `Night falls in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Night: torches on';
  while (lights.length < 4) {
    const light = new THREE.SpotLight(0xfff1c4, 0, 45, 0.42, 0.55, 0.9);
    scene.add(light, light.target);
    lights.push(light);
  }
  const lit = playing && is_night() ? players.filter(p => p.alive && !p.hidden && p.car == null) : [];
  const mine = p => p.id === me?.id, far = p => mine(p) ? -1 : Math.hypot(p.x - camera.position.x, p.z - camera.position.z);
  lit.sort((a, b) => far(a) - far(b));
  const seen = new Set();
  lit.forEach((p, i) => {
    const yaw = mine(p) ? me.yaw : p.angle || 0, pitch = (mine(p) ? me.pitch : p.pitch) || 0;
    const body = soldiers.get(p.id)?.group.position || p, height = heights[p.stance || 0] - 0.45;
    const from = new THREE.Vector3(body.x + Math.sin(yaw) * 0.7, body.y + height, body.z + Math.cos(yaw) * 0.7);
    const to = from.clone().add(new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(20));
    if (lights[i]) {
      lights[i].position.copy(from);
      lights[i].target.position.copy(to);
      lights[i].intensity = mine(p) ? 45 : 25;
    }
    let glow = glows.get(p.id);
    if (!glow) {
      glow = new THREE.Group();
      glow.add(new THREE.Mesh(beam_shape, beam_look), new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), bulb_look));
      glows.set(p.id, glow);
      scene.add(glow);
    }
    glow.visible = true;
    glow.children[0].visible = !mine(p);
    glow.position.copy(from);
    glow.lookAt(to);
    seen.add(p.id);
  });
  for (let i = lit.length; i < lights.length; i++) lights[i].intensity = 0;
  glows.forEach((glow, id) => { if (!seen.has(id)) glow.visible = false; });
}
