import * as T from 'three';
import { courseImage } from './course-art.js';
import { canvasTexture, randomSource, surface } from './materials.js';
import { courseHazardArt, paperSpoolEnds, wrappedSpool } from './hazard-art.js';
import { boardwalkRoof, charredBasalt, lavaCrust, neonWindows, palmFrond, paperEdges,
  reflectorLens, rockProfile, timbers } from './track-props.js';

export const palettes = {
  neon: { top:'#1b2254', horizon:'#674987', skyGround:'#323153', sun:'#c5d9ff', light:1.75, ambient:'#a1aaff',
    ground:'#403754', curb:'#f491c8', rail:'#477398', road:'#ffffff', fog:'#625076', density:.0064, roughness:.33 },
  coast: { top:'#3a9de3', horizon:'#c9f6e5', skyGround:'#58a9a4', sun:'#fff0c4', light:3.2, ambient:'#c8f5ff',
    ground:'#4aa9a8', curb:'#fff5ce', rail:'#a17550', road:'#ffffff', fog:'#c1eee6', density:.0045, roughness:.78 },
  caldera: { top:'#77344c', horizon:'#f18456', skyGround:'#422734', sun:'#ffc17e', light:3, ambient:'#dfa3a0',
    ground:'#554352', curb:'#ffd08a', rail:'#83596a', road:'#ffffff', fog:'#a76354', density:.0065, roughness:.9 },
  attic: { top:'#b4d6c2', horizon:'#fbe1ac', skyGround:'#745242', sun:'#ffe4ab', light:3, ambient:'#eaf4d1',
    ground:'#b18c6a', curb:'#f9d393', rail:'#4f8b82', road:'#ffffff', fog:'#eedab4', density:.004, roughness:.92 }
};

