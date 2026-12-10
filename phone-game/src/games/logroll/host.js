import * as T from 'three';
import { round } from './round.js';
import game from './game.js';
import { rules, tilt, rollAt, stepBalance, balancer, clamp, compareMatch } from './logic.js';
import { Impulse } from './impulse.js';
import { dressLake } from './lake.js';
import { chips, nameOf, projectChips } from '../redlight/broadcast.js';
import { signal } from '../redlight/feedback.js';

export function createGame(ctx) {
  return round(ctx, game, { water: true, duration: rules.duration, setup({ world, entries, tone, view, hud, cue }) {
    const reset = () => entries.forEach(e => { e.state = balancer(); e.motion = new Impulse(); e.packet = null; e.retries = entries.length === 1 ? 2 : 0; e.dockAt = Infinity; e.best = 0; e.attemptAt = 0; e.heatWins = 0; e.stompPoints = 0; });
    reset();
    const plaques = chips(hud, entries);
    let log, crest, shore;
    const focus = new T.Vector3();
    let fallShot;
    let lastRoll = 0;
    let heat = 1;
    let heatLeaders = [];
    let heatAt = 0;
    let stompOwner;
    let splashAt = -100;
    let drawImpact = false;
    let splashRing, stompRing;
    const foam = [];
    if (world) {
      const { scene, cylinder, group, mesh, ball } = world;
      shore = dressLake(world);
      world.effects.shadow(0, -.489, 0, 12, 3.2);
      log = group(scene, 0, -.21, 0);
      for (const e of entries) e.shadow = world.effects.shadow(0, .747, 0, .78, .78);
      const wood = cylinder(.96, .96, 10.8, '#895137', log, 0, 0, 0);
      wood.material.dispose();
      wood.material = new T.MeshStandardMaterial({ color: '#f4cf9f', roughness: .89 });
      world.art.surface(wood.material, 'bark', 4);
      wood.rotation.z = Math.PI / 2;
      for (const sign of [-1, 1]) {
        const cap = cylinder(.9, .9, .035, '#c9955c', log, sign * 5.41, 0, 0);
        world.art.surface(cap.material, 'wood');
        cap.rotation.z = Math.PI / 2;
        for (let i = 1; i < 5; i++) {
          const ring = mesh(new T.TorusGeometry(.16 * i, .018, 5, 28), '#91653f', log, sign * 5.44, 0, 0);
          ring.rotation.y = Math.PI / 2;
        }
      }
      for (let i = 0; i < 18; i++) {
        const angle = i * Math.PI / 9;
        const groove = world.box(10.7, .04, .055, i % 2 ? '#583929' : '#aa7150', log, 0, .952 * Math.cos(angle), .952 * Math.sin(angle));
        groove.rotation.x = angle;
      }
      for (let i = 0; i < 28; i++) {
        const spray = ball(.09, '#e0f6ea', scene, 0, -.43, 0);
        spray.scale.set(2.8, .35, 1);
        spray.castShadow = false;
        foam.push(spray);
      }
      crest = mesh(new T.TorusGeometry(1, .034, 5, 28), '#b2fff3', scene, 0, -.43, -4, { emissive: '#3d938f' });
      crest.rotation.x = -Math.PI / 2;
      const ring = color => {
        const item = mesh(new T.RingGeometry(.84, 1, 42), color, scene, 0, -.44, 0,
          { side: T.DoubleSide, transparent: true, opacity: 0, depthWrite: false });
        item.rotation.x = -Math.PI / 2;
        item.castShadow = false;
        return item;
      };
      splashRing = ring('#edfffb');
      stompRing = ring('#ffe0a3');
      crest.scale.set(5.4, .42, 1);
      world.camera.position.set(6.1, 4.4, 11);
      world.camera.lookAt(0, 2.1, 0);
    }
    let bump = 9.6;
    let jolted = -100;
    let stompName = '';
    let lastCall = -Infinity;
    let checked = false;
    let wave = 0;
    let endAt = Infinity;
    const splashPending = new Set();
    const hop = (e, t) => {
      if (t < 0 || e.state.score !== null || t - e.state.hopAt < .68) return;
      e.state.hopAt = t;
      cue('input');
      signal(e.p, 'input');
    };
    const stats = (e, t) => ({
      wins: e.heatWins, stomps: e.stompPoints,
      best: Math.floor(100 * Math.max(e.best, e.state.score === null ? t - Math.max(e.attemptAt, heatAt) : 0)) / 100,
      balance: Math.round(100 * (1 - e.state.strain / Math.max(1, e.state.samples)))
    });
    return {
      reset() { reset(); bump = 9.6; checked = false; endAt = Infinity; },
      event(e, event, t) {
        if (t < 0) return;
        if (event.type === 'hop') hop(e, t);
        if ((event.type === 'stomp' || event.type === 'splash' && e.state.score !== null) && t - e.state.stompAt >= rules.stompCooldown) {
          e.state.stompAt = t;
          jolted = t;
          stompName = nameOf(e.p);
          stompOwner = e;
          cue('launch');
          signal(e.p, 'launch');
        }
      },
      tick(t, dt, count) {
        const until = bump - t;
        const phaseAge = Math.max(0, t - heatAt);
        const soloRamp = entries.length === 1 ? .54 + .46 * clamp((t-entries[0].attemptAt) / 5, 0, 1) : 1;
        const roll = rollAt(phaseAge) * soloRamp + .8 * Math.exp(-Math.max(0, t - jolted) * 2) * Math.sin((t - jolted) * 8) + wave;
        lastRoll = roll;
        wave *= Math.pow(.06, dt);
        if (until < .54 && lastCall !== bump) {
          lastCall = bump; cue('wave');
          for (const e of entries) if (e.state.score === null) signal(e.p, 'wave');
        }
        if (!checked && until <= 0) {
          checked = true;
          wave = .46 + .32 * Math.min(1, phaseAge / 24) + .12 * (heat-1);
          world?.effects.burst(0, -.36, 1.1, 'water', 20);
          tone(95, .4);
          for (const e of entries) {
            if (e.state.score !== null) continue;
            if (t - e.state.hopAt > .47) e.state.risk = clamp(e.state.risk + .43, 0, 1);
            else { e.state.waves++; signal(e.p, 'sync'); }
          }
          if (ctx.demo && t < 11 && entries[2]) entries[2].state.risk = 1.1;
        }
        if (until < -1.25) { bump = t + 7.1 + Math.random() * 3.6; checked = false; }
        const alive = entries.filter(e => e.state.score === null);
        if (endAt === Infinity && (alive.length === 0 && !entries.some(e => e.retries > 0) ||
          entries.length > 1 && (alive.length === 1 || phaseAge >= 24))) {
          endAt = t + 1.65;
          if (entries.length > 1) {
            const contenders = alive.length ? alive : entries;
            const measure = e => alive.length ? -e.state.risk - .1 * e.state.strain / Math.max(1, e.state.samples) : e.state.score;
            const best = Math.max(...contenders.map(measure));
            for (const e of alive) e.best = Math.max(e.best, phaseAge);
            heatLeaders = contenders.filter(e => best - measure(e) < .0001);
            for (const e of heatLeaders) e.heatWins++;
          }
        }
        if (t >= endAt && entries.length > 1 && heat < 3 && t < rules.duration - 6) {
          heat++;
          heatAt = t;
          jolted = -100;
          stompOwner = null;
          for (const e of entries) {
            e.state = balancer();
            e.dockAt = Infinity;
          }
          fallShot = null;
          bump = t + 6.5;
          checked = false;
          endAt = Infinity;
          cue('launch');
        }
        if (crest) { crest.visible = until < 2.8 && until > -.42; crest.position.z = -.8 - Math.max(0, until) * 2.5; }
        view(endAt < Infinity ? (heatLeaders.length ? heatLeaders.map(e => nameOf(e.p)).join(' · ') + ' 라운드 승리!' : '풍덩!') : until < .75 && until > -.35 ? '지금 뛰어요!' : until < 1.5 && until >= .75 ? '파도가 와요!' : t - jolted < 1.45 ? stompName + ' 쿵!' : '균형을 잡아요',
          entries.length > 1 ? heat + ' / 3 라운드 · ' + entries.map(e => nameOf(e.p) + ' ' + e.heatWins).join(' · ') : '기울여서 통나무 위에 버텨요');
        for (const e of entries) {
          const input = e.p.input;
          const packet = input?.alive ? input.state : null;
          if (!ctx.demo && !e.fallback && packet !== e.packet) {
            if (e.motion.sample(packet?.a, t, rules.hop)) hop(e, count ? -1 : t);
            e.packet = packet;
          }
          if (!count && ctx.demo && until < .28 && until > .21 && (e.i + Math.floor(bump)) % 4 !== 0) hop(e, t);
          const compensation = ctx.demo ? -roll * (.76 - e.i * .12) + Math.sin(t * 1.73 + e.i) * .18
            : e.fallback ? (input?.alive ? clamp(input.values[0] ?? 0) : 0) : tilt(packet?.o, e.p.calibration);
          if (!count && endAt === Infinity && stepBalance(e.state, compensation, roll, dt, t)) {
            signal(e.p, 'hit');
            cue('hit');
            e.best = Math.max(e.best, t - Math.max(e.attemptAt, heatAt));
            if (stompOwner && stompOwner !== e && t - jolted < .95) stompOwner.stompPoints++;
            fallShot = e;
            e.dockAt = t + 2;
            splashPending.add(e);
          }
          if (e.retries > 0 && t >= e.dockAt) {
            e.retries--;
            e.attemptAt = t;
            e.dockAt = Infinity;
            e.state.score = null;
            e.state.risk = .12;
            e.state.lean = 0;
            endAt = Infinity;
            cue('launch');
          }
          e.label.textContent = e.state.score === null ? Math.round((1 - e.state.risk) * 100) + '%' : '풍덩';
          if (e.actor) {
            const elapsed = t - e.state.hopAt;
            const leap = (elapsed - .09) / (rules.hopTime - .09);
            const jump = leap > 0 && leap < 1 ? Math.sin(Math.PI * leap) * .92 : 0;
            const fallAge = e.state.score === null ? -1 : t - e.state.score;
            const fall = clamp((fallAge - .24) * 2.35, 0, 1);
            const rollAngle = clamp(roll * .66, -.53, .53);
            const swim = clamp((fallAge - .86) / 2.5, 0, 1);
            const recovery = entries.length === 1 ? clamp((t - e.attemptAt) / .55, 0, 1) : 1;
            const standingX = (e.i - (entries.length - 1) / 2) * 2.15;
            e.actor.root.position.set(standingX + (5.5 + (e.i - 1.5) * .55 - standingX) * swim,
              swim > 0 ? -.87 + .73 * swim : -.23 + .97 * Math.cos(rollAngle) + jump - fall * 1.36 - (1-recovery) * .54,
              Math.sin(rollAngle) * .94 + fall * 2.4 - swim * 9.4);
            e.shadow.position.set(e.actor.root.position.x, .75 + wave * .2, e.state.lean * .65);
            e.shadow.material.opacity = (1 - .72 * jump) * (1 - fall);
            const mode = fall ? 'fall' : fallAge >= 0 ? 'flail' : jump ? 'jump' : elapsed < .09 ? 'brace' : elapsed < .68 ? 'land' : Math.abs(e.state.lean) > .57 ? 'flail' : 'balance';
            e.actor.pose(swim > 0 ? (swim < 1 ? 'paddle' : 'cheer') : recovery < 1 ? 'land' : mode, t,
              fall || (mode === 'balance' || mode === 'flail' ? e.state.lean : mode === 'jump' ? .5 + jump * .54 : 1), e.state.risk);
            plaques[e.i].value.textContent = e.label.textContent;
            if (fall > .62 && splashPending.delete(e)) {
              const { x, z } = e.actor.root.position;
              world.effects.burst(x, -.40, z, 'water', 64);
              splashAt = t;
              drawImpact = true;
              splashRing.position.set(x, -.445, z);
            }
            if (e.landed !== e.state.hopAt && elapsed >= rules.hopTime && Number.isFinite(e.state.hopAt)) {
              e.landed = e.state.hopAt;
              const { x, z } = e.actor.root.position;
              world.effects.burst(x, .73, z, 'dust', 5);
            }
          }
        }
        if (log) {
          log.rotation.x = clamp(roll * .66, -.53, .53);
          const fallAge = fallShot?.state.score === null ? 99 : t - (fallShot?.state.score ?? -100);
          const cut = !ctx.presentation && fallShot?.actor && fallAge < 1.18;
          const splashAge = t - splashAt;
          shore.wash.position.z = .27 * Math.sin(t * 1.6);
          shore.spectators.forEach((actor, index) => actor.pose(splashAge < 1.7 ? 'cheer' : 'balance', t + index * .5, .24));
          if (splashAge > .1 && splashAge < .55 && Math.floor(splashAge * 20) % 3 === 0) {
            world.effects.burst(splashRing.position.x, -.47, splashRing.position.z, 'water', 3);
          }
          splashRing.scale.setScalar(.46 + Math.min(2, Math.max(0, splashAge) * 2.5));
          splashRing.material.opacity = Math.max(0, .82 - splashAge);
          const pulseAge = Math.min(1, t - jolted);
          stompRing.position.set(stompOwner?.actor?.root.position.x ?? 0, -.442, stompOwner?.actor?.root.position.z ?? 0);
          stompRing.scale.setScalar(.3 + pulseAge * 6);
          stompRing.material.opacity = .8 * (1-pulseAge);
          if (pulseAge < .65) {
            crest.visible = true;
            crest.position.z = -.65;
            crest.material.color.set('#ffdf9c');
            crest.scale.x = 5.4 + pulseAge * 3;
          } else {
            crest.material.color.set('#b2fff3');
            crest.scale.x = 5.4;
          }
          const target = cut ? fallShot.actor.root.position : focus.set(0, 0, 0);

          world.camera.position.lerp(new T.Vector3(target.x + (cut ? 4.3 : (ctx.presentation === 'hero' ? 2.6 : 5.8) + Math.sin(t*.29)*1.4),
            cut ? 3.1 : 4.15 + Math.abs(roll)*.20, target.z + (cut ? 6.7 : 11.4)), Math.min(1, dt * (cut ? 6 : 3)));
          world.camera.lookAt(target.x, cut ? .48 : 1.5, target.z);
          world.camera.rotateZ(clamp(roll * -.05 + wave * Math.sin(t*23)*.044 + Math.max(0, .25-splashAge) * Math.sin(t*52) * .28, -.09, .09));
          projectChips(plaques, world.camera, true, plate => !cut || plate.actor !== fallShot.actor);
          log.position.y = -.23 + wave * .2;
          for (const [i, f] of foam.entries()) {
            f.position.set(Math.sin(i * 83.7) * 7, -.47, (i % 2 ? -1 : 1) * (1 + ((t * .8 + i * .27) % 3)));
            f.scale.x = 1.5 + Math.sin(t * 2 + i) + Math.abs(wave) * 7;
          }
        }
        return t >= endAt;
      },
      holdFrame(t) {
        if (drawImpact) { drawImpact = false; return false; }
        return !ctx.presentation && t - splashAt < .08;
      },
      podiumTitle(stars) {
        if (entries.length === 1) return entries[0].state.score !== null ? '세 번 모두 빠졌어요!' : '끝까지 버텼어요!';
        if (stars.length > 1) return stars.map(e => e.p.name).join(' · ') + ' 공동 1위!';
        return stars.length ? stars[0].p.name + ' 승리!' : '시간이 끝났어요!';
      },
      podiumHint: stars => entries.length === 1 ? '가장 오래 버틴 기록을 확인해요' : stars.length ? '세 라운드의 기록을 확인해요' : '기록을 확인해요',
      podium(stars, age, dt) {
        if (!world || !stars.length) return;
        const x = stars.reduce((sum, e) => sum + e.actor.root.position.x, 0) / stars.length;
        world.camera.position.lerp(new T.Vector3(x + 4, 3.6, 6.4), Math.min(1, dt * 3));
        world.camera.lookAt(x * Math.min(1, age * 3), 1.7, 0);
        for (const e of stars) {
          e.actor.root.position.y = .74 + .11 * Math.abs(Math.sin(age * 10));
          e.actor.root.position.z = 0;
          e.label.textContent = '1위';
        }
      },
      result(e, t) {
        const current = stats(e, t);
        const recap = '최고 ' + current.best.toFixed(2) + '초 · 균형 ' + current.balance + '%';
        if (entries.length === 1) return { score: null, detail: recap, recap };
        const place = 1 + entries.filter(other => compareMatch(stats(other, t), current) < 0).length;
        return { score: current.wins, place, detail: recap,
          recap: current.wins + '승 · ' + recap + ' · 쿵 도움 ' + current.stomps + '회' };
      },
      status(e, t) { return { lean: e.state.lean, roll: lastRoll, retries: e.retries, risk: e.state.risk, out: e.state.score !== null, bump: bump - t, stomp: Math.max(0, rules.stompCooldown + e.state.stompAt - t) }; }
    };
  } });
}
