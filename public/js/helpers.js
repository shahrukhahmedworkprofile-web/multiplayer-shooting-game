import * as THREE from 'three';
export const scene = new THREE.Scene();
export const textures = new THREE.TextureLoader();
export function photo(file, color, repeat, bump) {
  const load = (name, srgb) => { const t = textures.load(`/assets/${name}`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return new THREE.MeshStandardMaterial({ color, roughness: 0.9, map: load(file, true), bumpMap: bump ? load(bump) : null, bumpScale: 2 });
}
export function paint_canvas(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}
// 16 pixel tiles with no smoothing give the block look
export function pixels(colors, lines) {
  const map = paint_canvas(16, ctx => {
    for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) {
      const mortar = lines && (y % 4 === 3 || (x + (Math.floor(y / 4) % 2) * 4) % 8 === 7);
      ctx.fillStyle = mortar ? lines : colors[Math.floor(Math.random() * colors.length)];
      ctx.fillRect(x, y, 1, 1);
    }
  });
  map.magFilter = THREE.NearestFilter;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshLambertMaterial({ map });
}
export const paint = (color, metalness = 0, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
export function add(geometry, material, x, y, z, parent = scene) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
export const box = (w, h, d, material, x, y, z, parent) => add(new THREE.BoxGeometry(w, h, d), material, x, y, z, parent);
export const rod = (r, length, material, x, y, z, parent) => {
  return box(r * 2, r * 2, length, material, x, y, z, parent);
};

