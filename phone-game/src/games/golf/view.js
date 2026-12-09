import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { center, fairwayBorder, height, lie } from './course.js'

const palette = {
  green: new T.Color('#71a951'), fairway: new T.Color('#65964a'),
  rough: new T.Color('#345f3a'), sand: new T.Color('#dac092'), water: new T.Color('#208987')
}
const illumination = (x,z) => Math.sin(x * 15.13 + z * 29.91) * Math.cos(z * 7.51)
const spread = (id,seed) => {
  const value = Math.sin(id * 127.1 + seed * 311.7) * 43758.5453
  return value - Math.floor(value)
}
const material = (color, extra) => new T.MeshStandardMaterial({ color, roughness: .86, ...extra })

function turfTexture() {
  const size = 128
  const data = new Uint8Array(size*size*4)
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const offset = (y*size+x)*4
    const tint = Math.round(231+illumination(x,y)*17+Math.sin(x*1.2+y*.7)*7)
    data.set([tint,tint,tint,255],offset)
  }
  const texture = new T.DataTexture(data,size,size)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

export function createView(canvas, players) {
  const renderer = new T.WebGLRenderer({ canvas, antialias:false, powerPreference:'high-performance' })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.22
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene()
  scene.background = new T.Color('#a9cddd')
  scene.fog = new T.FogExp2('#adc8ca', .0026)
  const sky = new T.Mesh(new T.SphereGeometry(760,28,16),new T.ShaderMaterial({
    side:T.BackSide, depthWrite:false,
    vertexShader:`varying vec3 ray; void main() { ray = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader:`
      varying vec3 ray;
      void main() {
        vec3 dir=normalize(ray);
        float rise=smoothstep(0.0,0.64,dir.y);
        vec3 color=mix(vec3(0.73,0.78,0.69),vec3(0.20,0.49,0.68),rise);
        float alignment=max(0.0,dot(dir,normalize(vec3(-0.72,0.45,0.52))));
        color+=vec3(0.48,0.34,0.17)*(pow(alignment,19.0)+1.4*pow(alignment,200.0));
        gl_FragColor=vec4(color,1.0);
        #include <colorspace_fragment>
      }`
  }))
  sky.frustumCulled = false
  sky.renderOrder = -1
  scene.add(sky)
  const camera = new T.PerspectiveCamera(49,1,.3,880)
  const target = new T.Vector3()
  const focus = new T.Vector3()
  const desired = new T.Vector3()
  const light = new T.DirectionalLight('#ffe1ad', 2.5)
  const lightOffset = new T.Vector3(-65,62,52)
  light.position.copy(lightOffset)
  light.castShadow = true
  Object.assign(light.shadow.camera,{left:-48,right:48,top:48,bottom:-48,near:1,far:200})
  light.shadow.mapSize.set(1024,1024)
  light.shadow.normalBias = .11
  light.shadow.bias = -.0003
  light.shadow.radius = 2
  scene.add(light,light.target,new T.HemisphereLight('#cedff9','#52634c',2))
  const pmrem = new T.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const environment = pmrem.fromScene(room,.14)
  scene.environment = environment.texture
  scene.environmentIntensity = .38
  room.dispose()
  pmrem.dispose()

  let scenery
  let hole
  let tier = 2
  let frames = []
  const pixelRatio = [.57,.78,1]
  function resize() {
    const {clientWidth:w,clientHeight:h} = canvas
    camera.aspect = Math.max(1,w)/Math.max(1,h)
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(pixelRatio[tier])
    renderer.setSize(w,h,false)
    renderer.shadowMap.enabled = tier > 0
    canvas.dataset.quality = tier
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  function release(group) {
    const resources = new Set()
    group.traverse(obj => {
      if (obj.geometry) resources.add(obj.geometry)
      if (obj.material) {
        if (obj.material.map) resources.add(obj.material.map)
        resources.add(obj.material)
      }
    })
    resources.forEach(resource => resource.dispose())
  }

  const balls = players.map(({color}) => {
    const mesh = new T.Mesh(new T.SphereGeometry(.58,14,10),material(color,{roughness:.29,emissive:color,emissiveIntensity:.19}))
    const marker = new T.Mesh(new T.RingGeometry(.75,1,24), new T.MeshBasicMaterial({color,side:T.DoubleSide,transparent:true,opacity:.75}))
    marker.rotation.x = -Math.PI/2
    const trail = new T.Line(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array(3*54),3)),new T.LineBasicMaterial({color,transparent:true,opacity:.7}))
    const aim = new T.Line(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array(3*32),3)),new T.LineBasicMaterial({color,transparent:true,opacity:.85}))
    trail.frustumCulled = aim.frustumCulled = false
    scene.add(mesh, marker, trail, aim)
    return {mesh,marker,trail,aim}
  })

  function load(next) {
    if (scenery) {
      scenery.removeFromParent()
      release(scenery)
    }
    hole = next
    scenery = new T.Group()
    scene.add(scenery)
    const width = 290
    const depth = hole.distance + 160
    const geometry = new T.PlaneGeometry(width,depth,174,Math.ceil(depth / 1.62))
    geometry.rotateX(-Math.PI/2)
    geometry.translate(0,0,hole.distance/2)
    const position = geometry.attributes.position
    const uv = geometry.attributes.uv
    const color = new Float32Array(position.count * 3)
    const shade = new T.Color()
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), z = position.getZ(i)
      uv.setXY(i,x*.15,z*.15)
      const surface = lie(hole,x,z)
      position.setY(i,height(hole,x,z))
      const turf = surface === 'fairway' || surface === 'rough'
      const edge = T.MathUtils.smoothstep(fairwayBorder(hole,x,z),-2.7,2.7)
      const stripe = (surface === 'green' ? 1 : edge) * Math.sin(z*.72+x*.13)*.086
      shade.copy(palette[surface])
      if (turf) shade.copy(palette.rough).lerp(palette.fairway,edge)
      shade.multiplyScalar(.99 + stripe + illumination(x,z)*.064 + Math.sin(x*.21+z*.33)*.051)
      if (surface === 'rough') {
        const distance = Math.abs(x-center(hole,z))
        shade.multiplyScalar(1 - Math.min(.17,Math.max(0,distance-14)*.003))
      }
      shade.toArray(color,i*3)
    }
    geometry.setAttribute('color',new T.BufferAttribute(color,3))
    geometry.computeVertexNormals()
    const terrain = new T.Mesh(geometry,material('#ffffff',{vertexColors:true,map:turfTexture()}))
    terrain.receiveShadow = true
    scenery.add(terrain)

    for (const [x,z,rx,rz] of hole.water) {
      const mesh = new T.Mesh(new T.CircleGeometry(1,48),material('#277879',{roughness:.31,metalness:.15,envMapIntensity:.48}))
      mesh.rotation.x = -Math.PI/2
      mesh.scale.set(rx*.87,rz*.87,1)
      mesh.position.set(x,height(hole,x,z)+1.52,z)
      scenery.add(mesh)
    }
    for (let i=0;i<11;i++) {
      const ridge = new T.Mesh(new T.IcosahedronGeometry(1,1),material(i % 2 ? '#698b8b' : '#607e83'))
      ridge.scale.set(49 + (i%3)*15,21 + (i%5)*9,56)
      ridge.position.set((i-5)*57,-9,hole.distance+133+(i%3)*29)
      scenery.add(ridge)
    }

    const locations = []
    for (let i=0;i<510;i++) {
      const x = (spread(i,hole.index+14)*2-1)*133
      const z = spread(i,hole.index+53)*(hole.distance+112)-39
      if (Math.abs(x-center(hole,z)) < 22 || lie(hole,x,z) !== 'rough') continue
      locations.push([x,z,4.8+spread(i,7)*9.3])
    }
    const trunks = new T.InstancedMesh(new T.CylinderGeometry(.16,.39,1,6), material('#583d30'), locations.length)
    const needles = new T.InstancedMesh(new T.ConeGeometry(1,1,8), material('#47704d'), locations.length*3)
    const tree = new T.Object3D()
    for (const [i,[x,z,h]] of locations.entries()) {
      const ground = height(hole,x,z)
      tree.position.set(x,ground+h*.24,z)
      tree.scale.set(1,h*.51,1)
      tree.updateMatrix()
      trunks.setMatrixAt(i,tree.matrix)
      for (let j=0;j<3;j++) {
        const radius = h*(.24-j*.046)
        tree.position.set(x,ground+h*(.44+j*.17),z)
        tree.rotation.y = i+j*.45
        tree.scale.set(radius,h*.51,radius)
        tree.updateMatrix()
        needles.setMatrixAt(i*3+j,tree.matrix)
        needles.setColorAt(i*3+j,new T.Color().setHSL(.28+illumination(i,j)*.032,.29,.68+j*.047))
      }
    }
    needles.castShadow = trunks.castShadow = true
    scenery.add(trunks,needles)

    const cup = new T.Group()
    cup.position.set(hole.cupX,height(hole,hole.cupX,hole.distance),hole.distance)
    const disk = new T.Mesh(new T.CircleGeometry(.49,24),new T.MeshBasicMaterial({color:'#182523'}))
    disk.rotation.x = -Math.PI/2
    disk.position.y = .055
    const pole = new T.Mesh(new T.CylinderGeometry(.052,.062,4.8,9),material('#f8f2da'))
    pole.position.y = 2.4
    const pennant = new T.BufferGeometry()
    pennant.setAttribute('position',new T.Float32BufferAttribute([0,4.8,0,2.45,4.17,.08,0,3.65,0],3))
    pennant.computeVertexNormals()
    const flag = new T.Mesh(pennant,material('#f46342',{side:T.DoubleSide}))
    cup.add(disk,pole,flag)
    scenery.add(cup)
    target.set(0,height(hole,0,0),7)
    camera.position.set(-10,target.y+13,-24)
  }

  function draw(states, current, moving, dt, frameMs) {
    const lead = states[current] ?? states[0]
    const leadBall = lead.display
    focus.set(leadBall.x,leadBall.y,leadBall.z)
    if (moving) {
      let n = 1
      for (const state of states) {
        if (state === lead || !state.path) continue
        const d = Math.hypot(state.display.x-leadBall.x,state.display.z-leadBall.z)
        if (d > 92) continue
        focus.add(new T.Vector3(state.display.x,state.display.y,state.display.z))
        n++
      }
      focus.divideScalar(n)
    }
    const dx = hole.cupX-focus.x, dz = hole.distance-focus.z
    const bearing = Math.atan2(dx,dz)
    const zoom = moving ? 28 : lead.club === 3 ? 13 : 22
    desired.set(focus.x-Math.sin(bearing)*zoom-Math.cos(bearing)*zoom*.28,focus.y+zoom*(moving ? .67 : .49),focus.z-Math.cos(bearing)*zoom+Math.sin(bearing)*zoom*.28)
    camera.position.lerp(desired,1-Math.exp(-dt*4))
    focus.x += Math.sin(bearing)*(moving ? 6 : zoom*.45)
    focus.z += Math.cos(bearing)*(moving ? 6 : zoom*.45)
    target.lerp(focus,1-Math.exp(-dt*6))
    camera.lookAt(target)
    light.target.position.copy(target)
    light.position.copy(target).add(lightOffset)
    sky.position.copy(camera.position)
    states.forEach((state,index) => {
      const {mesh,marker,trail,aim} = balls[index]
      const p = state.display
      const ground = height(hole,p.x,p.z)
      mesh.visible = marker.visible = !state.sunk
      mesh.position.set(p.x,p.y+.33,p.z)
      mesh.scale.setScalar(state.club === 3 ? .62 : 1)
      marker.position.set(p.x,ground+.11,p.z)
      const path = state.path?.points
      const end = state.pathIndex ?? 0
      trail.visible = moving && !!path && end > 1
      aim.visible = !moving && !state.path && !state.done
      if (trail.visible) {
        const pos = trail.geometry.attributes.position
        const length = Math.min(pos.count,end+1)
        for (let j=0;j<length;j++) {
          const pt = path[end-length+1+j]
          pos.setXYZ(j,pt.x,pt.y+.34,pt.z)
        }
        pos.needsUpdate = true
        trail.geometry.setDrawRange(0,length)
      }
      if (aim.visible) {
        const pos = aim.geometry.attributes.position
        for (let j=0;j<pos.count;j++) {
          const dist = j*.7
          const x = p.x+Math.sin(state.aim)*dist, z = p.z+Math.cos(state.aim)*dist
          pos.setXYZ(j,x,height(hole,x,z)+.34,z)
        }
        pos.needsUpdate = true
      }
    })
    renderer.render(scene,camera)
    if (frameMs > 0 && frameMs < 250 && document.visibilityState === 'visible') frames.push(frameMs)
    if (frames.length >= 70) {
      frames.sort((a,b)=>a-b)
      const median = frames[35], p95 = frames[66]
      canvas.dataset.frameMedianMs = median.toFixed(1)
      canvas.dataset.frameP95Ms = p95.toFixed(1)
      canvas.dataset.measuredTier = tier
      if (tier > 0 && (median > 19 || p95 > 31)) {
        tier--
        resize()
      }
      frames = []
    }
  }
  return { load, draw, dispose() {
    observer.disconnect()
    release(scene)
    environment.dispose()
    light.shadow.dispose()
    renderer.dispose()
  } }
}
