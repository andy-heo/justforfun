import * as T from 'three';

export function makeHull(world, boat) {
  const vertex = [];
  const uv = [];
  const index = [];
  const span = 28;
  const rings = 12;
  for (let i=0; i<=span; i++) {
    const u = i / span;
    const width = .038 + .66 * Math.sin(Math.PI*u)**.72;
    for (let j=0; j<=rings; j++) {
      const a = Math.PI * j / rings;
      vertex.push(width * Math.cos(a), .13 + .23 * (2*u-1)**4 - .50 * Math.sin(a), 4.2*u-2.1);
      uv.push(u, j/rings);
      if (i && j) {
        const k = i*(rings+1)+j;
        index.push(k,k-1,k-rings-1,k-1,k-rings-2,k-rings-1);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertex, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const shell = world.mesh(geometry, boat.color, boat.hull, 0, 0, 0, { physical:true, side:T.DoubleSide });
  world.art.surface(shell.material, 'metal');
  shell.material.color.set(boat.color);
  for (const side of [-1,1]) {
    const points = [];
    for (let i=0;i<=span;i++) {
      const u=i/span;
      points.push(new T.Vector3(side*(.038+.66*Math.sin(Math.PI*u)**.72),.13+.23*(2*u-1)**4,4.2*u-2.1));
    }
    const rail = world.mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points), 28,.045,5,false), '#3d3026',boat.hull);
    world.art.surface(rail.material,'wood');
  }
}
