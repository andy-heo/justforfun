import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { canvasTexture, randomSource, surface } from './materials.js';
import { charredBasalt, rockProfile } from './track-props.js';

const lathe = (points,segments=24) => new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),segments);

export function foamCan() {
  const label = canvasTexture(512,128,(ctx,w,h) => {
    const paint=ctx.createLinearGradient(0,0,0,h);
    paint.addColorStop(0,'#514b28');paint.addColorStop(.12,'#8e8839');
    paint.addColorStop(.43,'#9f9c43');paint.addColorStop(.86,'#575d31');
    paint.addColorStop(1,'#322f28');
    ctx.fillStyle=paint;ctx.fillRect(0,0,w,h);
    const random=randomSource(9854);
    for(let i=0;i<800;i++){
      ctx.fillStyle=i%2?'#f7eabd30':'#13181239';
      ctx.fillRect(random()*w,random()*h,1+random()*4,.55+random()*1.1);
    }
    for (const y of [23,86]){
      ctx.fillStyle='#293133';ctx.fillRect(0,y,w,12);
      ctx.fillStyle='#ebd679';
      for(let x=-8;x<w;x+=24){
        ctx.beginPath();ctx.moveTo(x,y+12);ctx.lineTo(x+9,y+12);
        ctx.lineTo(x+19,y);ctx.lineTo(x+10,y);ctx.fill();
      }
    }
    ctx.fillStyle='#f5e39c';
    for(let x=64;x<w;x+=128){
      ctx.save();ctx.translate(x,60);ctx.rotate(Math.PI/4);ctx.fillRect(-9,-9,18,18);
      ctx.fillStyle='#554c24';ctx.fillRect(-5,-5,10,10);ctx.restore();
    }
  });
  const alloy=surface('#9e9681',{type:'metal',roughness:.49,metalness:.44});
  const body=new T.MeshStandardMaterial({map:label,roughness:.69,metalness:.15});
  const foam=new T.MeshStandardMaterial({color:'#b5cf57',emissive:'#a9e837',emissiveIntensity:.57,roughness:.53});
  const shell=lathe([[.36,.04],[.46,.055],[.48,.105],[.475,.155],[.445,.182],
    [.445,.49],[.474,.52],[.468,.56],[.40,.585],[.31,.59]]);
  const seam=lathe([[0,.045],[.36,.045],[.47,.051],[.51,.078],[.51,.117],[.47,.144]]);
  const cap=lathe([[.475,.54],[.46,.593],[.40,.625],[.36,.65],[.24,.67],[0,.67]]);
  const valve=lathe([[.095,.66],[.11,.692],[.098,.735],[.049,.76],[0,.76]],14);
  const latch=new RoundedBoxGeometry(.29,.052,.12,2,.018);
  latch.translate(.245,.674,0);
  const stripTexture=canvasTexture(192,192,(ctx,w,h)=>{
    ctx.translate(w/2,h/2);
    ctx.strokeStyle='#f0d94cd4';ctx.lineWidth=4;
    ctx.beginPath();ctx.arc(0,0,91,0,2*Math.PI);ctx.stroke();
    ctx.strokeStyle='#ffd65e';ctx.lineWidth=8;
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      ctx.beginPath();ctx.arc(0,0,81,a+.043,a+.27);ctx.stroke();
    }
    ctx.fillStyle='#a8d94e32';
    ctx.beginPath();ctx.arc(0,0,78,0,Math.PI*2);ctx.fill();
  });
  const traceGeometry=new T.PlaneGeometry(4.13,4.13).rotateX(-Math.PI/2);
  const daytimeTrail=new T.MeshBasicMaterial({map:stripTexture,transparent:true,depthWrite:false,
    toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2});
  return () => {
    const group=new T.Group();
    group.add(new T.Mesh(shell,body),new T.Mesh(seam,alloy),new T.Mesh(cap,alloy),
      new T.Mesh(latch,alloy),new T.Mesh(valve,foam));
    return {group,trace:new T.Mesh(traceGeometry,daytimeTrail)};
  };
}

