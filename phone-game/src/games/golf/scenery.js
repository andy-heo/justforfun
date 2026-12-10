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
  const coast=hole.course==='coast'
  const shoreShape=coast&&hole.water[0]
  const depth=hole.distance+150
  const geometry=new T.PlaneGeometry(275,depth,177,Math.ceil(depth/1.6))
  geometry.rotateX(-Math.PI/2)
  geometry.translate(0,0,hole.distance/2)
  const pos=geometry.attributes.position, uv=geometry.attributes.uv
  const colors=new Float32Array(pos.count*3)
  const surfaces=new Float32Array(pos.count*3)
  const shade=new T.Color(), teeShade=new T.Color()
  for (let i=0;i<pos.count;i++) {
    const x=pos.getX(i), z=pos.getZ(i)
    const edge=T.MathUtils.smoothstep(fairwayBorder(hole,x,z),-2,2)
    const mowing=Math.sin((z+x*.18)*.68)
    const stripes=.82+.32*T.MathUtils.smoothstep(mowing,-.25,.25)
    shade.copy(palette.rough).lerp(palette.fairway,edge)
    shade.multiplyScalar(1+(stripes-1)*edge)
    const green=oval(x-hole.cupX,z-hole.distance,13,17)
    const greenWeight=1-T.MathUtils.smoothstep(green,.86,1.09)
    let shoreWeight=0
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
    if(coast) {
      shade.lerp(teeShade.set('#649c92'),.73)
      if(shoreShape){
        const [cx,cz,rx,rz]=shoreShape
        const shore=oval(x-cx,z-cz,rx,rz)
        shoreWeight=T.MathUtils.smoothstep(shore,.79,.88)*(1-T.MathUtils.smoothstep(shore,1.04,1.18))
        shade.lerp(teeShade.set('#e9ddc2'),shoreWeight)
      }
    }
    if(hole.course==='dune')shade.lerp(teeShade.set('#d4a058'),.91*(1-edge*.87)*(1-greenWeight))
    surfaces.set([edge,greenWeight,shoreWeight],i*3)
    shade.toArray(colors,i*3)
    pos.setY(i,height(hole,x,z))
    uv.setXY(i,x*.51,z*.51)
  }
  geometry.setAttribute('color',new T.BufferAttribute(colors,3))
  geometry.setAttribute('courseGround',new T.BufferAttribute(surfaces,3))
  geometry.computeVertexNormals()
  const grass=material('#ffffff',{vertexColors:true,...maps.turf,roughness:1,envMapIntensity:.18})
  if(coast)grass.map=art.get('links-turf',{repeat:true})
  grass.onBeforeCompile=shader=>{
    shader.uniforms.roughAlbedo={value:art.get(coast?'links-fescue':'rough',{repeat:true})}
    shader.uniforms.greenAlbedo={value:art.get(coast?'links-turf':'green',{repeat:true})}
    shader.uniforms.shoreAlbedo={value:coast?art.get('links-sand',{repeat:true}):grass.map}
    shader.vertexShader='attribute vec3 courseGround; varying vec3 vCourseGround;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvCourseGround=courseGround;')
    shader.fragmentShader='uniform sampler2D roughAlbedo; uniform sampler2D greenAlbedo; uniform sampler2D shoreAlbedo; varying vec3 vCourseGround;\n'
      +shader.fragmentShader.replace('#include <map_fragment>',`
        vec3 roughInk=texture2D(roughAlbedo,vMapUv*.83).rgb;
        vec3 turfInk=texture2D(map,vMapUv).rgb;
        vec3 greenInk=texture2D(greenAlbedo,vMapUv*1.8).rgb;
        vec3 ink=mix(mix(roughInk,turfInk,vCourseGround.x),greenInk,vCourseGround.y);
        if(vCourseGround.z>.01)ink=mix(ink,texture2D(shoreAlbedo,vMapUv*1.8).rgb,vCourseGround.z);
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

function waterSurface(hole,[x,z,rx,rz],art,coast=false) {
  const mat=new T.ShaderMaterial({
    uniforms:{ clock:{value:0}, panorama:{value:art.get(hole.course==='coast'?'coast-sky':hole.course==='dune'?'dune-sky':'panorama')}, ripples:{value:art.get(coast?'links-foam':'water',{repeat:true})}, coast:{value:Number(coast)} },
    vertexShader:`varying vec3 world; varying vec2 coord;
    void main() { world=(modelMatrix*vec4(position,1.0)).xyz;coord=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.0); }`,
    fragmentShader:`
    uniform float clock;
    uniform float coast;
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
      if(coast>0.0){
        float shore=smoothstep(.30,.47,distance(coord,vec2(.5)));
        float foam=smoothstep(.40,.70,waterInk.r+.06*f)*shore;
        color=mix(color,vec3(.68,.87,.87),foam*.87);
      }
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

