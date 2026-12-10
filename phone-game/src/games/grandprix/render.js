import {
  AgXToneMapping, HalfFloatType, Mesh, OrthographicCamera, PCFShadowMap, PlaneGeometry, Scene,
  ShaderMaterial, SRGBColorSpace, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget
} from 'three';
import { sunDirection } from './materials.js';

const tiers = [
  { id: 'cinema', scale: 1, shadow: 1024, bloom: true },
  { id: 'balanced', scale: 1, shadow: 768, bloom: false },
  { id: 'native', scale: 1, shadow: 0, bloom: false },
  { id: 'fast', scale: .78, shadow: 0, bloom: false },
  { id: 'minimum', scale: .57, shadow: 0, bloom: false }
];

const vertexShader = `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const fragmentShader = `
  uniform sampler2D colorTex;
  uniform vec2 texel;
  uniform int views;
  uniform bool bloom;
  uniform vec4 motion;
  uniform float clock;
  varying vec2 vUv;
  vec3 extract(vec2 uv, vec2 lower, vec2 upper) {
    vec3 color = texture2D(colorTex, clamp(uv, lower, upper)).rgb;
    return max(color - vec3(1.06), vec3(0.0));
  }
  void main() {
    vec2 lower = vec2(0.0), upper = vec2(1.0);
    int tile = 0;
    bool right = vUv.x >= .5, bottom = vUv.y < .5;
    if (views == 2 || views == 4 || (views == 3 && vUv.y < .5)) {
      lower.x = vUv.x < 0.5 ? 0.0 : 0.5 + texel.x;
      upper.x = vUv.x < 0.5 ? 0.5 - texel.x : 1.0;
    }
    if (views >= 3) {
      lower.y = vUv.y < 0.5 ? 0.0 : 0.5 + texel.y;
      upper.y = vUv.y < 0.5 ? 0.5 - texel.y : 1.0;
    }
    if (views == 2) tile = right ? 1 : 0;
    if (views == 3 && bottom) tile = right ? 2 : 1;
    if (views == 4) tile = (bottom ? 2 : 0) + (right ? 1 : 0);
    vec2 centre = mix(lower,upper,vec2(.5,.53));
    vec2 pos = (vUv - lower) / (upper - lower);
    float motionAmount = motion[tile];
    float road = (1.0 - smoothstep(.08,.50,pos.y)) * smoothstep(.23,.49,abs(pos.x-.5)) * motionAmount;
    vec2 uv = vUv;
    float heat = sin(pos.y*144.0 + clock*14.0) * sin(pos.x*41.0+clock*8.7);
    uv.x += .00125 * heat * motionAmount * exp(-28.0*dot(pos-vec2(.5,.32),pos-vec2(.5,.32)));
    vec3 color = texture2D(colorTex, clamp(uv,lower,upper)).rgb;
    if (road > .01) {
      vec2 travel = (vUv - centre) * (.04 * road);
      color = mix(color,
        .56 * texture2D(colorTex, clamp(uv - travel,lower,upper)).rgb +
        .44 * texture2D(colorTex, clamp(uv - travel*1.9,lower,upper)).rgb, road*.66);
    }
    if (bloom) {
      vec2 spread = texel * 5.0;
      vec3 glow = extract(vUv + vec2(spread.x, 0.0), lower, upper) +
        extract(vUv - vec2(spread.x, 0.0), lower, upper) +
        extract(vUv + vec2(0.0, spread.y), lower, upper) +
        extract(vUv - vec2(0.0, spread.y), lower, upper);
      color += glow * .115;
    } else {
      vec3 a = texture2D(colorTex, clamp(vUv - texel * .66, lower, upper)).rgb;
      vec3 b = texture2D(colorTex, clamp(vUv + texel * .66, lower, upper)).rgb;
      float contrast = abs(dot(a - b, vec3(.2126,.7152,.0722)));
      color = mix(color, (a+b) * .5, smoothstep(.045, .25, contrast) * .36);
    }
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createRaceRenderer(count, sun) {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const hdr = renderer.extensions.has('EXT_color_buffer_float');
  let level = count > 1 ? 1 : hdr ? 0 : 1;
  let width = 0;
  let height = 0;
  let renderW = 0;
  let renderH = 0;
  let target;
  let sum = 0;
  let cpu = 0;
  let frames = 0;
  let quiet = 0;
  let lastShadow = -Infinity;
  const centre = new Vector3();
  const quadScene = new Scene();
  const quadCamera = new OrthographicCamera();
  const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    vertexShader, fragmentShader, depthTest: false, depthWrite: false,
    uniforms: { colorTex: { value: null }, texel: { value: new Vector2() }, views: { value: count },
      bloom: { value: false }, motion: { value: new Vector4() }, clock: { value: 0 } }
  }));
  quad.frustumCulled = false;
  quadScene.add(quad);

  function resize(w = width, h = height) {
    width = w;
    height = h;
    if (width < 1 || height < 1) return;
    const tier = tiers[level];
    renderW = Math.round(width * tier.scale);
    renderH = Math.round(height * tier.scale);
    renderer.setSize(renderW, renderH, false);
    renderer.domElement.dataset.quality = tier.id;
    renderer.shadowMap.enabled = tier.shadow > 0;
    sun.castShadow = tier.shadow > 0;
    if (sun.shadow.map && sun.shadow.mapSize.x !== tier.shadow) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
    if (tier.shadow) sun.shadow.mapSize.setScalar(tier.shadow);
    lastShadow = -Infinity;
    const bloom = tier.bloom && hdr;
    if (target && quad.material.uniforms.bloom.value !== bloom) {
      target.dispose();
      target = null;
    }
    target ??= new WebGLRenderTarget(renderW, renderH, bloom ? { type: HalfFloatType, samples: 2 } : {});
    target.setSize(renderW, renderH);
    quad.material.uniforms.colorTex.value = target.texture;
    quad.material.uniforms.texel.value.set(1 / renderW, 1 / renderH);
    quad.material.uniforms.bloom.value = bloom;
  }

  function observe(elapsed, cpuMs) {
    if (document.hidden || elapsed <= 0 || elapsed > 220) return;
    sum += elapsed;
    cpu += cpuMs;
    frames++;
    if (sum < 1700) return;
    const frame = sum / frames;
    const work = cpu / frames;
    renderer.domElement.dataset.frameMs = frame.toFixed(2);
    renderer.domElement.dataset.cpuMs = work.toFixed(2);
    if ((frame > 17.5 || work > 13.5) && level < tiers.length - 1) {
      level++;
      quiet = 0;
      resize();
    } else if (level > (count > 1 || !hdr ? 1 : 0) && work < 8 &&
      frame < 15.6 * (tiers[level].scale / tiers[level - 1].scale) ** 2) {
      if (++quiet >= 7) {
        level--;
        quiet = 0;
        resize();
      }
    } else quiet = 0;
    sum = cpu = frames = 0;
  }

  function begin(humans, qualifying, wide = false) {
    quad.material.uniforms.views.value = wide ? 1 : count;
    quad.material.uniforms.motion.value.set(0,0,0,0);
    if (renderer.shadowMap.enabled) {
      const { car, look } = humans[0];
      const isolated = qualifying && humans.length > 1;
      sun.castShadow = !isolated;
      const now = performance.now();
      if (!isolated && (count === 1 || now - lastShadow >= 28)) {
        lastShadow = now;
        renderer.shadowMap.needsUpdate = true;
        centre.set(car.x + Math.sin(car.heading) * 11, look.model.position.y, car.z + Math.cos(car.heading) * 11);
        sun.target.position.copy(centre);
        sun.position.copy(centre).addScaledVector(sunDirection, 51);
      }
    }
    renderer.setRenderTarget(target ?? null);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, renderW, renderH);
    renderer.clear();
    renderer.setScissorTest(true);
  }

  function tile(scene, camera, { x, y, w, h }, motion = 0, view = 0, clock = 0) {
    quad.material.uniforms.motion.value.setComponent(view, motion);
    quad.material.uniforms.clock.value = clock;
    const left = Math.round(x * renderW);
    const bottom = Math.round((1 - y - h) * renderH);
    const tileW = Math.round((x + w) * renderW) - left;
    const tileH = Math.round((1 - y) * renderH) - bottom;
    renderer.setViewport(left, bottom, tileW, tileH);
    renderer.setScissor(left, bottom, tileW, tileH);
    renderer.render(scene, camera);
  }

  function end() {
    if (!target) return;
    renderer.setRenderTarget(null);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, renderW, renderH);
    renderer.render(quadScene, quadCamera);
  }

  return {
    renderer, resize, observe, begin, tile, end,
    get simplerScenery() { return level >= 2; },
    dispose() {
      target?.dispose();
      quad.geometry.dispose();
      quad.material.dispose();
      if (sun.shadow.map) sun.shadow.dispose();
      renderer.dispose();
    }
  };
}
