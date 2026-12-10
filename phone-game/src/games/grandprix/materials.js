import {
  DataTexture, EquirectangularReflectionMapping, LinearMipmapLinearFilter,
  MeshPhysicalMaterial, MeshStandardMaterial, PMREMGenerator, RepeatWrapping, RGBAFormat,
  SRGBColorSpace, TextureLoader, UnsignedByteType, Vector2, Vector3
} from 'three';
import asphaltColor from './assets/asphalt-color.jpg?url';
import asphaltNormal from './assets/asphalt-normal.jpg?url';
import asphaltRoughness from './assets/asphalt-roughness.jpg?url';
import { venueImage, venueMap } from './venue-art.js';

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

export function roadMaterials(groundImage) {
  const loader = new TextureLoader();
  const asphaltMap = (url, colorSpace) => {
    const texture = loader.load(url);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(2.2, 2.2);
    texture.anisotropy = 8;
    if (colorSpace) texture.colorSpace = colorSpace;
    return texture;
  };
  const concrete = surfaceMaps(3, 34, .27, 174);
  concrete.map.dispose();
  concrete.map = venueMap('concrete', .72);
  const ground = surfaceMaps(5, 85, .31, 209);
  if (groundImage) {
    ground.map.dispose();
    ground.map = venueMap(groundImage);
  }
  return {
    asphalt: new MeshPhysicalMaterial({
      vertexColors: true, map: asphaltMap(asphaltColor, SRGBColorSpace),
      normalMap: asphaltMap(asphaltNormal), normalScale: new Vector2(.76, .76),
      roughnessMap: asphaltMap(asphaltRoughness), roughness: 1, specularIntensity: .16, envMapIntensity: .17
    }),
    concrete: new MeshStandardMaterial({ vertexColors: true, ...concrete }),
    turf: new MeshStandardMaterial(ground)
  };
}

export const sunDirection = new Vector3(-.55, .56, -.38).normalize();

export function createSky(renderer, circuit, scene) {
  let environment;
  let disposed = false;
  const sky = new TextureLoader().load(venueImage(circuit.id), (texture) => {
    if (disposed) return;
    const pmrem = new PMREMGenerator(renderer);
    environment = pmrem.fromEquirectangular(texture);
    pmrem.dispose();
    scene.background = texture;
    scene.environment = environment.texture;
  });
  sky.mapping = EquirectangularReflectionMapping;
  sky.colorSpace = SRGBColorSpace;
  return {
    dispose() {
      disposed = true;
      sky.dispose();
      environment?.dispose();
    }
  };
}