function trafficCone() {
  const shape=lathe([[.69,.12],[.73,.16],[.70,.23],[.61,.43],[.50,.72],[.38,1.06],[.26,1.37],
    [.15,1.68],[.098,1.77],[.05,1.80],[0,1.80]]);
  const map=canvasTexture(192,192,(ctx,w,h)=>{
    const ramp=ctx.createLinearGradient(0,h,0,0);
    ramp.addColorStop(0,'#762e25');ramp.addColorStop(.17,'#cc4721');
    ramp.addColorStop(.5,'#fa7b36');ramp.addColorStop(1,'#ee592b');
    ctx.fillStyle=ramp;ctx.fillRect(0,0,w,h);
    for(const pos of [.415,.64]){
      ctx.fillStyle='#fff1ba';ctx.fillRect(0,h*pos,w,h*.084);
      ctx.fillStyle='#c9b99d';ctx.fillRect(0,h*pos,w,2);
    }
    const random=randomSource(912);
    for(let i=0;i<450;i++){
      ctx.fillStyle=i%3?'#e0cdd448':'#651f2a45';
      ctx.fillRect(random()*w,random()*h,1+random()*2,1);
    }
  });
  const finish=new T.MeshStandardMaterial({map,roughness:.73,emissiveMap:map,
    emissive:'#ffc284',emissiveIntensity:.18});
  const foot=new RoundedBoxGeometry(1.54,.20,1.54,2,.10).translate(0,.105,0);
  const rubber=surface('#504549',{type:'rubber',roughness:.94});
  return group => group.add(new T.Mesh(foot,rubber),new T.Mesh(shape,finish));
}

function breakingWash() {
  const map=canvasTexture(256,256,(ctx,w,h)=>{
    const color=ctx.createLinearGradient(0,0,w,h*.60);
    color.addColorStop(0,'#218b9440');color.addColorStop(.31,'#65c4c0a5');
    color.addColorStop(.70,'#b5eae0b5');color.addColorStop(1,'#6fbbb3a8');
    ctx.fillStyle=color;ctx.fillRect(0,0,w,h);
    const random=randomSource(4312);
    for(let i=0;i<65;i++){
      const y=random()*h, x=random()*w;
      ctx.beginPath();ctx.moveTo(x,y);
      ctx.bezierCurveTo(x+10,y-10,x+27,y+13,x+43,y);
      ctx.strokeStyle=i%3?'#d9eee68f':'#ecfff3cc';ctx.lineWidth=.6+random()*1.7;ctx.stroke();
    }
  });
  const wash=new T.PlaneGeometry(5.6,7.5,14,10).rotateX(-Math.PI/2);
  const position=wash.getAttribute('position');
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=position.getZ(i);
    const edge=Math.sqrt(1-(z/4.3)**2);
    position.setXYZ(i,x*edge+.30*Math.sin(z*.85),.14*Math.exp(-((x-.62)**2)*1.2)*edge,z);
  }
  wash.computeVertexNormals();
  const surfaceMaterial=new T.MeshStandardMaterial({map,roughness:.38,transparent:true,
    depthWrite:false,opacity:.86,polygonOffset:true,polygonOffsetFactor:-2});
  const foamMap=canvasTexture(128,128,(ctx,w,h)=>{
    ctx.strokeStyle='#f3ffeb';
    const random=randomSource(321);
    for(let j=0;j<27;j++){
      const x=random()*w,y=random()*h;
      ctx.globalAlpha=.24+random()*.66;
      ctx.lineWidth=1+random()*2.4;
      ctx.beginPath();ctx.ellipse(x,y,2+random()*12,2+random()*6,-.31,0,Math.PI*2);ctx.stroke();
    }
  });
  const foamCurve=Array.from({length:15},(_,i)=>{
    const z=-3.45+i*6.9/14;
    return new T.Vector3(.60*Math.sqrt(1-(z/3.92)**2)+.30*Math.sin(z*.85),.13,z);
  });
  const crest=new T.TubeGeometry(new T.CatmullRomCurve3(foamCurve),18,.15,5,false);
  const rim=new T.MeshStandardMaterial({map:foamMap,transparent:true,depthWrite:false,roughness:.44,
    emissiveMap:foamMap,emissive:'#b0eee1',emissiveIntensity:.19,side:T.DoubleSide});
  return group => group.add(new T.Mesh(wash,surfaceMaterial),new T.Mesh(crest,rim));
}

