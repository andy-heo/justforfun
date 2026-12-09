import * as T from 'three';
import { round } from '../logroll/round.js';
import { Impulse } from '../logroll/impulse.js';
import { rules, boatState, center, crews, drift, paddleSide, rocks, stroke } from './logic.js';
import game from './game.js';
import { dressBanks } from './banks.js';

export function createGame(ctx) {
  return round(ctx, game, { water: true, duration: rules.duration, setup({ world, entries, tone, view }) {
    const boats = crews(entries).map((crew, i) => {
      const x = i === 0 ? -2.7 : 2.7;
      const boat = { crew, x, state: boatState(x), hull: world?.group(world.scene) };
      if (world) {
        boat.shadow = world.effects.shadow(x, -.486, 54, 2.1, 5.1);
        const outline = new T.Shape();
        outline.moveTo(0, -2.05);
        outline.bezierCurveTo(.67, -1.48, .68, 1.31, 0, 2.05);
        outline.bezierCurveTo(-.68, 1.31, -.67, -1.48, 0, -2.05);
        const shell = world.mesh(new T.ExtrudeGeometry(outline, { depth: .28, bevelEnabled: true, bevelThickness: .12, bevelSize: .075, bevelSegments: 2, steps: 1, curveSegments: 10 }),
          i ? '#fab344' : '#33a493', boat.hull, 0, -.22, 0, { physical: true });
        world.art.surface(shell.material, 'metal');
        shell.rotation.x = Math.PI / 2;
        const deck = world.mesh(new T.ShapeGeometry(outline), '#523c32', boat.hull, 0, -.17, 0);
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
          e.actor.root.position.set(0, .01, crew.length === 1 ? 0 : (index ? -.77 : .77));
          e.actor.root.rotation.y = Math.PI;
          e.paddle = world.group(e.actor.root);
          world.cylinder(.037, .037, 1.8, '#dcba85', e.paddle, 0, 0, 0);
          world.box(.21, .43, .072, '#d49b62', e.paddle, 0, -.86, 0);
        }
      }
      return boat;
    });

    if (world) {
      const { scene, box, mesh, cylinder } = world;
      dressBanks(world);
      for (let s = -6; s <= 120; s += 5) {
        for (const side of [-1, 1]) {
          const bank = mesh(new T.DodecahedronGeometry(1, 0), s % 2 ? '#777d63' : '#8a9277', scene, center(s) + side * 9.2, -.16, 54 - s);
          bank.scale.set(1.36, .68, 1.15);
          if (s % 3 === 0) {
            const x = center(s) + side * 11;
            const height = 4.3 + .6 * Math.sin(s * 1.37);
            world.art.tree(x, .44, 54 - s, height * .62, height, s % 2 ? 3 : 2);
            world.art.tree(x + side * (3.2 + .7 * Math.cos(s)), .64, 56.5 - s, height * .88, height * 1.18, s % 2 ? 5 : 3);
            world.art.tree(x + side * 2, .57, 51.4 - s, height * .41, height * .47, 6);
          }
        }
      }
      for (const [s, x] of rocks) {
        const rock = mesh(new T.DodecahedronGeometry(1, 0), '#78817b', scene, center(s) + x, -.3, 54 - s);
        rock.scale.set(1, .82, 1.14);
        world.effects.shadow(center(s) + x, -.488, 54 - s, 2.8, 2.7);
      }
      const finishX = center(rules.length);
      for (const sign of [-1, 1]) cylinder(.13, .18, 4.2, '#e9d6a7', scene, finishX + sign * 6.7, 1.5, 54 - rules.length);
      for (let i = 0; i < 18; i++) {
        const flag = box(.75, .46, .13, i % 2 ? '#f1e6c6' : '#334952', scene, finishX - 6.375 + i * .75, 3.45, 54 - rules.length);
        world.art.surface(flag.material, 'fabric', 1, false);
      }
    }

    function paddle(e, side, t) {
      if (t < 0 || t - e.lastStroke < rules.repeat || e.boat.state.score !== null) return;
      e.side = side;
      e.lastStroke = t;
      if (world) {
        const b = e.boat.state;
        world.effects.burst(center(b.s) + b.x + side * .82, -.39, 54 - b.s + (e.seat ? -.48 : .65), 'water', 9);
      }
      if (stroke(e.boat.state, side, e.p.id, t, e.boat.crew.length === 2)) {
        for (const mate of e.boat.crew) mate.p.buzz?.(35);
        tone(620);
      } else tone(235 + side * 40, .075);
    }

    return {
      reset() {
        for (const b of boats) b.state = boatState(b.x);
        for (const e of entries) e.lastStroke = -Infinity;
      },
      event(e, event, t) {
        if (event.type === 'paddle' && (event.side === -1 || event.side === 1)) paddle(e, event.side, t);
      },
      tick(t, dt, count) {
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
            const power = elapsed < .55 ? Math.sin(elapsed / .55 * Math.PI) : 0;
            e.actor.pose('paddle', t, .25 + power);
            e.paddle.position.set(e.side * (.52 + power * .21), .53, power * .63);
            e.paddle.rotation.set(-.8 + power * 1.8, 0, e.side * (.12 + power * .43));
          }
          e.label.textContent = e.boat.state.score === null ? Math.round(e.boat.state.s / rules.length * 100) + '%' : '도착!';
        }
        for (const boat of boats) {
          if (!count && drift(boat.state, t, dt)) {
            for (const e of boat.crew) e.p.buzz?.(90);
            tone(120, .2);
            const b = boat.state;
            world?.effects.burst(center(b.s) + b.x, -.42, 54 - b.s, 'water', 22);
          }
          if (boat.hull) {
            const b = boat.state;
            boat.hull.position.set(center(b.s) + b.x, -.19 + .035 * Math.sin(t * 5), 54 - b.s);
            boat.shadow.position.set(boat.hull.position.x, -.485, boat.hull.position.z);
            boat.shadow.rotation.z = -b.yaw;
            boat.hull.rotation.set(.035 * Math.sin(t * 3.4), -b.yaw, .07 * Math.sin(t * 3 + b.x));
          }
        }
        const lead = boats.reduce((a, b) => a.state.s > b.state.s ? a : b);
        const tail = Math.min(...boats.map(b => b.state.s));
        const s = Math.max(tail, lead.state.s - 14);
        if (world) {
          const x = center(s);
          world.camera.position.set(x + 11, 11 + Math.min(7, (lead.state.s - tail) * .35), 54 - s + 13);
          world.camera.lookAt(x, 0, 54 - s - 4);
        }
        const combo = boats.find(b => t - b.state.comboAt < 1.25);
        view(lead.state.score !== null ? '도착!' : combo ? '박자가 맞아요!' : '카누를 저어요', '반대쪽으로 번갈아 저어요');
        return boats.every(b => b.state.score !== null);
      },
      podium(stars, age, dt) {
        if (!world) return;
        const first = stars[0]?.boat ?? boats.reduce((a, b) => a.state.s >= b.state.s ? a : b);
        const focus = first.hull.position;
        const target = new T.Vector3(focus.x + 5.6, 4.5, focus.z - 6.4);
        world.camera.position.lerp(target, 1 - Math.exp(-dt * 3));
        world.camera.lookAt(focus.x, .68, focus.z);
        for (const e of first.crew) {
          e.paddle.rotation.set(.22, 0, e.side * .5);
          e.paddle.position.y = .44;
          if (!stars.includes(e)) continue;
          e.actor.root.position.y = .01 + .09 * Math.abs(Math.sin(age * 10));
        }
      },
      result(e) {
        return { score: e.boat.state.score, detail: e.boat.state.score === null ? Math.round(e.boat.state.s) + ' m까지 왔어요' : (e.boat.crew.length === 2 ? '함께 도착했어요!' : '도착했어요!') };
      },
      status(e, t) { return { progress: e.boat.state.s / rules.length, pair: e.boat.crew.length === 2, arrived: e.boat.state.score !== null, combo: t - e.boat.state.comboAt < .75, side: paddleSide(e.p.input?.state?.o, e.zero) }; }
    };
  } });
}
