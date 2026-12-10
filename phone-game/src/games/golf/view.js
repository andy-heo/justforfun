import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { height, lie, slope } from './course.js'
import { contactHoldMs, replaySwing } from './animation.js'
import { makeIllustratedGolfer } from './illustrated-golfer.js'
import { loadArt, panoramaShader } from './art.js'
import { buildCourse, makeSurfaceMaps, markerHeight, material } from './scenery.js'
import { avatarIcon } from '../../platform/player-avatar.js'
import { canopyClearance } from './round.js'

const ballRadius=.02135
const texKeys=['map','normalMap','roughnessMap']
function release(group,keep,art) {
  const resources=new Set()
  group.traverse(obj=>{
    if (obj.geometry) resources.add(obj.geometry)
    if (!obj.material) return
    resources.add(obj.material)
    for(const key of texKeys) if (obj.material[key]) resources.add(obj.material[key])
  })
  resources.forEach(resource=>{if (!keep.has(resource) && !art.owns(resource)) resource.dispose()})
}

function markers(color,geometry,art) {
  const ring=(inner,outer,opacity)=>new T.Mesh(new T.RingGeometry(inner,outer,36),
    new T.MeshBasicMaterial({color,transparent:true,opacity,side:T.DoubleSide,depthWrite:false}))
  const ball = new T.Mesh(geometry,material('#fffdf1',{roughness:.39,map:art.get('ball',{repeat:true})}))
  const ground = ring(.112,.14,.94), air = ring(.77,1,.94), land = ring(.18,.225,.93)
  const line=(n,opacity)=>new T.Line(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array(n*3),3)),
    new T.LineBasicMaterial({color,transparent:true,opacity}))
  const trailGeometry=new T.BufferGeometry()
  trailGeometry.setAttribute('position',new T.BufferAttribute(new Float32Array(80*18),3))
  trailGeometry.setAttribute('strength',new T.BufferAttribute(new Float32Array(80*6),1))
  const trail=new T.Mesh(trailGeometry,new T.ShaderMaterial({
    uniforms:{ink:{value:new T.Color(color).lerp(new T.Color('#fff4d2'),.32)}},
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    vertexShader:`attribute float strength; varying float glow; void main(){glow=strength;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`uniform vec3 ink; varying float glow; void main(){gl_FragColor=vec4(ink,glow*.87); #include <colorspace_fragment>
    }`.replace('; #include',';\n#include')
  }))
  const aim=line(45,.88)
  const dot=new T.Mesh(new T.CircleGeometry(1,20),new T.MeshBasicMaterial({color:'#101b13',transparent:true,opacity:.44,depthWrite:false}))
  dot.rotation.x=-Math.PI/2
  air.material.depthTest=false
  air.renderOrder=4
  trail.frustumCulled=aim.frustumCulled=false
  const burst=new T.Sprite(new T.SpriteMaterial({map:art.get('grass-fx'),transparent:true,depthWrite:false}))
  burst.visible=false
  const ripple=ring(.88,1,.86)
  ripple.rotation.x=-Math.PI/2
  ripple.visible=false
  const divot=new T.Mesh(new T.CircleGeometry(1,16),new T.MeshBasicMaterial({color:'#4b3021',transparent:true,opacity:.72,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}))
  divot.rotation.x=-Math.PI/2
  divot.visible=false
  return {ball,ground,air,land,trail,aim,burst,dot,ripple,divot}
}

export function createView(canvas,players) {
  const renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'low-power'})
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.12
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.shadowMap.autoUpdate=false
  const scene=new T.Scene()
  const art=loadArt()
  const panorama=art.get('panorama')
  scene.fog=new T.FogExp2('#7d9e9d',.00325)
  const sky=new T.Mesh(new T.SphereGeometry(680,26,16),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{panorama:{value:panorama},biome:{value:0}},
    vertexShader:`varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`varying vec3 ray;uniform float biome;${panoramaShader}
      void main(){vec3 direction=normalize(ray);
      if(biome>0.0)direction.y=clamp(direction.y*(biome<1.5?1.85:1.34)-(biome<1.5?.68:.46),-.97,.96);
      if(biome>0.0&&biome<1.5)direction.xz=mat2(-.32,.947,-.947,-.32)*direction.xz;
      gl_FragColor=vec4(skyColor(direction),1.0);
      #include <colorspace_fragment>
      }`
  }))
  sky.frustumCulled=false
  sky.renderOrder=-1
  const camera=new T.PerspectiveCamera(46,1,.12,840)
  const light=new T.DirectionalLight('#ffe2ac',2.9)
  const offset=new T.Vector3(-44,49,40)
  light.castShadow=true
  Object.assign(light.shadow.camera,{left:-29,right:29,top:29,bottom:-29,near:1,far:135})
  light.shadow.mapSize.set(1024,1024)
  light.shadow.normalBias=.055
  light.shadow.bias=-.00019
  light.shadow.radius=2
  scene.add(sky,light,light.target,new T.HemisphereLight('#cce4fa','#6b7047',1.65))
  const pmrem=new T.PMREMGenerator(renderer), room=new RoomEnvironment()
  const environment=pmrem.fromScene(room,.17)
  scene.environment=environment.texture
  scene.environmentIntensity=.29
  room.dispose()
  pmrem.dispose()

  const surfaceMaps=makeSurfaceMaps(art)
  const standingResources=new Set(Object.values(surfaceMaps).flatMap(maps=>texKeys.map(key=>maps[key])).filter(Boolean))
  const outfit=art.get('golfer-poses')
  const outfits=[outfit,...['golfer-poses-alt','golfer-veteran','golfer-braids'].slice(0,players.length-1).map(name=>art.get(name))]
  const geometry=new T.SphereGeometry(ballRadius,12,8)
  const looks=players.map(({color,avatar},i)=>{
    const objects=markers(color,geometry,art)
    const map=new T.TextureLoader().load(avatarIcon(avatar).firstChild.src)
    map.colorSpace=T.SRGBColorSpace
    objects.avatar=new T.Sprite(new T.SpriteMaterial({map,alphaTest:.42,depthWrite:false}))
    const golfer=makeIllustratedGolfer(outfits[i],art.get('fabric',{repeat:true}),art.get('trousers',{repeat:true}),color,i)
    scene.add(golfer.root,...Object.values(objects))
    return {objects,golfer,swing:0,face:0}
  })
  const grid=new T.LineSegments(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array(600),3)),
    new T.LineBasicMaterial({color:'#d1edbd',transparent:true,opacity:.54}))
  grid.frustumCulled=false
  scene.add(grid)
  const desired=new T.Vector3(), target=new T.Vector3(), focus=new T.Vector3(), shadowFocus=new T.Vector3()
  const normal=new T.Vector3(), behind=new T.Vector3(), across=new T.Vector3()
  const cameraRight=new T.Vector3()
  const tracked={value:new T.Vector3()}
  let scenery, hole
  let tier=2
  let frames=[]
  let frameNumber=0
  let jump=true
  let cameraMode=''
  let gridKey
  const pixelRatio=[.59,.77,1]
  function resize() {
    const w=Math.max(1,canvas.clientWidth), h=Math.max(1,canvas.clientHeight)
    camera.aspect=w/h
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(pixelRatio[tier])
    renderer.setSize(w,h,false)
    renderer.shadowMap.enabled=tier>0
    renderer.shadowMap.needsUpdate=true
    canvas.dataset.quality=tier
  }
  const observer=new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  function load(next) {
    if (scenery) {
      scenery.group.removeFromParent()
      release(scenery.group,standingResources,art)
    }
    hole=next
    const biome=hole.course==='coast'?1:hole.course==='dune'?2:0
    sky.material.uniforms.biome.value=biome
    sky.material.uniforms.panorama.value=biome===1?art.get('coast-sky'):biome===2?art.get('dune-sky'):panorama
    scene.fog.color.set(biome===1?'#a2bad2':biome===2?'#d8ae77':'#7d9e9d')
    light.color.set(biome===1?'#f5edda':biome===2?'#ffcc91':'#ffe2ac')
    scenery=buildCourse(hole,surfaceMaps,art,tracked)
    scene.add(scenery.group)
    jump=true
    gridKey=null
    renderer.shadowMap.needsUpdate=true
  }

  function stanceCenter(states,lead,first) {
    const source=first ? states.filter(state=>!state.done || state.path) : [lead]
    focus.set(0,0,0)
    for (const state of source) {
      const position=state.shotStart ?? state.ball
      focus.x+=position.x
      focus.y+=height(hole,position.x,position.z)
      focus.z+=position.z
    }
    focus.divideScalar(Math.max(1,source.length))
  }

  function director(states,lead,context) {
    const {phase,elapsed}=context
    const onTee=states.every(state=>Math.abs((state.shotStart ?? state.ball).z)<.001)
    const path=lead.path
    const flight=phase==='flight' && elapsed>=205 && path && lead.club!==3
    const roll=flight && lead.pathIndex>=path.landingIndex-3
    const putting=lead.club===3
    if (flight && !roll) {
      focus.set(lead.display.x,lead.display.y,lead.display.z)
      let nearby=1
      for (const other of states) {
        if (other===lead || !other.path || Math.hypot(other.display.x-focus.x,other.display.z-focus.z)>30) continue
        focus.add(new T.Vector3().copy(other.display))
        nearby++
      }
      focus.divideScalar(nearby)
    } else if (roll || phase==='flight' && putting && !lead.shortPutt && elapsed>=310) {
      focus.set(lead.display.x,lead.display.y,lead.display.z)
    } else stanceCenter(states,lead,onTee && ['aim','intro','setup','flight','review'].includes(phase))

    const bearing=onTee && !flight ? Math.atan2(hole.cupX,hole.distance) : lead.aim
    behind.set(-Math.sin(bearing),0,-Math.cos(bearing))
    across.set(-behind.z,0,behind.x)
    let mode, back, side, up, look, lookY
    if (phase==='flight' && !lead.shortPutt && path?.result==='cup' && lead.pathIndex>=path.points.length-3) {
      focus.set(hole.cupX,height(hole,hole.cupX,hole.distance),hole.distance)
      mode='cup'; back=3.5; side=-1.16; up=1.48; look=.14; lookY=.91
    } else if(context.presentation==='hero' && (phase==='intro'||phase==='aim')) {
      mode='tee'; back=4.38; side=2.45; up=1.25; look=1.68; lookY=1.38
    } else if (flight && !roll) {
      mode='follow'; back=12.1; side=-2.65; up=5.3; look=3.4; lookY=-.48
    } else if (roll) {
      mode='landing'; back=6.3; side=-4.1; up=2.1; look=1.9; lookY=.28
    } else if (phase==='review' && context.celebration && !lead.shortPutt) {
      focus.set(hole.cupX,height(hole,hole.cupX,hole.distance),hole.distance)
      mode='cup'; back=3.5; side=-1.26; up=1.60; look=.08; lookY=.98
    } else if (phase==='review' && !lead.shortPutt) {
      focus.set(lead.display.x,lead.display.y,lead.display.z)
      mode='landing'; back=6.3; side=-4.1; up=2.1; look=1.9; lookY=.28
    } else if (putting) {
      mode='putt'; back=3.65; side=-1.72; up=.87; look=1.75; lookY=.42
    } else if (onTee) {
      const group=states.length>1
      mode='tee'; back=group?7.8:4.95; side=group?-3.06:-2.53; up=group?3.38:1.88; look=group?1.04:.88; lookY=group?.53:.78
      if(hole.course==='coast'){side=group?4.9:3.7;up+=.48;lookY+=.18}
    } else {
      mode='approach'; back=3.95; side=-2.25; up=1.64; look=.9; lookY=.74
    }
    desired.copy(focus).addScaledVector(behind,back).addScaledVector(across,side)
    desired.y=Math.max(focus.y+up,height(hole,desired.x,desired.z)+.49)
    if(phase==='flight' && elapsed>=0 && elapsed<205) {
      const punch=Math.sin(Math.PI*elapsed/205)*(putting?.12:.38)
      desired.addScaledVector(behind,-punch)
      desired.y+=punch*.24
    }
    if (mode==='landing' || mode==='putt') {
      const ball=lead.display
      // 카메라와 공 사이의 둔덕이 공을 가리지 않도록 높여요.
      for (const t of [.22,.43,.64,.82]) {
        const x=T.MathUtils.lerp(desired.x,ball.x,t)
        const z=T.MathUtils.lerp(desired.z,ball.z,t)
        const clearance=height(hole,x,z)+.13
        desired.y=Math.max(desired.y,(clearance-t*(ball.y+ballRadius))/(1-t))
      }
    }
    focus.addScaledVector(behind,-look)
    if(context.presentation==='hero'&&mode==='tee')focus.addScaledVector(across,1.05)
    focus.y+=lookY
    return mode
  }

  function puttGrid(state) {
    const p=state.display
    const key=[p.x,p.z,state.aim].join(' ')
    if (gridKey===key) return
    gridKey=key
    const positions=grid.geometry.attributes.position
    let i=0
    function line(x,z,ex,ez) {
      positions.setXYZ(i++,x,height(hole,x,z)+.032,z)
      positions.setXYZ(i++,ex,height(hole,ex,ez)+.032,ez)
    }
    const angle=state.aim, c=Math.cos(angle), s=Math.sin(angle)
    for(let row=0;row<=6;row++) for(let col=-3;col<=3;col++) {
      const x=p.x+c*col+s*row,z=p.z-s*col+c*row
      if(col!==3) line(x,z,x+c,z-s)
      if(row!==6) line(x,z,x+s,z+c)
      if(row%2===1 && col%2===1) {
        const [sx,sz]=slope(hole,x,z), scale=.24/Math.max(.026,Math.hypot(sx,sz))
        line(x,z,x-sx*scale,z-sz*scale)
      }
    }
    grid.geometry.setDrawRange(0,i)
    positions.needsUpdate=true
  }

  function poseGolfer(look,state,context,dt) {
    const {phase,elapsed,now}=context
    const spot=state.shotStart ?? state.ball
    const angle=state.aim-Math.PI/2
    const x=spot.x-Math.sin(angle)*.46, z=spot.z-Math.cos(angle)*.46
    const rig=look.golfer
    rig.root.position.set(x,height(hole,x,z)+.014,z)
    rig.face(camera,(spot.x-x)*cameraRight.x+(spot.z-z)*cameraRight.z>0)
    const dx=camera.position.x-x, dy=camera.position.y-rig.root.position.y-1, dz=camera.position.z-z
    rig.root.visible=(!state.done || !!state.path)&&dx*dx+dy*dy+dz*dz>=4
    const live=state.player.input?.alive ? state.player.input.values[0] ?? 0 : 0
    let swing=phase==='aim' ? live : 0
    if (phase==='aim' && state.lockedAt && now-state.lockedAt<380 && Math.abs(live)<.04) {
      swing=replaySwing(now-state.lockedAt,state.shot.power,state.club===3)
    }
    if (phase==='flight' && state.path) swing=replaySwing(state.club===3&&elapsed<0?elapsed*2.3:elapsed,state.shot.power,state.club===3)
    if (phase==='review' || phase==='card') swing=-.15
    const reaction=phase==='review' && state.path
      ? state.reaction*Math.sin(Math.min(1,elapsed/195)*Math.PI*.5) : 0
    const approaching=look.swing>.16 && swing<look.swing-.055
    look.swing+=(swing-look.swing)*(1-Math.exp(-dt*(phase==='flight'?35:24)))
    const contact=phase==='flight'&&state.path&&elapsed>=-32&&elapsed<contactHoldMs
    rig.animate(contact?0:look.swing,reaction,state.club===3,contact||approaching,now,context.active===state.player.id)
  }

  function poseBall(objects,state,context) {
    const {ball,ground,air,land,trail,aim,burst,dot,ripple,avatar,divot}=objects
    const {phase,elapsed}=context
    const p=state.display
    const y=markerHeight(hole,p.x,p.z)
    const path=state.path
    const inFlight=phase==='flight' && path && elapsed>=0
    const airborne=inFlight && state.pathIndex<path.landingIndex
    ball.position.set(p.x,(airborne?p.y:Math.max(p.y,y))+ballRadius,p.z)
    ball.visible=!state.sunk
    const screenHeight=canvas.clientHeight
    const depth=camera.position.distanceTo(ball.position)
    const radius=Math.max(ballRadius,depth*Math.tan(camera.fov*Math.PI/360)*32/Math.max(1,screenHeight))
    ball.scale.setScalar(radius/ballRadius)
    avatar.visible=!state.sunk&&!state.done&&context.active!==state.player.id&&!context.presentation
    avatar.position.set(p.x,y+Math.max(.32,radius*2.6),p.z)
    avatar.scale.setScalar(Math.max(.15,radius*1.4))
    if(!airborne)ball.position.y=Math.max(p.y,y)+radius
    if(inFlight&&path.result==='cup'&&state.pathIndex>=path.points.length-2) {
      ball.position.y=p.y
      ball.scale.multiplyScalar(.48)
    }
    dot.visible=!state.sunk
    dot.scale.setScalar(radius*.92)
    dot.position.set(p.x,y+.046,p.z)
    ground.visible=!state.sunk && !airborne
    ground.position.set(p.x,y+.038,p.z)
    const [sx,sz]=slope(hole,p.x,p.z)
    ground.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),normal.set(-sx,1,-sz).normalize())
    air.visible=!!airborne
    air.position.copy(ball.position)
    air.quaternion.copy(camera.quaternion)
    air.scale.setScalar(radius*1.48)
    const touchdown=path?.landing
    land.visible=!!(touchdown && path.landingIndex && (inFlight && !airborne || phase==='review'))
    if (land.visible) {
      land.position.set(touchdown.x,markerHeight(hole,touchdown.x,touchdown.z)+.051,touchdown.z)
      land.rotation.x=-Math.PI/2
    }
    const landingAge=state.landedAt==null ? -1 : context.now-state.landedAt
    const landed=touchdown&&landingAge>=0&&landingAge<1000&&['flight','review'].includes(phase)
    const impact=!!inFlight && elapsed<225
    const hasDivot=impact&&['fairway','rough'].includes(lie(hole,state.shotStart.x,state.shotStart.z))&&state.club!==3
    divot.visible=hasDivot||!!landed&&lie(hole,touchdown.x,touchdown.z)==='fairway'
    if(divot.visible) {
      const mark=hasDivot?state.shotStart:touchdown
      divot.position.set(mark.x,markerHeight(hole,mark.x,mark.z)+.055,mark.z)
      divot.scale.set(.21,.36,1)
      divot.material.opacity=.85*(hasDivot?1-elapsed/320:1-landingAge/1000)
      divot.rotation.z=-state.aim
    }
    const arrived=!!inFlight && !airborne && landingAge>=0 && landingAge<390
    burst.visible=impact || arrived
    ripple.visible=false
    if (burst.visible) {
      const point=impact ? state.shotStart : touchdown
      const surface=lie(hole,point.x,point.z)
      const age=impact ? elapsed/225 : landingAge/390
      const texture=art.get(surface==='sand' ? 'sand-fx' : surface==='water' ? 'water-fx' : 'grass-fx')
      burst.material.map=texture
      burst.material.opacity=(1-age)*.94
      burst.position.set(point.x,markerHeight(hole,point.x,point.z)+.095+age*.19,point.z)
      const size=(impact?(state.club===3?.29:.69):.72)*(1+age*.83)
      burst.scale.set(size,size*.73,1)
      if(!impact&&surface==='water'){
        ripple.visible=true
        ripple.position.set(point.x,markerHeight(hole,point.x,point.z)+.05,point.z)
        ripple.scale.setScalar(.28+age*1.9)
        ripple.material.opacity=(1-age)*.76
      }
    }
    const end=state.pathIndex ?? 0
    trail.visible=!!inFlight && end>1
    aim.visible=phase==='aim' && !state.shot && !state.done && context.active===state.player.id
    if (trail.visible) {
      const pos=trail.geometry.attributes.position
      const strength=trail.geometry.attributes.strength
      const length=Math.min(80,end)
      for(let j=0;j<length;j++) {
        const a=path.points[end-length+j],b=path.points[end-length+j+1]
        const t=(j+1)/length, width=radius*(.12+.36*t)
        let k=j*6
        for(const [p,side] of [[a,-1],[a,1],[b,1],[a,-1],[b,1],[b,-1]]){
          pos.setXYZ(k,p.x+cameraRight.x*width*side,p.y+ballRadius,p.z+cameraRight.z*width*side)
          strength.setX(k++,t*t)
        }
      }
      pos.needsUpdate=true
      strength.needsUpdate=true
      trail.geometry.setDrawRange(0,length*6)
    }
    if (aim.visible) {
      const pos=aim.geometry.attributes.position
      const distance=state.club===3?.185:.46
      for(let j=0;j<pos.count;j++) {
        const d=j*distance
        const x=p.x+Math.sin(state.aim)*d, z=p.z+Math.cos(state.aim)*d
        pos.setXYZ(j,x,markerHeight(hole,x,z)+.065,z)
      }
      pos.needsUpdate=true
    }
  }

  function draw(states,current,dt,frameMs,context) {
    const lead=states[current]??states[0]
    const mode=director(states,lead,context)
    const changed=mode!==cameraMode
    if (jump || changed && (['follow','landing','cup'].includes(mode)||camera.position.distanceToSquared(desired)>225)) {
      camera.position.copy(desired)
      target.copy(focus)
      jump=false
    } else {
      camera.position.lerp(desired,1-Math.exp(-dt*(mode==='follow'?12:6)))
      target.lerp(focus,1-Math.exp(-dt*11))
    }
    tracked.value.set(lead.display.x,lead.display.y+.11,lead.display.z)
    camera.position.y=Math.max(camera.position.y,canopyClearance(camera.position,tracked.value,scenery.plants))
    cameraMode=mode
    camera.lookAt(target)
    cameraRight.set(1,0,0).applyQuaternion(camera.quaternion)
    canvas.dataset.camera=mode
    canvas.dataset.strike=context.phase==='flight'&&context.elapsed>=0&&context.elapsed<contactHoldMs?'contact':''
    sky.position.copy(camera.position)
    if (tier && (frameNumber++%3===0 || shadowFocus.distanceToSquared(target)>18)) {
      shadowFocus.copy(target)
      light.target.position.copy(target)
      light.position.copy(target).add(offset)
      renderer.shadowMap.needsUpdate=true
    }
    for (const water of scenery.water) water.material.uniforms.clock.value=context.now*.001
    scenery.pennant.rotation.y=Math.sin(context.now*.003)*.18+
      (context.celebration?Math.sin(context.elapsed*.037)*Math.exp(-context.elapsed*.0028)*.59:0)
    grid.visible=mode==='putt' && context.phase==='aim'
    if (grid.visible) puttGrid(lead)
    states.forEach((state,i)=>{
      poseGolfer(looks[i],state,context,dt)
      poseBall(looks[i].objects,state,context)
    })
    renderer.render(scene,camera)
    if(frameMs>0 && frameMs<220 && document.visibilityState==='visible') frames.push(frameMs)
    if(frames.length>=90) {
      frames.sort((a,b)=>a-b)
      const median=frames[45], p95=frames[85]
      canvas.dataset.frameMedianMs=median.toFixed(1)
      canvas.dataset.frameP95Ms=p95.toFixed(1)
      canvas.dataset.measuredTier=tier
      if (tier>0 && (median>17.2 || p95>21)) {tier--; resize()}
      frames=[]
    }
  }
  return {load,draw,dispose(){
    observer.disconnect()
    release(scene,standingResources,art)
    standingResources.forEach(resource=>{if (!art.owns(resource)) resource.dispose()})
    art.dispose()
    environment.dispose()
    light.shadow.dispose()
    renderer.dispose()
  }}
}