export function instances(scene, geo, mat, data, shadows = false) {
  if (!data.length) return;
  const mesh = new T.InstancedMesh(geo, mat, data.length);
  const object = new T.Object3D();
  data.forEach(([x,y,z,sx,sy,sz,yaw = 0,color], i) => {
    object.position.set(x,y,z);
    object.scale.set(sx,sy,sz);
    object.rotation.y = yaw;
    object.updateMatrix();
    mesh.setMatrixAt(i, object.matrix);
    if (color) mesh.setColorAt(i, new T.Color(color));
  });
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

const loader = new T.TextureLoader();
export function courseTexture(key, layer) {
  const url = courseImage(key,layer);
  if (!url) return null;
  const map = loader.load(url);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function courseBackdrop(scene,track,key) {
  const map = courseTexture(key,'backdrop');
  map.wrapS = T.MirroredRepeatWrapping;
  map.repeat.x = key === 'coast' ? 1 : 4;
  const alphaMap = canvasTexture(4,64,(ctx,w,h) => {
    const edge = ctx.createLinearGradient(0,0,0,h);
    edge.addColorStop(0,key === 'attic' ? '#ffffff' : '#000000');
    edge.addColorStop(key === 'mesa' ? .27 : .18,'#ffffff');
    edge.addColorStop(.74,'#ffffff');
    edge.addColorStop(1,'#000000');
    ctx.fillStyle = edge;
    ctx.fillRect(0,0,w,h);
  });
  alphaMap.colorSpace = T.NoColorSpace;
  const height = { mesa:252, neon:91, coast:69, caldera:104, attic:155 }[key];
  const mat = new T.MeshBasicMaterial({ map,alphaMap,side:T.BackSide,fog:false,toneMapped:false,transparent:true,depthWrite:false });
  const geometry = new T.CylinderGeometry(325,325,height,48,1,true);
  if (key === 'coast') {
    const uv=geometry.getAttribute('uv');
    // 해변 그림의 앞쪽 잎과 지붕 끝은 파노라마 이음새에서 빼요.
    for(let i=0;i<uv.count;i++){
      const fold=1-Math.abs(uv.getX(i)*4%2-1);
      uv.setX(i,.20+.71*fold);
    }
  }
  const ring = new T.Mesh(geometry,mat);
  ring.position.set((Math.min(...track.x)+Math.max(...track.x))/2,key === 'mesa' ? 60 : height*.51-7,
    (Math.min(...track.z)+Math.max(...track.z))/2);
  ring.rotation.y = Math.PI * .32;
  scene.add(ring);
}

export function decorateCourse(scene,track,key) {
  courseBackdrop(scene,track,key);
  const random = randomSource({neon:92,coast:72,caldera:36,attic:16}[key]);
  const box = new T.BoxGeometry();
  if (key === 'neon') {
    const towers = [], windows = [], roofs = [], posts = [], lamps = [];
    for (let i=2;i<track.size;i+=9) for (const side of [-1,1]) {
      const [x,z]=track.point(i,side*(track.wall+5+random()*8));
      const yaw=track.heading(i), height=7+random()*21, width=5+random()*5;
      const street=side>0?1:-1;
      towers.push([x,height/2,z,width,height,10,yaw,random()>.5?'#857da6':'#60779c']);
      roofs.push([x,height+.16,z,width+1,.35,10.5,yaw,'#9790b5']);
      for(let tier=1.4;tier<height-.4;tier+=2.4) {
        const dx=Math.cos(yaw)*street*(width*.5+.03), dz=-Math.sin(yaw)*street*(width*.5+.03);
        windows.push([x+dx,tier,z+dz,1,.76,6.65,yaw,tier%2>1?'#fb94d7':'#8de7ff']);
      }
      const [px,pz]=track.point(i,side*(track.wall+.7));
      posts.push([px,2,pz,.19,4,.19,yaw,'#787aa3']);
      lamps.push([px,4.03,pz,.60,.23,.61,yaw,'#adf4ff']);
    }
    const structure=surface('#b2a8c2',{type:'metal',roughness:.53});
    instances(scene,box,structure,towers,true);
    instances(scene,box,structure,roofs);
    instances(scene,box,structure,posts);
    instances(scene,new T.PlaneGeometry(1,1).rotateY(Math.PI/2),neonWindows(),windows);
    instances(scene,box,reflectorLens(),lamps);
  } else if (key === 'coast') {
    const trunks=[], fronds=[], huts=[], roofs=[], supports=[], stormWindows=[];
    for (let i=3;i<track.size;i+=8) for (const side of [-1,1]) {
      const [x,z]=track.point(i,side*(track.wall+3+random()*8));
      const height=3+random()*4;
      trunks.push([x,height*.5,z,.38,height,.38,0,'#8e7050']);
      for(let blade=0;blade<6;blade++) {
        const yaw=blade*Math.PI/3+i;
        fronds.push([x,height-.10,z,1+blade%2*.17,.86+blade%3*.15,1+blade%2*.15,yaw,
          blade%2?'#c4db93':'#afd690']);
      }
      if(i%3===0) {
        const yaw=track.heading(i), fx=Math.sin(yaw), fz=Math.cos(yaw);
        huts.push([x,2.55,z,3.7,2.3,3.63,yaw,'#d4755a']);
        roofs.push([x,3.69,z,2.17,.96,2.12,yaw,'#dca481']);
        for(const a of [-1.44,1.44]) for(const b of [-1.42,1.42]){
          supports.push([x+fz*a+fx*b,.65,z-fx*a+fz*b,.19,1.47,.19,yaw,'#b28a63']);
        }
        supports.push([x,1.43,z,4.08,.19,3.99,yaw,'#b78d66']);
        for(const s of [-1,1]) stormWindows.push([x+s*fx*1.835,2.69,z+s*fz*1.835,1.26,.79,.10,yaw,'#75928c']);
      }
      const [px,pz]=track.point(i,side*(track.width-1));
      supports.push([px,track.y[i]*.3-.42,pz,.44,track.y[i]*1.4+.9,.44,i,'#a08065']);
    }
    const wood=timbers();
    const leaves=surface('#c7d18e',{seed:841,type:'fabric',roughness:.86});
    leaves.side=T.DoubleSide;
    leaves.vertexColors=true;
    instances(scene,new T.CylinderGeometry(.3,.55,1,7),wood,trunks);
    instances(scene,palmFrond(),leaves,fronds);
    instances(scene,box,wood,huts,true);
    instances(scene,boardwalkRoof(),wood,roofs,true);
    instances(scene,box,wood,supports);
    instances(scene,box,surface('#8da5a2',{type:'metal',roughness:.24}),stormWindows);
  } else if (key === 'caldera') {
    const columns=[], magma=[];
    for(let i=3;i<track.size;i+=6) for(const side of [-1,1]) {
      const [x,z]=track.point(i,side*(track.wall+8+random()*9));
      const h=5+random()*14, ri=2+random()*3;
      columns.push([x,h*.31,z,ri,h,ri,i,random()>.5?'#d8a38d':'#b69b9d']);
      magma.push([x,.03,z,ri*1.5,.075,ri*2,i,random()>.3?'#db9b81':'#ffc38b']);
    }
    instances(scene,rockProfile(false),charredBasalt(),columns,true);
    instances(scene,new T.CylinderGeometry(.95,1,1,12),lavaCrust(),magma);
  } else {
    const books=[], pages=[], spools=[];
    for(let i=3;i<track.size;i+=9) for(const side of [-1,1]) {
      const [x,z]=track.point(i,side*(track.wall+4+random()*6));
      const yaw=track.heading(i)+(random()-.5)*.55;
      if(i%2) {
        const stack=2+Math.floor(random()*4);
        for(let tier=0;tier<stack;tier++) {
          books.push([x,.9+tier*1.45,z,8-tier*.7,1.45,10-tier*.7,yaw,['#ba6654','#5a9690','#ac7963'][tier%3]]);
          pages.push([x,.9+tier*1.45,z,8.05-tier*.7,.98,9.4-tier*.7,yaw,'#fff5db']);
        }
      } else {
        spools.push([x,2.8,z,2.13,2,2.13,yaw,'#a1c5b8']);
      }
    }
    const fabric=surface('#e9e0c6',{type:'fabric'});
    instances(scene,box,fabric,books,true);
    instances(scene,box,paperEdges(),pages);
    for(const [geometry,material] of wrappedSpool({thread:fabric,wood:paperSpoolEnds()})){
      instances(scene,geometry,material,spools,true);
    }
  }
}

export function hazardModels(scene,track,hazards) {
  if (!hazards.length) return () => {};
  const warning=new T.MeshBasicMaterial({color:'#ffda70',transparent:true,opacity:.75,depthWrite:false});
  const marker=new T.RingGeometry(.72,1,24).rotateX(-Math.PI/2);
  const art=new Map();
  const models=hazards.map(hazard => {
    const group=new T.Group();
    group.rotation.order='YXZ';
    const mark=new T.Mesh(marker,warning);
    mark.scale.setScalar(hazard.radius);
    if (!art.has(hazard.kind)) art.set(hazard.kind,courseHazardArt(hazard.kind));
    art.get(hazard.kind)(group);
    scene.add(group,mark);
    return { group,mark,hazard };
  });
  return time => {
    for(const {group,mark,hazard:h} of models) {
      group.visible=h.visible;
      const elevation=h.kind==='cone'?0:h.kind==='wash'?.045:1.42;
      group.position.set(h.x,h.y+h.height+elevation,h.z);
      group.rotation.y=track.heading(h.index);
      if(h.kind==='rock') group.rotation.z=time*2.5;
      if(h.kind==='spool'){
        const lateral=(h.z-track.z[h.index])*track.tx[h.index]-(h.x-track.x[h.index])*track.tz[h.index];
        group.rotation.y+=.22;
        group.rotation.z=-(lateral-h.lane)/1.6;
      }
      mark.position.set(h.x,h.y+.05,h.z);
      mark.visible=h.warning;
    }
  };
}
