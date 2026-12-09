import { RepeatWrapping, SRGBColorSpace, TextureLoader } from 'three';

const paths = import.meta.glob('./assets/*.webp', { eager: true, import: 'default', query: '?url' });

export function makeLaneTextures() {
  const library = new TextureLoader();
  const textures = new Set();
  const requests = [];

  function load(name, { repeatX = 1, repeatY = 1, linear = false } = {}) {
    let ready;
    const url = paths[`./assets/${name}.webp`];
    const texture = library.load(url, () => ready?.(), undefined, () => ready?.());
    requests.push(new Promise(resolve => { ready = resolve; }));
    if (!linear) texture.colorSpace = SRGBColorSpace;
    if (repeatX !== 1) texture.wrapS = RepeatWrapping;
    if (repeatY !== 1) texture.wrapT = RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = 4;
    textures.add(texture);
    return texture;
  }

  const palette = {
    panorama: load('panorama'),
    maple: load('maple', { repeatY: 5 }),
    laneRough: load('maple-rough', { repeatY: 5, linear: true }),
    cloth: load('acoustic'),
    metal: load('metal', { repeatX: 2, repeatY: 3 }),
    resin: load('resin', { repeatX: 2 }),
    enamel: load('enamel', { repeatX: 2 }),
    carpet: load('carpet', { repeatX: 3, repeatY: 6 }),
    returnRubber: load('return-rubber', { repeatY: 2 }),
    spark: load('spark'),
    crest: load('crest'),
    arrow: load('arrow'),
    dot: load('dot'),
    acrylic: load('acrylic'),
    brass: load('brass', { repeatX: 2 })
  };
  return { ...palette, ready: Promise.all(requests), dispose: () => textures.forEach(texture => texture.dispose()) };
}
