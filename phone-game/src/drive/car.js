// 아케이드풍 자동차 물리. 화면 그리기와 무관한 순수 계산이라 검사하기 쉽다.
// 앞은 (sin h, cos h), 오른쪽은 (-cos h, sin h). 오른쪽으로 꺾으면 h가 줄어든다.

export const CAR = {
  wheelbase: 2.6,
  radius: 1.3,
  topSpeed: 46, // m/s, 약 165 km/h
  reverseSpeed: 9,
  engine: 13,
  brake: 30,
  rolling: 1.6,
  grassDrag: 1.2,
  roadGrip: 22, // 타이어가 옆으로 버티는 한계 (m/s²)
  grassGrip: 9,
  maxLock: .5, // 저속에서의 최대 조향각 (rad)
  steerRate: 8, // 핸들 입력을 따라가는 속도 (1/s)
  reverseDelay: .35 // 멈춘 뒤 브레이크를 이만큼 더 밟고 있어야 후진한다 (초)
};

export function createCar(x = 0, z = 0, heading = 0) {
  return { x, z, heading, vx: 0, vz: 0, steer: 0, speed: 0, slip: 0, stopped: 0 };
}

// input: { steer: -1~1, gas: 0~1, brake: 0~1 }
export function stepCar(car, input, onRoad, dt) {
  const turn = Math.max(-CAR.steerRate * dt, Math.min(CAR.steerRate * dt, input.steer - car.steer));
  car.steer += turn;

  const fx = Math.sin(car.heading);
  const fz = Math.cos(car.heading);
  let forward = car.vx * fx + car.vz * fz;
  let side = car.vx * -fz + car.vz * fx;

  // 앞뒤 방향
  if (input.gas > 0) {
    if (forward < -.5) forward = Math.min(0, forward + CAR.brake * dt);
    else forward += input.gas * CAR.engine * Math.max(0, 1 - (forward / CAR.topSpeed) ** 2) * dt;
  }
  if (input.brake > 0) {
    if (forward > .3) {
      forward = Math.max(0, forward - input.brake * CAR.brake * dt);
      car.stopped = 0;
    } else if (input.gas === 0) {
      car.stopped += dt;
      if (car.stopped > CAR.reverseDelay) forward = Math.max(-CAR.reverseSpeed, forward - input.brake * CAR.engine * .6 * dt);
    }
  } else {
    car.stopped = 0;
  }
  const resistance = CAR.rolling + (onRoad ? 0 : CAR.grassDrag * Math.abs(forward));
  forward -= Math.sign(forward) * Math.min(Math.abs(forward), resistance * dt);

  // 옆 방향: 타이어가 미끄러짐을 줄이지만 한계가 있어서, 너무 빨리 꺾으면 옆으로 밀린다.
  const limit = (onRoad ? CAR.roadGrip : CAR.grassGrip) * dt;
  side -= Math.max(-limit, Math.min(limit, side));

  // 조향: 속도가 오를수록 최대 조향각을 줄여서, 끝까지 꺾으면 접지 한계를 살짝 넘도록 맞춘다.
  const lock = Math.min(CAR.maxLock, Math.atan(CAR.wheelbase * CAR.roadGrip * 1.15 / (forward * forward + 1e-6)));
  const yawRate = forward * Math.tan(car.steer * lock) / CAR.wheelbase;

  car.vx = fx * forward - fz * side;
  car.vz = fz * forward + fx * side;
  car.heading -= yawRate * dt;
  car.x += car.vx * dt;
  car.z += car.vz * dt;
  car.speed = forward;
  car.slip = side;
}
