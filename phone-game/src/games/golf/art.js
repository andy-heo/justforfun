import * as T from 'three'

const urls = import.meta.glob('./assets/art/*.webp',{eager:true,query:'?url',import:'default'})
export const artUrl = name => urls['./assets/art/'+name+'.webp']

export function loadArt() {
  const loader = new T.TextureLoader()
  const textures = new Map()
  function get(name,{repeat=false}={}) {
    if (textures.has(name)) return textures.get(name)
    const texture = loader.load(artUrl(name))
    texture.colorSpace = T.SRGBColorSpace
    if (repeat) texture.wrapS=texture.wrapT=T.MirroredRepeatWrapping
    texture.anisotropy=4
    textures.set(name,texture)
    return texture
  }
  return {
    get,
    owns(texture){ return Array.from(textures.values()).includes(texture) },
    dispose(){ for (const texture of textures.values()) texture.dispose() }
  }
}

export const panoramaShader = `
uniform sampler2D panorama;
vec3 skyColor(vec3 direction) {
  vec2 uv=vec2(fract(atan(direction.z,direction.x)*.15915494-.10),
    clamp(asin(clamp(direction.y,-1.0,1.0))*.59+.56,.015,.985));
  vec3 sky=textureLod(panorama,uv,1.0).rgb;
  float edge=min(uv.x,1.0-uv.x);
  if(edge<.08){
    vec3 opposite=textureLod(panorama,vec2(1.0-uv.x,uv.y),1.0).rgb;
    sky=mix(sky,opposite,.5*(1.0-smoothstep(0.0,.08,edge)));
  }
  return sky;
}`
