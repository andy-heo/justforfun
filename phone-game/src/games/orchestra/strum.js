// 기타: 손가락으로 줄을 위/아래로 쓸어내리는 동작을 알아봐요.
// 손가락이 문턱(threshold)만큼 움직이면 한 번 친 것으로 세고, 그 자리를 새 출발점으로 삼아요.
// 그래서 한 번 누른 채로 위아래를 오가며 계속 칠 수 있어요.
export class StrumDetector {
  constructor({ threshold = 28 } = {}) {
    this.threshold = threshold;
    this.anchor = null;
  }

  down(y) { this.anchor = y; }
  up() { this.anchor = null; }

  // 반환: 'D'(아래로) | 'U'(위로) | null
  move(y) {
    if (this.anchor === null) return null;
    const delta = y - this.anchor;
    if (Math.abs(delta) < this.threshold) return null;
    this.anchor = y;
    return delta > 0 ? 'D' : 'U';
  }
}
