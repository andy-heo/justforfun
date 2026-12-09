import { DurableObject } from 'cloudflare:workers';
import { BoardStore } from './board-store.js';

export class Board extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.records = new BoardStore(ctx.storage);
  }

  submit(input) { return this.records.submit(input); }
  submitGuest(input) { return this.records.submitGuest(input); }
  guestRecord(input) { return this.records.guestRecord(input); }
  removeGuest(input) { this.records.removeGuest(input); }
  list(game) { return this.records.list(game); }
  read(input) { return this.records.read(input); }
  remove(sub) { return this.records.remove(sub); }
  alarm() { return this.records.alarm(); }
}
