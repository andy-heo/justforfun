import { MeshPhysicalNodeMaterial, MeshSSSNodeMaterial } from 'three/webgpu';
import {
  attribute, color, exp, float, Fn, length, mix, mx_noise_float,
  positionLocal, positionView, positionViewDirection, normalView, smoothstep, vec3, vertexColor
} from 'three/tsl';

// Surface-gradient bump mapping in view space, usable with procedural heights.
const relief = Fn(([height]) => {
  const dx = positionView.dFdx();
  const dy = positionView.dFdy();
  const r1 = dy.cross(normalView);
  const r2 = normalView.cross(dx);
  const determinant = dx.dot(r1);
  const gradient = r1.mul(height.dFdx()).add(r2.mul(height.dFdy()));
  return normalView.mul(determinant.abs()).sub(gradient.mul(determinant.sign())).normalize();
});

export function custardMaterial() {
  const surface = new MeshSSSNodeMaterial({ ior: 1.43, clearcoat: 1 });
  const p = attribute('restPosition', 'vec3').toVarying();
  const broad = mx_noise_float(p.mul(4.3));
  const grain = mx_noise_float(p.mul(112));
  const pores = smoothstep(.28, .49, mx_noise_float(p.mul(49)));
  const angle = p.z.atan(p.x.sub(.02));
  const runA = angle.mul(3).sub(.75).cos().mul(.5).add(.5).pow(18).mul(.23);
  const runB = angle.mul(5).add(1.6).sin().mul(.5).add(.5).pow(19).mul(.105);
  const runC = angle.mul(2).sub(2.1).cos().mul(.5).add(.5).pow(36).mul(.36);
  const edge = float(1.345).sub(runA).sub(runB).sub(runC).add(broad.mul(.043));
  const aboveEdge = p.y.sub(edge);
  const glaze = smoothstep(-.004, .021, aboveEdge);
  const stain = smoothstep(-.075, .007, aboveEdge).mul(.34);
  const custard = mix(color('#e9b36a'), color('#f3d295'), broad.mul(.56).add(.64))
    .mul(float(1).sub(pores.mul(.25)).add(grain.mul(.039)));
  // Light reflected by the custard passes through the syrup twice. The thin
  // edge retains warm gold, while thicker syrup absorbs more green and blue.
  const pooledTop = smoothstep(1.45, 1.52, p.y).mul(float(1).sub(smoothstep(.69, .97, length(p.xz))));
  const film = smoothstep(.006, .16, aboveEdge)
    .mul(broad.mul(.39).add(.98)).add(.17).add(pooledTop.mul(.48));
  const amber = color('#ffb84b').mul(exp(vec3(-1.02, -2.12, -3.8).mul(film)));
  const paleAmber = color('#d78b37');
  surface.colorNode = mix(mix(custard, paleAmber, stain), amber, glaze);
  surface.roughnessNode = mix(float(.46).add(grain.mul(.077)), float(.19).add(broad.mul(.045)), glaze);
  surface.specularIntensityNode = mix(.74, mix(.90, .31, pooledTop), glaze);
  surface.clearcoatNode = mix(.055, mix(.73, .18, pooledTop), glaze);
  surface.clearcoatRoughnessNode = mix(.39, .12, glaze);
  const custardRelief = broad.mul(.003).add(grain.mul(.00021)).sub(pores.mul(.0011));
  const raisedEdge = smoothstep(.008, .057, aboveEdge).mul(.007);
  const amberRelief = broad.mul(.003).add(raisedEdge);
  surface.normalNode = relief(mix(custardRelief, amberRelief, glaze));

  // A thickness proxy for the fast direct-light SSS model, with wavelength-dependent absorption.
  const face = normalView.dot(positionViewDirection).abs();
  const path = face.mul(.61).add(float(1.48).sub(p.y).abs().mul(.26)).add(.12);
  const absorption = exp(vec3(-.7, -1.38, -3.5).mul(path));
  surface.thicknessColorNode = absorption.mul(mix(vec3(.15, .083, .028), vec3(.047, .012, .002), glaze));
  surface.thicknessAmbientNode = float(.43);
  surface.thicknessAttenuationNode = float(.63);
  surface.thicknessDistortionNode = float(.22);
  surface.thicknessPowerNode = float(3.2);
  surface.thicknessScaleNode = float(2.4);
  return surface;
}

export function ceramicMaterial() {
  const material = new MeshPhysicalNodeMaterial({ ior: 1.48, roughness: .39, clearcoat: .30 });
  const p = positionLocal;
  const r = length(p.xz);
  const mottling = mx_noise_float(p.mul(9));
  const flecks = smoothstep(.31, .56, mx_noise_float(p.mul(153)));
  const rim = smoothstep(2.32, 2.43, r.add(mottling.mul(.015)));
  const baseShadow = smoothstep(1.17, 1.94, r.add(p.x.mul(-.08))).mul(.19).add(.81);
  const porcelain = mix(color('#e6cfad'), color('#faf0d9'), mottling.mul(.55).add(.52));
  material.colorNode = mix(porcelain, color('#aa7d52'), rim.mul(.66))
    .mul(baseShadow).mul(float(1).sub(flecks.mul(.39)));
  material.roughnessNode = float(.36).add(mottling.mul(.11)).add(flecks.mul(.2));
  return material;
}

export function syrupMaterial() {
  const material = new MeshPhysicalNodeMaterial({
    ior: 1.45, clearcoat: .58, clearcoatRoughness: .13, specularIntensity: .83
  });
  const density = vertexColor().r;
  const ripple = mx_noise_float(positionLocal.mul(13));
  const opticalDepth = density.mul(.96).add(ripple.mul(.047));
  material.colorNode = color('#ffcf72').mul(exp(vec3(-1.42, -2.86, -4.7).mul(opticalDepth)));
  material.roughnessNode = mix(.18, .14, density).add(ripple.mul(.042));
  return material;
}

export function backdropMaterial() {
  const material = new MeshPhysicalNodeMaterial({ roughness: .81, ior: 1.43 });
  const p = positionLocal;
  const surface = mx_noise_float(p.mul(3.5)).mul(.10).add(mx_noise_float(p.mul(108)).mul(.064));
  const underPlate = length(p.xz).sub(2.13);
  const contact = smoothstep(-.13, .76, underPlate).mul(.36).add(.64);
  const falloff = float(1.08).sub(length(p.xz.add(vec3(1.7, 0, -.85).xz)).mul(.078)).clamp(.49, 1);
  material.colorNode = color('#cb926c').mul(surface.add(1)).mul(contact).mul(falloff);
  return material;
}
