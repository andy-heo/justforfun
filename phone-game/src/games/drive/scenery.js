import * as T from 'three';
import { courseImage } from './course-art.js';
import { canvasTexture, randomSource, surface } from './materials.js';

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
  map.repeat.x = 4;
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
  const ring = new T.Mesh(new T.CylinderGeometry(325,325,height,48,1,true),mat);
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
    const towers = [], windows = [], roofs = [], posts = [];
    for (let i=2;i<track.size;i+=9) for (const side of [-1,1]) {
      const [x,z]=track.point(i,side*(track.wall+5+random()*8));
      const yaw=track.heading(i), height=7+random()*21, width=5+random()*5;
      const street=side>0?1:-1;
      towers.push([x,height/2,z,width,height,10,yaw,random()>.5?'#857da6':'#60779c']);
      roofs.push([x,height+.16,z,width+1,.35,10.5,yaw,'#9790b5']);
      for(let tier=1.4;tier<height-.4;tier+=2.4) {
        const dx=Math.cos(yaw)*street*(width*.5+.03), dz=-Math.sin(yaw)*street*(width*.5+.03);
        windows.push([x+dx,tier,z+dz,.04,.65,6.65,yaw,tier%2>1?'#f66cc4':'#72dffc']);
      }
      const [px,pz]=track.point(i,side*(track.wall+.7));
      posts.push([px,2,pz,.19,4,.19,yaw,'#787aa3']);
      windows.push([px,4.03,pz,.66,.26,.66,yaw,'#a4f3ff']);
    }
    const structure=surface('#b2a8c2',{type:'metal',roughness:.53});
    const luminous=new T.MeshBasicMaterial({ color:'#ffffff' });
    instances(scene,box,structure,towers,true);
    instances(scene,box,structure,roofs);
    instances(scene,box,structure,posts);
    instances(scene,box,luminous,windows);
  } else if (key === 'coast') {
    const trunks=[], fronds=[], huts=[], roofs=[], supports=[];
    for (let i=3;i<track.size;i+=8) for (const side of [-1,1]) {
      const [x,z]=track.point(i,side*(track.wall+3+random()*8));
      const height=3+random()*4;
      trunks.push([x,height*.5,z,.38,height,.38,0,'#8e7050']);
      for(let blade=0;blade<6;blade++) {
        const yaw=blade*Math.PI/3+i;
        fronds.push([x+Math.sin(yaw)*1.2,height,z+Math.cos(yaw)*1.2,.67,.20,1.65,yaw,blade%2?'#7bba74':'#4c9c73']);
      }
      if(i%3===0) {
        huts.push([x,2.5,z,3.7,2.4,3.6,i,'#de6f51']);
        roofs.push([x,3.85,z,4.4,.65,4.3,i,'#fff0ca']);
      }
      const [px,pz]=track.point(i,side*(track.width-1));
      supports.push([px,track.y[i]*.3-.42,pz,.44,track.y[i]*1.4+.9,.44,i,'#a08065']);
    }
    const wood=surface('#d9b48d',{type:'stone'});
    instances(scene,new T.CylinderGeometry(.3,.55,1,7),wood,trunks);
    instances(scene,new T.SphereGeometry(1,6,3),surface('#b7e7a2'),fronds);
    instances(scene,box,wood,huts,true);
    instances(scene,box,wood,roofs,true);
    instances(scene,box,wood,supports);
  } else if (key === 'caldera') {
    const columns=[], magma=[];
    for(let i=3;i<track.size;i+=6) for(const side of [-1,1]) {
      const [x,z]=track.point(i,side*(track.wall+8+random()*9));
      const h=5+random()*14, ri=2+random()*3;
      columns.push([x,h*.34,z,ri,h,ri,i,random()>.5?'#80606e':'#6c5569']);
      magma.push([x,.03,z,ri*1.5,.075,ri*2,i,random()>.3?'#dd4d18':'#ff923c']);
    }
    instances(scene,new T.CylinderGeometry(.74,1,1,6),surface('#8f7380'),columns,true);
    instances(scene,new T.CylinderGeometry(.95,1,1,9),new T.MeshBasicMaterial(),magma);
  } else {
    const books=[], pages=[], spools=[], rims=[];
    for(let i=3;i<track.size;i+=9) for(const side of [-1,1]) {
      const [x,z]=track.point(i,side*(track.wall+4+random()*6));
      const yaw=track.heading(i)+(random()-.5)*.55;
      if(i%2) {
        const stack=2+Math.floor(random()*4);
        for(let tier=0;tier<stack;tier++) {
          books.push([x,.9+tier*1.45,z,8-tier*.7,1.45,10-tier*.7,yaw,['#ba6654','#5a9690','#ac7963'][tier%3]]);
          pages.push([x,.9+tier*1.45,z,8.05-tier*.7,.98,9.4-tier*.7,yaw,'#f2deb9']);
        }
      } else {
        spools.push([x,2.8,z,2.9,5.6,2.9,yaw,'#5f9c99']);
        rims.push([x,.3,z,3.9,.6,3.9,yaw,'#c69262'],[x,5.4,z,3.9,.6,3.9,yaw,'#e1b480']);
      }
    }
    const fabric=surface('#e9e0c6',{type:'fabric'});
    const cylinder=new T.CylinderGeometry(1,1,1,14);
    instances(scene,box,fabric,books,true);
    instances(scene,box,surface('#fff0d4'),pages);
    instances(scene,cylinder,fabric,spools);
    instances(scene,cylinder,surface('#dab386'),rims,true);
  }
}

