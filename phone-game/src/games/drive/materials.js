import * as THREE from 'three';

export function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function canvasTexture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function surface(base, { seed = 4, type = 'stone', roughness = .85, metalness = 0, clearcoat = 0 } = {}) {
  const size = 128;
  const rgb = [1, 3, 5].map(offset => parseInt(base.slice(offset, offset + 2), 16));
  const random = randomSource(seed);
  const values = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const normals = new Uint8Array(albedo.length);
  const rough = new Uint8Array(albedo.length);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    const grain = random() - .5;
    const broad = Math.sin(x * Math.PI / 32 + Math.sin(y * Math.PI / 32)) * .24 +
      Math.cos(y * Math.PI / 16 + x * Math.PI / 32) * .14;
    let feature = 0;
    if (type === 'rubber') feature = ((y + (x < 64 ? x : 128 - x) * .7) % 23 < 4 ? -.68 : 0);
    if (type === 'fabric') feature = (x % 4 < 2 ? .3 : 0) - (y % 4 < 2 ? .22 : 0);
    if (type === 'metal') feature = Math.sin(y * Math.PI * .5) * .17;
    if (type === 'snow') feature = grain > .45 ? .4 : 0;
    const strength = type === 'metal' ? .14 : .36;
    values[i] = (grain * .58 + broad * .55 + feature) * (type === 'metal' ? .25 : .66);
    for (let c = 0; c < 3; c++) albedo[i * 4 + c] = Math.max(0, Math.min(255,
      rgb[c] * (1 + (grain + broad + feature) * strength)));
    albedo[i * 4 + 3] = 255;
    rough.set([255, Math.max(25, Math.min(255, 225 + (grain + feature) * 45)), 255, 255], i * 4);
  }
  const at = (x, y) => values[((y + size) % size) * size + (x + size) % size];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = at(x - 1, y) - at(x + 1, y);
    const dy = at(x, y + 1) - at(x, y - 1);
    const d = Math.hypot(dx, dy, 1);
    normals.set([128 + 127 * dx / d, 128 + 127 * dy / d, 128 + 127 / d, 255], (y * size + x) * 4);
  }
  function make(data, colorSpace = THREE.NoColorSpace) {
    const map = new THREE.DataTexture(data, size, size);
    map.colorSpace = colorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = 4;
    map.needsUpdate = true;
    return map;
  }
  const relief = type === 'metal' ? .26 : type === 'fabric' ? .61 : .82;
  const config = { map: make(albedo, THREE.SRGBColorSpace), normalMap: make(normals), roughnessMap: make(rough),
    normalScale: new THREE.Vector2(relief, relief), roughness, metalness };
  return clearcoat ? new THREE.MeshPhysicalMaterial({ ...config, clearcoat, clearcoatRoughness: .25 }) :
    new THREE.MeshStandardMaterial(config);
}

export function makeSky(cold, palette) {
  const width = 256, height = 128;
  const data = new Float32Array(width * height * 4);
  const top = new THREE.Color(palette?.top ?? (cold ? '#4d8bc2' : '#626fa2'));
  const horizon = new THREE.Color(palette?.horizon ?? (cold ? '#c6e8fc' : '#ffc697'));
  const ground = new THREE.Color(palette?.skyGround ?? (cold ? '#617e97' : '#70433b'));
  const light = new THREE.Vector3(-.52, .37, -.76).normalize();
  const tint = new THREE.Color(palette?.sun ?? (cold ? '#ffeaca' : '#ffc286'));
  const color = new THREE.Color();
  for (let y = 0; y < height; y++) {
    const latitude = (y / (height - 1) - .5) * Math.PI;
    const t = Math.sin(latitude);
    for (let x = 0; x < width; x++) {
      const longitude = (x / width - .5) * Math.PI * 2;
      const dot = Math.cos(latitude) * (Math.cos(longitude) * light.x + Math.sin(longitude) * light.z) + t * light.y;
      const sun = 11 * Math.max(0, dot) ** 1300;
      const glow = .36 * Math.max(0, dot) ** 11;
      const cloud = Math.max(0, Math.sin(longitude * 5 + y * .38) * .57 + Math.sin(longitude * 13 - y * .24) * .19 - .22);
      color.copy(horizon).lerp(t > 0 ? top : ground, Math.min(1, Math.abs(t) ** .53));
      if (t > .06) color.lerp(horizon, cloud * Math.sin(latitude * 4) ** 2 * .83);
      const i = (y * width + x) * 4;
      data.set([color.r + tint.r * (sun + glow), color.g + tint.g * (sun + glow), color.b + tint.b * (sun + glow), 1], i);
    }
  }
  const map = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return { map, light };
}

export function contactTexture() {
  return canvasTexture(64, 64, (ctx) => {
    const shadow = ctx.createRadialGradient(32, 32, 3, 32, 32, 32);
    shadow.addColorStop(0, '#060a12ba');
    shadow.addColorStop(.5, '#060a1270');
    shadow.addColorStop(1, '#060a1200');
    ctx.fillStyle = shadow;
    ctx.fillRect(0, 0, 64, 64);
  });
}

export function haloTexture() {
  return canvasTexture(64, 64, (ctx) => {
    const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, '#ffffffe0');
    glow.addColorStop(.23, '#ffffff85');
    glow.addColorStop(.58, '#ffffff27');
    glow.addColorStop(1, '#ffffff00');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 64, 64);
  });
}

export function labelTexture(text, subtitle, ink, paper) {
  return canvasTexture(256, 128, (ctx) => {
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(7, 7, 242, 114);
    ctx.globalAlpha = .25;
    for (let i = 0; i < 256; i += 5) ctx.fillRect(i, 2, 1, 123);
    ctx.globalAlpha = 1;
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.font = '900 53px system-ui';
    ctx.fillText(text, 128, 66, 228);
    ctx.font = '700 19px system-ui';
    ctx.fillText(subtitle, 128, 100, 220);
  });
}
