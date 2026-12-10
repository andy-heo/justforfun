import './pad.css';
import * as T from 'three';
import { round } from '../logroll/round.js';
import { gradeFor, judgeJump, nextBeat, ropeProgress, rules, scoreBeat, teamResult } from './logic.js';
import game from './game.js';
import { chips, projectChips, nameOf } from '../redlight/broadcast.js';
import { signal } from '../redlight/feedback.js';

const reasons = { early: '너무 일찍 뛰었어요', late: '조금 늦었어요', miss: '뛰지 않았어요' };
const rhythms = { normal: '발밑에 줄이 오면 뛰어요', double: '두 번 빨리 돌아요!', pause: '줄이 잠깐 쉬어요', fake: '줄을 끝까지 봐요!' };

export function createGame(ctx) {
  return round(ctx, game, { water: false, duration: rules.duration, setup(roundView) {
    const { world, entries, tone, view, now, hud, cue } = roundView;
    const state = { streak: 0, best: 0 };
    let index = 0;
    let beat = nextBeat(.65, index);
    let prior = .65;
    let assessed = false;
    let played = false;
    let finishedAt = Infinity;
    const tags = chips(hud, entries.map(e => ({ ...e, height: 2.83 })));
    let hearts = 3;
    let milestone = -99;
    const milestoneCard = document.createElement('div');
    milestoneCard.className = 'rope-milestone';
    milestoneCard.hidden = true;
    hud.append(milestoneCard);
    const burst = document.createElement('div');
    burst.className = 'rope-milestone-burst';
    burst.hidden = true;
    for (let i=0;i<24;i++) {
      const flag = document.createElement('i');
      flag.style.setProperty('--i',i);
      flag.style.setProperty('--x', (i * 43) % 100 + '%');
      burst.append(flag);
    }
    hud.append(burst);
    let warning = -1;
    const crowd = [];
    let tripAt = -100;
    let court, nightSky, sunset;
    const scorecard = document.createElement('aside');
    scorecard.className = 'rope-team-card pixel-panel';
    scorecard.hidden = true;
    hud.append(scorecard);
    const mode = ctx.options.trip ?? 'hearts';
    const reset = () => {
      state.streak = state.best = index = 0;
      prior = .65;
      beat = nextBeat(prior, index);
      assessed = played = false;
      tripAt = -100;
      hearts = 3;
      milestone = -99;
      warning = -1;
      finishedAt = Infinity;
      for (const e of entries) {
        e.trips = 0;
        e.clean = 0;
        e.early = 0;
        e.late = 0;
        e.verdict = '';
        e.checkedAt = -100;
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
      nightSky = world.art.texture('night');
      if (nightSky) {
        nightSky.repeat.set(.9, .57);
        nightSky.offset.set(.05, .11);
      }
      court = box(16, .27, 11, '#9bc0b8', scene, 0, -.39, 0);
      world.art.surface(court.material, 'surface', 4);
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
      for (const e of entries) {
        e.actor.root.scale.setScalar(1.17);
        e.shadow = world.effects.shadow(0, -.246, 0, 1.16, .95);
        e.ring = new T.Mesh(new T.RingGeometry(.6,.73,24), new T.MeshBasicMaterial({ color:e.p.color, transparent:true, opacity:.42, depthWrite:false, side:T.DoubleSide }));
        e.ring.rotation.x = -Math.PI/2;
        scene.add(e.ring);
      }
      for (let i = 0; i < 4; i++) {
        const spectator = person(['#c9905c', '#7a80af', '#728c55', '#ba716a'][i]);
        spectator.root.position.set(-5.25 + i * 3.5, .55 + (i % 2) * .25, -7.65 - (i % 2) * .7);
        spectator.root.scale.setScalar(.76);
        crowd.push(spectator);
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
      rope = new T.InstancedMesh(new T.CylinderGeometry(.099, .099, 1, 7),
        new T.MeshStandardMaterial({ color: '#fff0d1', emissive: '#ad4b42', emissiveIntensity: .27 }), 36);
      world.art.surface(rope.material, 'fabric');
      for (let i=0;i<rope.count;i++) rope.setColorAt(i,new T.Color(i % 4 < 2 ? '#d43e50' : '#fff5d5'));
      rope.instanceMatrix.setUsage(T.DynamicDrawUsage);
      rope.frustumCulled = false;
      rope.castShadow = true;
      scene.add(rope);
      world.camera.position.set(2.2, 4.4, 12.9);
      world.camera.lookAt(0, 1.9, 0);
    }

    function jump(e, relative) {
      if (relative < 0 || relative - e.jump < rules.repeat || relative >= finishedAt) return;
      e.jump = relative;
      if (!ctx.demo) { cue('input'); signal(e.p, 'input'); }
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
        if (!count && beat.at-t < .42 && warning !== index) { warning = index; cue('turn'); }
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
          for (const [i,e] of entries.entries()) {
            const verdict = verdicts[i];
            e.verdict = verdict;
            e.checkedAt = t;
            if (verdict === 'clean') { e.clean++; signal(e.p, 'sync'); }
            if (verdict === 'early') e.early++;
            if (verdict === 'late') e.late++;
          }
          if (scoreBeat(state, verdicts)) {
            cue('sync');
            if (state.streak % 5 === 0) {
              milestone = t;
              if ([10,25,50].includes(state.streak)) {
                milestoneCard.textContent = '×' + state.streak + '!';
                milestoneCard.hidden = burst.hidden = false;
                milestoneCard.dataset.at = String(state.streak);
                burst.replaceChildren(...Array.from(burst.children, flag => flag.cloneNode(true)));
              }
              cue('win');
              for (const x of [-4.4, 0, 4.4]) world?.effects.burst(x, 4.4, .5, 'cheer', 36);
            }
          } else {
            hearts--;
            for (const [i, e] of entries.entries()) {
              if (verdicts[i] === 'clean') continue;
              e.trips++;
              e.trip = t;
              e.reason = verdicts[i];
              signal(e.p, e.verdict === 'late' ? 'late' : 'hit');
            }
            tripAt = t;
            cue('hit');
            if (!ctx.demo && (mode === 'end' || mode === 'hearts' && hearts <= 0)) finishedAt = t + 2.4;
          }
          for (const e of entries) e.jumps = e.jumps.filter(at => at > beat.at + rules.late - rules.lead);
        }
        if (assessed && finishedAt === Infinity) {
          prior = beat.at;
          beat = nextBeat(prior, ++index);
          played = assessed = false;
        }
        const afterTrip = t - tripAt;
        const afterMilestone = t - milestone;
        if (afterMilestone >= 1) milestoneCard.hidden = burst.hidden = true;
        drawRope(afterTrip < .11 ? tripAt : t);
        const night = t >= 25;
        if (court) {
          if (!sunset && world.scene.background?.isTexture && world.scene.background !== nightSky) sunset = world.scene.background;
          if (night && nightSky?.image) world.scene.background = nightSky;
          else if (!night && sunset) world.scene.background = sunset;
          world.sun.color.set(night ? '#bad4ff' : '#fff0cc');
          const strength = Math.max(0, 1-afterMilestone * 1.1);
          rope.material.emissiveIntensity = .27 + strength * 2.2;
          world.scene.backgroundIntensity = night ? .62 : .93;
          court.material.color.set(night ? '#8c91ce' : '#9bc0b8');
        }
        if (world) {
          const nudge = Math.max(0,.31-(t-tripAt));
          world.camera.position.set((ctx.presentation === 'hero' ? .8 : 2.2)+Math.sin(t*48)*nudge,4.4+nudge*.13,12.9 - .4 * Math.max(0,1-afterMilestone));
          world.camera.lookAt(0,1.75,0);
          crowd.forEach((actor,i) => actor.pose(t-milestone < 1.6 ? 'cheer' : t-tripAt < .55 ? 'flail' : 'balance', t+i*.3,.23));
        }
        for (const e of entries) {
          const delta = t - e.jump;
          const flight = (delta - .048) / (rules.airTime - .048);
          const y = flight >= 0 && flight < 1 ? .96 * Math.sin(Math.PI * flight) : 0;
          const stumbling = t - e.trip < .53;
          if (e.actor) {
            e.actor.root.position.set((e.i - (entries.length - 1) / 2) * 1.65, -.24 + y, .03);
            const mode = stumbling ? 'fall' : y > 0 ? 'jump' : delta >= 0 && delta < .048 ? 'brace' : delta >= rules.airTime && delta < rules.airTime + .14 ? 'land' : 'freeze';
            e.actor.pose(mode, t, stumbling ? .55 * Math.sin((t - e.trip) / .53 * Math.PI) : mode === 'jump' ? .42 + y * .56 : .83);
            const { x, z } = e.actor.root.position;
            e.shadow.position.set(x, -.247, z);
            e.ring.position.set(x, -.239, z);
            const verdict = t - e.checkedAt < .64;
            e.ring.material.opacity = verdict ? .99 : Math.max(.26,1-(beat.at-t)*1.4);
            e.ring.material.color.set(verdict ? (e.verdict === 'clean' ? '#6affbd' : '#ff5362') : e.p.color);
            tags[e.i].value.textContent = verdict ? ({ clean:'✓', miss:'×', early:'←', late:'→' }[e.verdict]) : '';
            e.shadow.material.opacity = 1 - .65 * y;
            if ((delta >= rules.airTime && e.landed !== e.jump && Number.isFinite(e.jump)) || (stumbling && e.spilled !== e.trip)) {
              e.landed = e.jump;
              e.spilled = e.trip;
              world.effects.burst(x, -.24, z, 'dust', stumbling ? 11 : 6);
            }
          }
          e.label.textContent = '걸림 ' + e.trips + '회';
        }
        if (world) projectChips(tags, world.camera);
        hud.classList.toggle('party-last-seconds', rules.duration - t <= 10);
        const mark = { normal: '♪', double: '×2', pause: 'Ⅱ', fake: '?' }[beat.kind];
        hud.dataset.phase = t-tripAt < .45 ? 'red' : 'go';
        view(t-milestone < 1 ? '✦ ' + state.streak + '회! ✦' : state.streak + '회 · 최고 ' + state.best + '회',
          (mode === 'hearts' ? '♥'.repeat(Math.max(0,hearts)) + ' · ' : '') + mark + ' ' + (t >= 25 ? '야간 · ' : '') + rhythms[beat.kind]);
        return t >= finishedAt;
      },
      team(completed) {
        return teamResult(state.best, completed);
      },
      success: () => state.best >= 4,
      podiumTitle: () => state.best <= 3 ? '다시 도전해요!' : state.best < 10 ? '좋았어요!' : '최고의 팀이에요!',
      podiumHint: () => '우리 팀 최고 ' + state.best + '회!',
      podium(stars, age, dt) {
        milestoneCard.hidden = burst.hidden = true;
        if (scorecard.hidden) {
          const mvp = [...entries].sort((a,b) => b.clean - a.clean || a.trips - b.trips)[0];
          const tripped = [...entries].sort((a,b) => b.trips - a.trips)[0];
          scorecard.textContent = gradeFor(state.best) + ' · 최고 ' + state.best +
            '회 · 가장 정확한 친구 ' + nameOf(mvp.p) + ' · 가장 많이 걸린 친구 ' + nameOf(tripped.p) + ' ' + tripped.trips + '회';
          scorecard.hidden = false;
        }
        tags.forEach(tag => { tag.node.hidden = true; });
        if (!world) return;
        world.camera.position.lerp(new T.Vector3(2.15, 3.85, 9.2), 1 - Math.exp(-dt * 3));
        world.camera.lookAt(0, 1.5, 0);
        rope.visible = false;
        for (const e of stars) {
          e.actor.root.position.y = -.24 + .14 * Math.abs(Math.sin(age * 9));
          if (state.best < 4) e.actor.pose('sad', age);
        }
      },
      result(e) { return { score: state.best, place: 1, recap: '함께 최고 ' + state.best + '회 · ' + gradeFor(state.best) + ' · 성공 ' + e.clean + '회 · 걸림 ' + e.trips + '회', detail: '팀 ' + state.best + '회 · 성공 ' + e.clean + ' · 일찍 ' + e.early + ' · 늦게 ' + e.late + ' · 걸림 ' + e.trips }; },
      status(e, t) {
        return { verdict: t-e.checkedAt < .58 ? e.verdict : '', best: state.best, streak: state.streak, progress: ropeProgress(t, beat),
          beat: { ...beat, at: roundView.begin + beat.at }, cue: rhythms[beat.kind],
          reason: t - e.trip < 1.4 ? reasons[e.reason] : null, closed: finishedAt < Infinity };
      }
    };
  } });
}
