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
  // fake volumetric light: from the window opening (1 to 5 high) down to the floor, fading out
  const beam = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const shaft = (high, reach, glow) => {
    const geometry = new THREE.BufferGeometry(), warm = new THREE.Color(0xffe9b0).multiplyScalar(glow);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1.45, high, 0, 1.45, high, 0, -1.7, 0.1, -reach, 1.7, 0.1, -reach], 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute([warm.r, warm.g, warm.b, warm.r, warm.g, warm.b, 0, 0, 0, 0, 0, 0], 3));
    geometry.setIndex([0, 2, 1, 1, 2, 3]);
    return geometry;
  };
  const windows = world.houses.filter(h => !h.igloo).flatMap(h => [-3.5, 3.5].flatMap(o => [1, -1].map(side => [h.x + o, h.z + side * 7.8, side])));
  for (const geometry of [shaft(5, 5.5, 0.08), shaft(1, 2.2, 0.04)]) {
    dummy.scale.setScalar(1);
    scatter(geometry, beam, windows.length, i => {
      dummy.position.set(windows[i][0], 0, windows[i][1]);
      dummy.rotation.set(0, windows[i][2] > 0 ? 0 : Math.PI, 0);
    });
  }
  // one reflecting pond on the first clear patch near the centre
  const clear = (x, z) => !world.houses.some(h => Math.abs(x - h.x) < 17 && Math.abs(z - h.z) < 17) && !world.trees.some(t => Math.hypot(x - t.x, z - t.z) < 8);
  for (let r = 10; r < half; r += 6) for (let a = 0; a < 6.28; a += 0.5) {
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!clear(x, z)) continue;
    add(new THREE.CircleGeometry(6.5, 48), water, x, -0.12, z).rotation.x = -Math.PI / 2;
    pond.set(x, 0, z);
    water.uniforms.centre.value.set(x, z);
    return;
  }
}

export const pond = new THREE.Vector3();
// depth of the shallow bowl under the pond, with a smooth edge
export const pond_dip = (x, z) => {
  const k = Math.max(0, Math.min(1, (7 - Math.hypot(x - pond.x, z - pond.z)) / 2.5));
  return 0.5 * k * k * (3 - 2 * k);
};
const mirror = new THREE.PerspectiveCamera(), look = new THREE.Vector3();
const reflection = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType });
let reflected = 0;
const frame = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
const glow = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
const size = new THREE.Vector2();
const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const waves = new THREE.TextureLoader().load('/assets/env/waternormals.jpg', t => t.wrapS = t.wrapT = THREE.RepeatWrapping);
waves.wrapS = waves.wrapT = THREE.RepeatWrapping;
const water = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { map: { value: reflection.texture }, size: { value: size }, time: { value: 0 }, waves: { value: waves }, centre: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 at; void main() { at = (modelMatrix * vec4(position, 1.0)).xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D map, waves; uniform vec2 size, centre; uniform float time; varying vec2 at;
    void main() {
      vec3 n = texture2D(waves, at * 0.11 + time * vec2(0.025, 0.018)).rgb + texture2D(waves, at * 0.23 - time * vec2(0.03, 0.012)).rgb - 1.0;
      vec2 p = gl_FragCoord.xy / size + n.xy * 0.025;
      float deep = smoothstep(6.0, 1.0, distance(at, centre));
      vec3 body = mix(vec3(0.10, 0.36, 0.36), vec3(0.01, 0.08, 0.16), deep);
      vec3 colour = mix(body, texture2D(map, vec2(p.x, 1.0 - p.y)).rgb, 0.5 - 0.15 * deep);
      colour += pow(max(dot(normalize(n.xzy), normalize(vec3(0.4, 0.8, 0.3))), 0.0), 24.0) * 0.5;
      colour = mix(vec3(0.8, 0.92, 0.95), colour, smoothstep(0.0, 0.5, 6.2 - distance(at, centre) + n.x * 0.3));
      gl_FragColor = vec4(colour, 0.55 + 0.3 * deep);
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
  uniforms: { map: { value: frame.texture }, bloom: { value: glow.texture }, depth: { value: frame.depthTexture }, texel: { value: new THREE.Vector2() }, tint: { value: new THREE.Color() } },
  vertexShader,
  fragmentShader: `uniform sampler2D map, bloom, depth; uniform vec2 texel; uniform vec3 tint; varying vec2 vUv;
    float away(vec2 uv) { return 0.2 / (600.1 - texture2D(depth, uv).x * 599.9) * 600.0; }
    float shade() {
      float here = away(vUv), dark = 0.0;
      if (here > 90.0) return 1.0;
      for (int i = 0; i < 12; i++) {
        float a = float(i) * 2.4, r = (4.0 + float(i) * 3.0) / max(1.0, here * 0.12);
        float closer = here - away(vUv + vec2(cos(a), sin(a)) * r * texel);
        dark += smoothstep(0.04, 0.35, closer) * (1.0 - smoothstep(0.6, 1.6, closer));
      }
      return 1.0 - dark / 12.0 * 0.75;
    }
    void main() { gl_FragColor = vec4(texture2D(map, vUv).rgb * shade() + texture2D(bloom, vUv).rgb * 1.5, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    float grey = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
    gl_FragColor.rgb = mix(vec3(grey), gl_FragColor.rgb, 1.12) * tint;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, smoothstep(0.0, 1.0, gl_FragColor.rgb), 0.35) * (1.0 - 0.35 * pow(distance(vUv, vec2(0.5)) * 1.35, 3.0)); }`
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
    grade.uniforms.texel.value.set(1 / size.x, 1 / size.y);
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
