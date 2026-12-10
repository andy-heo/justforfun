import * as T from 'three';
import { canvasTexture, randomSource, surface } from './materials.js';

export function makeSignBoards(cold) {
  const map = canvasTexture(384,192,(ctx,w,h) => {
    const patina = ctx.createLinearGradient(0,0,w,h);
    patina.addColorStop(0,cold ? '#526779' : '#765a49');
    patina.addColorStop(.53,cold ? '#3f5363' : '#5d4438');
    patina.addColorStop(1,cold ? '#293e51' : '#412e2c');
    ctx.fillStyle = patina;
    ctx.fillRect(0,0,w,h);
    const random = randomSource(162);
    for (let i=0;i<950;i++) {
      const width = 2+random()*58;
      ctx.fillStyle = i%2 ? '#ffeed617' : '#190f1c29';
      ctx.fillRect(random()*w,random()*h,width,.5+random()*1.2);
    }
    function beam(x,y,width,height) {
      ctx.fillStyle = '#21182072';
      ctx.fillRect(x+2,y+5,width,height);
      const face = ctx.createLinearGradient(x,y,x,y+height);
      face.addColorStop(0,'#a08e73');
      face.addColorStop(.18,'#756453');
      face.addColorStop(.88,'#514537');
      face.addColorStop(1,'#332828');
      ctx.fillStyle = face;
      ctx.fillRect(x,y,width,height);
    }
    for (const y of [25,h-44]) beam(15,y,w-30,17);
    for (const x of [45,w-69]) beam(x,10,24,h-20);
    for (const x of [57,w-57]) for (const y of [33,h-36]) {
      ctx.fillStyle = '#2c272a';
      ctx.beginPath();ctx.arc(x,y,6,0,Math.PI*2);ctx.fill();
      ctx.fillStyle = '#bbb3a1';
      ctx.beginPath();ctx.arc(x-.7,y-1.2,3.6,0,Math.PI*2);ctx.fill();
      ctx.fillStyle = '#5a524c';ctx.fillRect(x-2.5,y-1,5,1.5);
    }
  });
  const backing = new T.MeshStandardMaterial({map,roughness:.87,
    emissiveMap:map,emissive:'#f8ede1',emissiveIntensity:.23});
  const boards = new Map(), fronts = new Map();
  return (w,h,art) => {
    const size = w+'x'+h;
    if (!boards.has(size)) {
      const body = new T.BoxGeometry(w,h,.11);
      const uv = body.getAttribute('uv');
      // 얇은 모서리에는 칠한 판자의 한 부분만 보여요.
      for (let i=0;i<20;i++) uv.setXY(i,.22+uv.getX(i)*.12,.93+uv.getY(i)*.05);
      boards.set(size,[body,new T.PlaneGeometry(w-.035,h-.035)]);
    }
    if (!fronts.has(art)) fronts.set(art,new T.MeshStandardMaterial({
      map:art,roughness:.72,emissiveMap:art,emissive:'#ffffff',emissiveIntensity:.12
    }));
    const [caseGeometry,faceGeometry] = boards.get(size);
    const panel = new T.Group();
    const body = new T.Mesh(caseGeometry,backing);
    const front = new T.Mesh(faceGeometry,fronts.get(art));
    front.position.z = .057;
    body.receiveShadow = front.receiveShadow = true;
    panel.add(body,front);
    return panel;
  };
}

