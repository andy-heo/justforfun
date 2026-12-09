import * as T from 'three'
import { center, fairwayBorder, height, lie, slope } from './course.js'
import grassColor from './assets/grass-color.webp?url'
import grassNormal from './assets/grass-normal.webp?url'
import grassRoughness from './assets/grass-rough.webp?url'
import sandColor from './assets/sand-color.webp?url'
import sandNormal from './assets/sand-normal.webp?url'
import sandRoughness from './assets/sand-rough.webp?url'

export const material = (color,extra) => new T.MeshStandardMaterial({ color, roughness:.85,...extra })
export const sandLift=.084
const waterLift=1.83
const palette={rough:new T.Color('#326040'),fairway:new T.Color('#588a40'),green:new T.Color('#82ab54'),
  collar:new T.Color('#628c47'),sand:new T.Color('#d6b88d'),water:new T.Color('#486867'),tee:new T.Color('#72934f')}
export const spread=(id,seed)=>{
  const n=Math.sin(id*127.1+seed*311.7)*43758.5453
  return n-Math.floor(n)
}

export function makeSurfaceMaps() {
  const loader=new T.TextureLoader()
  function texture(url,isColor) {
    const map=loader.load(url)
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.anisotropy=4
    if (isColor) map.colorSpace=T.SRGBColorSpace
    return map
  }
  return {
    turf:{map:texture(grassColor,true),normalMap:texture(grassNormal),roughnessMap:texture(grassRoughness),normalScale:new T.Vector2(.32,.32)},
    sand:{map:texture(sandColor,true),normalMap:texture(sandNormal),roughnessMap:texture(sandRoughness),normalScale:new T.Vector2(.55,.55)}
  }
}

export const skyLighting = `
float cloudHash(vec2 p) {
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float cloudNoise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.0-2.0*f);
  vec4 n=vec4(cloudHash(i),cloudHash(i+vec2(1,0)),cloudHash(i+vec2(0,1)),cloudHash(i+vec2(1)));
  return mix(mix(n.x,n.y,f.x),mix(n.z,n.w,f.x),f.y);
}
vec3 skyColor(vec3 dir) {
  float rise=smoothstep(-0.03,0.62,dir.y);
  vec3 color=mix(vec3(0.62,0.77,0.77),vec3(0.12,0.39,0.66),rise);
  float sun=max(0.0,dot(dir,normalize(vec3(-0.68,0.39,0.55))));
  vec2 q=dir.xz*2.8/(max(0.0,dir.y)+0.33)+vec2(4.3,1.8);
  float mist=cloudNoise(q)*0.61+cloudNoise(q*2.25)*0.27+cloudNoise(q*5.0)*0.12;
  float clouds=smoothstep(0.49,0.69,mist)*smoothstep(0.008,0.10,dir.y);
  vec3 pale=mix(vec3(.74,.82,.86),vec3(1.0,.96,.86),sun);
  return mix(color,pale,clouds*.92)+vec3(.33,.22,.12)*(pow(sun,22.0)+pow(sun,260.0)*1.6);
}`

