// 학원마다 하나씩 있는 순위표(SQLite). 사용자마다 게임 + 종류별 최고 점수 하나만 둔다.

import { DurableObject } from 'cloudflare:workers';
import { boardEntries, isBetter } from './rank.js';

export class Board extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY CHECK (id = 1), academy_name TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS boards (
        game TEXT NOT NULL, variant TEXT NOT NULL, better TEXT NOT NULL,
        PRIMARY KEY (game, variant)
      );
      CREATE TABLE IF NOT EXISTS scores (
        game TEXT NOT NULL, variant TEXT NOT NULL, sub TEXT NOT NULL,
        name TEXT NOT NULL, picture TEXT, score REAL NOT NULL, at INTEGER NOT NULL,
        PRIMARY KEY (game, variant, sub)
      );
    `);
  }

  // 점수를 낸다. 순위 방향(better)은 이 게임 + 종류에서 처음 정해진 것을 계속 쓴다.
  submit({ game, variant, better, user, score }) {
    const now = Date.now();
    this.sql.exec('INSERT OR REPLACE INTO meta (id, academy_name) VALUES (1, ?)', user.an);
    this.sql.exec('INSERT OR IGNORE INTO boards (game, variant, better) VALUES (?, ?, ?)', game, variant, better);
    const rule = this.sql.exec('SELECT better FROM boards WHERE game = ? AND variant = ?', game, variant).one().better;
    const old = this.sql
      .exec('SELECT score FROM scores WHERE game = ? AND variant = ? AND sub = ?', game, variant, user.sub)
      .toArray()[0];
    if (!old) {
      this.sql.exec(
        'INSERT INTO scores (game, variant, sub, name, picture, score, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        game, variant, user.sub, user.name, user.picture, score, now
      );
      return { best: score };
    }
    if (isBetter(score, old.score, rule)) {
      this.sql.exec(
        'UPDATE scores SET name = ?, picture = ?, score = ?, at = ? WHERE game = ? AND variant = ? AND sub = ?',
        user.name, user.picture, score, now, game, variant, user.sub
      );
      return { best: score };
    }
    this.sql.exec(
      'UPDATE scores SET name = ?, picture = ? WHERE game = ? AND variant = ? AND sub = ?',
      user.name, user.picture, game, variant, user.sub
    );
    return { best: old.score };
  }

  #academyName() {
    return this.sql.exec('SELECT academy_name FROM meta WHERE id = 1').toArray()[0]?.academy_name ?? null;
  }

  list(game) {
    const query = 'SELECT game, variant, COUNT(*) AS count, MAX(at) AS at FROM scores';
    const groups = 'GROUP BY game, variant ORDER BY count DESC, at DESC, game, variant';
    const boards = game
      ? this.sql.exec(`${query} WHERE game = ? ${groups}`, game).toArray()
      : this.sql.exec(`${query} ${groups}`).toArray();
    return { academyName: this.#academyName(), boards };
  }

  read({ game, variant, member, viewerSub }) {
    const rule = this.sql.exec('SELECT better FROM boards WHERE game = ? AND variant = ?', game, variant).toArray()[0];
    const rows = rule
      ? this.sql.exec('SELECT sub, name, picture, score, at FROM scores WHERE game = ? AND variant = ?', game, variant).toArray()
      : [];
    return {
      academyName: this.#academyName(),
      entries: rule ? boardEntries(rows, rule.better, { member, viewerSub }) : []
    };
  }

  // 한 사용자의 순위표 기록을 모두 지운다. 지운 개수를 돌려준다.
  remove(sub) {
    const count = this.sql.exec('SELECT COUNT(*) AS n FROM scores WHERE sub = ?', sub).one().n;
    this.sql.exec('DELETE FROM scores WHERE sub = ?', sub);
    return { removed: count };
  }
}