export function stackTyre() {
  const profile = [[.24,-.137],[.34,-.161],[.438,-.141],[.497,-.094],[.514,-.029],
    [.519,.036],[.498,.101],[.447,.146],[.337,.162],[.237,.127],[.207,.071],[.218,-.071],[.24,-.137]];
  const geometry = new T.LatheGeometry(profile.map(p => new T.Vector2(...p)),32);
  const map = canvasTexture(768,192,(ctx,w,h) => {
    const bands = ctx.createLinearGradient(0,0,0,h);
    const levels = [[0,'#25232a'],[.13,'#383238'],[.24,'#65584e'],[.29,'#837569'],
      [.35,'#4f4d49'],[.51,'#504e4c'],[.66,'#4a4846'],[.73,'#7d6d60'],[.82,'#4b4240'],[1,'#2d2930']];
    for (const [at,color] of levels) bands.addColorStop(at,color);
    ctx.fillStyle = bands;
    ctx.fillRect(0,0,w,h);
    const random = randomSource(7325);
    for(let i=0;i<4200;i++) {
      ctx.fillStyle = i%3 ? '#c5a69320' : '#100b183b';
      ctx.fillRect(random()*w,random()*h,.7+random()*2.1,.6+random()*1.35);
    }
    const stride = w/32;
    ctx.lineJoin='round';
    for(let tread=-1;tread<=32;tread++) {
      const x=tread*stride;
      ctx.beginPath();
      ctx.moveTo(x-5,.31*h);ctx.lineTo(x+1,.43*h);ctx.lineTo(x+stride*.49,.50*h);
      ctx.lineTo(x+1,.57*h);ctx.lineTo(x-5,.72*h);
      ctx.strokeStyle='#9b89736d';ctx.lineWidth=5;ctx.stroke();
      ctx.strokeStyle='#28252a';ctx.lineWidth=3;ctx.stroke();
    }
    for(const v of [.157,.188,.777,.803]) {
      ctx.fillStyle='#14101968';ctx.fillRect(0,v*h,w,1.4);
      ctx.fillStyle='#b39e8e77';ctx.fillRect(0,v*h+1.4,w,.9);
    }
    ctx.fillStyle = '#e8ca9878';
    for(let i=0;i<4;i++) for(let j=0;j<7;j++) {
      ctx.fillRect(i*w/4+6+j*3,h*.205,1.5,j%3?6:10);
    }
  });
  map.anisotropy=4;
  const material = new T.MeshStandardMaterial({map,roughness:.94});
  return {geometry,material};
}

