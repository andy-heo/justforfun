import {
  CanvasTexture, DataTexture, EquirectangularReflectionMapping, LinearMipmapLinearFilter,
  MeshStandardMaterial, PMREMGenerator, RepeatWrapping, RGBAFormat, SRGBColorSpace, TextureLoader, UnsignedByteType, Vector2, Vector3
} from 'three';
import asphaltColor from './assets/asphalt-color.jpg?url';
import asphaltNormal from './assets/asphalt-normal.jpg?url';
import asphaltRoughness from './assets/asphalt-roughness.jpg?url';

export function seededRandom(seed) {
  return () => {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    return (seed >>> 0) / 2 ** 32;
  };
}

function tile(pixels, size, color) {
  const tex = new DataTexture(pixels, size, size, RGBAFormat, UnsignedByteType);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  if (color) tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function surfaceMaps(seed, grit, strength, roughness) {
  const size = 128;
  const next = seededRandom(seed);
  const height = Float32Array.from({ length: size ** 2 }, () => next());
  const rgba = () => new Uint8Array(size ** 2 * 4);
  const color = rgba(), normal = rgba(), rough = rgba();
  const write = (out, i, r, g, b) => { out.set([r, g, b, 255], i * 4); };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const stone = height[i];
      const mottled = .55 + .13 * Math.sin(x * Math.PI / 16) * Math.sin(y * Math.PI / 32);
      const shade = 255 - grit * (stone * .7 + mottled * .3);
      const dx = (height[y * size + (x + 1) % size] - stone) * strength;
      const dy = (height[((y + 1) % size) * size + x] - stone) * strength;
      const norm = Math.hypot(dx, dy, 1);
      const matte = Math.min(255, roughness + stone * 38);
      write(color, i, shade, shade, shade);
      write(normal, i, 128 - 127 * dx / norm, 128 - 127 * dy / norm, 128 + 127 / norm);
      write(rough, i, matte, matte, matte);
    }
  }
  return { map: tile(color, size, true), normalMap: tile(normal, size, false), roughnessMap: tile(rough, size, false) };
}

export function roadMaterials() {
  const loader = new TextureLoader();
  const asphaltMap = (url, colorSpace) => {
    const texture = loader.load(url);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(2.2, 2.2);
    texture.anisotropy = 8;
    if (colorSpace) texture.colorSpace = colorSpace;
    return texture;
  };
  return {
    asphalt: new MeshStandardMaterial({
      vertexColors: true, map: asphaltMap(asphaltColor, SRGBColorSpace),
      normalMap: asphaltMap(asphaltNormal), normalScale: new Vector2(.76, .76),
      roughnessMap: asphaltMap(asphaltRoughness), roughness: .94
    }),
    concrete: new MeshStandardMaterial({ vertexColors: true, ...surfaceMaps(3, 34, .27, 174) }),
    turf: new MeshStandardMaterial({ ...surfaceMaps(5, 85, .31, 209) })
  };
}

export const sunDirection = new Vector3(-.55, .56, -.38).normalize();

export function createSky(renderer, circuit) {
  const canvas = document.createElement('canvas');
  const w = canvas.width = 1024;
  const h = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const sunset = circuit.id === 'sunreach';
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, sunset ? '#315983' : '#18538e');
  grad.addColorStop(.30, sunset ? '#8ab1cc' : '#579fdb');
  grad.addColorStop(.43, sunset ? '#dfb29e' : '#7daecf');
  grad.addColorStop(.49, sunset ? '#f1c2a3' : '#c6dfed');
  grad.addColorStop(.53, circuit.sky);
  grad.addColorStop(.62, '#777c78');
  grad.addColorStop(1, '#414d56');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const next = seededRandom(circuit.seed);
  ctx.filter = 'blur(5px)';
  for (let i = 0; i < 41; i++) {
    const x = next() * w, y = 92 + next() ** .55 * 151;
    const span = 30 + next() * 74, height = 3 + next() * 11;
    const cloud = ctx.createLinearGradient(0, y - height, 0, y + height);
    cloud.addColorStop(0, '#fff6dfae');
    cloud.addColorStop(.6, '#e6eef9b0');
    cloud.addColorStop(1, '#92a8c435');
    ctx.fillStyle = cloud;
    for (const offset of [-w, 0, w]) {
      ctx.beginPath();
      ctx.ellipse(x + offset, y, span, height, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.filter = 'none';
  const sx = (.5 + Math.atan2(sunDirection.z, sunDirection.x) / (2 * Math.PI)) * w;
  const sy = (.5 - Math.asin(sunDirection.y) / Math.PI) * h;
  const glow = ctx.createRadialGradient(sx, sy, 1, sx, sy, 62);
  glow.addColorStop(0, '#fffded');
  glow.addColorStop(.08, '#fff2c8fb');
  glow.addColorStop(.20, '#fff0b9b2');
  glow.addColorStop(1, '#ffdab300');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  const sky = new CanvasTexture(canvas);
  sky.mapping = EquirectangularReflectionMapping;
  sky.colorSpace = SRGBColorSpace;
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(sky);
  pmrem.dispose();
  return { sky, env, dispose() { sky.dispose(); env.dispose(); } };
}
