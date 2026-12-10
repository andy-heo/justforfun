import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function exhaustFlame(nozzles,halo) {
  const group = new T.Group();
  const layers = [];
  for (const [x,y,z] of nozzles) for (const angle of [Math.PI/2,Math.PI/6,-Math.PI/6]) {
    const ribbon = new T.PlaneGeometry(.53,1.37,1,1);
    ribbon.translate(0,.685,0).rotateX(-Math.PI/2).rotateZ(angle).translate(x,y,z);
    layers.push(ribbon);
  }
  const flame = new T.Mesh(mergeGeometries(layers),new T.ShaderMaterial({
    uniforms:{ time:{value:0}, seed:{value:nozzles.length === 1 ? .73 : .2} },
    side:T.DoubleSide, transparent:true, depthWrite:false, toneMapped:false, blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 spriteUV;
      void main() {
        spriteUV = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader:`
      uniform float time;
      uniform float seed;
      varying vec2 spriteUV;
      void main() {
        float t = spriteUV.y;
        float turbulence = sin(21.0*t-time*39.0+seed)*0.11 + sin(37.0*t-time*65.0)*0.045;
        float across = abs(spriteUV.x*2.0-1.0-turbulence);
        float width = (0.86-0.69*t)*(0.94+0.06*sin(time*47.0+seed));
        float feather = 1.0-smoothstep(0.10,width,across);
        float alpha = feather * feather * sin(3.14159*clamp(t*0.91+0.04,0.0,1.0)) * (1.0-smoothstep(.57,.99,t));
        vec3 blue = vec3(.025,.29,.78);
        vec3 orange = vec3(.87,.22,.046);
        vec3 heat = mix(blue,orange,smoothstep(.27,.69,t+turbulence*.27));
        gl_FragColor = vec4(heat, alpha*.73);
        #include <colorspace_fragment>
      }`
  }));
  layers.forEach(layer => layer.dispose());
  group.add(flame);
  const flare = new T.Sprite(new T.SpriteMaterial({ map:halo, color:'#58b8ff',
    transparent:true, depthWrite:false, blending:T.AdditiveBlending, opacity:.44, toneMapped:false }));
  const y = nozzles[0][1], z = nozzles[0][2];
  flare.position.set(0,y,z-.11);
  flare.scale.set(nozzles.length > 1 ? 1.85 : .83,.67,1);
  group.add(flare);
  return { group, flame, flare };
}

export function magneticBubble() {
  const material = new T.ShaderMaterial({
    uniforms:{ time:{ value:0 } }, transparent:true, depthWrite:false, toneMapped:false,
    vertexShader:`
      varying vec3 surfaceNormal;
      varying vec3 viewDirection;
      varying vec2 shieldUV;
      varying float distanceToCamera;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position,1.0);
        surfaceNormal = normalMatrix * normal;
        viewDirection = -eye.xyz;
        shieldUV = uv;
        distanceToCamera = length(modelViewMatrix[3].xyz);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader:`
      uniform float time;
      varying vec3 surfaceNormal;
      varying vec3 viewDirection;
      varying vec2 shieldUV;
      varying float distanceToCamera;
      float boundary(vec2 p) {
        vec2 pitch = vec2(1.0,1.73205);
        vec2 a = mod(p,pitch)-pitch*0.5;
        vec2 b = mod(p-pitch*0.5,pitch)-pitch*0.5;
        vec2 cell = abs(dot(a,a)<dot(b,b)?a:b);
        return 0.5-max(cell.x,dot(cell,vec2(0.5,0.86603)));
      }
      void main() {
        vec3 N = normalize(surfaceNormal);
        vec3 V = normalize(viewDirection);
        float rim = pow(1.0-clamp(dot(N,V),0.0,1.0),3.35);
        vec2 pattern = shieldUV*vec2(22.0,19.05);
        float edge = boundary(pattern);
        float hex = 1.0-smoothstep(.018,.054+fwidth(edge),edge);
        float scan = .36 + .28*sin(shieldUV.y*15.0-time*4.2);
        float nearFade = mix(.4,1.0,smoothstep(8.0,11.0,distanceToCamera));
        vec3 teal = mix(vec3(.025,.31,.39),vec3(.41,.96,.82),rim);
        gl_FragColor = vec4(teal,(.038 + rim*.58 + hex*scan*(.15+rim*.27))*nearFade);
        #include <colorspace_fragment>
      }`
  });
  const bubble = new T.Mesh(new T.SphereGeometry(1,24,14),material);
  bubble.position.y = .88;
  bubble.scale.set(1.48,1.26,1.63);
  return bubble;
}
