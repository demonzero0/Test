import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
const seed = () => ({attempts: {}, records: {}});
const clone = value => structuredClone(value);
function validateState(state) {
  if (!state || typeof state !== 'object' || !state.attempts || !state.records) throw new Error('Invalid classroom state; existing data preserved');
}
export class SQLiteClassroomStore {
  constructor(file, {initial = seed()} = {}) {
    this.file = resolve(file);
    mkdirSync(dirname(this.file), {recursive: true});
    this.db = new DatabaseSync(this.file);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS classroom_state (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, payload TEXT NOT NULL);');
    validateState(initial);
    this.db.prepare('INSERT OR IGNORE INTO classroom_state(id,revision,payload) VALUES(1,0,?)').run(JSON.stringify(initial));
    this.tail = Promise.resolve();
    this.kind = 'persistent-local-sqlite';
  }
  transaction(fn) {
    const run = () => {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const row = this.db.prepare('SELECT payload FROM classroom_state WHERE id=1').get();
        const state = JSON.parse(row.payload);
        validateState(state);
        const result = fn(state);
        if (result && typeof result.then === 'function') throw new Error('Classroom transactions must be synchronous and have no external side effects');
        validateState(state);
        const payload = JSON.stringify(state);
        if (Buffer.byteLength(payload) > 1500000) throw new Error('Pilot storage capacity reached; export and migrate before recording more');
        this.db.prepare('UPDATE classroom_state SET payload=?, revision=revision+1 WHERE id=1').run(payload);
        this.db.exec('COMMIT');
        return clone(result);
      } catch (error) { this.db.exec('ROLLBACK'); throw error; }
    };
    const result = this.tail.then(run);
    this.tail = result.catch(() => {});
    return result;
  }
  async close() { if(this.closed)return;await this.tail;this.db.close();this.closed=true; }
}
// Optional shared adapter. It creates no database and never configures credentials.
// Initialize the named table through the separately reviewed schema before use.
export class D1ClassroomStore {
  constructor({accountId, databaseId, token, fetcher = fetch, retries = 8}) {
    if (![accountId, databaseId, token].every(v => typeof v === 'string' && v.length)) throw new Error('Approved shared store configuration required');
    this.url = 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(accountId) + '/d1/database/' + encodeURIComponent(databaseId) + '/query';
    this.token = token; this.fetcher = fetcher; this.retries = retries;
    this.kind = 'shared-d1';
  }
  async query(sql, params = []) {
    const response = await this.fetcher(this.url, {method: 'POST', headers: {Authorization: 'Bearer ' + this.token, 'Content-Type': 'application/json'}, body: JSON.stringify({sql, params}), signal: AbortSignal.timeout(15000)});
    const body = await response.json();
    if (!response.ok || !body.success || !Array.isArray(body.result) || body.result.some(r => r.success === false)) throw new Error('Shared classroom store unavailable; no advancement confirmed');
    return body.result[0];
  }
  async transaction(fn) {
    for (let retry = 0; retry < this.retries; retry++) {
      const row = (await this.query('SELECT revision,payload FROM classroom_state WHERE id=1')).results?.[0];
      if (!row) throw new Error('Shared classroom store has not been initialized');
      const state = JSON.parse(row.payload); validateState(state);
      const result = fn(state);
      if (result && typeof result.then === 'function') throw new Error('Classroom transactions must be synchronous and have no external side effects');
      validateState(state);
      const payload = JSON.stringify(state);
      if (Buffer.byteLength(payload) > 1500000) throw new Error('Pilot storage capacity reached; export and migrate before recording more');
      const updated = await this.query('UPDATE classroom_state SET payload=?, revision=revision+1 WHERE id=1 AND revision=? RETURNING revision', [payload, row.revision]);
      if (updated.results?.length === 1) return clone(result);
      await new Promise(r => setTimeout(r, Math.min(10 * 2 ** retry, 200)));
    }
    throw new Error('Concurrent classroom update could not be confirmed; retry the same request');
  }
  async close() {}
}
export const D1_SCHEMA = "CREATE TABLE IF NOT EXISTS classroom_state (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, payload TEXT NOT NULL); INSERT OR IGNORE INTO classroom_state(id,revision,payload) VALUES(1,0,'{\"attempts\":{},\"records\":{}}');";
