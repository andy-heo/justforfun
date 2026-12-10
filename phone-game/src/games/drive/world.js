import * as T from 'three';
import { canvasTexture, contactTexture, haloTexture, labelTexture, makeSky, randomSource, surface } from './materials.js';
import { courseBackdrop, courseTexture, decorateCourse, hazardModels, instances, palettes } from './scenery.js';
import { mesaTrackside } from './mesa.js';

function ribbon(track, a, b, height, mat, repeat = 4) {
  const xyz = [], uv = [], faces = [];
  for (let i = 0; i <= track.size; i++) {
    const index = i % track.size;
    const left = typeof a === 'function' ? a(index) : a;
    const right = typeof b === 'function' ? b(index) : b;
    for (const [side, u] of [[left,0],[right,Math.abs(right-left)/repeat]]) {
      const [x, z] = track.point(index, side);
      xyz.push(x, track.y[index] + height, z);
      uv.push(u, i * track.length / track.size / repeat);
    }
    if (i < track.size) faces.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  const result = new T.Mesh(geo, mat);
  result.receiveShadow = true;
  return result;
}

export function createWorld(renderer, track, key, tiles, hazards) {
  const cold = key === 'frost';
  const palette = palettes[key];
  const scene = new T.Scene();
  const sky = makeSky(cold,palette);
  const generator = new T.PMREMGenerator(renderer);
  const environment = generator.fromEquirectangular(sky.map);
  generator.dispose();
  scene.background = sky.map;
  scene.environment = environment.texture;
  scene.environmentIntensity = .69;
  scene.fog = new T.FogExp2(palette?.fog ?? (cold ? '#b9dcef' : '#e8b797'),palette?.density ?? (cold ? .006 : .005));
  const sun = new T.DirectionalLight(palette?.sun ?? (cold ? '#ffe0ae' : '#ffd4a7'),palette?.light ?? 2.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -64;
  sun.shadow.camera.right = sun.shadow.camera.top = 64;
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 235;
  sun.shadow.normalBias = .15;
  sun.shadow.bias = -.00035;
  sun.shadow.radius = 3;
  scene.add(sun,sun.target,new T.HemisphereLight(palette?.ambient ?? (cold ? '#a8d5ff' : '#bdc8fe'),
    palette?.skyGround ?? (cold ? '#668c9d' : '#b98165'),.8));
  const followSun = (x,z) => {
    const grid = 128 / sun.shadow.mapSize.x;
    x = Math.round(x / grid) * grid;
    z = Math.round(z / grid) * grid;
    sun.target.position.set(x,0,z);
    sun.position.set(x + sky.light.x * 120, sky.light.y * 120, z + sky.light.z * 120);
  };
  followSun(0,0);

  const box = new T.BoxGeometry();
  const stone = surface(cold ? '#b5c9d6' : '#bb907c', { type: cold ? 'snow' : 'stone', seed: 32 });
  const terrain = surface(palette?.ground ?? (cold ? '#b8dbed' : '#b88064'),{ type: cold ? 'snow' : 'stone', seed:23 });
  const asphalt = surface(palette?.road ?? (cold ? '#495c6d' : '#524e50'),{ seed:54, roughness:palette?.roughness });
  const roadMap = courseTexture(key,'surface');
  if (roadMap) {
    roadMap.wrapS = roadMap.wrapT = T.RepeatWrapping;
    asphalt.map.dispose();
    asphalt.map = roadMap;
  }
  const curb = surface('#f1e9dc', { seed: 78 });
  const frame = surface(palette?.rail ?? (cold ? '#436f85' : '#554b72'),{ type:'metal', metalness:.5, roughness:.5 });
  const paper = surface('#e2d6b7', { type: 'metal', roughness: .69 });
  const foliage = surface(cold ? '#7b9fb0' : '#6a866b', { seed: 235 });
  const stripe = new T.MeshStandardMaterial({ color: '#ddd2ac', roughness: .92 });
  const base = new T.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2);
  const uv = base.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 210, uv.getY(i) * 210);
  const ground = new T.Mesh(base, terrain);
  ground.position.y = -.19;
  ground.receiveShadow = true;
  const edge = side => i => side * (track.wall + .4 + track.shortcutWidth(i,side));
  scene.add(ground,ribbon(track,edge(-1),edge(1),-.11,stone,7),ribbon(track,-track.width,track.width,0,asphalt,roadMap ? 8 : 4));
  if (track.course.shortcut) {
    const { side } = track.course.shortcut;
    const branch = i => side * (track.width + track.shortcutWidth(i,side));
    const lip = side * track.width;
    scene.add(ribbon(track,side === 1 ? lip : branch,side === 1 ? branch : lip,.005,
      surface('#975e48',{type:'stone',roughness:.74}),4));
  }
  for (const side of [-1,1]) {
    const line = side * (track.width - .37);
    scene.add(ribbon(track,line-.06,line+.06,.012,stripe));
  }

  const random = randomSource(cold ? 628 : 574);
  const blocks = [], rail = [], dashes = [], anchors = [], hills = [], plants = [], twigs = [], rubble = [], foundations = [];
  const reflectors = [], posts = [], pennants = [];
  const postSpacing = Math.max(2,Math.round(6 * track.size / track.length));
  for (let i = 0; i < track.size; i++) {
    const heading = track.heading(i);
    if (i % 3 === 0) {
      const [x,z] = track.point(i);
      dashes.push([x,track.y[i]+.012,z,.075,.014,1.32,heading]);
    }
    if (i % 2 === 0 && track.y[i] > .75 && key !== 'coast') {
      const [x,z] = track.point(i);
      foundations.push([x,track.y[i]*.5-.22,z,track.width*2,track.y[i],4.26,heading]);
    }
    for (const side of [-1, 1]) {
      const gap = track.shortcutWidth(i,side);
      const [x,z] = track.point(i,side*(track.width+.17+gap));
      blocks.push([x,track.y[i]+.035,z,.35,.12,2.03,heading,i%3?'#ded2bf':palette?.curb ?? (cold?'#3281b2':'#d45734')]);
      if (i % 2 === 0) {
        const [rx,rz] = track.point(i,side*(track.wall+.08+gap));
        rail.push([rx,track.y[i]+.46,rz,.21,.22,4.1,heading,i%12?'#b7c6cb':'#e6b868']);
        anchors.push([rx,track.y[i]+.35,rz,.24,.79,.23,heading]);
      }
      if (i % postSpacing === 0 && i > 4 && i < track.size-4) {
        const [px,pz] = track.point(i,side*(track.wall+.43+gap));
        const tall = i % (postSpacing*4) === 0;
        const h = tall ? 2.95 : 1.15;
        posts.push([px,track.y[i]+h*.5,pz,.16,h,.17,heading,tall ? '#e4d6bb' : '#817d8e']);
        reflectors.push([px,track.y[i]+h*.83,pz,.24,.26,.28,heading,i%(postSpacing*2) ? '#fff3d1' : palette?.curb ?? (cold ? '#74dcff' : '#ff985f')]);
        if (tall) {
          pennants.push([px+Math.cos(heading)*side*.43,track.y[i]+h-.37,pz-Math.sin(heading)*side*.43,
            .91,.65,.12,heading,palette?.curb ?? (cold ? '#4f9fcc' : '#d66842')]);
        }
      }
      if (!palette && i % 5 === 2 && random() > .22) {
        const [px,pz] = track.point(i, side * (16 + random() * 9));
        const size = .7 + random() * 1.7;
        rubble.push([px,.26,pz,size,size * .7,size,random() * 6,cold ? '#b1d4e0' : '#988079']);
        if (cold) {
          twigs.push([px,.55 * size,pz,.13 * size,1.5 * size,.13 * size]);
          for (let j = 0; j < 3; j++) plants.push([px,(.9 + j * .45) * size,pz,
            size * (.62 - j * .14),size * .85,size * (.62 - j * .14),random(),j % 2 ? '#92c6cf' : '#597483']);
        } else {
          twigs.push([px,.54 * size,pz,.24 * size,1.4 * size,.24 * size,random(),'#718764']);
          twigs.push([px + .31*size,.66*size,pz,.18*size,.57*size,.18*size,0,'#8c9b73']);
        }
      }
    }
  }
  for (let i = 0; !palette && i < 85; i++) {
    const x = (random() - .48) * 680, z = (random() - .35) * 660;
    const n = track.locate(x,z).index;
    if (Math.hypot(x - track.x[n], z - track.z[n]) < 44) continue;
    const w = 9 + random() * 34;
    const h = (cold ? 1.2 : .63) * w * (.7 + random());
    hills.push([x,h * .24 - 3,z,w,h,w,random() * 6,
      cold ? (i % 2 ? '#a1bacb' : '#7198b7') : (i % 2 ? '#be8d72' : '#996477')]);
  }
  instances(scene, box, curb, blocks);
  instances(scene, box, frame, rail);
  instances(scene, box, frame, anchors);
  instances(scene, box, frame, posts);
  instances(scene, box, new T.MeshBasicMaterial({color:'#ffffff'}), reflectors);
  instances(scene, new T.ConeGeometry(.6,1,3).rotateZ(Math.PI/2), curb, pennants);
  instances(scene, box, stripe, dashes);
  instances(scene,box,stone,foundations);
  instances(scene, new T.IcosahedronGeometry(1, 1), stone, rubble);
  instances(scene, new T.CylinderGeometry(.62,1,1,9), stone, hills);
  instances(scene, new T.ConeGeometry(1,1,9), foliage, plants);
  instances(scene, new T.CapsuleGeometry(.75, .65, 3, 7), foliage, twigs);

  if (palette) decorateCourse(scene,track,key);
  if (key === 'mesa') courseBackdrop(scene,track,key);
  const animateMesa = key === 'mesa' ? mesaTrackside(scene,track,{
    frame,stone,rubber:surface('#37323b',{type:'rubber',roughness:.94})
  }) : null;
  if (key === 'mesa' || cold) {
    const benches = [], frames = [], heads = [], coats = [];
    const banks = key === 'mesa' ? [[.054,1],[.39,-1],[.951,-1],[.978,1]] : [[.054,1],[.39,-1]];
    for (const [fraction,side] of banks) {
      const i = Math.round(fraction*track.size);
      const heading = track.heading(i);
      const [dx,dz] = [Math.sin(heading),Math.cos(heading)];
      const [nx,nz] = [side * Math.cos(heading),-side * Math.sin(heading)];
      const [x,z] = track.point(i,-side*(track.wall+3.2));
      const y = track.y[i];
      const seatColors = ['#e39b73','#85a5af','#e3c179','#a785b1','#aac195'];
      for (let row=0;row<3;row++) {
        const rise = .93 + row*.73;
        benches.push([x+nx*row*.82,y+rise*.5,z+nz*row*.82,.83,rise,12,heading,cold ? '#6d87a1' : '#9f7264']);
        for(let chair=0;chair<15;chair++) {
          const dist = chair*.77-5.38;
          const cx = x+nx*row*.82+dx*dist, cz = z+nz*row*.82+dz*dist;
          if ((row*3+chair)%7 === 0) continue;
          coats.push([cx,y+rise+.34,cz,.35,.68,.48,heading,seatColors[(row+chair*2)%seatColors.length]]);
          heads.push([cx,y+rise+.78,cz,.25,.25,.25,heading,seatColors[(row*3+chair)%seatColors.length]]);
        }
      }
      frames.push([x+nx*.6,y+4.05,z+nz*.6,3.4,.2,12.6,heading,cold ? '#8db9d7' : '#d08967']);
      for (const end of [-5.9,5.9]) for (const row of [0,1.8]) {
        frames.push([x+nx*row+dx*end,y+2,z+nz*row+dz*end,.19,4,.19,heading]);
      }
    }
    instances(scene,box,frame,frames);
    instances(scene,box,stone,benches);
    instances(scene,new T.CapsuleGeometry(.66,.28,2,7),surface('#eee1d1',{type:'fabric'}),coats);
    instances(scene,new T.SphereGeometry(1,8,6),new T.MeshLambertMaterial(),heads);
  }
  const supports = [], housings = [], windows = [], roofs = [], uplinks = [];
  const glass = surface(cold ? '#7399b3' : '#687483', { type: 'metal', clearcoat: .66, roughness: .23, metalness: .45 });
  for (const [fraction, offset, length] of [[.09,22,9],[.15,31,12],[.45,-23,8],[.74,23,10]]) {
    if (palette) break;
    const index = Math.floor(track.size * fraction);
    const [x,z] = track.point(index,offset);
    const h = cold ? 3.5 : 4.9;
    const angle = track.heading(index);
    const [fx,fz] = [Math.sin(angle),Math.cos(angle)];
    const [rx,rz] = [Math.cos(angle),-Math.sin(angle)];
    housings.push([x,h*.5,z,6.6,h,length,angle,cold ? '#acbdca' : '#b8a691']);
    roofs.push([x,h+.28,z,7.45,.54,length+.9,angle,cold ? '#b0c9d7' : '#9d7b8b']);
    for (const front of [-1,1]) {
      supports.push([x+fx*front*length*.41,h*.5,z+fz*front*length*.41,6.8,h,.43,angle]);
      for (const side of [-1,1]) {
        windows.push([x+rx*side*3.31+fx*front*length*.21,h*.71,z+rz*side*3.31+fz*front*length*.21,.11,1.16,length*.31,angle]);
        supports.push([x+rx*side*3.44,h*.57,z+rz*side*3.44,.28,.24,length,angle]);
      }
    }
    uplinks.push([x,h+1.65,z,.31,2.65,.31,angle]);
    if (cold) {
      for (const append of [-1,1]) uplinks.push([x+append*.53,h+2.65,z,1.3,.12,.13,angle]);
    } else {
      roofs.push([x,h+3.03,z,2.2,.31,1.24,angle]);
      housings.push([x,h+2.65,z,1.82,.64,.95,angle,'#efd6a0']);
    }
    const notice = new T.Mesh(new T.PlaneGeometry(3.1,1.54), new T.MeshStandardMaterial({
      map:labelTexture(cold ? '관측소' : '우편 분류', cold ? 'ICE ARRAY' : 'DUSK POST','#fbebd0',cold ? '#29516b' : '#745063'),
      roughness:.72
    }));
    const side = Math.sign(offset);
    notice.rotation.y = angle + side * Math.PI / 2;
    notice.position.set(x + rx*side*3.43,1.4,z + rz*side*3.43);
    scene.add(notice);
  }
  instances(scene,box,frame,supports,true);
  instances(scene,box,paper,housings,true);
  instances(scene,box,glass,windows);
  instances(scene,box,stone,roofs,true);
  instances(scene,box,frame,uplinks,true);

  const checker = canvasTexture(256, 32, (ctx) => {
    for (let x=0;x<16;x++) for (let y=0;y<2;y++) {
      ctx.fillStyle = (x+y)%2 ? '#f5ebcd' : '#2b2735';
      ctx.fillRect(x*16,y*16,16,16);
    }
  });
  const check = new T.Mesh(new T.PlaneGeometry(track.width*1.92,1.5),new T.MeshStandardMaterial({ map:checker, roughness:.8 }));
  const heading = track.heading(0), [startX,startZ] = track.point(0);
  check.rotation.order = 'YXZ';
  check.rotation.set(-Math.PI/2, heading, 0);
  check.position.set(startX,track.y[0]+.027,startZ);
  scene.add(check);
  const emblem = courseTexture(key,'sign');
  for (const i of [0,Math.floor(track.size*.32),Math.floor(track.size*.61)]) {
    const [x,z] = track.point(i);
    const gate = new T.Group();
    gate.position.set(x,track.y[i],z);
    gate.rotation.y = track.heading(i);
    scene.add(gate);
    const makePart = (w,h,d,px,py,pz,mat) => {
      const part = new T.Mesh(box, mat);
      part.scale.set(w,h,d);
      part.position.set(px,py,pz);
      part.castShadow = i === 0;
      part.receiveShadow = true;
      gate.add(part);
    };
    for (const side of [-1,1]) {
      const post = side * (track.width + 1.2);
      makePart(.95,5.65,.95,post,2.83,0,frame);
      makePart(1.9,.7,2.1,post,.35,0,stone);
      makePart(1.35,.6,1.28,post,5.15,0,paper);
    }
    makePart((track.width+1.8)*2,.95,1.17,0,5.9,0,frame);
    const sign = new T.Mesh(new T.PlaneGeometry(i === 0 ? 9.8 : 5.4, i === 0 ? 2.45 : 1.65),
      new T.MeshStandardMaterial({ map: i && emblem ? emblem : labelTexture(i === 0 ? track.course.name :
        (i > track.size * .5 ? 'SPARK WORKS' : cold ? 'NORTH ARRAY' : 'DUSK POST'),
      i === 0 ? 'S P A R K   /   W O R K S' : '←    •    →', '#fcf0da', cold ? '#274c6a' : '#633d61'),
      roughness: .63 }));
    sign.rotation.y = Math.PI;
    sign.position.set(0,5.87,-.62);
    gate.add(sign);
  }

  const halo = haloTexture();
  const contact = contactTexture();
  const itemGlass = surface('#9edce1', { type: 'metal', roughness: .28, metalness: .34, clearcoat: 1 });
  itemGlass.emissive.set('#37dbe6');
  itemGlass.emissiveIntensity = .89;
  const itemGold = new T.MeshStandardMaterial({ color: '#ffeca8', metalness: .6, roughness: .36, emissive: '#eb8d26', emissiveIntensity: .65 });
  const diamond = new T.OctahedronGeometry(1.12);
  const icon = canvasTexture(64,64, ctx => {
    ctx.fillStyle = '#283b51';
    ctx.fillRect(0,0,64,64);
    ctx.textAlign = 'center';
    ctx.font = '900 49px system-ui';
    ctx.fillStyle = '#edffed';
    ctx.fillText('?',32,49);
  });
  const face = new T.MeshBasicMaterial({ map: icon });
  const pickupEffects = [];
  const tileMap = canvasTexture(128,128, (ctx) => {
    ctx.fillStyle = '#0b2336';
    ctx.fillRect(0,0,128,128);
    ctx.strokeStyle = '#bceffc';
    ctx.lineWidth = 6;
    ctx.strokeRect(3,3,122,122);
    ctx.strokeStyle = '#41dfeb';
    ctx.lineWidth = 9;
    for(let i=19;i<113;i+=29) {
      ctx.beginPath(); ctx.moveTo(19,i-8); ctx.lineTo(64,i+9); ctx.lineTo(109,i-8); ctx.stroke();
    }
  });
  const padMaterial = new T.MeshStandardMaterial({ map: tileMap, emissiveMap: tileMap,
    emissive: '#5eaaff', emissiveIntensity: .64, roughness: .42, metalness: .3 });
  for (const tile of tiles) {
    if (tile.kind !== 'box') {
      const pad = new T.Mesh(box, padMaterial);
      pad.position.set(tile.x,track.y[tile.index]+.065,tile.z);
      pad.rotation.y = track.heading(tile.index);
      pad.scale.set(4.2,tile.kind === 'jump' ? .21 : .13,4.1);
      scene.add(pad);
      continue;
    }
    const model = new T.Group();
    const crystal = new T.Mesh(diamond,itemGlass);
    const belt = new T.Mesh(new T.TorusGeometry(.82,.075,6,16),itemGold);
    belt.rotation.x = Math.PI / 2;
    model.add(crystal,belt);
    const card = new T.Mesh(new T.PlaneGeometry(.9,.9),face);
    card.position.z = .68;
    model.add(card);
    const glow = new T.Sprite(new T.SpriteMaterial({map:halo,color:'#4beeff',transparent:true,
      blending:T.AdditiveBlending,opacity:.47,depthWrite:false}));
    glow.scale.set(4.2,4.2,1);
    model.add(glow);
    scene.add(model);
    pickupEffects.push({model,glow,tile});
  }

  const animateHazards = hazardModels(scene,hazards);
  function animate(time, effects) {
    animateHazards(time);
    animateMesa?.(time,effects);
    for (const { model, glow, tile } of pickupEffects) {
      model.visible = tile.cooldown <= 0;
      model.position.set(tile.x,track.y[tile.index]+1.27+Math.sin(time*3+tile.x)*.22,tile.z);
      model.rotation.y = time * 1.35 + tile.x;
      glow.visible = effects;
    }
  }

  return { scene, sun, followSun, animate, halo, contact, sky, environment };
}
