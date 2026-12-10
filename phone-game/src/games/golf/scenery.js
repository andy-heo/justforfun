import * as T from 'three'
import { center, fairwayBorder, height, lie, slope } from './course.js'
import grassNormal from './assets/grass-normal.webp?url'
import grassRoughness from './assets/grass-rough.webp?url'
import sandNormal from './assets/sand-normal.webp?url'
import sandRoughness from './assets/sand-rough.webp?url'
import { panoramaShader } from './art.js'

export const material = (color,extra) => new T.MeshStandardMaterial({ color, roughness:.85,...extra })
export const sandLift=.084
const waterLift=1.83
const palette={rough:new T.Color('#326040'),fairway:new T.Color('#588a40'),green:new T.Color('#82ab54'),
  collar:new T.Color('#628c47'),sand:new T.Color('#d6b88d'),water:new T.Color('#486867'),tee:new T.Color('#72934f')}
export const spread=(id,seed)=>{
  const n=Math.sin(id*127.1+seed*311.7)*43758.5453
  return n-Math.floor(n)
}

export function makeSurfaceMaps(art) {
  const loader=new T.TextureLoader()
  function texture(url,isColor) {
    const map=loader.load(url)
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.anisotropy=4
    if (isColor) map.colorSpace=T.SRGBColorSpace
    return map
  }
  return {
    turf:{map:art.get('turf',{repeat:true}),normalMap:texture(grassNormal),roughnessMap:texture(grassRoughness),normalScale:new T.Vector2(.22,.22)},
    sand:{map:art.get('sand',{repeat:true}),normalMap:texture(sandNormal),roughnessMap:texture(sandRoughness),normalScale:new T.Vector2(.42,.42)}
  }
}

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
export function makeTerrain(hole,maps,art) {
  const depth=hole.distance+150
  const geometry=new T.PlaneGeometry(275,depth,177,Math.ceil(depth/1.6))
  geometry.rotateX(-Math.PI/2)
  geometry.translate(0,0,hole.distance/2)
  const pos=geometry.attributes.position, uv=geometry.attributes.uv
  const colors=new Float32Array(pos.count*3)
  const surfaces=new Float32Array(pos.count*2)
  const shade=new T.Color(), teeShade=new T.Color()
  for (let i=0;i<pos.count;i++) {
    const x=pos.getX(i), z=pos.getZ(i)
    const edge=T.MathUtils.smoothstep(fairwayBorder(hole,x,z),-2,2)
    const mowing=Math.sin((z+x*.18)*.68)
    const stripes=.82+.32*T.MathUtils.smoothstep(mowing,-.25,.25)
    shade.copy(palette.rough).lerp(palette.fairway,edge)
    shade.multiplyScalar(1+(stripes-1)*edge)
    const green=oval(x-hole.cupX,z-hole.distance,13,17)
    surfaces.set([edge,1-T.MathUtils.smoothstep(green,.86,1.09)],i*2)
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
    if(hole.course==='coast')shade.lerp(teeShade.set('#8aa889'),.19)
    if(hole.course==='dune')shade.lerp(teeShade.set('#b58c48'),.61*(1-edge*.68)*(1-surfaces[i*2+1]))
    shade.toArray(colors,i*3)
    pos.setY(i,height(hole,x,z))
    uv.setXY(i,x*.51,z*.51)
  }
  geometry.setAttribute('color',new T.BufferAttribute(colors,3))
  geometry.setAttribute('courseGround',new T.BufferAttribute(surfaces,2))
  geometry.computeVertexNormals()
  const grass=material('#ffffff',{vertexColors:true,...maps.turf,roughness:1,envMapIntensity:.18})
  grass.onBeforeCompile=shader=>{
    shader.uniforms.roughAlbedo={value:art.get('rough',{repeat:true})}
    shader.uniforms.greenAlbedo={value:art.get('green',{repeat:true})}
    shader.vertexShader='attribute vec2 courseGround; varying vec2 vCourseGround;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvCourseGround=courseGround;')
    shader.fragmentShader='uniform sampler2D roughAlbedo; uniform sampler2D greenAlbedo; varying vec2 vCourseGround;\n'
      +shader.fragmentShader.replace('#include <map_fragment>',`
        vec3 roughInk=texture2D(roughAlbedo,vMapUv*.83).rgb;
        vec3 turfInk=texture2D(map,vMapUv).rgb;
        vec3 greenInk=texture2D(greenAlbedo,vMapUv*1.8).rgb;
        vec3 ink=mix(mix(roughInk,turfInk,vCourseGround.x),greenInk,vCourseGround.y);
        diffuseColor.rgb*=clamp(.48+ink*1.85,.49,1.24);
      `).replace('#include <roughnessmap_fragment>',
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

function waterSurface(hole,[x,z,rx,rz],art) {
  const mat=new T.ShaderMaterial({
    uniforms:{ clock:{value:0}, panorama:{value:art.get('panorama')}, ripples:{value:art.get('water',{repeat:true})} },
    vertexShader:`varying vec3 world; varying vec2 coord;
    void main() { world=(modelMatrix*vec4(position,1.0)).xyz;coord=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.0); }`,
    fragmentShader:`
    uniform float clock;
    uniform sampler2D ripples;
    varying vec3 world; varying vec2 coord;
    ${panoramaShader}
    void main() {
      vec3 eye=normalize(cameraPosition-world);
      float f=sin(world.x*1.12+world.z*0.61+clock*.91);
      float g=cos(world.x*.62-world.z*1.34-clock*.76);
      vec3 waterInk=texture2D(ripples,world.xz*.105+vec2(clock*.004,-clock*.009)).rgb;
      vec3 n=normalize(vec3(f*.023+(waterInk.g-.22)*.11,1.0,g*.031));
      vec3 reflected=reflect(-eye,n);
      float gloss=pow(1.0-clamp(dot(n,eye),0.0,1.0),3.1);
      float shallows=smoothstep(.28,.48,distance(coord,vec2(.5)));
      vec3 ink=mix(vec3(.027,.23,.21),vec3(.08,.34,.26),shallows);
      vec3 color=mix(ink+waterInk*.10,skyColor(reflected),.18+gloss*.63);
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
  const positions=[], colors=[], indices=[], uv=[]
  const bands=[[.15,.57],[.19,1],[.25,.87],[.38,.66],[.34,.78],[.42,.73],[.54,.48],[.51,.65],[.59,.55],[.72,.32],[.68,.42],[.82,.26],[.99,.01]]
  const count=15
  bands.forEach(([h,r],j)=>{
    for (let i=0;i<count;i++) {
      const angle=i/count*Math.PI*2+(j%3)*.095
      const radial=r*(.71+spread(i,j+17)*.38+(i%2)*.11)
      positions.push(Math.cos(angle)*radial,h+(spread(i,j+21)-.5)*r*.08,Math.sin(angle)*radial)
      uv.push(i/(count-1)*3,h*3)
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
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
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
  const smooth=new Map()
  const normal=geometry.attributes.normal
  for(let i=0;i<pos.count;i++){
    const key=[pos.getX(i),pos.getY(i),pos.getZ(i)].map(v=>Math.round(v*10000)).join(',')
    const group=smooth.get(key)??[]
    group.push(i)
    smooth.set(key,group)
  }
  const average=new T.Vector3()
  for(const group of smooth.values()){
    average.set(0,0,0)
    for(const i of group){average.x+=normal.getX(i);average.y+=normal.getY(i);average.z+=normal.getZ(i)}
    average.normalize()
    for(const i of group)normal.setXYZ(i,average.x,average.y,average.z)
  }
  return geometry
}

function dressTrees(hole,group,art) {
  const trees=[]
  const density=hole.course==='dune'?92:hole.course==='coast'?235:360
  for (let i=0;i<density;i++) {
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
  const trunks=new T.InstancedMesh(new T.CylinderGeometry(.11,.23,1,7),material('#c4aba1',{map:art.get('bark',{repeat:true})}),trees.length)
  const pine=new T.InstancedMesh(sculptPine(),material('#d1e4b6',{vertexColors:true,map:art.get('needles',{repeat:true})}),pines.length)
  const canopy=new T.InstancedMesh(crown(),material('#d0d6ae',{vertexColors:true,map:art.get('leaves',{repeat:true})}),leafy.length*4+46*3)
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
    pine.setColorAt(i,hue.setHSL(.28+spread(i,29)*.07,.18+spread(i,14)*.14,.60+spread(i,20)*.26))
  })
  let clusters=0
  function cluster(x,y,z,sx,sy,sz,i,bush=false) {
    set(canopy,clusters,x,y,z,sx,sy,sz,i*1.6)
    canopy.setColorAt(clusters,hue.setHSL(.20+spread(i,30)*.1,.23+spread(i,27)*.15,(bush?.57:.65)+spread(i,24)*.20))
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
  ctx.fillStyle='#f2ebd7'
  ctx.font='bold 43px sans-serif'
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  ctx.fillText(text,64,51)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  return new T.MeshBasicMaterial({map,transparent:true,depthWrite:false})
}

function addSigns(hole,group,art) {
  const wood=material('#c6af90',{map:art.get('wood',{repeat:true})})
  const face=material('#e4dec3',{map:art.get('sign'),alphaTest:.24,roughness:.59})
  const postGeo=new T.BoxGeometry(.10,.66,.10), faceGeo=new T.PlaneGeometry(.49,.37)
  function post(x,z,text) {
    const y=height(hole,x,z)
    const root=new T.Group()
    root.position.set(x,y,z)
    root.rotation.y=Math.PI-.07
    const stake=new T.Mesh(postGeo,wood), board=new T.Mesh(faceGeo,face)
    const digits=new T.Mesh(faceGeo,sign(text))
    stake.position.y=.32
    board.position.set(0,.65,.065)
    digits.position.set(0,.65,.068)
    root.add(stake,board,digits)
    group.add(root)
  }
  post(4.55,.75,String(hole.index+1).padStart(2,'0'))
  for(let remaining=50;remaining<hole.distance-20;remaining+=50) {
    const z=hole.distance-remaining
    post(center(hole,z)+(remaining===100?-13:13),z,String(remaining))
  }
  const markers = material('#e7d3ac',{map:art.get('metal',{repeat:true}),metalness:.38,roughness:.50})
  for(const x of [-3.75,3.75]) {
    const mark=new T.Mesh(new T.CylinderGeometry(.125,.154,.12,12),markers)
    mark.position.set(x,height(hole,x,-.6)+.07,-.6)
    mark.castShadow=true
    group.add(mark)
  }
  const bench=new T.Group()
  for (const [w,h,d,x,y,z] of [[1.4,.066,.44,0,.44,0],[1.4,.26,.055,0,.72,.21],[.065,.63,.08,-.53,.34,.19],[.065,.63,.08,.53,.34,.19],[.072,.4,.08,-.53,.20,-.15],[.072,.4,.08,.53,.20,-.15]]) {
    const board=new T.Mesh(new T.BoxGeometry(w,h,d),wood)
    board.position.set(x,y,z)
    board.castShadow=true
    bench.add(board)
  }
  bench.position.set(6.2,height(hole,6.2,2.8),2.8)
  bench.rotation.y=Math.PI*.12
  const crest=new T.Mesh(new T.PlaneGeometry(.175,.175),material('#ffffff',{
    map:art.get('badge'),alphaTest:.30,side:T.DoubleSide
  }))
  crest.position.set(0,.73,.175)
  bench.add(crest)
  group.add(bench)
  const markGeometry=new T.PlaneGeometry(7.5,2.2,12,5)
  markGeometry.rotateX(-Math.PI/2).translate(0,0,-.8)
  const mark=markGeometry.attributes.position
  for (let i=0;i<mark.count;i++) mark.setY(i,height(hole,mark.getX(i),mark.getZ(i))+.042)
  const teeInk=new T.Mesh(markGeometry,new T.MeshBasicMaterial({
    map:art.get('marking'),transparent:true,opacity:.56,depthWrite:false
  }))
  group.add(teeInk)
}

export function buildCourse(hole,maps,art) {
  const group=new T.Group()
  group.add(makeTerrain(hole,maps,art))
  if (hole.sand.length) {
    const sand=material('#f3dfb6',{vertexColors:true,...maps.sand,roughness:1,envMapIntensity:.22})
    for(const shape of hole.sand) group.add(bunker(hole,shape,sand))
  }
  const water=hole.water.map(shape=>waterSurface(hole,shape,art))
  group.add(...water)
  dressTrees(hole,group,art)
  addSigns(hole,group,art)

  const flag=new T.Group(), {cupX,distance}=hole
  flag.position.set(cupX,height(hole,cupX,distance),distance)
  const cup=new T.Mesh(new T.CircleGeometry(.058,24),new T.MeshBasicMaterial({color:'#142521'}))
  const [sx,sz]=slope(hole,cupX,distance)
  cup.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),new T.Vector3(-sx,1,-sz).normalize())
  cup.position.y=.021
  const pole=new T.Mesh(new T.CylinderGeometry(.017,.019,2.36,9),material('#f8f1da',{map:art.get('metal',{repeat:true})}))
  pole.position.y=1.18
  const pennant=new T.Mesh(new T.PlaneGeometry(.8,.44),material('#ffffff',{map:art.get('flag'),side:T.DoubleSide,alphaTest:.34}))
  pennant.position.set(.4,2.14,0)
  flag.add(cup,pole,pennant)
  group.add(flag)
  return {group,water,flag,pennant}
}
