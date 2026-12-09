import * as T from 'three';

export function createEffects(scene, sprite) {
  const contactCanvas = document.createElement('canvas');
  contactCanvas.width = contactCanvas.height = 64;
  const paint = contactCanvas.getContext('2d');
  const shade = paint.createRadialGradient(32, 32, 2, 32, 32, 31);
  shade.addColorStop(0, 'rgba(20,23,30,.65)');
  shade.addColorStop(.45, 'rgba(20,23,30,.35)');
  shade.addColorStop(1, 'rgba(20,23,30,0)');
  paint.fillStyle = shade;
  paint.fillRect(0, 0, 64, 64);
  const contact = new T.CanvasTexture(contactCanvas);
  contact.colorSpace = T.SRGBColorSpace;
  function shadow(x, y, z, width, depth) {
    const material = new T.MeshBasicMaterial({ map: contact, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const mesh = new T.Mesh(new T.PlaneGeometry(width, depth), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  }
  const count = 128;
  const geometry = new T.BufferGeometry();
  const positions = new Float32Array(count * 3).fill(-500);
  const colors = new Float32Array(count * 3);
  const entries = Array.from({ length: count }, () => ({ ttl: 0 }));
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage));
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3).setUsage(T.DynamicDrawUsage));
  const points = new T.Points(geometry, new T.PointsMaterial({
    size: sprite ? .29 : .13, map: sprite, vertexColors: true, transparent: true, opacity: .82, depthWrite: false
  }));
  points.frustumCulled = false;
  scene.add(points);
  let next = 0;

  function burst(x, y, z, kind, amount = 10) {
    const water = kind === 'water';
    const color = new T.Color(water ? '#b8f4f3' : kind === 'cheer' ? '#ffc56f' : '#ead1a9');
    for (let i = 0; i < amount; i++) {
      const j = next++ % count;
      const angle = Math.random() * Math.PI * 2;
      const speed = .35 + Math.random() * (water ? 2.9 : 1.6);
      Object.assign(entries[j], { ttl: .34 + Math.random() * .38, x, y, z,
        dx: Math.cos(angle) * speed, dz: Math.sin(angle) * speed, dy: .55 + Math.random() * (water ? 2.8 : 1.2) });
      colors.set([color.r, color.g, color.b], j * 3);
    }
    geometry.attributes.color.needsUpdate = true;
  }

  function update(dt) {
    for (const [i, e] of entries.entries()) {
      if (e.ttl <= 0) continue;
      e.ttl -= dt;
      e.x += e.dx * dt;
      e.y += e.dy * dt;
      e.z += e.dz * dt;
      e.dy -= dt * 6;
      const at = i * 3;
      positions[at] = e.x;
      positions[at + 1] = e.ttl > 0 ? e.y : -500;
      positions[at + 2] = e.z;
    }
    geometry.attributes.position.needsUpdate = true;
  }

  return { shadow, burst, update, dispose: () => contact.dispose() };
}
