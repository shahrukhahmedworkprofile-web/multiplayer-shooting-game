// HDRI sky, and the storm: day slowly turns to night with rain, lightning and a waterfall by the pond.
import * as THREE from 'three';
import { darkness, is_night } from './night.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

let day_sky = null;
const DUSK = 240; // seconds from day to night
let storm = false, started = 0, rain, flash = 0;
const day = new THREE.Color(0xcfe3ef), night = new THREE.Color(0x0b1426);

export const strike = () => { flash = 1; };
export const raining = () => storm;
export function set_storm(on) { storm = !!on; started = performance.now(); }

export function load_sky(scene) {
  new RGBELoader().load('/assets/env/quarry_01_1k.hdr', sky => {
    sky.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = scene.background = sky; // lights the scene and shows in reflections
    scene.children.filter(o => o.geometry?.parameters?.radius === 450).forEach(o => o.visible = false);
  });
}

function drops(count, size, colour, opacity) {
  const points = new Float32Array(count * 6), geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity }));
  lines.frustumCulled = false;
  lines.userData = { size, seeds: Array.from({ length: count }, () => [Math.random(), Math.random(), Math.random()]) };
  return lines;
}
function animate(lines, seconds, place) {
  const at = lines.geometry.attributes.position, length = lines.userData.size;
  lines.userData.seeds.forEach((seed, i) => {
    const [x, y, z] = place(seed, seconds);
    at.setXYZ(i * 2, x, y, z);
    at.setXYZ(i * 2 + 1, x, y + length, z);
  });
  at.needsUpdate = true;
}

export function weather(scene, sun, sky_light, camera, pond, low) {
  const seconds = performance.now() / 1000, dark = darkness(), night_now = is_night();
  flash *= 0.86;
  sun.intensity = night_now ? 0.03 : 1.35 - 0.9 * dark;
  sun.color.set(0xffe2b8).lerp(new THREE.Color(0xff8a4a), dark);
  sky_light.intensity = (night_now ? 0.07 : 0.85 - 0.5 * dark) + flash * 2.5;
  scene.environmentIntensity = (night_now ? 0.02 : 0.55 - 0.35 * dark) + flash;
  scene.backgroundIntensity = (night_now ? 0.02 : 0.85 - 0.6 * dark) + flash * 0.5;
  scene.fog.color.copy(day).lerp(night, night_now ? 1 : dark * 0.7);
  if (night_now) scene.fog.color.set(0x02040a);
  scene.fog.near = night_now ? 12 : 90;
  scene.fog.far = night_now ? 75 : 330;
  if (night_now && scene.background?.isTexture) { day_sky = scene.background; scene.background = new THREE.Color(0x02040a); }
  else if (!night_now && day_sky && !scene.background?.isTexture) scene.background = day_sky;
  if (!rain) scene.add(rain = drops(3500, 0.7, 0xaecbff, 0.45));
  rain.visible = storm;
  if (!storm) return;
  rain.geometry.setDrawRange(0, low ? 2000 : 7000);
  const eye = camera.position;
  animate(rain, seconds, ([a, b, c], t) => [eye.x + (a - 0.5) * 60, eye.y - 10 + ((b - t * 1.3) % 1 + 1) % 1 * 28, eye.z + (c - 0.5) * 60]);
}
