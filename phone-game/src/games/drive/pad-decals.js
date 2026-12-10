import * as T from 'three';

export function createPadDecals(scene,track,tiles) {
  const clocks = [];
  for (const [kind,color] of [['boost','#6be8ff'],['jump','#ffcd77']]) {
    const points = [], uvs = [], faces = [];
    for (const {index,lateral,halfWidth} of tiles.filter(tile => tile.kind === kind)) {
      const first = points.length/3;
      for (const step of [-1,0,1]) {
        const row = (index+step+track.size)%track.size;
        for (const [side,u] of [[-1,0],[1,1]]) {
          const [x,z] = track.point(row,lateral+side*halfWidth);
          points.push(x,track.y[row]+.015,z);
          uvs.push(u,(step+1)*.5);
        }
      }
      for (const edge of [first,first+2]) faces.push(edge,edge+1,edge+2,edge+1,edge+3,edge+2);
    }
    if (!points.length) continue;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
    geo.setIndex(faces);
    const clock = { value:0 };
    const mat = new T.ShaderMaterial({
      uniforms:{ ...T.UniformsUtils.clone(T.UniformsLib.fog), clock, ink:{value:new T.Color(color)} },
      transparent:true, depthWrite:false, fog:true, toneMapped:false,
      polygonOffset:true, polygonOffsetFactor:-2,
      vertexShader:`
        varying vec2 panelUV;
        #include <fog_pars_vertex>
        void main() {
          panelUV = uv;
          vec4 mvPosition = modelViewMatrix * vec4(position,1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader:`
        uniform float clock;
        uniform vec3 ink;
        varying vec2 panelUV;
        #include <fog_pars_fragment>
        void main() {
          vec2 p = abs(panelUV-.5);
          vec2 q = p-vec2(.455,.420);
          float rim = .045-length(max(q,0.0))-min(max(q.x,q.y),0.0);
          float mask = smoothstep(0.0,.018,rim);
          float stripe = fract(panelUV.y*3.4 + p.x*.82 - clock*1.64);
          float bars = (1.0-smoothstep(.084,.132,abs(stripe-.5))) * (1.0-smoothstep(.37,.44,p.x));
          bars *= smoothstep(0.0,.085,min(panelUV.y,1.0-panelUV.y));
          float glow = (bars*.85 + (1.0-smoothstep(.013,.03,abs(rim-.04)))*.61);
          float cells = .018*sin(panelUV.x*278.0)+.026*sin(panelUV.y*190.0);
          vec3 plate = vec3(.013,.028,.047)+ink*.205;
          gl_FragColor = vec4(mix(plate,ink,min(1.0,glow+cells)),mask*(.78+.19*glow));
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `
    });
    clocks.push(clock);
    scene.add(new T.Mesh(geo,mat));
  }
  return time => { for (const clock of clocks) clock.value=time; };
}