const oval=(x,z,sx,sz)=>Math.hypot(x/sx,z/sz)
export function markerHeight(hole,x,z) {
  const ground=height(hole,x,z)
  const surface=lie(hole,x,z)
  if (surface==='sand') return ground+sandLift
  if (surface==='water') {
    const pond=hole.water.find(([cx,cz,rx,rz])=>oval(x-cx,z-cz,rx,rz)<.94)
    if (pond) return Math.max(ground,height(hole,pond[0],pond[1])+waterLift)
  }
  return ground
}
export function makeTerrain(hole,maps) {
  const depth=hole.distance+150
  const geometry=new T.PlaneGeometry(275,depth,177,Math.ceil(depth/1.6))
  geometry.rotateX(-Math.PI/2)
  geometry.translate(0,0,hole.distance/2)
  const pos=geometry.attributes.position, uv=geometry.attributes.uv
  const colors=new Float32Array(pos.count*3)
  const shade=new T.Color(), teeShade=new T.Color()
  for (let i=0;i<pos.count;i++) {
    const x=pos.getX(i), z=pos.getZ(i)
    const edge=T.MathUtils.smoothstep(fairwayBorder(hole,x,z),-2,2)
    const mowing=Math.sin((z+x*.18)*.68)
    const stripes=.82+.32*T.MathUtils.smoothstep(mowing,-.25,.25)
    shade.copy(palette.rough).lerp(palette.fairway,edge)
    shade.multiplyScalar(1+(stripes-1)*edge)
    const green=oval(x-hole.cupX,z-hole.distance,13,17)
    if (green<1.22) {
      shade.lerp(palette.collar,(1-T.MathUtils.smoothstep(green,1.04,1.23))*.92)
      shade.lerp(palette.green,1-T.MathUtils.smoothstep(green,.88,1.04))
    }
    const tee=1-T.MathUtils.smoothstep(Math.max(Math.abs(x)/4.5,Math.abs(z+.55)/3.05),.73,1.22)
    const teeCut = .88+.20*T.MathUtils.smoothstep(Math.sin(x*3.4),-.24,.24)
    shade.lerp(teeShade.copy(palette.tee).multiplyScalar(teeCut),tee)
    const surface=lie(hole,x,z)
    if (surface==='water') shade.lerp(palette.water,.72)
    shade.multiplyScalar(.98+Math.sin(x*.31+z*.39)*.047+Math.sin(z*.73-x*.52)*.024)
    shade.toArray(colors,i*3)
    pos.setY(i,height(hole,x,z))
    uv.setXY(i,x*.51,z*.51)
  }
  geometry.setAttribute('color',new T.BufferAttribute(colors,3))
  geometry.computeVertexNormals()
  const grass=material('#ffffff',{vertexColors:true,...maps.turf,roughness:1,envMapIntensity:.18})
  grass.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.86, 1.0, roughnessFactor);')
  }
  const terrain=new T.Mesh(geometry,grass)
  terrain.receiveShadow=true
  return terrain
}

