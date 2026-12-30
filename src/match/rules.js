// Scores and turns are always reconstructed from the rules frozen at kick-off.
export const modes = { nine: '9 球追分', race: '黑八抢局', balls: '黑八剩球', finish: '黑八胜法' };
export const signed = (n) => (n > 0 ? '+' + n : String(n));
export const dateText = (t) =>
  new Date(t).toLocaleString('zh-CN', {
    hour12: false,
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    year: 'numeric',
  });
export function defaults(mode = 'nine') {
  return {
    mode,
    names: mode === 'nine' ? ['球友 A', '球友 B', '球友 C'] : ['球友 A', '球友 B'],
    first: 0,
    limit: mode === 'race' ? 'score' : 'manual',
    target: 5,
    handicap: [0, 0],
    transfer: false,
    base: 1,
    per: 1,
    values: mode === 'nine' ? { 普胜: 2, 小金: 4, 大金: 6 } : { 普胜: 1, 炸清: 3, 接清: 2 },
  };
}
function ensure(test, message) {
  if (!test) throw new Error(message);
}
const integer = (n, min = 1, max = 999) => Number.isInteger(n) && n >= min && n <= max;
export function checkRules(r) {
  ensure(Object.hasOwn(modes, r.mode), '请选择玩法');
  ensure(integer(r.names.length, 2, r.mode === 'nine' ? 4 : 2), '玩家人数不正确');
  ensure(
    r.names.every((n) => typeof n === 'string' && n.trim() && n.length <= 12),
    '请填写每位球友的昵称，最多 12 个字符'
  );
  ensure(
    new Set(r.names.map((n) => n.trim().toLowerCase())).size === r.names.length,
    '请使用不同的昵称'
  );
  ensure(integer(r.first, 0, r.names.length - 1), '请选择首位开球人');
  ensure(['manual', 'rounds', 'score'].includes(r.limit), '结束条件无效');
  if (r.limit !== 'manual') ensure(integer(r.target, 1, 9999), '目标须为 1 至 9999 的整数');
  if (r.mode === 'race')
    ensure(
      r.limit === 'score' &&
        r.handicap.length === 2 &&
        r.handicap.every((x) => integer(x, 0, r.target - 1)),
      '让局数须为非负整数，并小于抢局目标'
    );
  if (r.mode === 'balls')
    ensure(integer(r.base, 0) && integer(r.per), '基础分须为 0–999，每球分值须为 1–999，均为整数');
  if (['nine', 'finish'].includes(r.mode))
    ensure(
      Object.keys(defaults(r.mode).values).every((k) => integer(r.values[k])),
      '胜法分值须为 1–999 的整数'
    );
}
export function newMatch(rules, id = crypto.randomUUID(), at = Date.now()) {
  checkRules(rules);
  return {
    id,
    started: at,
    revision: 0,
    rules: { ...structuredClone(rules), names: rules.names.map((n) => n.trim()) },
    events: [],
    seen: [],
  };
}
export function describe(r) {
  const base =
    r.mode === 'race'
      ? '抢 ' + r.target + ' 局，起始 ' + r.handicap.join(' : ')
      : r.mode === 'balls'
        ? '基础 ' + r.base + ' 分，每球 ' + r.per + ' 分'
        : Object.entries(r.values)
            .map(([k, v]) => k + ' ' + v)
            .join(' / ');
  const end =
    r.limit === 'manual'
      ? '手动结束'
      : r.limit === 'rounds'
        ? '共 ' + r.target + ' 局'
        : '先到 ' + r.target + ' 分';
  return [
    base,
    r.mode === 'nine' ? '手选得失分人' : r.mode === 'race' ? '' : r.transfer ? '双方加减' : '胜方累加',
    r.mode === 'race' ? '' : end,
  ]
    .filter(Boolean)
    .join(' · ');
}
export function points(r, e) {
  const n = r.names.length;
  ensure(integer(e.winner, 0, n - 1), '请选择得分人');
  const delta = r.names.map(() => 0);
  let label = e.kind;
  if (r.mode === 'nine') {
    ensure(Object.hasOwn(r.values, label) || label === '自定', '请选择本局结果');
    ensure(
      e.debits?.length === n && e.debits[e.winner] === 0 && e.debits.every((v) => integer(v, 0)),
      '扣分须为 0–999 的整数，得分人不能扣分'
    );
    const total = e.debits.reduce((a, b) => a + b, 0);
    ensure(total > 0, '至少选择一位扣分人并填写分数');
    e.debits.forEach((v, i) => {
      delta[i] = i === e.winner ? total : v ? -v : 0;
    });
  } else {
    let value;
    if (r.mode === 'race') {
      value = 1;
      label = '胜局';
    }
    if (r.mode === 'finish') {
      ensure(Object.hasOwn(r.values, e.kind), '请选择胜法');
      value = r.values[e.kind];
    }
    if (r.mode === 'balls') {
      ensure(integer(e.left, 0, 7), '请填写败方剩余本组球数（0–7）');
      value = r.base + r.per * e.left;
      label = '剩 ' + e.left + ' 球';
    }
    delta[e.winner] = value;
    if (r.mode !== 'race' && r.transfer && value) delta[1 - e.winner] = -value;
  }
  return { delta, label };
}
export function board(match) {
  const r = match.rules,
    n = r.names.length;
  let breaker = r.first,
    turn = breaker,
    ended = null;
  const players = r.names.map((name, i) => ({
    name,
    i,
    score: r.mode === 'race' ? r.handicap[i] : 0,
    wins: 0,
    fouls: 0,
    types: {},
  }));
  const rounds = [],
    log = [];
  for (const e of match.events) {
    ensure(ended === null, '本场已结束');
    let text;
    const who = players[turn].name;
    if (e.type === 'rack') {
      const { delta, label } = points(r, e);
      const winner = players[e.winner];
      winner.wins++;
      winner.types[label] = (winner.types[label] || 0) + 1;
      players.forEach((p, i) => {
        p.score += delta[i];
      });
      text =
        winner.name +
        ' ' +
        label +
        '　' +
        delta
          .map((d, i) => (d ? players[i].name + ' ' + signed(d) : ''))
          .filter(Boolean)
          .join('，');
      rounds.push({
        number: rounds.length + 1,
        breaker,
        winner: e.winner,
        delta,
        label,
        scores: players.map((p) => p.score),
        text,
      });
      const reached =
        r.limit === 'rounds'
          ? rounds.length >= r.target
          : r.limit === 'score' && players.some((p) => p.score >= r.target);
      if (reached) ended = e.at;
      breaker = e.next ?? (breaker + 1) % n;
      ensure(integer(breaker, 0, n - 1), '下一局开球人无效');
      turn = breaker;
    } else if (e.type === 'end') {
      ended = e.at;
      text = '手动结束';
    } else {
      ensure(['pass', 'foul', 'assign'].includes(e.type), '未知操作');
      if (e.type === 'foul') players[turn].fouls++;
      turn = e.type === 'assign' ? e.player : (turn + 1) % n;
      ensure(integer(turn, 0, n - 1), '请指定击球人');
      text =
        who + { pass: ' 换手', foul: ' 犯规', assign: ' 调整球权' }[e.type] + ' → ' + players[turn].name;
    }
    log.push({ text, at: e.at, source: e.shotId ? '设备确认' : '手动' });
  }
  const ranking = [...players].sort((a, b) => b.score - a.score);
  const finished = ended !== null;
  return {
    players,
    rounds,
    ranking,
    log,
    ended,
    finished,
    breaker,
    turn: finished ? null : turn,
    next: finished ? null : (turn + 1) % n,
    number: rounds.length + (finished ? 0 : 1),
  };
}

// Consume only a command against the exact match and revision rendered to the scorer.
// Undo never rolls back the revision or forgets confirmed or rejected sensor ids.
export function apply(match, cmd, at = Date.now()) {
  if (
    cmd.matchId !== match.id ||
    cmd.revision !== match.revision ||
    (cmd.shotId && match.seen.includes(cmd.shotId))
  )
    return match;
  const { type, shotId, overrideId } = cmd;
  const consumed = shotId || overrideId;
  if (type === 'undo' && !match.events.length) return match;
  if (type !== 'undo' && board(match).finished) return match;
  const events =
    type === 'undo'
      ? match.events.slice(0, -1)
      : type === 'dismiss'
        ? match.events
        : [...match.events, { ...cmd, at }];
  const next = {
    ...match,
    revision: match.revision + 1,
    events,
    seen: consumed ? [...match.seen, consumed] : match.seen,
  };
  board(next);
  return next;
}
