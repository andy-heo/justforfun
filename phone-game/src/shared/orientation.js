import { Euler, MathUtils, Quaternion } from 'three';

// 브라우저의 기기 방향은 Z가 위인 좌표계에서 Z(alpha) → X(beta) → Y(gamma) 순서로 도는 값이다.
// Three.js는 Y가 위라서 마지막에 한 번 눕혀 준다. 결과: 폰을 평평하게 두고 위쪽이
// 모니터를 향하면 모델의 위쪽은 화면 안쪽(-Z), 폰 화면은 위(+Y)를 본다.
const euler = new Euler();
const upright = new Quaternion().setFromAxisAngle({ x: 1, y: 0, z: 0 }, -Math.PI / 2);

export function deviceQuaternion(out, alpha, beta, gamma, yawOffset = 0) {
  euler.set(
    MathUtils.degToRad(beta),
    MathUtils.degToRad(gamma),
    MathUtils.degToRad(alpha - yawOffset),
    'ZXY'
  );
  return out.setFromEuler(euler).premultiply(upright);
}
