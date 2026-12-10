import * as T from 'three';
import { labelTexture, randomSource } from './materials.js';
import { courseTexture, instances } from './scenery.js';
import { stackTyre } from './track-props.js';

export function paintMesaGround(material) {
  material.map.dispose();
  material.map = courseTexture('mesa','sand');
  material.map.wrapS = material.map.wrapT = T.MirroredRepeatWrapping;
  material.map.anisotropy = 4;
  material.vertexColors = true;
}

export function mesaGroundUV(geometry) {
  const positions = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const tints = new Float32Array(positions.count*3);
  const pale = new T.Color(1.25,1.18,1.09);
  const ochre = new T.Color(1.07,.95,.80);
  const sienna = new T.Color(.78,.57,.48);
  const tint = new T.Color();
  for (let i=0;i<positions.count;i++) {
    const x = positions.getX(i), z = positions.getZ(i);
    const field = .5+.27*Math.sin(x*.039+z*.024)+.23*Math.cos(z*.052-x*.013);
    uv.setXY(i,x/20,z/20);
    tint.copy(sienna).lerp(ochre,T.MathUtils.smoothstep(field,.07,.52)).lerp(pale,T.MathUtils.smoothstep(field,.48,.92));
    tint.toArray(tints,i*3);
  }
  geometry.setAttribute('color',new T.BufferAttribute(tints,3));
}

function dustDevils(scene,track) {
  const random = randomSource(90613);
  const funnels = [[.19,-1],[.50,1],[.77,-1]].map(([fraction,side]) => {
    const i = Math.floor(fraction*track.size);
    const [x,z] = track.point(i,side*(track.wall+12));
    return { x,z, y:track.y[i], seed:random()*6 };
  });
  const size = 19;
  const geo = new T.BufferGeometry();
  const positions = new T.BufferAttribute(new Float32Array(funnels.length*size*3),3);
  const heights = new T.BufferAttribute(new Float32Array(funnels.length*size),1);
  geo.setAttribute('position',positions);
  geo.setAttribute('rise',heights);
  const model = new T.Points(geo,new T.ShaderMaterial({
    transparent:true, depthWrite:false, toneMapped:false,
    vertexShader:`
      attribute float rise;
      varying float plume;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp((.63+rise*1.1)*770.0/(-eye.z),1.0,76.0);
        plume = (.95-rise*.68)*(1.0-smoothstep(25.0,155.0,-eye.z));
      }`,
    fragmentShader:`
      varying float plume;
      void main() {
        vec2 p = gl_PointCoord*2.0-1.0;
        float r = max(0.0,1.0-dot(p,p));
        gl_FragColor = vec4(.74,.44,.24,r*r*plume*.23);
        #include <colorspace_fragment>
      }`
  }));
  model.frustumCulled = false;
  scene.add(model);
  for (let i=0;i<heights.count;i++) heights.setX(i,(i%size+.5)/size);
  let last = -1;
  return (time,enabled) => {
    model.visible = enabled;
    if (!enabled || time-last < .043) return;
    last = time;
    for (const [index,point] of funnels.entries()) for (let j=0;j<size;j++) {
      const h = heights.getX(index*size+j);
      const phase = time*(2.8+h*1.3)+point.seed+j*1.07;
      const spread = .29+h*1.9;
      positions.setXYZ(index*size+j,point.x+Math.cos(phase)*spread+Math.sin(time*.68)*1.8,
        point.y+.22+h*5.9,point.z+Math.sin(phase)*spread+h*1.2);
    }
    positions.needsUpdate = true;
  };
}

export function mesaTrackside(scene,track,{ frame,stone,signBoard }) {
  const box = new T.BoxGeometry();
  const post = [], signs = [], tyreRows = [], curb = [], awnings = [];
  const signTypes = [
    ['공방 앞','SPARK SERVICE','#fff1cd','#843547'],
    ['노을 정류장','DUSK POST','#ffe5b3','#5a423c'],
    ['감속','BRAKE MARKER','#493033','#ffbf71'],
    ['별가루 소다','FIZZ STOP','#fff8df','#456867']
  ];
  const roadStride = Math.round(40*track.size/track.length);
  for (let n=0,i=roadStride;i<track.size-5;i+=roadStride,n++) {
    const side = n%2 ? 1 : -1, heading = track.heading(i), y = track.y[i];
    const gap = track.shortcutWidth(i,side);
    const [x,z] = track.point(i,side*(track.wall+2.4+gap));
    const [rx,rz] = [Math.cos(heading),-Math.sin(heading)];
    const [dx,dz] = [Math.sin(heading),Math.cos(heading)];
    signs.push({ x,y:y+2.65,z,heading,n:n%signTypes.length });
    for (const end of [-1,1]) post.push([x+rx*end*.82,y+1.3,z+rz*end*.82,.16,2.6,.17,heading]);
    awnings.push([x,y+3.24,z,2.51,.13,.65,heading,n%2 ? '#efcc8c' : '#de8572']);
    for (const off of [-1.30,.11,1.53]) {
      const px = x+dx*(off+2.0)-rx*side*.6;
      const pz = z+dz*(off+2.0)-rz*side*.6;
      for (let row=0;row<2+(n%3===1);row++) {
        const wear = (n+row+Math.round(off*5)+16)%3;
        tyreRows.push([px+rx*row*.031,y+.27+row*.306,pz+dz*row*.029,
          1-wear*.023,1,1-wear*.023,heading+row*.51,['#f2ebe2','#e9dace','#fff1dd'][wear]]);
      }
      curb.push([px,y+.08,pz,1.16,.17,1.16,heading,'#d3a88c']);
    }
  }
  const overheadLabel = labelTexture('우편 순환로','SPARK WORKS','#ffe4a1','#7a4545');
  for (const fraction of [.17,.53,.84]) {
    const i = Math.round(track.size*fraction), y = track.y[i], heading = track.heading(i);
    const [x,z] = track.point(i);
    const span = track.wall+.75;
    awnings.push([x,y+4.97,z,span*2.14,.22,.47,heading,'#edb56e']);
    const marker = signBoard(4.55,.93,overheadLabel);
    marker.position.set(x,y+4.55,z);
    marker.rotation.y = heading+Math.PI;
    scene.add(marker);
    for (const side of [-1,1]) {
      const [px,pz] = track.point(i,side*span);
      post.push([px,y+2.37,pz,.32,4.74,.29,heading,'#915850']);
      curb.push([px,y+.26,pz,1.28,.57,1.08,heading]);
      awnings.push([px,y+4.35,pz,.56,.19,.62,heading,'#ffe5aa']);
    }
  }
  instances(scene,box,frame,post);
  instances(scene,box,stone,awnings);
  instances(scene,box,stone,curb);
  const tyres = stackTyre();
  instances(scene,tyres.geometry,tyres.material,tyreRows);
  const marks = signTypes.map(args => labelTexture(...args));
  for (const sign of signs) {
    const board = signBoard(2.36,1.19,marks[sign.n]);
    board.position.set(sign.x,sign.y,sign.z);
    board.rotation.y = sign.heading+Math.PI;
    scene.add(board);
  }
  return dustDevils(scene,track);
}
