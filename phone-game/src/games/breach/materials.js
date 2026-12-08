import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry, SRGBColorSpace,
  TextureLoader, Vector2
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import stoneColor from './assets/terrazzo_tiles-Diffuse.webp?url';
import stoneNormal from './assets/terrazzo_tiles-nor_gl.webp?url';
import stoneRough from './assets/terrazzo_tiles-rough.webp?url';
import carpetColor from './assets/dirty_carpet-Diffuse.webp?url';
import carpetNormal from './assets/dirty_carpet-nor_gl.webp?url';
import carpetRough from './assets/dirty_carpet-rough.webp?url';
import concreteColor from './assets/brushed_concrete-Diffuse.webp?url';
import concreteNormal from './assets/brushed_concrete-nor_gl.webp?url';
import concreteRough from './assets/brushed_concrete-rough.webp?url';

const BOX = new BoxGeometry(1, 1, 1);
const BEVEL = new RoundedBoxGeometry(1, 1, 1, 1, .11);
const CYLINDER = new CylinderGeometry(.5, .5, 1, 16);
const SPHERE = new SphereGeometry(.5, 12, 8);

export function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function paintedSurface(kind) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const data = ctx.createImageData(128, 128);
  const random = seededRandom(kind.length * 71);
  for (let y = 0; y < 128; y++) {
    const brush = 4 * Math.sin(y * 1.33) + 3 * Math.cos(y * .81);
    for (let x = 0; x < 128; x++) {
      const i = (y * 128 + x) * 4;
      const weave = (x % 3 - 1) * 9 + (y % 4 < 2 ? 6 : -6);
      const grit = (random() - .5) * (kind === 'wall' ? 30 : 19);
      const long = 8 * Math.sin(x / 7 + y / 14) + 6 * Math.cos(x / 19 - y / 8);
      const pattern = kind === 'metal' ? brush + 3 * Math.sin(x / 18) : kind === 'fabric' ? weave : long;
      const shade = 206 + pattern + grit;
      data.data.set([shade, shade, shade, 255], i);
    }
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

export function createMaterials(renderer) {
  const textures = new Set();
  const materials = new Map();
  const geometries = new Set();
  const loader = new TextureLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  function configure(texture, color = false) {
    if (color) texture.colorSpace = SRGBColorSpace;
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.anisotropy = maxAniso;
    textures.add(texture);
    return texture;
  }

  const surfaces = {
    stone: [stoneColor, stoneNormal, stoneRough],
    carpet: [carpetColor, carpetNormal, carpetRough],
    concrete: [concreteColor, concreteNormal, concreteRough]
  };

  function surface(kind, tint, polished = false) {
    const key = kind + tint;
    if (!materials.has(key)) {
      const [albedo, normal, rough] = surfaces[kind];
      const settings = {
        color: tint, map: configure(loader.load(albedo), true), normalMap: configure(loader.load(normal)),
        roughnessMap: configure(loader.load(rough)), normalScale: new Vector2(.5, .5)
      };
      const mat = polished
        ? new MeshPhysicalMaterial({ ...settings, clearcoat: .83, clearcoatRoughness: .14, roughness: .38, metalness: .12 })
        : new MeshStandardMaterial({ ...settings, roughness: .88 });
      materials.set(key, mat);
    }
    return materials.get(key);
  }

  const patterns = new Map();
  function material(color, kind = 'paint') {
    const key = color + ':' + kind;
    if (materials.has(key)) return materials.get(key);
    let mat;
    if (kind === 'light') {
      mat = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(2.1) });
    } else if (kind === 'glass') {
      mat = new MeshPhysicalMaterial({
        color, metalness: .78, roughness: .16, clearcoat: .7,
        transparent: true, opacity: .29, depthWrite: false
      });
    } else {
      const base = kind === 'gloss' ? 'paint' : kind;
      if (!patterns.has(base)) {
        const canvas = paintedSurface(base);
        patterns.set(base, [configure(new CanvasTexture(canvas), true), configure(new CanvasTexture(canvas))]);
      }
      const [map, microsurface] = patterns.get(base);
      const roughness = { metal: .49, fabric: .93, wall: .80, paint: .63, gloss: .33 }[kind];
      const settings = {
        color, map, bumpMap: microsurface, bumpScale: kind === 'wall' ? .034 : .009,
        roughnessMap: microsurface, roughness, metalness: kind === 'metal' ? .66 : .04
      };
      mat = kind === 'gloss'
        ? new MeshPhysicalMaterial({ ...settings, clearcoat: .62, clearcoatRoughness: .23 })
        : new MeshStandardMaterial(settings);
    }
    materials.set(key, mat);
    return mat;
  }

  function ownGeometry(geometry) {
    geometries.add(geometry);
    return geometry;
  }

  function graphic(width, height, draw, settings = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext('2d'));
    const texture = configure(new CanvasTexture(canvas), true);
    const mat = new MeshBasicMaterial({ map: texture, ...settings });
    materials.set(mat.uuid, mat);
    return mat;
  }

  function primitive(geometry, parent, mat, x, y, z, sx, sy, sz) {
    const item = new Mesh(geometry, mat);
    item.position.set(x, y, z);
    item.scale.set(sx, sy, sz);
    parent.add(item);
    return item;
  }

  const box = (parent, mat, ...dimensions) => primitive(BOX, parent, mat, ...dimensions);
  const bevel = (parent, mat, ...dimensions) => primitive(BEVEL, parent, mat, ...dimensions);
  const tube = (parent, mat, ...dimensions) => primitive(CYLINDER, parent, mat, ...dimensions);
  const round = (parent, mat, ...dimensions) => primitive(SPHERE, parent, mat, ...dimensions);

  function plane(parent, mat, x, y, z, width, height, tilesX = 1, tilesY = 1) {
    const geometry = ownGeometry(new PlaneGeometry(width, height));
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * tilesX, uv.getY(i) * tilesY);
    const item = primitive(geometry, parent, mat, x, y, z, 1, 1, 1);
    item.receiveShadow = mat.isMeshStandardMaterial && !mat.transparent;
    return item;
  }

  function batch(group) {
    group.updateMatrixWorld(true);
    const bins = new Map();
    group.traverse((mesh) => {
      if (!mesh.isMesh || mesh.userData.unbatched || mesh.material.transparent) return;
      const key = [mesh.material.id, Number(mesh.castShadow), Math.floor(mesh.matrixWorld.elements[14] / 14)].join(':');
      if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push(mesh);
    });
    for (const meshes of bins.values()) {
      if (meshes.length < 2) continue;
      const transformed = meshes.map((mesh) => {
        const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        return geometry.applyMatrix4(mesh.matrixWorld);
      });
      const merged = mergeGeometries(transformed);
      transformed.forEach((geometry) => geometry.dispose());
      const source = meshes[0];
      const mesh = new Mesh(ownGeometry(merged), source.material);
      mesh.userData.batched = true;
      mesh.castShadow = source.castShadow;
      mesh.receiveShadow = source.receiveShadow;
      for (const item of meshes) item.removeFromParent();
      group.add(mesh);
    }
  }

  function releaseBatch(group) {
    group.traverse((mesh) => {
      if (mesh.userData.batched && geometries.delete(mesh.geometry)) mesh.geometry.dispose();
    });
  }

  function dispose() {
    for (const geometry of geometries) geometry.dispose();
    for (const mat of materials.values()) mat.dispose();
    for (const texture of textures) texture.dispose();
  }

  return { material, surface, graphic, box, bevel, tube, round, plane, primitive, batch, releaseBatch, ownGeometry, dispose };
}
