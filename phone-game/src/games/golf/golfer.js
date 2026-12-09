import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const vertical = new T.Vector3(0,1,0)
const material = (color,extra) => new T.MeshStandardMaterial({color,roughness:.78,...extra})

// 단면을 이어 몸과 옷의 실루엣을 만들어요.
function loft(sections, segments = 12) {
  const positions = [], indices = []
  sections.forEach(([y,width,depth,z],ring)=>{
    for (let i=0;i<segments;i++) {
      const a=i/segments*Math.PI*2
      positions.push(Math.cos(a)*width,y,Math.sin(a)*depth+(z??0))
      if (!ring) continue
      const p=ring*segments+i, next=ring*segments+(i+1)%segments
      indices.push(p,next-segments,p-segments,p,next,next-segments)
    }
  })
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function segment(top,bottom,width=1) {
  return loft([[-.08,.001,.001],[0,bottom*.83,bottom*.83*width],[.2,bottom,bottom*width],[.77,top,top*width],[1,top*.86,top*.86*width],[1.07,.001,.001]],10)
}
const v = (x,y,z) => new T.Vector3(x,y,z)

export function makeGolfer(color,index) {
  const root = new T.Group()
  const shirt = material(color)
  const collar = material('#f0efde')
  const trousers = material(['#304455','#183d46','#3e3748','#273b61'][index])
  const skin = material(['#d29b77','#925a3e','#b27b5c','#e9b493'][index])
  const dark = material('#2e2525')
  const shoes = material('#e8e6df')
  const sole = material('#46515b')
  const steel = material('#9dacb9',{roughness:.29,metalness:.65})
  const iron = material('#768b9b',{roughness:.3,metalness:.7})
  const torso = new T.Group()
  torso.rotation.order='YXZ'
  root.add(torso)
  const mesh=(parent,geometry,mat,position)=>{
    const object=new T.Mesh(geometry,mat)
    if (position) object.position.copy(position)
    parent.add(object)
    return object
  }

  mesh(torso,loft([[0,.126,.096],[.05,.144,.108],[.21,.162,.115],[.33,.195,.123],[.37,.188,.112],[.41,.083,.081],[.42,.045,.042]]),shirt)
  mesh(torso,loft([[.337,.03,.095,.033],[.405,.075,.078,.03],[.435,.067,.059,.013]]),collar)
  const belt = mesh(torso,loft([[-.035,.142,.113],[0,.144,.113],[.024,.14,.112]]),sole)
  belt.castShadow=true
  const badge=mesh(torso,new RoundedBoxGeometry(.05,.043,.012,1,.004),collar,v(-.091,.294,.11))
  badge.rotation.y=-.21
  mesh(torso,new T.CylinderGeometry(.047,.052,.092,10),skin,v(0,.438,0))
  const head=new T.Group()
  head.position.set(0,.46,.01)
  torso.add(head)
  mesh(head,loft([[0,.04,.043,.012],[.032,.074,.071,.014],[.083,.087,.085,.011],[.136,.089,.084,.001],[.182,.076,.072],[.194,.016,.021]],14),skin)
  mesh(head,new RoundedBoxGeometry(.033,.035,.03,1,.01),skin,v(0,.089,.091))
  for (const side of [-1,1]) {
    mesh(head,new T.SphereGeometry(.009,6,5),dark,v(side*.036,.113,.083))
    const ear=mesh(head,new T.SphereGeometry(.018,6,5),skin,v(side*.086,.081,.004))
    ear.scale.set(.66,1,.63)
  }
  mesh(head,loft([[.14,.09,.085],[.178,.088,.084],[.213,.058,.058],[.226,.008,.008]],14),shirt)
  const bill = mesh(head,new T.CircleGeometry(.102,16),shirt,v(0,.153,.071))
  bill.rotation.x=-Math.PI/2.12
  bill.scale.set(1.04,.74,1)
  mesh(head,new RoundedBoxGeometry(.043,.024,.01,1,.006),collar,v(0,.183,.078))

  const legs=[]
  const arms=[]
  for (const side of [-1,1]) {
    const ankle=v(side*.236,.106,-.02)
    const shoe=mesh(root,new RoundedBoxGeometry(.153,.105,.258,2,.028),shoes,v(ankle.x,.062,.048))
    shoe.rotation.y=side*.12
    mesh(shoe,new RoundedBoxGeometry(.157,.042,.26,1,.012),sole,v(0,-.036,0))
    mesh(shoe,new RoundedBoxGeometry(.087,.012,.069,1,.004),sole,v(0,.047,.009))
    legs.push({side,ankle,thigh:mesh(root,segment(.103,.071,1.02),trousers),shin:mesh(root,segment(.068,.051,1.03),trousers)})
    arms.push({
      side,
      sleeve:mesh(root,segment(.083,.064),shirt),
      forearm:mesh(root,segment(.049,.034,.93),skin),
      glove:mesh(root,new RoundedBoxGeometry(.068,.09,.058,1,.011),side<0?collar:skin)
    })
  }

  const shaft=mesh(root,new T.CylinderGeometry(.009,.007,1,8),steel)
  const grip=mesh(root,new T.CylinderGeometry(.017,.015,.19,8),sole)
  const club=mesh(root,new RoundedBoxGeometry(.136,.065,.091,2,.019),iron)
  const face=mesh(club,new RoundedBoxGeometry(.011,.047,.074,1,.007),steel,v(.065,0,0))
  face.castShadow=true
  const shadow = mesh(root,new T.CircleGeometry(.49,20),
    new T.MeshBasicMaterial({color:'#192a23',transparent:true,opacity:.16,depthWrite:false}),v(0,.011,0))
  shadow.rotation.x=-Math.PI/2
  shadow.scale.set(1,.76,1)
  root.traverse(object=>{
    if (object.isMesh && object !== shadow) object.castShadow=true
  })
  const joint = v(0,0,0), axis = v(0,0,0)
  const clubPlane = v(0,0,1)
  function attach(object,bottom,top,stretch=true) {
    axis.subVectors(top,bottom)
    const length=axis.length()
    axis.multiplyScalar(1/Math.max(length,.001))
    object.quaternion.setFromUnitVectors(vertical,axis)
    if (stretch) {
      object.position.copy(bottom)
      object.scale.y=length
    } else object.position.copy(bottom).lerp(top,.5)
  }

  function animate(swing,faceAngle,reaction,putting) {
    const twist = -.83*swing
    torso.rotation.set(.30+.10*Math.abs(swing)-.28*reaction,twist,.12*swing*(1-reaction))
    torso.position.set(-.055*swing,.92+.105*Math.abs(swing),.015)
    head.rotation.set(-.06,.23*swing,0)
    const hips=torso.position
    for (const {side,ankle,thigh,shin} of legs) {
      const hip=v(side*.107,-.027,0).applyEuler(torso.rotation).add(hips)
      const knee=v(side*.197+.014*swing,.49,.112-.016*side*swing)
      attach(thigh,knee,hip)
      attach(shin,ankle,knee)
    }

    const arc=swing*(putting ? 1.9 : 2.83)
    const rise=Math.abs(swing)
    const hands=v(-.025-Math.sin(swing*2.27)*.49,.845+rise*(putting ? .08 : .68),.42-rise*.19)
    const lever=v(.025,-.81,.19).applyAxisAngle(clubPlane,-arc)
    const clubHead=hands.clone().add(lever)
    // 임팩트 때 손과 클럽은 공 뒤로 돌아와요.
    if (reaction > 0) {
      hands.lerp(v(.30,.87,.15),reaction)
      clubHead.lerp(v(.52,.035,.44),reaction)
      clubHead.sub(hands).setLength(lever.length()).add(hands)
    }
    const clubAxis=v(0,0,0).subVectors(hands,clubHead).normalize()
    club.position.copy(clubHead)
    club.rotation.set(swing*.82,faceAngle*.016+arc*.56,.14*swing)
    club.scale.set(1,putting?.63:1,putting?.71:1)
    attach(shaft,clubHead,hands)
    shaft.position.lerp(hands,.5)
    grip.position.copy(hands).addScaledVector(clubAxis,-.025)
    grip.quaternion.copy(shaft.quaternion)

    for (const {side,sleeve,forearm,glove} of arms) {
      const shoulder=v(side*.17,.326,0).applyEuler(torso.rotation).add(hips)
      const palm=hands.clone().addScaledVector(clubAxis,side*.042)
      palm.x+=side*.018
      const arm=v(0,0,0).subVectors(palm,shoulder)
      const middle=joint.copy(shoulder).lerp(palm,.49)
      const bend=Math.sqrt(Math.max(.007,.29**2-arm.lengthSq()*.25))
      middle.x+=side*bend*.65
      middle.y-=bend*.86
      middle.z-=bend*.31
      if (reaction > 0 && side===1) {
        palm.lerp(v(.39,.91+reaction*.69,.07),reaction)
        middle.lerp(v(.36,1.21+reaction*.12,.02),reaction)
      }
      attach(sleeve,middle,shoulder)
      attach(forearm,palm,middle)
      attach(glove,palm,middle,false)
      glove.position.copy(palm)
    }
  }
  return {root,animate}
}
