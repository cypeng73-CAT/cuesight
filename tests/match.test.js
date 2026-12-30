import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, newMatch, apply, board, checkRules, points } from '../src/match/rules.js';
import { channels, proposal, connectTable, snapshot } from '../src/match/device.js';
import { blank, loadBook, storeBook } from '../src/match/storage.js';

const start = (mode = 'nine', patch = {}) => newMatch({ ...defaults(mode), ...patch }, 'table:1', 1);
const act = (m, type, extra = {}) =>
  apply(m, { type, matchId: m.id, revision: m.revision, ...extra }, 100 + m.revision);
const scores = (m) => board(m).players.map((p) => p.score);
const result = { winner: 2, kind: '普胜', debits: [0, 2, 0] };

test('9-ball: correction changes the debtor, not the next break', () => {
  let m = start();
  m = act(act(m, 'pass'), 'foul');
  assert.equal(board(m).turn, 2);
  m = act(m, 'rack', result);
  assert.deepEqual(scores(m), [0, -2, 2]);
  assert.equal(board(m).turn, 1);
  m = act(m, 'undo');
  assert.deepEqual(scores(m), [0, 0, 0]);
  assert.equal(board(m).turn, 2);
  assert.equal(board(m).players[1].fouls, 1);
  m = act(m, 'rack', { ...result, debits: [2, 0, 0] });
  assert.deepEqual(scores(m), [-2, 0, 2]);
  assert.equal(board(m).turn, 1);
  assert.equal(board(m).next, 2);
});
test('multiple debtors, optional opener, fixed order and zero-sum over 100 racks', () => {
  let m = start('nine', { names: ['A', 'B', 'C', 'D'], first: 3 });
  assert.equal(board(m).next, 0);
  for (let i = 0; i < 100; i++) {
    const winner = i % 4;
    m = act(m, 'rack', {
      kind: '自定',
      winner,
      debits: [1, 2, 3, 4].map((v, j) => (winner === j ? 0 : v)),
      next: i === 0 ? 2 : undefined,
    });
    assert.equal(
      scores(m).reduce((a, b) => a + b),
      0
    );
    assert.equal(board(m).turn, (2 + i) % 4);
  }
  assert.deepEqual(
    board(m).players.map((p) => p.wins),
    [25, 25, 25, 25]
  );
});
test('rules and events reject invalid results', () => {
  for (const names of [[' A ', 'a'], ['', 'B'], ['A']])
    assert.throws(() => checkRules({ ...defaults(), names }));
  assert.throws(() => start('race', { target: 4, handicap: [4, 0] }));
  for (const debits of [
    [0, 0, 0],
    [0, 1, 1],
    [1, -1, 0],
    [0, 0.5, 0],
    [null, 2, 0],
    [1, 2],
  ])
    assert.throws(() => act(start(), 'rack', { ...result, debits }));
  assert.throws(() => points(defaults('balls'), { winner: 0, left: 8 }));
  assert.throws(() => points(defaults('finish'), { winner: 0, kind: 'unknown' }));
});
test('rack confirmation is idempotent, including after reload and undo', () => {
  const m = start();
  const cmd = { matchId: m.id, revision: 0, type: 'rack', ...result };
  const scored = JSON.parse(JSON.stringify(apply(m, cmd)));
  assert.equal(apply(scored, cmd), scored);
  const undone = act(scored, 'undo');
  assert.equal(apply(undone, cmd), undone);
  assert.equal(apply(m, { ...cmd, matchId: 'other' }), m);
});
test('black eight: race handicap does not inflate wins, last rack can be reopened', () => {
  const m = act(start('race', { handicap: [2, 0], target: 3 }), 'rack', { winner: 0 });
  assert.deepEqual(scores(m), [3, 0]);
  assert.equal(board(m).players[0].wins, 1);
  assert.equal(board(m).next, null);
  assert.equal(board(m).turn, null);
  assert.equal(act(m, 'pass'), m);
  assert.equal(board(act(m, 'undo')).finished, false);
});
test('remaining balls, score transfer and tied rankings', () => {
  let m = start('balls', { transfer: true, limit: 'rounds', target: 2, per: 2, base: 1 });
  m = act(m, 'rack', { winner: 0, left: 3 });
  assert.deepEqual(scores(m), [7, -7]);
  m = act(m, 'rack', { winner: 1, left: 3 });
  assert.equal(board(m).finished, true);
  assert.deepEqual(scores(m), [0, 0]);
  assert.deepEqual(scores(act(start('balls', { base: 0 }), 'rack', { winner: 1, left: 0 })), [0, 0]);
});
test('custom finish values and winner-only accumulation', () => {
  const r = defaults('finish');
  r.values.接清 = 7;
  const initial = newMatch({ ...r, limit: 'score', target: 7 });
  r.values.接清 = 3;
  const m = act(initial, 'rack', { kind: '接清', winner: 1 });
  assert.deepEqual(scores(m), [0, 7]);
  assert.equal(board(m).finished, true);
  assert.deepEqual(board(m).ranking[0].types, { 接清: 1 });
});
test('assign and end do not add unplayed racks', () => {
  const m = act(act(start(), 'assign', { player: 2 }), 'end');
  assert.equal(board(m).rounds.length, 0);
  assert.equal(board(act(m, 'undo')).turn, 2);
});
test('hardware bridge only suggests events for the displayed rack and player', () => {
  const m = start(),
    bus = new EventTarget(),
    inbox = [];
  const states = [];
  bus.addEventListener(channels.state, (e) => states.push(e.detail));
  const disconnect = connectTable(bus, m, (p) => inbox.push(p));
  bus.dispatchEvent(new CustomEvent(channels.query));
  assert.equal(states.length, 2);
  assert.equal(JSON.stringify(states).includes('球友'), false);
  const pkt = { ...states[0], shotId: 'cam-01.123', type: 'rack', winner: 0, debits: [0, 99, 0] };
  for (const bad of [
    { version: 2 },
    { shotId: '' },
    { matchId: 'stale' },
    { rack: 3 },
    { revision: -1 },
    { player: 2 },
    { type: 'end' },
  ])
    assert.equal(proposal(m, { ...pkt, ...bad }), null);
  const emit = () => bus.dispatchEvent(new CustomEvent(channels.input, { detail: pkt }));
  emit();
  disconnect();
  emit();
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].winner, undefined);
  assert.throws(() => apply(m, inbox[0]));
  assert.deepEqual(scores(m), [0, 0, 0]);
  const corrected = act(apply(m, { ...inbox[0], ...result }), 'undo');
  assert.equal(proposal(corrected, { ...pkt, ...snapshot(corrected) }), null);
  const ignored = act(m, 'dismiss', { shotId: pkt.shotId });
  assert.equal(proposal(ignored, { ...pkt, ...snapshot(ignored) }), null);
  const override = act(m, 'pass', { overrideId: pkt.shotId });
  assert.equal(proposal(override, { ...pkt, ...snapshot(override) }), null);
});
test('resume from storage without overwriting a newer tab or incomplete write', () => {
  let raw = null;
  globalThis.localStorage = {
    getItem: () => raw,
    setItem: (_, v) => {
      raw = v;
    },
  };
  try {
    const book = { ...blank(), current: act(start(), 'rack', result), token: 'one' };
    assert.equal(storeBook(book, null), true);
    assert.deepEqual(loadBook(), book);
    assert.equal(storeBook(blank(), null), false);
    localStorage.setItem = () => {
      throw Error('quota');
    };
    assert.throws(() => storeBook(blank(), 'one'));
    assert.deepEqual(loadBook(), book);
  } finally {
    delete globalThis.localStorage;
  }
});
