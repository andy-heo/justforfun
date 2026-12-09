import * as T from 'three';
import { round } from '../logroll/round.js';
import { judgeJump, nextBeat, ropeProgress, rules, scoreBeat } from './logic.js';
import game from './game.js';

const reasons = { early: '너무 일찍 뛰었어요', late: '조금 늦었어요', miss: '뛰지 않았어요' };
const rhythms = { normal: '발밑에 줄이 오면 뛰어요', double: '두 번 빨리 돌아요!', pause: '줄이 잠깐 쉬어요', fake: '줄을 끝까지 봐요!' };

export function createGame(ctx) {
  return round(ctx, game, { water: false, duration: rules.duration, setup(roundView) {
    const { world, entries, tone, view, now } = roundView;
    const state = { streak: 0, best: 0 };
    let index = 0;
    let beat = nextBeat(.65, index);
    let prior = .65;
    let assessed = false;
    let played = false;
    let finishedAt = Infinity;
    let tripped = [];
    let tripAt = -100;
    const reset = () => {
      state.streak = state.best = index = 0;
      prior = .65;
      beat = nextBeat(prior, index);
      assessed = played = false;
      tripAt = -100;
      tripped = [];
      finishedAt = Infinity;
      for (const e of entries) {
        e.trips = 0;
        e.jumps = [];
        e.jump = -Infinity;
        e.trip = -Infinity;
        e.reason = null;
        e.botBeat = -1;
      }
    };
    reset();

    const rope = [];
    const turners = [];
    const start = new T.Vector3();
    const end = new T.Vector3();
    const axis = new T.Vector3(0, 1, 0);
    const direction = new T.Vector3();
    if (world) {
      const { scene, box, cylinder, person, mesh } = world;
      box(16, .27, 11, '#547f85', scene, 0, -.39, 0);
      for (const z of [-4.8, 4.8]) box(15, .02, .075, '#d8d4b6', scene, 0, -.24, z);
      for (const x of [-7.5, 7.5]) box(.075, .02, 9.6, '#d8d4b6', scene, x, -.24, 0);
      const ring = mesh(new T.TorusGeometry(2.7, .038, 5, 64), '#e0d5af', scene, 0, -.24, 0);
      ring.rotation.x = -Math.PI / 2;
      for (let i = 0; i < 3; i++) {
        box(15, .28, .68, '#ac704f', scene, 0, .05 + i * .25, -6.8 - i * .72);
      }
      for (const x of [-7.6, 7.6]) {
        cylinder(.06, .08, 4.8, '#566e72', scene, x, 2, -5);
        box(.52, .25, .42, '#f7d897', scene, x, 4.5, -5);
      }
      for (const side of [-1, 1]) {
        const actor = person(side === -1 ? '#b179cb' : '#ef9960');
        actor.root.position.set(side * 5.4, -.24, 0);
        actor.root.rotation.y = -side * Math.PI / 3;
        turners.push(actor);
      }
      for (let i = 0; i < 36; i++) {
        rope.push(mesh(new T.CylinderGeometry(.057, .057, 1, 6), '#e8b149', scene, 0, 0, 0,
          { emissive: '#e9b246', emissiveIntensity: .28 }));
      }
      world.camera.position.set(4.4, 6.8, 14);
      world.camera.lookAt(0, 1.9, 0);
    }

    function jump(e, relative) {
      if (relative < 0 || relative - e.jump < rules.repeat || relative >= finishedAt) return;
      e.jump = relative;
      e.jumps.push(relative);
      if (e.jumps.length > 16) e.jumps.shift();
    }

    function drawRope(t) {
      if (!world) return;
      const phase = ropeProgress(t, beat);
      const theta = phase * Math.PI * 2;
      const curve = (u, v) => {
        const bend = Math.sin(u * Math.PI);
        v.set(-4.9 + 9.8 * u, .97 - 1.18 * Math.cos(theta) * bend, -1.8 * Math.sin(theta) * bend);
      };
      curve(0, start);
      rope.forEach((segment, i) => {
        curve((i + 1) / rope.length, end);
        direction.subVectors(end, start);
        segment.position.copy(start).lerp(end, .5);
        segment.scale.y = direction.length() + .015;
        segment.quaternion.setFromUnitVectors(axis, direction.normalize());
        start.copy(end);
      });
      turners.forEach((actor, i) => {
        actor.pose('freeze', t);
        actor.arms[i ? 0 : 1][0].rotation.x = 1.05 * Math.sin(theta) - .55;
        actor.arms[i ? 0 : 1][0].rotation.z = i ? -.42 : .42;
      });
    }

    return {
      reset,
      event(e, event, t) {
        if (event.type === 'sync' && Number.isFinite(event.id)) {
          e.p.send({ type: 'sync', id: event.id, host: now() });
        } else if (event.type === 'jump' && Number.isFinite(event.at)) {
          const received = now();
          if (event.at > received + .09 || received - event.at > rules.latency) return;
          jump(e, t + event.at - received);
        }
      },
      tick(t, dt, count) {
        if (!count && prior <= t && !played && t >= beat.at) { played = true; tone(530, .085); }
        if (!count && ctx.demo && !assessed && t >= beat.at - rules.lead) {
          for (const e of entries) {
            if (e.botBeat === index) continue;
            e.botBeat = index;
            jump(e, beat.at - rules.lead + (index % 6 === 3 && e.i === 2 ? -.22 : Math.sin(index + e.i) * .045));
          }
        }
        if (!count && !assessed && t >= beat.at + rules.decision) {
          const verdicts = entries.map(e => judgeJump(e.jumps, beat.at));
          assessed = true;
          if (scoreBeat(state, verdicts)) {
            tone(740, .13);
          } else {
            tripped = [];
            for (const [i, e] of entries.entries()) {
              if (verdicts[i] === 'clean') continue;
              e.trips++;
              e.trip = t;
              e.reason = verdicts[i];
              e.p.buzz?.(125);
              tripped.push(e.p.name + ' · ' + reasons[e.reason]);
            }
            tripAt = t;
            tone(142, .28);
            if (!ctx.demo && ctx.options.trip === 'end') finishedAt = t + 2.4;
          }
          for (const e of entries) e.jumps = e.jumps.filter(at => at > beat.at + rules.late - rules.lead);
        }
        if (assessed && finishedAt === Infinity) {
          prior = beat.at;
          beat = nextBeat(prior, ++index);
          played = assessed = false;
        }
        drawRope(t);
        for (const e of entries) {
          const delta = t - e.jump;
          const y = delta >= 0 && delta < rules.airTime ? .96 * Math.sin(Math.PI * delta / rules.airTime) : 0;
          const stumbling = t - e.trip < .53;
          if (e.actor) {
            e.actor.root.position.set((e.i - (entries.length - 1) / 2) * 1.43, -.24 + y, .03);
            e.actor.pose(stumbling ? 'fall' : y > 0 ? 'jump' : 'freeze', t, stumbling ? .5 * Math.sin((t - e.trip) / .53 * Math.PI) : 1);
          }
          e.label.textContent = '걸림 ' + e.trips + '회';
        }
        const display = t - tripAt < 1.8;
        view(state.streak + '회 연속 · 최고 ' + state.best + '회', display ? tripped.join(' / ') : rhythms[beat.kind]);
        return t >= finishedAt;
      },
      result(e) { return { score: state.best, detail: '함께 ' + state.best + '회 · 걸림 ' + e.trips + '회' }; },
      status(e, t) {
        return { streak: state.streak, progress: ropeProgress(t, beat),
          beat: { ...beat, at: roundView.begin + beat.at }, cue: rhythms[beat.kind],
          reason: t - e.trip < 1.4 ? reasons[e.reason] : null, closed: finishedAt < Infinity };
      }
    };
  } });
}