function cinderBlock() {
  const basalt=charredBasalt(), rock=rockProfile(false);
  rock.scale(1.85,2.7,1.6).rotateY(.37).rotateZ(.41).translate(.14,.1,-.12);
  const fragment=rock.clone().scale(.44,.49,.42).rotateY(-.84).translate(.75,-.72,-.66);
  const edge=rock.clone().scale(.37,.42,.55).rotateX(.69).translate(-1.12,.18,.55);
  return group => group.add(new T.Mesh(rock,basalt),new T.Mesh(fragment,basalt),new T.Mesh(edge,basalt));
}

export function wrappedSpool({thread,wood}) {
  const caps=lathe([[.28,-1.17],[.29,-1.32],[.36,-1.37],[1.43,-1.37],[1.56,-1.31],[1.60,-1.23],
    [1.58,-1.15],[1.48,-1.08],[1.22,-1.06],[1.22,1.06],[1.48,1.08],[1.58,1.15],[1.60,1.23],
    [1.56,1.31],[1.43,1.37],[.36,1.37],[.29,1.32],[.28,1.17],[.28,-1.17]]);
  const wraps=lathe([[1.18,-1.08],[1.25,-1.069],[1.36,-1.01],[1.39,-.84],[1.37,-.58],
    [1.38,-.28],[1.35,0],[1.39,.29],[1.385,.62],[1.36,.91],[1.31,1.04],[1.21,1.08]]);
  return [[caps,wood],[wraps,thread]];
}

function yarnSpool() {
  const threadMap=canvasTexture(224,224,(ctx,w,h)=>{
    const ramp=ctx.createLinearGradient(0,0,0,h);
    ramp.addColorStop(0,'#874154');ramp.addColorStop(.15,'#bd6b7b');
    ramp.addColorStop(.55,'#d28a92');ramp.addColorStop(.87,'#ba657a');
    ramp.addColorStop(1,'#8a465b');
    ctx.fillStyle=ramp;ctx.fillRect(0,0,w,h);
    const random=randomSource(195);
    for(let y=0;y<h;y+=3){
      ctx.strokeStyle=y%4?'#f5acaa7c':'#652a46ad';
      ctx.lineWidth=1+random()*.5;ctx.beginPath();
      ctx.moveTo(-2,y+3);ctx.bezierCurveTo(w*.23,y-1,w*.63,y+9,w+2,y-2);ctx.stroke();
    }
  });
  const thread=new T.MeshStandardMaterial({map:threadMap,roughness:.95});
  const wood=paperSpoolEnds();
  const pieces=wrappedSpool({thread,wood}).map(([geo,mat])=>[geo.rotateX(Math.PI/2),mat]);
  return group => group.add(...pieces.map(([geometry,material])=>new T.Mesh(geometry,material)));
}

export function paperSpoolEnds() {
  const map=canvasTexture(192,192,(ctx,w,h)=>{
    const light=ctx.createLinearGradient(0,0,w,h);
    light.addColorStop(0,'#b98557');light.addColorStop(.46,'#dfb78a');light.addColorStop(1,'#956143');
    ctx.fillStyle=light;ctx.fillRect(0,0,w,h);
    const random=randomSource(5245);
    for(let i=0;i<84;i++){
      const y=random()*h;
      ctx.strokeStyle=i%2?'#e9be8f72':'#74452766';
      ctx.lineWidth=.35+random();
      ctx.beginPath();ctx.moveTo(0,y);
      ctx.bezierCurveTo(w*.3,y+.6,w*.6,y-10,w,y+7);ctx.stroke();
    }
    ctx.fillStyle='#5f392f5e';ctx.fillRect(0,h*.065,w,4);
    ctx.fillRect(0,h*.94,w,3);
  });
  return new T.MeshStandardMaterial({map,roughness:.79});
}

export function courseHazardArt(kind) {
  return {cone:trafficCone,wash:breakingWash,rock:cinderBlock,spool:yarnSpool}[kind]();
}
