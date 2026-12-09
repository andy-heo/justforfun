import { hit } from './items.js';

const dimensions = {
  cone: { radius: 1.25 },
  wash: { radius: 3.8, period: 6.8 },
  rock: { radius: 2.8, period: 7.2 },
  spool: { radius: 2.15, period: 6.7 }
};

export function makeCourseHazards(track) {
  return (track.course.hazards ?? []).map(([at,lane,kind],order) => ({
    index: Math.round(at * track.size), lane: lane * track.width, kind, order,
    ...dimensions[kind], x: 0, z: 0, y: 0, height: 0, active: false, warning: false, visible: false
  }));
}

export function moveCourseHazards(track, hazards, elapsed) {
  for (const hazard of hazards) {
    const { index,lane,kind,period,order } = hazard;
    const phase = period ? (Math.max(0,elapsed) + order * 1.31) % period / period : 0;
    let offset = lane;
    hazard.active = true;
    hazard.warning = false;
    hazard.visible = true;
    hazard.height = 0;
    if (kind === 'spool') {
      offset += Math.sin(phase * Math.PI * 2) * (track.width + .6);
    } else if (kind === 'wash') {
      hazard.active = phase > .36 && phase < .75;
      hazard.warning = phase >= .23 && phase <= .36;
      hazard.visible = hazard.active || hazard.warning;
      offset *= 1.22 - .64 * Math.sin(phase * Math.PI);
    } else if (kind === 'rock') {
      hazard.warning = phase > .36 && phase < .56;
      hazard.active = phase >= .63 && phase < .83;
      hazard.visible = phase >= .52 && phase < .85;
      hazard.height = Math.max(0,(.65 - phase) * 95);
      if (hazard.active) offset += (phase - .63) * 7;
    }
    [hazard.x,hazard.z] = track.point(index,offset);
    hazard.y = track.y[index];
  }
}

export function applyCourseHazards(racer, hazards, elapsed, emit) {
  if (racer.car.y > 1.1) return;
  for (const hazard of hazards) {
    if (!hazard.active || Math.abs(hazard.y - racer.car.ground) > 2 ||
      Math.hypot(hazard.x - racer.car.x,hazard.z - racer.car.z) > hazard.radius) continue;
    if (hazard.kind === 'wash') racer.car.slow = .60;
    if (elapsed < racer.nextCourseHit) continue;
    racer.nextCourseHit = elapsed + .9;
    if (hazard.kind === 'rock' || hazard.kind === 'spool') hit(racer,hazard.kind,emit);
    else {
      racer.car.slow = .65;
      emit(racer,hazard.kind);
    }
  }
}
