import './style.css';
import * as T from 'three';
import { round } from '../logroll/round.js';
import { Impulse } from '../logroll/impulse.js';
import { rules, boatState, center, halfWidth, crews, drift, paddleSide, courses, hazardsFor, raceScore, stroke, compareBoats, boostGates } from './logic.js';
import game from './game.js';
import { dressBanks } from './banks.js';
import { makeHull } from './hull.js';
import { chips, nameOf, projectChips, raceStrip } from '../redlight/broadcast.js';
import { signal } from '../redlight/feedback.js';

function headlineName({ p }) {
  const name = nameOf(p);
  const letters = [...name];
  return letters.length <= 14 ? name : letters.slice(0, 13).join('') + '…';
}

export function createGame(ctx) {
  const roundContext = Object.create(ctx);
  return round(roundContext, game, { water: true, duration: rules.duration, setup({ world, entries, view, tone, cue, hud }) {
    const course = courses[ctx.options.river] ?? courses.river;
    const riverX = s => center(s, course);
    const hazards = hazardsFor(course, ctx.demo ? 0 : Math.floor(Math.random() * 10000));
    const ghostKey = 'quest-canoe-ghost:' + (ctx.options.river ?? 'river');
    let ghost, record;
    try { if (!ctx.demo) record = JSON.parse(localStorage.getItem(ghostKey)); } catch {}
    let trailAt = 0;
    let impactAt = -100;
    let drawImpact = false;
    const screen = document.createElement('div');
    screen.className = 'canoe-speed-lines';
    screen.hidden = true;
    hud.append(screen);
    const cameraAim = new T.Vector3(), fitPoint = new T.Vector3();
    const selected = entries.every(e => e.p.role === 'teal' || e.p.role === 'gold')
      ? ['teal', 'gold'].map(role => entries.filter(e => e.p.role === role)).filter(team => team.length)
      : crews(entries);

    const boats = selected.map((crew, i) => {
      const x = selected.length === 1 ? 0 : i === 0 ? -2.7 : 2.7;
      const boat = { crew, x, color: i ? '#ffb347' : '#32cfb5', state: boatState(x), trail: [], finishLane: x, hull: world?.group(world.scene) };
      if (world) {
        boat.shadow = world.effects.shadow(x, -.486, 54, 2.1, 5.1);
        makeHull(world, boat);
        boat.wake = world.group(boat.hull, 0, -.29, 1.3);
        for (const side of [-1, 1]) {
          const trail = world.mesh(new T.PlaneGeometry(.19, 3.5), '#d6ffed', boat.wake, side * .57, 0, 1.2,
            { transparent:true, opacity:.2, depthWrite:false, side:T.DoubleSide });
          trail.rotation.set(-Math.PI / 2, 0, side * .39);
          trail.castShadow = false;
        }
        const outline = new T.Shape();
        outline.moveTo(0, -2.05);
        outline.bezierCurveTo(.67, -1.48, .68, 1.31, 0, 2.05);
        outline.bezierCurveTo(-.68, 1.31, -.67, -1.48, 0, -2.05);
        const deck = world.mesh(new T.ShapeGeometry(outline), '#75543b', boat.hull, 0, -.29, 0);
        world.art.surface(deck.material, 'wood');
        deck.rotation.x = -Math.PI / 2;
        deck.scale.set(.85, .89, 1);
        for (const z of [-.85, .85]) world.box(.86, .105, .3, '#dcb57a', boat.hull, 0, -.02, z);
      }
      for (const [index, e] of crew.entries()) {
        e.boat = boat;
        e.seat = index;
        e.zero = e.p.calibration?.find(s => s.kind === 'hold')?.orientation;
        e.motion = new Impulse();
        e.lastStroke = -Infinity;
        e.packet = null;
        e.side = index ? 1 : -1;
        if (world) {
          boat.hull.add(e.actor.root);
          e.actor.root.position.set(0, -.33, crew.length === 1 ? 0 : (index ? -.77 : .77));
          e.actor.root.rotation.y = Math.PI;
          e.paddle = world.group(e.actor.root);
          world.cylinder(.037, .037, 1.8, '#dcba85', e.paddle, 0, 0, 0);
          world.ball(.13, '#dc8f31', e.paddle, 0, -.88, 0).scale.set(1.1, 2.45, .28);
        }
      }
      return boat;
    });

    const plaques = chips(hud, boats.map(boat => ({
      p: { color: boat.color, name: boat.crew.map(e => nameOf(e.p)).join(' + ') },
      actor: boat.hull ? { root: boat.hull } : null,
      height: 2.1
    })));
    if (world) {
      const { scene, box, mesh, cylinder } = world;
      dressBanks(world, course);
      if (course === courses.canyon) for (const [s, x] of boostGates) {
        const gate = world.mesh(new T.TorusGeometry(1.48, .085, 8, 32, Math.PI), '#79ffd6', scene,
          riverX(s) + x, -.36, 54-s, { emissive: '#2d9676' });
        gate.castShadow = false;
      }
      if (record?.points?.length) {
        ghost = mesh(new T.RingGeometry(.48, .61, 24), '#d9ffe2', scene, 0, -.43, 0,
          { side: T.DoubleSide, transparent: true, opacity: .7, depthWrite: false });
        ghost.rotation.x = -Math.PI/2;
        ghost.scale.y = 2.3;
        ghost.castShadow = false;
      }
      const span = halfWidth(rules.length, course) * 2 - 1;
      const crest = world.mesh(new T.PlaneGeometry(span, .28), '#ea7249', scene, riverX(rules.length), .55, 54 - rules.length, { side: T.DoubleSide });
      for (const b of boats) b.finishRibbon = crest;
      for (let s = -6; s <= 120; s += 5) {
        for (const side of [-1, 1]) {
          world.art.tree(riverX(s) + side * 9.05, -.16, 54-s, 1.9, 1.02, 6);
          if (s % 3 === 0) {
            const x = riverX(s) + side * 11;
            const height = 4.3 + .6 * Math.sin(s * 1.37);
            world.art.tree(x, .44, 54 - s, height * .62, height, s % 2 ? 3 : 2);
            world.art.tree(x + side * (3.2 + .7 * Math.cos(s)), .64, 56.5 - s, height * .88, height * 1.18, s % 2 ? 5 : 3);
            world.art.tree(x + side * 2, .57, 51.4 - s, height * .41, height * .47, 6);
          }
        }
      }
      for (const [s, x] of hazards) {
        const rock = mesh(new T.DodecahedronGeometry(1, 0), '#78817b', scene, riverX(s) + x, -.3, 54 - s);
        rock.scale.set(.75, .68, .86);
        world.art.surface(rock.material, 'rock');
        world.effects.shadow(riverX(s) + x, -.488, 54 - s, 2.8, 2.7);
      }
      const finishX = riverX(rules.length);
      for (const sign of [-1, 1]) cylinder(.13, .18, 4.2, '#e9d6a7', scene, finishX + sign * span / 2, 1.5, 54 - rules.length);
      for (let i = 0; i < 16; i++) {
        const flag = box(span / 16, .38, .13, i % 2 ? '#f1e6c6' : '#334952', scene, finishX + (i - 7.5) * span / 16, 3.45, 54 - rules.length);
        world.art.surface(flag.material, 'fabric', 1, false);
      }
    }

    const track = raceStrip(hud, boats.map(b => ({ color: b.color, name: b.crew.map(e => nameOf(e.p)).join(' + ') })));
    const roster = hud.querySelector('.party-roster');
    roster.replaceChildren();
    for (const boat of boats) {
      const row = document.createElement('div');
      row.className = 'pixel-panel';
      row.style.borderBottomColor = boat.color;
      const progress = document.createElement('b');
      row.append(boat.crew.map(e => nameOf(e.p)).join(' + '), progress);
      roster.append(row);
      boat.progress = progress;
    }
    let puffAt = 0;
    const playback = [];
    let captureAt = 0;
    function paddle(e, side, t) {
      if (t < 0 || t - e.lastStroke < rules.repeat || e.boat.state.score !== null) return;
      e.side = side;
      e.lastStroke = t;
      if (world) {
        const b = e.boat.state;
        world.effects.burst(riverX(b.s) + b.x + side * .82, -.39, 54 - b.s + (e.seat ? -.48 : .65), 'water', 25);
      }
      if (stroke(e.boat.state, side, e.p.id, t, e.boat.crew.length === 2)) {
        for (const mate of e.boat.crew) signal(mate.p, 'sync');
        cue('sync');
      } else { tone(245 + side * 42, .08); signal(e.p, 'input'); }
    }

    const placeOf = boat => 1 + boats.filter(other => compareBoats(other.state, boat.state) < 0).length;
    roundContext.finish = (rows, options) => {
      const leaders = boats.filter(boat => placeOf(boat) === 1);
      if (boats.length < 2 || leaders.length !== 1) return ctx.finish(rows, options);
      const names = leaders[0].crew.map(headlineName).join(' · ');
      ctx.finish(rows, { ...options, winnerHeadline: `${names} 팀이 이겼어요!` });
    };
    return {
      reset() {
        for (const b of boats) b.state = boatState(b.x);
        for (const e of entries) e.lastStroke = -Infinity;
        playback.length = 0;
        captureAt = 0;
      },
      event(e, event, t) {
        if (event.type === 'paddle' && (event.side === -1 || event.side === 1)) paddle(e, event.side, t);
      },
      tick(t, dt, count, wallDt) {
        for (const e of entries) {
          const packet = e.p.input?.alive ? e.p.input.state : null;
          if (!ctx.demo && !e.fallback && packet !== e.packet) {
            if (e.motion.sample(packet?.a, t, rules.stroke)) {
              const side = paddleSide(packet?.o, e.zero);
              if (side) paddle(e, side, count ? -1 : t);
            }
            e.packet = packet;
          }
          const period = e.boat === boats[0] ? 1.05 : 1.23;
          const beat = Math.floor((t - e.seat * .19) / period);
          if (ctx.demo && !count && e.beat !== beat) {
            const side = (e.seat ? 1 : -1) * (beat % 2 ? 1 : -1);
            paddle(e, side, t);
            e.beat = beat;
          }
          if (e.actor) {
            const elapsed = t - e.lastStroke;
            const power = elapsed >= 0 && elapsed < .55 ? Math.sin(elapsed / .55 * Math.PI) : 0;
            e.actor.pose('paddle', t, .45 + .55 * power, e.side, elapsed);
            e.paddle.position.set(e.side * (.52 + power * .21), .53, power * .63);
            e.paddle.rotation.set(-.48 + power * 1.3, 0, e.side * (.12 + power * .43));
          }
          e.label.textContent = e.boat.state.score === null ? Math.round(e.boat.state.s / rules.length * 100) + '%' : '도착!';
        }
        for (const boat of boats) {
          const b = boat.state;
          const beforeScore = b.score;
          let impact = false;
          if (!count) {
            let step = Math.min(.22, wallDt ?? dt);
            while (step > 0) {
              const slice = Math.min(step, 1/45);
              impact = drift(b, t, slice, course, hazards) || impact;
              step -= slice;
            }
          }
          if (!count && beforeScore === null && t >= trailAt) boat.trail.push([b.s, b.x]);
          if (beforeScore === null && b.score !== null) {
            if (!ctx.demo && (!record || b.score < record.time)) {
              record = { time: b.score, points: boat.trail };
              try { localStorage.setItem(ghostKey, JSON.stringify(record)); } catch {}
            }
            cue('win');
            boat.crew.forEach(e => signal(e.p, 'win'));
            world?.effects.burst(riverX(b.s) + b.x, 1.22, 54 - b.s, 'cheer', 42);
            if (boat.finishRibbon) boat.finishRibbon.visible = false;
          }
          if (impact) {
            impactAt = t;
            drawImpact = true;
            for (const e of boat.crew) signal(e.p, 'hit');
            cue('hit');
            const b = boat.state;
            world?.effects.burst(riverX(b.s) + b.x, -.42, 54 - b.s, 'water', 43);
          }
          boat.progress.textContent = b.score === null ? Math.ceil(rules.length-b.s) + ' m 남음' : b.score.toFixed(1) + '초';
          if (b.boostAt === t) {
            cue('sync');
            for (const e of boat.crew) signal(e.p, 'sync');
          }
          if (boat.hull) {
            const b = boat.state;
            if (b.score !== null) b.x += (boat.finishLane - b.x) * Math.min(1, dt * 7);
            boat.hull.position.set(riverX(b.s) + b.x, -.19 + .035 * Math.sin(t * 5),
              54 - b.s - (b.score === null ? 0 : Math.min(3.3, Math.max(0, t-b.score) * 4)));
            boat.shadow.position.set(boat.hull.position.x, -.485, boat.hull.position.z);
            boat.shadow.rotation.z = -b.yaw;
            boat.wake.scale.set(1 + b.velocity * .28, 1, 1 + b.velocity * .52);
            for (const trail of boat.wake.children) trail.material.opacity = Math.min(.56, b.velocity * .19);
            const kick = Math.max(0, .27-(t-b.hitAt));
            boat.hull.rotation.set(.03 * Math.sin(t*4) - b.velocity*.017, -b.yaw, .06*Math.sin(t*4+b.x) + kick*1.2);
            if (t >= puffAt && b.velocity > .45 && b.score === null) {
              world.effects.burst(boat.hull.position.x - .52, -.47, boat.hull.position.z + 1.3, 'water', 3);
              world.effects.burst(boat.hull.position.x + .52, -.47, boat.hull.position.z + 1.3, 'water', 3);
            }
          }
        }
        if (!count && world && !ctx.demo && t >= captureAt) {
          playback.push(boats.map(boat => ({
            pos: boat.hull.position.clone(), rot: boat.hull.rotation.clone()
          })));
          if (playback.length > 61) playback.shift();
          captureAt = t + .049;
        }
        const lead = boats.reduce((a, b) => a.state.s > b.state.s ? a : b);
        const tail = Math.min(...boats.map(b => b.state.s));
        const s = (tail + lead.state.s) * .5;
        const spread = lead.state.s - tail;
        if (!count && t >= trailAt) trailAt = t + .2;
        if (ghost && record?.points.length) {
          const i = Math.min(record.points.length-1, Math.floor(t / .2));
          const current = record.points[i];
          ghost.position.set(riverX(current[0]) + current[1], -.438, 54-current[0]);
          ghost.visible = !count && t < record.time;
        }
        if (t >= puffAt) puffAt = t + .095;
        track(boats.map(b => b.state.s / rules.length));
        if (world) {
          const xs = boats.map(boat => boat.hull.position.x);
          const x = (Math.min(...xs) + Math.max(...xs)) / 2;
          const lift = Math.min(25, spread * .47) + (ctx.presentation === 'hero' ? .65 : 0);
          const shake = Math.max(0, ...boats.map(boat => .25 - (t-boat.state.hitAt)));
          world.camera.position.set(x + Math.sin(t * 36)*shake, 4.1 + lift, 54 - s + 10.6 + spread*.38);
          world.camera.fov = 43 + Math.min(8, lead.state.velocity * 2.2);
          world.camera.updateProjectionMatrix();
          for (const boat of boats) boat.hull.updateWorldMatrix(true, false);
          cameraAim.set(x, .25, 54 - s);
          world.camera.lookAt(cameraAim);
          // Fit the visible hull footprint, including a trailing boat close to the camera.
          for (let pass = 0; pass < 5; pass++) {
            world.camera.updateMatrixWorld();
            let frame = 0;
            for (const boat of boats) for (const side of [-1, 1]) for (const end of [-1, 1]) {
              fitPoint.set(side * 1.13, -.24, end * 2.5).applyMatrix4(boat.hull.matrixWorld).project(world.camera);
              frame = Math.max(frame, Math.abs(fitPoint.x) / .78, Math.abs(fitPoint.y) / .77);
            }
            if (frame <= 1) break;
            world.camera.position.lerp(cameraAim, -Math.min(.5, (frame - .97) * .65));
          }
          plaques.forEach((plate, i) => plate.value.textContent = boats[i] === lead ? '▲' : '');
          projectChips(plaques, world.camera, spread < 24);
        }
        const combo = boats.find(b => t - Math.max(b.state.comboAt, b.state.boostAt) < 1.25);
        screen.hidden = !combo || ctx.presentation === 'hero' || ctx.presentation === 'clean';
        view(lead.state.score !== null ? '도착!' : combo ? '박자가 맞아요!' : '카누를 저어요', '반대쪽으로 번갈아 저어요');
        return boats.every(b => b.state.score !== null);
      },
      holdFrame(t) {
        if (drawImpact) { drawImpact = false; return false; }
        return !ctx.presentation && t - impactAt < .07;
      },
      podiumDuration: () => playback.length > 10 && boats.every(b => b.state.score !== null) ? 5.4 : 2.45,
      podiumHint: (stars, age) => playback.length > 10 && boats.every(b => b.state.score !== null) && age < 2.85 ?
        '마지막 3초를 다시 봐요' : '카누 순위를 확인해요',
      podium(stars, age, dt) {
        if (!world) return;
        screen.hidden = true;
        const ranks = [...boats].sort((a,b) => compareBoats(a.state,b.state));
        const first = ranks[0];
        const focus = first.hull.position.clone();
        const finish = ranks.every(boat => boat.state.score !== null);
        if (finish && playback.length > 10 && age < 2.85) {
          if (boats[0].finishRibbon) boats[0].finishRibbon.visible = age < 2.63;
          const frame = playback[Math.min(playback.length-1, Math.floor(age / 2.85 * playback.length))];
          for (const [i, boat] of boats.entries()) {
            boat.hull.position.copy(frame[i].pos);
            boat.hull.rotation.copy(frame[i].rot);
            for (const e of boat.crew) e.actor.pose('paddle', age, .8, e.side, (age + e.seat * .17) % .51);
          }
          const around = boats.reduce((point,b) => point.add(b.hull.position), new T.Vector3()).divideScalar(boats.length);
          world.camera.position.lerp(new T.Vector3(around.x + 5.1, 3.4, around.z + 7.4), Math.min(1, dt * 9));
          world.camera.lookAt(around.x, .27, around.z);
          projectChips(plaques, world.camera);
          return;
        }
        if (finish) {
          if (boats[0].finishRibbon) boats[0].finishRibbon.visible = false;
          focus.x = riverX(rules.length);
          focus.z = 54 - rules.length - 3.75;
          ranks.forEach((boat, i) => {
            boat.hull.position.lerp(new T.Vector3(focus.x + (ranks.length === 1 ? 0 : (i ? 2.85 : -2.85)), -.15, focus.z), 1 - Math.exp(-dt * 6));
            boat.hull.rotation.y *= Math.exp(-dt * 5);
          });
        }
        ranks.forEach(boat => { plaques[boats.indexOf(boat)].value.textContent = placeOf(boat) + '위'; });
        const target = new T.Vector3(focus.x + 1.25, 4.5, focus.z - 8.6);
        world.camera.position.lerp(target, 1 - Math.exp(-dt * 3));
        world.camera.lookAt(focus.x, .68, focus.z);
        projectChips(plaques, world.camera);
        for (const e of first.crew) {
          e.paddle.rotation.set(.22, 0, e.side * .5);
          e.paddle.position.y = .44;
          if (!stars.includes(e)) continue;
          e.actor.root.position.y = .01 + .09 * Math.abs(Math.sin(age * 10));
        }
      },
      result(e) {
        const b = e.boat.state;
        const detail = e.boat.crew.map(m => nameOf(m.p)).join(' + ') + ' · ' + (b.score === null ? b.s.toFixed(1) + ' m' : b.score.toFixed(2) + '초') + ' · 맞춰 젓기 ' + b.combos + '회';
        const place = placeOf(e.boat);
        return { score: raceScore(b), detail, place, recap: detail };
      },
      status(e, t) { return { remaining: Math.ceil(rules.length - e.boat.state.s), next: e.lastStroke < 0 ? (e.seat ? 1 : -1) : -e.side, sync: Math.min(1, 2*e.boat.state.combos / Math.max(1,e.boat.state.strokes)), teammate: e.boat.crew.find(m => m !== e)?.p && nameOf(e.boat.crew.find(m => m !== e).p), progress: e.boat.state.s / rules.length, pair: e.boat.crew.length === 2, arrived: e.boat.state.score !== null, combo: t - e.boat.state.comboAt < .75, side: paddleSide(e.p.input?.state?.o, e.zero) }; }
    };
  } });
}
