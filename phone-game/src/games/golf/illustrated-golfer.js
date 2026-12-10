import * as T from 'three'

// 두 장의 그림을 허리에서 연결해 발을 고정한 채 상체를 움직여요.
export function makeIllustratedGolfer(sheet,fabric,trousers,color,index) {
  const root = new T.Group()
  const figure = new T.Group()
  root.add(figure)
  const uniforms = {
    portraits:{value:sheet}, knit:{value:fabric}, twill:{value:trousers}, slot:{value:new T.Color(color)}, frame:{value:0},
    bodyTone:{value:index === 1 ? .94 : index === 3 ? 1.04 : 1.0},
    hips:{value:0}, chest:{value:0}, crouch:{value:0}
  }
  const material = new T.ShaderMaterial({
    uniforms, side:T.DoubleSide,
    vertexShader:`uniform float hips,chest,crouch; varying vec2 cell;
      void main(){
        cell=uv;
        float knee=smoothstep(.045,.37,cell.y);
        float shoulder=smoothstep(.36,.8,cell.y);
        vec3 p=position;
        p.x+=hips*knee+chest*shoulder;
        p.y-=crouch*knee;
        p.z+=chest*(cell.x-.5)*shoulder;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);
      }`,
    fragmentShader:`
      uniform sampler2D portraits;
      uniform sampler2D knit;
      uniform sampler2D twill;
      uniform vec3 slot;
      uniform float frame;
      uniform float bodyTone;
      varying vec2 cell;
      void main() {
        vec2 atlas=(cell+vec2(mod(frame,4.0),1.0-floor(frame/4.0)))/vec2(4.0,2.0);
        vec4 pixel=texture2D(portraits,atlas);
        if(pixel.a<.39)discard;
        vec3 rgb=pixel.rgb;
        float green=smoothstep(.008,.035,rgb.g-max(rgb.r,rgb.b));
        float light=clamp(rgb.g/.23,.15,1.58);
        float weave=texture2D(knit,cell*3.2).r;
        float pant=texture2D(twill,cell*3.2).r;
        vec3 cloth=mix(slot*light,vec3(.97,.87,.69),smoothstep(.40,.73,rgb.g)*.25)*(.93+.16*weave);
        rgb*=mix(1.0,.95+.18*pant,step(rgb.r,rgb.b)*step(cell.y,.45));
        rgb=mix(rgb*bodyTone,cloth,green);
        float rim=1.0-smoothstep(.22,.86,texture2D(portraits,atlas+vec2(-.0012,.0006)).a);
        rgb=mix(rgb,vec3(.94,.70,.43),rim*.15);
        gl_FragColor=vec4(rgb,1.0);
        #include <colorspace_fragment>
      }`
  })
  const shadow=new T.Mesh(new T.PlaneGeometry(1.0,.67),new T.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader:`varying vec2 point;void main(){point=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`varying vec2 point;void main(){float falloff=1.0-smoothstep(.08,.5,length(point-.5));gl_FragColor=vec4(.035,.067,.049,falloff*.5);}`
  }))
  shadow.rotation.x=-Math.PI/2
  shadow.position.y=.02
  root.add(shadow)
  // 발 위치와 공의 높이는 그림 프레임과 독립적으로 유지돼요.
  const width=1.76, tall=2.44, waist=.88
  function layer(bottom,top) {
    const geometry=new T.PlaneGeometry(width,top-bottom,5,10)
    const uv=geometry.attributes.uv
    for(let i=0;i<uv.count;i++) uv.setY(i,(bottom+(top-bottom)*uv.getY(i))/tall)
    const mesh=new T.Mesh(geometry,material)
    mesh.position.y=(bottom+top)/2
    return mesh
  }
  figure.add(layer(0,waist+.006))
  const upper=new T.Group(), torso=layer(waist,tall)
  upper.position.y=waist
  torso.position.y-=waist
  upper.add(torso)
  figure.add(upper)
  function animate(pose,reaction,putting,contact,time,active) {
    const scaled = putting ? pose*.76 : pose
    let frame=scaled>.61 ? 2 : scaled>.17 ? 1 : scaled<-.24 && !putting ? 5 : scaled<-.08 ? 4 : 0
    if (contact && scaled>.04 && scaled<.58 && !putting) frame=3
    if (contact && scaled<=.04 && scaled>=-.24) frame=4
    if (reaction>.68) frame=6
    if (reaction<-.38) frame=7
    uniforms.frame.value=frame
    const breath=Math.sin(time*(.0021+index*.00017)+index*2.3)
    const weight=Math.sin(time*.00137+index*2.1)
    uniforms.hips.value=-scaled*.078+weight*(active?.008:.046)
    uniforms.chest.value=-scaled*.084+breath*(active?.014:.038)+reaction*.042
    uniforms.crouch.value=.043*Math.abs(scaled)+breath*.009+(contact?.031:0)
  }
  function face(camera,right) {
    figure.rotation.y=Math.atan2(camera.position.x-root.position.x,camera.position.z-root.position.z)
    figure.scale.x=right?1:-1
  }
  return {root,animate,face}
}