export function trackWalls(scene,track,edge,material) {
  const points=[], uv=[], faces=[];
  for(const side of [-1,1]) {
    const start=points.length/3;
    const lateral=edge(side);
    for(let j=0;j<=track.size;j++){
      const i=j%track.size;
      const [x,z]=track.point(i,lateral(i)-side*.06);
      const top=track.y[i]-.14, lower=Math.min(-.23,top-.02);
      const u=j*track.length/track.size/4;
      points.push(x,lower,z,x,top,z);
      uv.push(u,0,u,(top-lower)/4);
      if(j===track.size)continue;
      const a=start+j*2;
      if(side<0) faces.push(a,a+1,a+2,a+1,a+3,a+2);
      else faces.push(a,a+2,a+1,a+1,a+2,a+3);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  const mesh=new T.Mesh(geometry,material);
  mesh.receiveShadow=true;
  scene.add(mesh);
}

export function reflectorLens() {
  const map=canvasTexture(96,48,(ctx,w,h)=>{
    ctx.fillStyle='#2c2937';ctx.fillRect(0,0,w,h);
    const glow=ctx.createLinearGradient(0,5,0,h-5);
    glow.addColorStop(0,'#95724a');glow.addColorStop(.19,'#ffe9b1');
    glow.addColorStop(.6,'#edc177');glow.addColorStop(1,'#a36136');
    ctx.fillStyle=glow;ctx.fillRect(6,6,w-12,h-12);
    ctx.fillStyle='#7f6543b2';
    for(let x=9;x<w-7;x+=7) ctx.fillRect(x,7,1,h-14);
    ctx.fillStyle='#fff3c97a';ctx.fillRect(7,11,w-14,2);
  });
  return new T.MeshStandardMaterial({map,roughness:.52,
    emissiveMap:map,emissive:'#fff0cc',emissiveIntensity:.57});
}

export function rockProfile(frozen) {
  const corners=10;
  const profile = frozen ? [[0,-.50,.86],[.07,-.38,1],[-.03,.16,.92],[.05,.44,.72],[-.08,.53,.27]]
    : [[0,-.52,1],[.08,-.26,.91],[-.06,-.16,.98],[.14,.12,.77],[.10,.20,.82],[.13,.46,.57],[.07,.51,.22]];
  const positions=[], uv=[], indices=[], colors=[];
  const shades=frozen ? [.70,.88,1,1.17,1.21] : [.67,.76,.96,.90,1.13,1.07,1.16];
  for(let row=0;row<profile.length;row++){
    const [shift,y,r]=profile[row];
    for(let j=0;j<=corners;j++){
      const k=j%corners, a=k*Math.PI*2/corners, uneven=1+.1*Math.cos(k*5.1);
      positions.push(shift+r*uneven*Math.sin(a),y+.045*Math.sin(k*3.4+row*.24),r*uneven*Math.cos(a));
      uv.push(j/corners,y+.52);
      const tint=shades[row]*(.86+.20*(.5+.5*Math.sin(k*6.3+row*.7)));
      colors.push(tint,tint*(frozen?1:.94),tint*(frozen?1.045:.91));
      if(row<profile.length-1 && j<corners) {
        const a=row*(corners+1)+j, b=a+corners+1;
        indices.push(a,a+1,b,a+1,b+1,b);
      }
    }
  }
  const top=positions.length/3,[shift,y]=profile.at(-1);
  positions.push(shift,y+.022,0);uv.push(.5,1);colors.push(1.14,1.08,1.02);
  for(let j=0;j<corners;j++) indices.push(top,top-corners-1+j,top-corners+j);
  const bottom=positions.length/3;
  positions.push(profile[0][0],profile[0][1]-.018,0);uv.push(.5,0);
  colors.push(.59,.56,.56);
  for(let j=0;j<corners;j++) indices.push(bottom,j+1,j);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function firBough() {
  const points=[[.05,-.43],[.64,-.42],[.95,-.38],[.86,-.26],[.56,-.08],[.62,-.08],
    [.44,.10],[.28,.27],[.03,.53]];
  const n=points.length;
  const geometry=new T.LatheGeometry(points.map(p=>new T.Vector2(...p)),12);
  const position=geometry.getAttribute('position'), tints=[];
  for(let i=0;i<position.count;i++){
    const j=i%n;
    const tip=j===2 || j===3;
    const a=Math.floor(i/n)%12;
    if(tip && a%2){
      position.setXYZ(i,position.getX(i)*1.14,position.getY(i)-.055,position.getZ(i)*1.14);
    }
    const tint=new T.Color(tip?'#87a395':j>=6?'#e9f7f0':'#7b9b96');
    tints.push(tint.r,tint.g,tint.b);
  }
  geometry.computeVertexNormals();
  geometry.setAttribute('color',new T.Float32BufferAttribute(tints,3));
  return geometry;
}

export function paperEdges() {
  const map=canvasTexture(128,96,(ctx,w,h)=>{
    ctx.fillStyle='#f1dfba';ctx.fillRect(0,0,w,h);
    const random=randomSource(933);
    for(let y=1;y<h;y+=2){
      ctx.fillStyle=y%7?'#8f6a482d':'#70523d68';
      ctx.fillRect(0,y,w,.45+random()*.75);
    }
    const wear=ctx.createLinearGradient(0,0,w,0);
    wear.addColorStop(0,'#87613e5c');wear.addColorStop(.19,'#c6a57927');
    wear.addColorStop(.75,'#f8ead400');wear.addColorStop(1,'#90664272');
    ctx.fillStyle=wear;ctx.fillRect(0,0,w,h);
  });
  return new T.MeshStandardMaterial({map,roughness:1});
}

export function charredBasalt() {
  const material=surface('#80696c',{seed:842,type:'stone',roughness:.93});
  material.vertexColors=true;
  return material;
}

export function neonWindows() {
  const map=canvasTexture(256,64,(ctx,w,h)=>{
    const glow=ctx.createLinearGradient(0,0,0,h);
    glow.addColorStop(0,'#3e425d');glow.addColorStop(.17,'#95c6d9');
    glow.addColorStop(.54,'#f2f4e9');glow.addColorStop(.9,'#8b8ba4');
    glow.addColorStop(1,'#44445a');
    ctx.fillStyle='#303345';ctx.fillRect(0,0,w,h);
    for(let pane=0;pane<8;pane++){
      const x=pane*32;
      ctx.fillStyle=pane%4===2?'#555572':glow;
      ctx.fillRect(x+3,4,26,h-9);
      ctx.fillStyle='#51566b';ctx.fillRect(x+3,17,26,1.2);
      if(pane%2) {
        ctx.fillStyle='#39345183';ctx.fillRect(x+16,4,13,h-9);
      }
    }
    ctx.fillStyle='#b1b7b6';ctx.fillRect(0,h-4,w,1.7);
  });
  return new T.MeshBasicMaterial({map,fog:true,side:T.DoubleSide});
}

export function palmFrond() {
  const points=[], uv=[], faces=[], color=[];
  const ribs=[new T.Color('#79a15a'),new T.Color('#d1dc88'),new T.Color('#91b562')];
  for(let row=0;row<=12;row++){
    const t=row/12, span=(.12+Math.sin(t*Math.PI)*.4)*(1-t*.75)*(row%2?.81:1);
    const rise=.50*Math.sin(t*Math.PI*1.08)-.72*t*t;
    for(let lane=-1;lane<=1;lane++){
      points.push(lane*span,rise-Math.abs(lane)*span*.42,t*2.65);
      uv.push((lane+1)*.5,t);
      const tint=ribs[lane+1];
      color.push(tint.r,tint.g,tint.b);
    }
    if(row===12)continue;
    for(let col=0;col<2;col++){
      const a=row*3+col;
      faces.push(a,a+3,a+1,a+1,a+3,a+4);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new T.Float32BufferAttribute(color,3));
  geometry.setIndex(faces);geometry.computeVertexNormals();
  return geometry;
}

export function boardwalkRoof() {
  const vertices=[-1,0,-1, 1,0,-1, 0,1,-1, -1,0,1, 1,0,1,0,1,1];
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,.5,1,1,0,0,0,.5,1],2));
  geometry.setIndex([0,2,1,3,4,5,0,3,2,2,3,5,1,2,4,4,2,5,0,1,3,3,1,4]);
  geometry.computeVertexNormals();
  return geometry;
}

export function timbers() {
  const map=canvasTexture(128,128,(ctx,w,h)=>{
    const random=randomSource(1271);
    ctx.fillStyle='#deb894';ctx.fillRect(0,0,w,h);
    for(let x=0;x<w;x+=2){
      ctx.strokeStyle=x%3?'#95674342':'#ffdfb36d';
      ctx.lineWidth=.5+random();ctx.beginPath();
      ctx.moveTo(x+random()*2,0);ctx.bezierCurveTo(x-2,h/3,x+4,h*.72,x,h);ctx.stroke();
    }
    ctx.fillStyle='#7355455e';
    for(let y=23;y<h;y+=24)ctx.fillRect(0,y,w,1.1);
  });
  return new T.MeshStandardMaterial({map,roughness:.87});
}

export function lavaCrust() {
  const map=canvasTexture(128,128,(ctx,w,h)=>{
    const lava=ctx.createRadialGradient(w*.5,h*.54,8,w*.5,h*.5,w*.55);
    lava.addColorStop(0,'#c7492c');lava.addColorStop(.57,'#f97126');
    lava.addColorStop(.72,'#ffac42');lava.addColorStop(.85,'#8c3429');lava.addColorStop(1,'#532629');
    ctx.fillStyle=lava;ctx.fillRect(0,0,w,h);
    const random=randomSource(845);
    for(let i=0;i<160;i++){
      ctx.fillStyle=i%5?'#57272d66':'#ffbf67ba';
      ctx.fillRect(random()*w,random()*h,1+random()*5,1+random()*2);
    }
    for(let i=0;i<13;i++){
      const x=random()*w,y=random()*h,a=random()*6.28;
      ctx.strokeStyle=i%3?'#ffd27b86':'#6a2535ab';ctx.lineWidth=.8+i%3*.7;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.cos(a)*15,y+Math.sin(a)*15);
      ctx.lineTo(x+Math.cos(a+.45)*35,y+Math.sin(a+.45)*35);ctx.stroke();
    }
  });
  return new T.MeshBasicMaterial({map});
}
