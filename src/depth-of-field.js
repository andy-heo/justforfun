import { mix, smoothstep } from 'three/tsl';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';

export function depthOfField(scenePass, focalDistance) {
  const image = scenePass.getTextureNode();
  const distance = scenePass.getViewZNode().negate();
  // Blur the color at half resolution, then blend using full-resolution depth.
  const blurred = gaussianBlur(image, undefined, 3, { resolutionScale: .5 });
  const amount = smoothstep(.16, 2.35, distance.sub(focalDistance).abs());
  return mix(image, blurred, amount);
}
