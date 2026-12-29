import * as THREE from 'three';
import { scene, add, paint_canvas } from './helpers.js';

// generated grain used for surface relief and roughness
const grain = paint_canvas(128, (ctx, size) => {
  for (let x = 0; x < size; x += 2) for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = `hsl(0 0% ${60 + Math.random() * 40}%)`;
    ctx.fillRect(x, y, 2, 2);
  }
});
grain.colorSpace = THREE.NoColorSpace;
grain.wrapS = grain.wrapT = THREE.RepeatWrapping;

export function surfaced(materials) {
  for (const [kind, m] of Object.entries(materials)) if (m.isMeshLambertMaterial) materials[kind] = new THREE.MeshStandardMaterial({ map: m.map, bumpMap: grain, roughnessMap: grain, bumpScale: 1.5 });
  return materials;
}

export function detail(world) {
  const dummy = new THREE.Object3D(), half = world.half_size;
  const scatter = (geometry, material, count, place) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    for (let i = 0; i < count; i++) { place(i); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); }
    scene.add(mesh);
  };
  scatter(new THREE.DodecahedronGeometry(0.12), new THREE.MeshStandardMaterial({ color: 0x8b8578, roughness: 1 }), 1500, () => {
    dummy.position.set((Math.random() * 2 - 1) * half, 0.04, (Math.random() * 2 - 1) * half);
    dummy.scale.setScalar(0.5 + Math.random());
  });
  // fake volumetric light: faint shafts falling from the front windows
  const beam = new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const windows = world.houses.flatMap(h => [-3.5, 3.5].flatMap(o => [1, -1].map(side => [h.x + o, h.z + side * 5.7, side])));
  dummy.scale.setScalar(1);
  scatter(new THREE.PlaneGeometry(2.8, 5.6), beam, windows.length, i => {
    dummy.position.set(windows[i][0], 2.3, windows[i][1]);
    dummy.rotation.set(windows[i][2] * 0.85, 0, 0);
  });
  // one reflecting pond on the first clear patch near the centre
  const clear = (x, z) => !world.houses.some(h => Math.abs(x - h.x) < 17 && Math.abs(z - h.z) < 17) && !world.trees.some(t => Math.hypot(x - t.x, z - t.z) < 8);
  for (let r = 10; r < half; r += 6) for (let a = 0; a < 6.28; a += 0.5) {
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!clear(x, z)) continue;
    add(new THREE.CircleGeometry(6, 40), water, x, 0.22, z).rotation.x = -Math.PI / 2;
    pond.set(x, 0, z);
    return;
  }
}

export const pond = new THREE.Vector3();
const mirror = new THREE.PerspectiveCamera(), look = new THREE.Vector3();
const reflection = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType });
let reflected = 0;
const frame = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const glow = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
const size = new THREE.Vector2();
const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const water = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { map: { value: reflection.texture }, size: { value: size }, time: { value: 0 } },
  vertexShader: 'varying vec2 at; void main() { at = (modelMatrix * vec4(position, 1.0)).xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D map; uniform vec2 size; uniform float time; varying vec2 at;
    void main() {
      float a = sin(at.x * 2.3 + time * 2.0) + sin(at.y * 3.1 - time * 1.6), b = sin((at.x + at.y) * 1.7 + time * 2.7);
      vec2 p = gl_FragCoord.xy / size + vec2(a, b) * 0.006;
      vec3 colour = mix(vec3(0.03, 0.17, 0.24), texture2D(map, vec2(p.x, 1.0 - p.y)).rgb, 0.45) + smoothstep(1.7, 2.8, a + b) * 0.3;
      gl_FragColor = vec4(colour, 0.68);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`
});
const bright = new THREE.ShaderMaterial({
  uniforms: { map: { value: frame.texture }, texel: { value: new THREE.Vector2() } },
  vertexShader,
  fragmentShader: `uniform sampler2D map; uniform vec2 texel; varying vec2 vUv;
    void main() { vec3 sum = vec3(0.0);
      for (int x = -3; x <= 3; x++) for (int y = -3; y <= 3; y++) sum += max(texture2D(map, vUv + vec2(x, y) * texel).rgb - 1.0, 0.0);
      gl_FragColor = vec4(sum / 49.0, 1.0); }`
});
const grade = new THREE.ShaderMaterial({
  uniforms: { map: { value: frame.texture }, bloom: { value: glow.texture }, tint: { value: new THREE.Color() } },
  vertexShader,
  fragmentShader: `uniform sampler2D map, bloom; uniform vec3 tint; varying vec2 vUv;
    void main() { gl_FragColor = vec4(texture2D(map, vUv).rgb + texture2D(bloom, vUv).rgb * 1.5, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    float grey = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
    gl_FragColor.rgb = mix(vec3(grey), gl_FragColor.rgb, 1.12) * tint; }`
});
const tints = { town: [1.03, 1, 0.97], desert: [1.08, 1, 0.9], snow: [0.95, 1, 1.08], forest: [0.95, 1.04, 0.95] };
const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.OrthographicCamera();

function reflect(renderer, camera) {
  mirror.copy(camera);
  camera.getWorldDirection(look).add(camera.position);
  mirror.position.y *= -1;
  mirror.lookAt(look.x, -look.y, look.z);
  renderer.setRenderTarget(reflection);
  renderer.render(scene, mirror);
}

export function draw(renderer, world_scene, camera, map, effects) {
  renderer.getDrawingBufferSize(size);
  water.uniforms.time.value = performance.now() / 1000;
  if (camera.position.distanceTo(pond) < 35 && reflected++ % 3 === 0) reflect(renderer, camera);
  if (!effects) {
    renderer.setRenderTarget(null);
    return renderer.render(world_scene, camera);
  }
  if (frame.width !== size.x || frame.height !== size.y) {
    frame.setSize(size.x, size.y);
    glow.setSize(size.x >> 2, size.y >> 2);
    bright.uniforms.texel.value.set(4 / size.x, 4 / size.y);
  }
  grade.uniforms.tint.value.setRGB(...(tints[map] || [1, 1, 1]));
  renderer.setRenderTarget(frame);
  renderer.render(world_scene, camera);
  for (const [material, target] of [[bright, glow], [grade, null]]) {
    screen.material = material;
    renderer.setRenderTarget(target);
    renderer.render(screen, flat);
  }
}