function dressTrees(hole,group,art,tracked) {
  const plants=[]
  const groups=new Map()
  const coast=hole.course==='coast', dune=hole.course==='dune'
  function plant(kind,x,z,h,w) {
    const y=height(hole,x,z)
    const item={x,y,z,h,w}
    if(!groups.has(kind)) groups.set(kind,[])
    groups.get(kind).push(item)
    plants.push(item)
  }
  const density=dune?120:coast?115:280
  for(let i=0;i<density;i++) {
    const x=(spread(i,hole.index+14)*2-1)*113
    const z=spread(i,hole.index+53)*(hole.distance+101)-33
    const scrub=i%4===0
    const kind=scrub?'scrub':dune?'cactus':i%5<2?'oak':'pine'
    const h=scrub?.65+spread(i,7)*1.3:dune?2+spread(i,7)*3:5+spread(i,7)*6
    const w=h*(scrub?1.65:dune?.65:1.05)
    const centerline=center(hole,z)
    const shotline=hole.cupX*Math.max(0,Math.min(1,z/hole.distance))
    if(Math.abs(x-centerline)<20+w*.5 || Math.abs(x-shotline)<8+w*.5 ||
      lie(hole,x,z)!=='rough'||coast&&x<-12||Math.hypot(x,z)<16) continue
    if(hole.water.some(([cx,cz,rx,rz])=>oval(x-cx,z-cz,rx+3,rz+3)<1)) continue
    plant(kind,x,z,h,w)
  }
  if(dune)for(const [x,z,h] of [[7,3,2.9],[-9,8,4.9],[14,16,5.1]])plant('cactus',x,z,h,h*.65)
  if(!coast&&!dune)for(const [x,z,h,kind] of [[-16,9,8,'pine'],[14,13,10,'oak'],[-19,21,8,'oak'],[23,29,12,'pine']]) {
    if(lie(hole,x,z)==='rough')plant(kind,x,z,h,h*1.05)
  }
  const geo=new T.PlaneGeometry(1,1).translate(0,.5,0)
  const place=new T.Object3D()
  for(const [kind,items] of groups) {
    const mat=new T.MeshBasicMaterial({map:art.get('painted-'+kind),alphaTest:.42,side:T.DoubleSide})
    mat.onBeforeCompile=shader=>{
      shader.uniforms.trackedBall=tracked
      shader.vertexShader='uniform vec3 trackedBall; varying float cardDistance; varying float block;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        vec3 base=instanceMatrix[3].xyz;
        vec3 toward=cameraPosition-base;
        vec3 right=normalize(vec3(toward.z,0.0,-toward.x)+vec3(.0001,0.,0.));
        vec3 pinned=base+right*position.x*instanceMatrix[0].x+vec3(0.,position.y*instanceMatrix[1].y,0.);
        vec4 mvPosition=viewMatrix*modelMatrix*vec4(pinned,1.);
        cardDistance=length(toward);
        vec3 sight=trackedBall-cameraPosition;
        float at=clamp(dot(base.xz-cameraPosition.xz,sight.xz)/max(.001,dot(sight.xz,sight.xz)),0.,1.);
        vec3 nearRay=cameraPosition+sight*at;
        block=step(length(base.xz-nearRay.xz),instanceMatrix[0].x*.61)*step(base.y-.15,nearRay.y)*step(nearRay.y,base.y+instanceMatrix[1].y+.20);
        gl_Position=projectionMatrix*mvPosition;
      `)
      shader.fragmentShader='varying float cardDistance; varying float block;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`
        float grain=fract(gl_FragCoord.x*.754877+gl_FragCoord.y*.56984);
        if(grain>min(smoothstep(1.2,6.,cardDistance),1.0-block*.88))discard;
        #include <alphatest_fragment>
      `)
    }
    const mesh=new T.InstancedMesh(geo,mat,items.length)
    mesh.frustumCulled=false
    items.forEach(({x,y,z,w,h},i)=>{
      place.position.set(x,y-.025,z)
      place.scale.set(w,h,1)
      place.updateMatrix()
      mesh.setMatrixAt(i,place.matrix)
    })
    group.add(mesh)
  }
  return plants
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

export function buildCourse(hole,maps,art,tracked) {
  const group=new T.Group()
  group.add(makeTerrain(hole,maps,art))
  if (hole.sand.length) {
    const sand=material('#f3dfb6',{vertexColors:true,...maps.sand,roughness:1,envMapIntensity:.22})
    if(hole.course==='coast')sand.map=art.get('links-sand',{repeat:true})
    for(const shape of hole.sand) group.add(bunker(hole,shape,sand))
  }
  const water=hole.water.map((shape,i)=>waterSurface(hole,shape,art,hole.course==='coast'&&i===0))
  if(hole.course==='coast') {
    const ocean=waterSurface(hole,[-354,hole.distance*.45,281,680],art)
    ocean.position.y=-1.7
    water.push(ocean)
  }
  water.forEach(mesh=>group.add(mesh))
  const plants=dressTrees(hole,group,art,tracked)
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
  return {group,water,flag,pennant,plants}
}
