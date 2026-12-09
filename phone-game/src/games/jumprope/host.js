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

    let rope;
    const segment = new T.Object3D();
    const wrists = [new T.Vector3(), new T.Vector3()];
    const turners = [];
    const start = new T.Vector3();
    const end = new T.Vector3();
    const axis = new T.Vector3(0, 1, 0);
    const direction = new T.Vector3();
    if (world) {
      const { scene, box, cylinder, person, mesh } = world;
      world.art.surface(box(16, .27, 11, '#9bc0b8', scene, 0, -.39, 0).material, 'surface', 4);
      world.art.sign(scene, -5.5, .34, -6.42, 0, 1.18);
      world.art.sign(scene, 5.5, .34, -6.42, 0, 1.18);
      for (const x of [-9.45, 9.45]) {
        box(.45, .98, 17.8, '#c49476', scene, x, -.04, -1);
        box(.59, .14, 17.9, '#e0bc99', scene, x, .51, -1);
      }
      box(19.15, 1.05, .55, '#bd916d', scene, 0, -.01, -9.75);
      box(19.25, .15, .71, '#e0bc99', scene, 0, .58, -9.75);
      for (const x of [-7.3, 7.3]) {
        world.art.tree(x, .15, -8.75, 1.8, 1.28, 6);
      }
      for (const e of entries) e.shadow = world.effects.shadow(0, -.246, 0, .92, .82);
      for (let i = 0; i < 4; i++) {
        const spectator = person(['#c9905c', '#7a80af', '#728c55', '#ba716a'][i]);
        spectator.root.position.set(-5.25 + i * 3.5, .55 + (i % 2) * .25, -7.65 - (i % 2) * .7);
        spectator.root.scale.setScalar(.76);
        spectator.pose(i % 2 ? 'cheer' : 'freeze', 2 + i);
        world.effects.shadow(spectator.root.position.x, spectator.root.position.y - .12, spectator.root.position.z, .95, .84);
      }
      for (let i = 0; i < 23; i++) {
        const x = (i - 11) * .65;
        const flag = mesh(new T.ConeGeometry(.23, .37, 3), ['#d78263','#e3c578','#6d9b83','#8494bb'][i % 4], scene, x, 3.27 + x*x*.018, -6.17);
        flag.rotation.z = Math.PI;
        world.art.surface(flag.material, 'fabric', 1, false);
        flag.castShadow = false;
      }
      for (const x of [-7.8, 7.8]) {
        box(2.1, .48, 1.2, '#89624d', scene, x, -.24, 3.65);
        world.art.tree(x, -.015, 3.56, 2.05, .73, 6);
        world.effects.shadow(x, -.481, 3.65, 3.4, 2.3);
      }
      for (const z of [-4.8, 4.8]) world.art.surface(box(15, .02, .075, '#f5ead0', scene, 0, -.24, z).material, 'chalk');
      for (const x of [-7.5, 7.5]) world.art.surface(box(.075, .02, 9.6, '#f5ead0', scene, x, -.24, 0).material, 'chalk');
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
        world.effects.shadow(side * 5.4, -.245, 0, .85, .85);
      }
      rope = new T.InstancedMesh(new T.CylinderGeometry(.051, .051, 1, 6),
        new T.MeshStandardMaterial({ color: '#e8b149', emissive: '#e9b246', emissiveIntensity: .28 }), 36);
      world.art.surface(rope.material, 'fabric');
      rope.instanceMatrix.setUsage(T.DynamicDrawUsage);
      rope.frustumCulled = false;
      rope.castShadow = true;
      scene.add(rope);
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
      turners.forEach((actor, i) => {
        actor.pose('freeze', t);
        const [shoulder, elbow] = actor.arms[i ? 0 : 1];
        shoulder.rotation.x = .82 * Math.sin(theta) - .73;
        shoulder.rotation.z = i ? .48 : -.48;
        elbow.rotation.x = -.34;
        elbow.localToWorld(wrists[i].set(0, -.245, .018));
      });
      const midY = (wrists[0].y + wrists[1].y) * .5;
      const curve = (u, v) => {
        const bend = Math.sin(u * Math.PI);
        v.lerpVectors(wrists[0], wrists[1], u);
        v.y += (1.1 - 1.31 * Math.cos(theta) - midY) * bend;
        v.z -= 1.8 * Math.sin(theta) * bend;
      };
      curve(0, start);
      for (let i = 0; i < rope.count; i++) {
        curve((i + 1) / rope.count, end);
        direction.subVectors(end, start);
        segment.position.copy(start).lerp(end, .5);
        segment.scale.y = direction.length() + .012;
        segment.quaternion.setFromUnitVectors(axis, direction.normalize());
        segment.updateMatrix();
        rope.setMatrixAt(i, segment.matrix);
        start.copy(end);
      }
      rope.instanceMatrix.needsUpdate = true;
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
          const flight = (delta - .048) / (rules.airTime - .048);
          const y = flight >= 0 && flight < 1 ? .96 * Math.sin(Math.PI * flight) : 0;
          const stumbling = t - e.trip < .53;
          if (e.actor) {
            e.actor.root.position.set((e.i - (entries.length - 1) / 2) * 1.43, -.24 + y, .03);
            const mode = stumbling ? 'fall' : y > 0 ? 'jump' : delta >= 0 && delta < .048 ? 'brace' : delta >= rules.airTime && delta < rules.airTime + .14 ? 'land' : 'freeze';
            e.actor.pose(mode, t, stumbling ? .55 * Math.sin((t - e.trip) / .53 * Math.PI) : mode === 'jump' ? .42 + y * .56 : .83);
            const { x, z } = e.actor.root.position;
            e.shadow.position.set(x, -.247, z);
            e.shadow.material.opacity = 1 - .65 * y;
            if ((delta >= rules.airTime && e.landed !== e.jump && Number.isFinite(e.jump)) || (stumbling && e.spilled !== e.trip)) {
              e.landed = e.jump;
              e.spilled = e.trip;
              world.effects.burst(x, -.24, z, 'dust', stumbling ? 11 : 6);
            }
          }
          e.label.textContent = '걸림 ' + e.trips + '회';
        }
        const display = t - tripAt < 1.8;
        view(state.streak + '회 연속 · 최고 ' + state.best + '회', display ? tripped.join(' / ') : rhythms[beat.kind]);
        return t >= finishedAt;
      },
      podiumTitle: () => '함께 최고 ' + state.best + '회!',
      podiumHint: () => state.best ? '박자를 맞췄어요!' : '다음번에 함께 뛰어요',
      podium(stars, age, dt) {
        if (!world) return;
        world.camera.position.lerp(new T.Vector3(2.15, 3.85, 9.2), 1 - Math.exp(-dt * 3));
        world.camera.lookAt(0, 1.5, 0);
        rope.visible = false;
        for (const e of stars) {
          e.actor.root.position.y = -.24 + .14 * Math.abs(Math.sin(age * 9));
          if (!state.best) e.actor.pose('sad', age);
        }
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