function bunker(hole,shape,mat) {
  const [cx,cz,rx,rz]=shape
  const positions=[],uv=[],colors=[],indices=[]
  const rings=8,segments=54
  for (let j=0;j<=rings;j++) {
    const t=Math.max(.0001,j/rings)
    for (let i=0;i<segments;i++) {
      const a=i/segments*Math.PI*2, r=t*(1+.018*Math.cos(a*4)+.024*Math.sin(a*3))
      const x=cx+rx*r*Math.cos(a), z=cz+rz*r*Math.sin(a)
      const brightness=.98-T.MathUtils.smoothstep(t,.74,1)*.23
      positions.push(x,height(hole,x,z)+sandLift,z)
      uv.push(x*.6,z*.6)
      colors.push(brightness,brightness,brightness)
      if (j) {
        const p=j*segments+i,n=j*segments+(i+1)%segments
        indices.push(p,p-segments,n,n,p-segments,n-segments)
      }
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mesh=new T.Mesh(geo,mat)
  mesh.receiveShadow=true
  return mesh
}

function waterSurface(hole,[x,z,rx,rz]) {
  const mat=new T.ShaderMaterial({
    uniforms:{ clock:{value:0} },
    vertexShader:`varying vec3 world; varying vec2 coord;
    void main() { world=(modelMatrix*vec4(position,1.0)).xyz;coord=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.0); }`,
    fragmentShader:`
    uniform float clock;
    varying vec3 world; varying vec2 coord;
    ${skyLighting}
    void main() {
      vec3 eye=normalize(cameraPosition-world);
      float f=sin(world.x*1.12+world.z*0.61+clock*.91);
      float g=cos(world.x*.62-world.z*1.34-clock*.76);
      vec3 n=normalize(vec3(f*.023,1.0,g*.031));
      vec3 reflected=reflect(-eye,n);
      float gloss=pow(1.0-clamp(dot(n,eye),0.0,1.0),3.1);
      float shallows=smoothstep(.28,.48,distance(coord,vec2(.5)));
      vec3 ink=mix(vec3(.027,.23,.21),vec3(.08,.34,.26),shallows);
      vec3 color=mix(ink,skyColor(reflected),.24+gloss*.63);
      color+=max(0.0,f*g)*vec3(.018,.043,.039);
      gl_FragColor=vec4(color,1.0);
      #include <colorspace_fragment>
    }`
  })
  const mesh=new T.Mesh(new T.CircleGeometry(1,52),mat)
  mesh.rotation.x=-Math.PI/2
  mesh.scale.set(rx*.94,rz*.94,1)
  mesh.position.set(x,height(hole,x,z)+waterLift,z)
  return mesh
}

function sculptPine() {
  const positions=[], colors=[], indices=[]
  const bands=[[.15,.57],[.19,1],[.25,.87],[.38,.66],[.34,.78],[.42,.73],[.54,.48],[.51,.65],[.59,.55],[.72,.32],[.68,.42],[.82,.26],[.99,.01]]
  const count=15
  bands.forEach(([h,r],j)=>{
    for (let i=0;i<count;i++) {
      const angle=i/count*Math.PI*2+(j%3)*.095
      const radial=r*(.71+spread(i,j+17)*.38+(i%2)*.11)
      positions.push(Math.cos(angle)*radial,h+(spread(i,j+21)-.5)*r*.08,Math.sin(angle)*radial)
      const c=.73+spread(i,j+24)*.2+(j/13)*.25
      colors.push(c,c,c)
      if (j) {
        const p=j*count+i,n=j*count+(i+1)%count
        indices.push(p,n-count,p-count,p,n,n-count)
      }
    }
  })
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function crown() {
  const geometry=new T.IcosahedronGeometry(1,2)
  const pos=geometry.attributes.position, colors=[]
  for (let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i)
    const bump=1+.15*Math.sin(x*11+z*7)*Math.cos(y*9-z*5)+.065*Math.sin(z*15-y*8)
    pos.setXYZ(i,x*bump,y*bump,z*bump)
    const value=.85+.11*Math.sin(x*9+z*5)*Math.cos(y*7)+y*.12
    colors.push(value,value,value)
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.computeVertexNormals()
  return geometry
}

function dressTrees(hole,group) {
  const trees=[]
  for (let i=0;i<360;i++) {
    const x=(spread(i,hole.index+14)*2-1)*123
    const z=spread(i,hole.index+53)*(hole.distance+119)-43
    if (Math.abs(x-center(hole,z))<21 || lie(hole,x,z)!=='rough') continue
    if (hole.water.some(([cx,cz,rx,rz])=>oval(x-cx,z-cz,rx+3,rz+3)<1)) continue
    trees.push([x,z,4.5+spread(i,7)*8])
  }
  for (const [x,z,h] of [[-16,8,8],[14,13,10],[-17,19,9],[21,26,13]]) {
    if (lie(hole,x,z)==='rough') trees.push([x,z,h])
  }
  const pines=trees.filter((_,i)=>i%5!==1), leafy=trees.filter((_,i)=>i%5===1)
  const trunks=new T.InstancedMesh(new T.CylinderGeometry(.11,.23,1,7),material('#674c37'),trees.length)
  const pine=new T.InstancedMesh(sculptPine(),material('#c3d9ae',{vertexColors:true}),pines.length)
  const canopy=new T.InstancedMesh(crown(),material('#a3b87c',{vertexColors:true}),leafy.length*4+46*3)
  const place=new T.Object3D(), hue=new T.Color()
  function set(mesh,index,x,y,z,sx,sy,sz,turn) {
    place.position.set(x,y,z)
    place.scale.set(sx,sy,sz)
    place.rotation.y=turn
    place.updateMatrix()
    mesh.setMatrixAt(index,place.matrix)
  }
  ;[...pines,...leafy].forEach(([x,z,h],i)=>{
    const ground=height(hole,x,z)
    set(trunks,i,x,ground+h*.23,z,h*.18,h*.51,h*.18,i*.8)
  })
  pines.forEach(([x,z,h],i)=>{
    const width=h*(.23+spread(i,99)*.11)
    set(pine,i,x,height(hole,x,z),z,width,h,width*.87,i*1.6)
    pine.setColorAt(i,hue.setHSL(.28+spread(i,29)*.09,.27+spread(i,14)*.17,.34+spread(i,20)*.29))
  })
  let clusters=0
  function cluster(x,y,z,sx,sy,sz,i,bush=false) {
    set(canopy,clusters,x,y,z,sx,sy,sz,i*1.6)
    canopy.setColorAt(clusters,hue.setHSL(.20+spread(i,30)*.1,.31+spread(i,27)*.22,(bush?.36:.44)+spread(i,24)*.22))
    clusters++
  }
  leafy.forEach(([x,z,h],i)=>{
    const base=height(hole,x,z)
    for (let j=0;j<4;j++) {
      const a=i+j*2.1
      cluster(x+Math.cos(a)*h*.14,base+h*(.59+.07*j),z+Math.sin(a)*h*.14,h*.26,h*.24,h*.24,i*4+j)
    }
  })
  for (let i=0;i<46;i++) {
    const z=3+spread(i,38)*(hole.distance+25), x=center(hole,z)+(i%2?1:-1)*(17.5+spread(i,23)*11)
    if (lie(hole,x,z)!=='rough') continue
    const h=.38+spread(i,57)*.7
    for (let j=0;j<3;j++) {
      const px=x+(j-1)*.75
      cluster(px,height(hole,px,z)+h*.51,z+j*.22,h,h*.82,h*.93,i+17*j,true)
    }
  }
  canopy.count=clusters
  pine.castShadow=trunks.castShadow=canopy.castShadow=true
  group.add(trunks,pine,canopy)
}

function sign(text) {
  const canvas=document.createElement('canvas')
  canvas.width=128
  canvas.height=96
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#173831'
  ctx.fillRect(0,0,128,96)
  ctx.strokeStyle='#dbcda7'
  ctx.lineWidth=5
  ctx.strokeRect(5,5,118,86)
  ctx.fillStyle='#f2ebd7'
  ctx.font='bold 43px sans-serif'
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  ctx.fillText(text,64,51)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  return new T.MeshBasicMaterial({map})
}

function addSigns(hole,group) {
  const wood=material('#7e583d')
  const postGeo=new T.BoxGeometry(.10,.66,.10), faceGeo=new T.PlaneGeometry(.49,.37)
  function post(x,z,text) {
    const y=height(hole,x,z)
    const root=new T.Group()
    root.position.set(x,y,z)
    root.rotation.y=Math.PI-.07
    const stake=new T.Mesh(postGeo,wood), board=new T.Mesh(faceGeo,sign(text))
    stake.position.y=.32
    board.position.set(0,.65,.065)
    root.add(stake,board)
    group.add(root)
  }
  post(4.55,.75,String(hole.index+1).padStart(2,'0'))
  for(let remaining=50;remaining<hole.distance-20;remaining+=50) {
    const z=hole.distance-remaining
    post(center(hole,z)+(remaining===100?-13:13),z,String(remaining))
  }
  const markers = material('#e7d3ac')
  for(const x of [-3.75,3.75]) {
    const mark=new T.Mesh(new T.CylinderGeometry(.125,.154,.12,12),markers)
    mark.position.set(x,height(hole,x,-.6)+.07,-.6)
    mark.castShadow=true
    group.add(mark)
  }
}

export function buildCourse(hole,maps) {
  const group=new T.Group()
  group.add(makeTerrain(hole,maps))
  if (hole.sand.length) {
    const sand=material('#f3dfb6',{vertexColors:true,...maps.sand,roughness:1,envMapIntensity:.22})
    for(const shape of hole.sand) group.add(bunker(hole,shape,sand))
  }
  const water=hole.water.map(shape=>waterSurface(hole,shape))
  group.add(...water)
  for (let i=0;i<10;i++) {
    const ridge=new T.Mesh(new T.IcosahedronGeometry(1,2),material(i%2?'#789a91':'#739592'))
    ridge.scale.set(50+(i%3)*16,15+(i%5)*9,43)
    ridge.position.set((i-4.5)*54,-11,hole.distance+112+(i%3)*33)
    ridge.rotation.y=i*1.9
    group.add(ridge)
  }
  dressTrees(hole,group)
  addSigns(hole,group)

  const flag=new T.Group(), {cupX,distance}=hole
  flag.position.set(cupX,height(hole,cupX,distance),distance)
  const cup=new T.Mesh(new T.CircleGeometry(.058,24),new T.MeshBasicMaterial({color:'#142521'}))
  const [sx,sz]=slope(hole,cupX,distance)
  cup.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),new T.Vector3(-sx,1,-sz).normalize())
  cup.position.y=.021
  const pole=new T.Mesh(new T.CylinderGeometry(.017,.019,2.36,9),material('#f8f1da'))
  pole.position.y=1.18
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([0,2.36,0,.80,2.14,.065,0,1.93,0],3))
  geometry.computeVertexNormals()
  const pennant=new T.Mesh(geometry,material('#ed533d',{side:T.DoubleSide}))
  flag.add(cup,pole,pennant)
  group.add(flag)
  return {group,water,flag,pennant}
}
