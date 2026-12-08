// 폰을 가로로 잡고 핸들처럼 돌릴 때의 각도를 기기 방향값(beta, gamma)에서 구한다.
// 중력 방향만 쓰므로 좌우 회전값(alpha)의 틀어짐과 상관없고, 가운데 맞춤도 필요 없다.

const RAD = Math.PI / 180;

// 폰 좌표(x 오른쪽, y 위쪽, z 화면 바깥)로 본 "하늘 방향".
export function upVector(beta, gamma) {
  const cosBeta = Math.cos(beta * RAD);
  return [-cosBeta * Math.sin(gamma * RAD), Math.sin(beta * RAD), cosBeta * Math.cos(gamma * RAD)];
}

// 폰을 어느 쪽으로 눕혀 잡았는지. 'ccw': 폰 위쪽이 왼손, 'cw': 폰 위쪽이 오른손, null: 판단 불가(세로 또는 평평).
export function holdSide(beta, gamma) {
  const [x] = upVector(beta, gamma);
  if (x > .4) return 'ccw';
  if (x < -.4) return 'cw';
  return null;
}

// 핸들 각도(라디안). 시계 방향(오른쪽으로 돌림)이 양수. 어느 쪽으로 잡았든 같은 값이 나온다.
export function wheelAngle(beta, gamma) {
  const [x, y] = upVector(beta, gamma);
  return x >= 0 ? Math.atan2(y, x) : Math.atan2(-y, -x);
}

// -1(왼쪽 끝) ~ 1(오른쪽 끝). 폰이 평평하게 누우면 각도를 믿을 수 없어서 0으로 줄인다.
export function steerFromTilt(beta, gamma, full = 40 * RAD, dead = 2 * RAD) {
  const [x, y] = upVector(beta, gamma);
  const upright = Math.min(1, Math.max(0, (Math.hypot(x, y) - .2) / .2));
  const angle = wheelAngle(beta, gamma);
  const size = Math.min(1, Math.max(0, (Math.abs(angle) - dead) / (full - dead)));
  return Math.sign(angle) * size * upright || 0;
}
