import { newBall, stepLane, HEAD, STEP } from './lane.js';
import { partialScore, scoresheet } from './scoring.js';

export const POCKET = .060;
export const SWEET_POWER = (8.05 - 5) / (9.2 - 5);
export const reactions = ['👏', '🔥', '💎', '🙈'];
export const vibration = { grab: 12, release: 24, roll: [12,45,12], impact: 48, gutter: [75,45,18], miss: [25,55,25], pins: 36,
  spare: [35,35,65], strike: [42,45,42,45,110], turkey: [45,40,45,40,45,40,145], winner: [95,55,170], loss: [24,55,45] };
export function trailFor(shot, bumpers) {
  const ball = newBall(shot);
  const points = [{ x: ball.x, z: 0 }];
  for (let i = 0; i < 1000 && ball.z < HEAD; i++) {
    stepLane(ball, [], STEP, bumpers, 0);
    if (i % 32 === 0) points.push({ x: ball.x, z: ball.z });
  }
  return points;
}
export function summarize(frames) {
  const { cells } = scoresheet(frames);
  const marks = cells.flatMap(cell => cell.marks);
  const totals = frames.map((rolls,i) => {
    const next = frames.slice(i+1).flat();
    const sum = rolls.reduce((a,b)=>a+b,0);
    if (i === frames.length-1) return sum;
    const count = rolls[0] === 10 ? 2 : sum === 10 ? 1 : 0;
    return sum + next.slice(0,count).reduce((a,b)=>a+b,0);
  });
  return { score: partialScore(frames), strikes: marks.filter(m=>m==='X').length,
    spares: marks.filter(m=>m==='/').length, best: Math.max(0,...totals),
    last: totals[frames.findLastIndex(row=>row.length)] ?? 0, cells, totals };
}
export function orderResults(entries) {
  const keys = ['score','strikes','spares','last'];
  const ordered = entries.slice().sort((a,b)=>b.score-a.score || b.strikes-a.strikes || b.spares-a.spares || b.last-a.last);
  const [first] = ordered;
  const tied = ordered.filter(row=>keys.every(k=>row[k]===first[k]));
  const second = ordered[tied.length];
  return { ordered, reason: second && keys.find(k=>first[k]!==second[k]),
    tied };
}