export function hazardModels(scene,hazards) {
  if (!hazards.length) return () => {};
  const orange=new T.MeshStandardMaterial({color:'#ff7028',roughness:.8,emissive:'#b72a00',emissiveIntensity:.21});
  const stripe=new T.MeshStandardMaterial({color:'#fff0ce'});
  const wave=new T.MeshStandardMaterial({color:'#72e9ee',roughness:.28,transparent:true,opacity:.68,depthWrite:false});
  const rock=new T.MeshStandardMaterial({color:'#633c49',roughness:.65});
  const yarn=surface('#c76576',{type:'fabric'});
  const warning=new T.MeshBasicMaterial({color:'#ffda70',transparent:true,opacity:.75,depthWrite:false});
  const cone=new T.ConeGeometry(.79,1.9,9);
  const band=new T.CylinderGeometry(.39,.58,.3,9);
  const waveShape=new T.SphereGeometry(1,12,5);
  const boulder=new T.IcosahedronGeometry(1.8,0);
  const spool=new T.CylinderGeometry(1.38,1.38,2.4,12).rotateZ(Math.PI/2);
  const rim=new T.CylinderGeometry(1.64,1.64,.23,12).rotateZ(Math.PI/2);
  const marker=new T.RingGeometry(.72,1,24).rotateX(-Math.PI/2);
  const models=hazards.map(hazard => {
    const group=new T.Group();
    const mark=new T.Mesh(marker,warning);
    mark.scale.setScalar(hazard.radius);
    if(hazard.kind==='cone') {
      const coneMesh=new T.Mesh(cone,orange); coneMesh.position.y=.95;
      const marking=new T.Mesh(band,stripe); marking.position.y=.65;
      group.add(coneMesh,marking);
    } else if(hazard.kind==='wash') {
      const swelling=new T.Mesh(waveShape,wave); swelling.scale.set(2.65,.36,3.5);
      group.add(swelling);
    } else if(hazard.kind==='rock') {
      group.add(new T.Mesh(boulder,rock));
    } else {
      group.add(new T.Mesh(spool,yarn));
      const a=new T.Mesh(rim,stripe), b=new T.Mesh(rim,stripe);
      a.position.x=-1.17; b.position.x=1.17;
      group.add(a,b);
    }
    scene.add(group,mark);
    return { group,mark,hazard };
  });
  return time => {
    for(const {group,mark,hazard:h} of models) {
      group.visible=h.visible;
      const elevation=h.kind==='cone'?0:h.kind==='wash'?.10:1.42;
      group.position.set(h.x,h.y+h.height+elevation,h.z);
      if(h.kind==='spool'||h.kind==='rock') group.rotation.z=time*2.5;
      mark.position.set(h.x,h.y+.05,h.z);
      mark.visible=h.warning;
    }
  };
}
