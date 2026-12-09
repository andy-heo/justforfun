import { calibrationLimits } from './calibration.js';

// 손바닥은 고정해요. 각 프레임은 엄지 벌림, 맞섬, 첫 관절과 끝 관절의 각도예요.
const gripThumb = {
  wheel: {
    press: [44.487, 22.807, -4.816, -12],
    lift: [44.694, 26.902, -1.287, -11.54],
    origin: [0.228, -0.605],
    swipe: {
      left: { point: [.222, -.516], angles: [
        [47.158, 24.632, -7.638, -10.238],
        [48.887, 24.228, -5.997, -14.404],
        [51.466, 24.886, -5.237, -20],
        [53.392, 28.149, -10.446, -20]
      ] },
      right: { point: [.232, -.645], angles: [
        [45.28, 32.294, -23, -1.27],
        [43.252, 31.101, -22.68, 9.75],
        [42.938, 31.41, -23, 7.677],
        [42.098, 31.41, -23, 6.297]
      ] },
      up: { point: [0.314, -0.61], angles: [
        [42.319, 20.766, -1.737, -12],
        [40.833, 24.45, -8.373, -12],
        [38.916, 24.342, -9.365, -8.66],
        [37.738, 27.164, -14, -11.94]
      ] },
      down: { point: [0.101, -0.588], angles: [
        [47.412, 23.499, -6.775, -4.837],
        [50.719, 20.745, -0.572, -10.98],
        [54.353, 23.813, -5.64, -10.82],
        [57.993, 23.813, -5.64, -10.66]
      ] },
    }
  },
  gun: {
    press: [72.3, 11.32, -0.62, 2.6],
    lift: [73.472, 16.657, 1.106, -0.097],
    origin: [0.111, -0.5],
    swipe: {
      left: { point: [-0.007, -0.496], angles: [
        [75.627, 20.064, -14, -7.8],
        [78.62, 20.824, -14, -11.44],
        [83.695, 20.937, -14, -12],
        [86.939, 20.752, -14, -12]
      ] },
      right: { point: [0.214, -0.478], angles: [
        [69.44, 11.32, -0.3, -4.92],
        [66.5, 11.32, -0.3, -7.3],
        [64.121, 13.081, -2.914, -12],
        [61.797, 18.101, -12.413, -10.86]
      ] },
      up: { point: [0.11, -0.379], angles: [
        [71.482, 14.96, -5.106, -10.16],
        [70.642, 14.96, -5.106, -10.5],
        [69.875, 14.625, -4.668, -10.585],
        [72.191, 20.614, -14, -12]
      ] },
      down: { point: [0.061, -0.568], angles: [
        [73.924, 12.852, -1.9, -7.338],
        [75.977, 17.822, -10.776, -5.812],
        [78.177, 17.822, -10.776, -5.572],
        [80.617, 17.822, -10.776, -5.572]
      ] },
    }
  },
};
const opposite = { left: 'right', right: 'left', up: 'down', down: 'up' };
const lerp = (a, b, t) => a + (b - a) * t;
for (const { press, swipe } of Object.values(gripThumb)) {
  for (const [direction, end] of Object.entries(swipe)) {
    end.path = [...swipe[opposite[direction]].angles].reverse().concat([press], end.angles);
  }
}

export function thumbFrame(pose, { contact, direction, dx, dy }) {
  const { press, lift, origin, swipe } = gripThumb[pose];
  let angles = press;
  let point = origin;
  if (direction) {
    const from = swipe[opposite[direction]], to = swipe[direction];
    const travel = Math.min(1, Math.hypot(dx, dy) / (calibrationLimits.swipeDistance + 12));
    const frames = to.path;
    const index = travel * (frames.length - 1);
    const base = Math.floor(index);
    const next = frames[Math.min(base + 1, frames.length - 1)];
    angles = frames[base].map((angle, i) => lerp(angle, next[i], index - base));
    point = from.point.map((value, i) => lerp(value, to.point[i], travel));
  }
  return {
    angles: lift.map((angle, i) => lerp(angle, angles[i], contact)),
    point
  };
}
