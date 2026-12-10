import * as T from 'three';

const files = import.meta.glob(
  ['./assets/*.webp', '../logroll/assets/*.webp', '../canoe/assets/*.webp', '../jumprope/assets/*.webp'],
  { eager: true, query: '?url', import: 'default' }
);
const url = (game, key) => files[`${game === 'redlight' ? '.' : '../' + game}/assets/${key}.webp`];

export function momentArt(hud, game) {
  const status = hud.querySelector('.party-status');
  const art = document.createElement('img');
  art.className = 'party-moment-art';
  art.alt = '';
  art.decoding = 'async';
  art.hidden = true;
  status.prepend(art);
  let previous;
  return moment => {
    if (moment === previous) return;
    previous = moment;
    const src = moment && url(game, moment === 'result' ? 'sign' : moment);
    art.hidden = true;
    if (src) {
      art.onload = () => { if (previous === moment) art.hidden = false; };
      art.src = src;
      if (art.complete && art.naturalWidth) art.hidden = false;
    }
  };
}

export function sceneArt(game, scene) {
  const loader = new T.TextureLoader();
  const textures = new Map();
  const trees = [];
  const eye = new T.Vector3();
  const tint = new T.Color();
  const hsl = {};
  let disposed = false;

  function texture(key, repeat = 1, data = false, dataset = game) {
    const path = url(dataset, key);
    if (!path) return null;
    const id = path + ':' + repeat + ':' + data;
    if (textures.has(id)) return textures.get(id);
    const map = loader.load(path, () => { if (disposed) map.dispose(); });
    map.colorSpace = data ? T.NoColorSpace : T.SRGBColorSpace;
    if (repeat > 1) {
      map.wrapS = map.wrapT = T.MirroredRepeatWrapping;
      map.repeat.setScalar(repeat);
      map.anisotropy = 4;
    }
    textures.set(id, map);
    return map;
  }

  const backdrop = url(game, 'panorama');
  let panorama;
  if (backdrop) {
    const sky = loader.load(backdrop, map => {
      if (disposed) map.dispose();
      else scene.background = map;
    });
    textures.set(backdrop, sky);
    sky.colorSpace = T.SRGBColorSpace;
    sky.repeat.set(.9, .57);
    sky.offset.set(.05, .11);
    scene.backgroundIntensity = .93;
    panorama = sky;
  }

  function surface(material, kind, repeat = 1, detail = true) {
    const map = texture(kind, repeat);
    if (!map) return;
    material.map = map;
    const relief = detail && (material.isMeshStandardMaterial || material.isMeshPhongMaterial) && texture(kind + '-relief', repeat, true);
    if (relief && material.isMeshStandardMaterial) {
      material.roughnessMap = relief;
    } else if (relief && material.isMeshPhongMaterial) {
      material.specularMap = relief;
    }
    material.needsUpdate = true;
  }

  function dress(material, geometry) {
    tint.copy(material.color).getHSL(hsl);
    const { h, s, l } = hsl;
    const natural = geometry.type.includes('Icosahedron') || geometry.type.includes('Dodecahedron');
    const leaf = natural || geometry.type === 'CylinderGeometry' || geometry.type === 'ConeGeometry';
    const kind = leaf && h > .19 && h < .49 && s > .17 ? 'foliage'
      : natural ? 'rock' : s > .24 && h < .18 && l < .55 ? 'wood'
      : h > .42 && s > .18 ? 'metal' : 'stone';
    surface(material, kind, 1, false);
    material.color.lerp(tint.set('#ffffff'), kind === 'stone' ? .29 : .26);
    if (material.isMeshStandardMaterial) material.roughness = kind === 'metal' ? .74 : .94;
  }

  function sign(parent, x, y, z, yaw = 0, width = 1.35) {
    const map = texture('sign');
    if (!map) return;
    const panel = new T.Mesh(new T.PlaneGeometry(width, width), new T.MeshLambertMaterial({ map, side: T.DoubleSide }));
    panel.position.set(x, y, z);
    panel.rotation.y = yaw;
    parent.add(panel);
  }

  const characters = texture('characters', 1, false, 'redlight');
  const expressions = texture('expressions', 1, false, 'redlight');
  const vegetation = texture('trees', 1, false, 'redlight');
  const particles = texture('particles');
  const vest = game === 'canoe' ? texture('vest') : null;

  function tree(x, y, z, width, height, cell) {
    if (!vegetation) return;
    const geo = new T.PlaneGeometry(width, height);
    const uv = geo.attributes.uv;
    const col = cell % 4;
    const row = Math.floor(cell / 4);
    for (let i = 0; i < 4; i++) {
      uv.setXY(i, (col + uv.getX(i) * .96 + .02) / 4, (1 - row + uv.getY(i) * .96 + .02) / 2);
    }
    const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ map: vegetation, alphaTest: .41, toneMapped: false, side: T.DoubleSide }));
    mesh.position.set(x, y + height * .5, z);
    trees.push(mesh);
    scene.add(mesh);
    return mesh;
  }

  function frame(camera) {
    for (const tree of trees) {
      tree.visible = !!vegetation.image;
      eye.copy(camera.position).sub(tree.position);
      tree.rotation.y = Math.atan2(eye.x, eye.z);
    }
    if (panorama) {
      const azimuth = camera.rotation.y;
      panorama.offset.x = .05 + Math.sin(azimuth) * .044;
    }
  }

  return {
    texture, surface, dress, sign, characters, expressions, particles, vest, tree, frame,
    dispose() {
      disposed = true;
      for (const map of textures.values()) map.dispose();
    }
  };
}
