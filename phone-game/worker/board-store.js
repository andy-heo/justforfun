import { boardEntries, isBetter } from './rank.js';
import { guestLifetime } from './guest.js';

export class BoardStore {
  constructor(storage, now = Date.now) {
    this.storage = storage;
    this.now = now;
    this.sql = storage.sql;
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
      CREATE TABLE IF NOT EXISTS guest_scores (
        game TEXT NOT NULL, variant TEXT NOT NULL, guest TEXT NOT NULL, attempt TEXT NOT NULL,
        name TEXT NOT NULL, score REAL NOT NULL, at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
        PRIMARY KEY (game, variant, guest)
      );
      CREATE INDEX IF NOT EXISTS guest_expiry ON guest_scores(expires_at);
    `);
  }

  // 점수를 낸다. 순위 방향(better)은 이 게임 + 종류에서 처음 정해진 것을 계속 쓴다.
  submit({ game, variant, better, user, score }) {
    const now = this.now();
    this.#setAcademy(user.an);
    const rule = this.#ensureBoard(game, variant, better);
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

  #setAcademy(name) {
    if (name) this.sql.exec('INSERT OR REPLACE INTO meta (id, academy_name) VALUES (1, ?)', name);
  }

  #ensureBoard(game, variant, better) {
    this.sql.exec('INSERT OR IGNORE INTO boards (game, variant, better) VALUES (?, ?, ?)', game, variant, better);
    return this.sql.exec('SELECT better FROM boards WHERE game = ? AND variant = ?', game, variant).one().better;
  }

  async submitGuest({ game, variant, guest, attempt, better, name, score, academyName }) {
    const now = this.now();
    this.#deleteExpired(now);
    this.#setAcademy(academyName);
    const rule = this.#ensureBoard(game, variant, better);
    const old = this.#guest(game, variant, guest);
    if (old?.attempt === attempt) {
      await this.#scheduleExpiry();
      return { best: old.score, expiresAt: old.expiresAt, nickname: old.name };
    }
    const improved = !old || isBetter(score, old.score, rule);
    const best = improved ? score : old.score;
    const expiresAt = now + guestLifetime;
    this.sql.exec(
      'INSERT OR REPLACE INTO guest_scores (game, variant, guest, attempt, name, score, at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      game, variant, guest, attempt, name, best, improved ? now : old.at, expiresAt
    );
    await this.#scheduleExpiry();
    return { best, expiresAt, nickname: name };
  }

  #guest(game, variant, guest) {
    return this.sql.exec(
      'SELECT attempt, name, score, at, expires_at AS expiresAt FROM guest_scores WHERE game = ? AND variant = ? AND guest = ?',
      game, variant, guest
    ).toArray()[0];
  }

  guestRecord({ game, variant, guest, attempt }) {
    this.#deleteExpired(this.now());
    const row = this.#guest(game, variant, guest);
    return row?.attempt === attempt ? { best: row.score, expiresAt: row.expiresAt, nickname: row.name } : null;
  }

  removeGuest({ game, variant, guest, attempt }) {
    this.sql.exec('DELETE FROM guest_scores WHERE game = ? AND variant = ? AND guest = ? AND attempt = ?',
      game, variant, guest, attempt);
  }

  #deleteExpired(now) {
    this.sql.exec('DELETE FROM guest_scores WHERE expires_at <= ?', now);
  }

  async #scheduleExpiry() {
    const next = this.sql.exec('SELECT MIN(expires_at) AS next FROM guest_scores').one().next;
    const scheduled = await this.storage.getAlarm();
    if (next !== null && (scheduled === null || next < scheduled)) await this.storage.setAlarm(next);
  }

  async alarm() {
    this.#deleteExpired(this.now());
    await this.#scheduleExpiry();
  }

  #academyName() {
    return this.sql.exec('SELECT academy_name FROM meta WHERE id = 1').toArray()[0]?.academy_name ?? null;
  }

  list(game) {
    this.#deleteExpired(this.now());
    const query = `SELECT game, variant, COUNT(*) AS count, MAX(at) AS at
      FROM (SELECT game, variant, at FROM scores UNION ALL SELECT game, variant, at FROM guest_scores)`;
    const groups = 'GROUP BY game, variant ORDER BY count DESC, at DESC, game, variant';
    const boards = game
      ? this.sql.exec(`${query} WHERE game = ? ${groups}`, game).toArray()
      : this.sql.exec(`${query} ${groups}`).toArray();
    return { academyName: this.#academyName(), boards };
  }

  read({ game, variant, member, viewerSub }) {
    this.#deleteExpired(this.now());
    const rule = this.sql.exec('SELECT better FROM boards WHERE game = ? AND variant = ?', game, variant).toArray()[0];
    const rows = rule
      ? this.sql.exec(`
          SELECT sub, name, picture, score, at, NULL AS expiresAt FROM scores WHERE game = ? AND variant = ?
          UNION ALL
          SELECT guest, name, NULL, score, at, expires_at FROM guest_scores WHERE game = ? AND variant = ?
        `, game, variant, game, variant).toArray()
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
