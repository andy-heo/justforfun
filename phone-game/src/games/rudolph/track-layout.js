import { clamp } from './course.js';

const SIZES = [[1.66], [1.03,1.21], [.80,.91,1.04], [.63,.69,.75,.83]];
const LEVELS = [[577], [497,682], [431,602,773], [351,511,671,831]];
const mix = (from, to, amount) => from + (to-from)*amount;
const ease = (t) => t*t*(3-2*t);

export function trackLayout(count, ended, clock, { hero = false, reduced = false } = {}) {
  const active = ended.filter((at) => at === null);
  const final = active.length === 0 && count > 1 ? Math.max(...ended) : null;
  const finalLane = final === null ? -1 : ended.indexOf(final);
  const finishedAlone = finalLane >= 0 && ended.every((at,i) => i === finalLane || at <= final-.98);
  const lastRunner = count > 1 && active.length === 1 ? ended.indexOf(null) : finishedAlone ? finalLane : -1;
  const focusFrom = lastRunner < 0 ? Infinity : Math.max(...ended.filter((_,i) => i !== lastRunner)) + .98;
  const focus = ease(clamp((clock-focusFrom)/(reduced ? .01 : .84)));

  return LEVELS[count-1].map((level, i) => {
    const x = count === 4 ? 520-i*66 : count === 1 ? (hero ? 600 : 470) : 478-i*48;
    const slope = count === 4 ? .048 : .045+i*.017;
    const size = hero && count === 1 ? 2.02 : SIZES[count-1][i];
    const y = hero && count === 1 ? 593 : level;
    const sinceOut = ended[i] === null ? -1 : clock-ended[i];
    const faded = 1-.5*ease(clamp((sinceOut-.98)/.46));
    const lane = { x, y, slope, size, faded, focused: false };
    if (!focus) return lane;
    if (i === lastRunner) return {
      ...lane, x:mix(x,510,focus), y:mix(y,565,focus), size:mix(size,1.08,focus), focused: true
    };
    const above = i < lastRunner;
    const ledgeY = above ? 325+i*60 : 821-(count-1-i)*55;
    return { ...lane, x:mix(x,248,focus), y:mix(y,ledgeY,focus), size:mix(size,.58,focus) };
  });
}

export const laneHeightAt = ({ x, y, slope }, at = x) => y-(at-x)*slope;

export function crowdedObstacle(lanes, owner, active, x, y, height) {
  return lanes.some((lane,i) => i !== owner && active[i] &&
    Math.abs(x-lane.x) < 115 && y > lane.y-150*lane.size && y-height < lane.y+8);
}
