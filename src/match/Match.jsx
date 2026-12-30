import { useEffect, useRef, useState } from 'react';
import { Sheet } from '../components/Journal';
import { apply, board, newMatch, describe, modes, dateText, signed } from './rules.js';
import { connectTable } from './device.js';
import { blank, loadBook, storeBook, MATCH_KEY } from './storage.js';
import { cards, winsText } from './report.js';
import Setup, { Choice, NumberField, Ball } from './Setup';
import './match.css';

function ResultForm({ match, view, submit, close }) {
  const r = match.rules,
    nine = r.mode === 'nine';
  const [winner, pick] = useState(nine ? null : view.turn);
  const [kind, setKind] = useState('普胜');
  const [debits, setDebits] = useState(r.names.map(() => 0));
  const [left, remaining] = useState('');
  const [next, opening] = useState((view.breaker + 1) % r.names.length);
  const candidate = { type: 'rack', kind, debits, winner, left, next };
  let after, error;
  try {
    after = board({ ...match, events: [...match.events, { ...candidate, at: 1 }] });
  } catch (e) {
    error = e.message;
  }
  const row = after?.rounds.at(-1);
  return (
    <Sheet title={'第 ' + view.number + ' 局结算'} close={close}>
      <div className="m-settle">
        <h3>{nine ? '得分人' : '本局胜方'}</h3>
        <Choice
          label="得分人"
          items={r.names.map((name, i) => [i, name])}
          value={winner}
          change={(i) => {
            pick(i);
            setDebits(debits.map((v, j) => (j === i ? 0 : v)));
          }}
        />
        {r.mode === 'balls' && (
          <>
            <h3>败方剩余本组球数</h3>
            <Choice
              label="剩球数"
              items={Array.from({ length: 8 }, (_, i) => [i, i])}
              value={left}
              change={remaining}
            />
            <p className="m-muted">
              不含黑八。基础 {r.base} 分，每球 {r.per} 分。
            </p>
          </>
        )}
        {(nine || r.mode === 'finish') && (
          <>
            <h3>本局结果</h3>
            <Choice
              label="胜法"
              items={[
                ...Object.entries(r.values).map(([k, v]) => [k, k + ' ' + v]),
                ...(nine ? [['自定', '自定']] : []),
              ]}
              value={kind}
              change={(k) => {
                setKind(k);
                setDebits(debits.map((v) => (v ? (r.values[k] ?? v) : 0)));
              }}
            />
          </>
        )}
        {nine && winner !== null && (
          <>
            <h3>
              扣分人 <small>可多选，未选不扣分</small>
            </h3>
            {r.names.map((name, i) =>
              i === winner ? null : (
                <div key={i} className="m-debit">
                  <label>
                    <input
                      type="checkbox"
                      checked={debits[i] !== 0}
                      onChange={(e) =>
                        setDebits(
                          debits.map((v, j) =>
                            j === i ? (e.target.checked ? (r.values[kind] ?? 1) : 0) : v
                          )
                        )
                      }
                    />
                    {name}
                  </label>
                  {debits[i] !== 0 && (
                    <NumberField
                      title="扣分"
                      min={1}
                      value={debits[i]}
                      change={(x) => setDebits(debits.map((v, j) => (j === i ? x : v)))}
                    />
                  )}
                </div>
              )
            )}
          </>
        )}
        {error ? (
          <div role="status" className="m-info">
            {error}
          </div>
        ) : (
          <>
            <div className="m-info">
              <div className="m-line">
                <small>球员</small>
                <small>原分　变动　结算后</small>
              </div>
              {view.players.map((p, i) => (
                <div className="m-line" key={i}>
                  <b>{p.name}</b>
                  <span>
                    {p.score}　{signed(row.delta[i])}　→　<strong>{row.scores[i]}</strong>
                  </span>
                </div>
              ))}
            </div>
            {after.finished ? (
              <p>已达到结束条件，确认后生成战报。</p>
            ) : (
              <label>
                下局开球
                <select
                  aria-label="下局开球"
                  value={next}
                  onChange={(e) => opening(Number(e.target.value))}
                >
                  {r.names.map((name, i) => (
                    <option key={i} value={i}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
        <button className="btn btn-primary m-wide" disabled={!!error} onClick={() => submit(candidate)}>
          确认结算
        </button>
      </div>
    </Sheet>
  );
}

function Rounds({ match, view }) {
  return (
    <div className="m-rounds">
      {[...view.rounds].reverse().map((row) => (
        <div key={row.number}>
          <div className="m-line">
            <small>
              第 {row.number} 局　{match.rules.names[row.breaker]} 开球
            </small>
            <b>{row.scores.join(' : ')}</b>
          </div>
          {row.text}
        </div>
      ))}
      {!view.rounds.length && <p className="m-muted">结算后显示每局得失分。</p>}
    </div>
  );
}
function Timeline({ view }) {
  return (
    <details>
      <summary>操作记录（{view.log.length}）</summary>
      {[...view.log].reverse().map((row, i) => (
        <p key={i}>
          <small>
            {new Date(row.at).toLocaleTimeString()}　{row.source}
          </small>
          <br />
          {row.text}
        </p>
      ))}
    </details>
  );
}
function Summary({ match, again, undo }) {
  const view = board(match),
    r = match.rules;
  const [images, show] = useState(null);
  const [error, fail] = useState(false);
  const tied = view.ranking.filter((p) => p.score === view.ranking[0].score);
  return (
    <div className="m-summary">
      <div className="m-head">
        <h1>本场战报</h1>
        <small>{dateText(match.started)}</small>
      </div>
      <section className="m-card">
        <div className="m-head">
          <h2>
            {modes[r.mode]}　{view.rounds.length} 局
          </h2>
          <button
            className="btn"
            onClick={() => {
              try {
                show(cards(match));
              } catch {
                fail(true);
              }
            }}
          >
            导出战报
          </button>
        </div>
        <p className="m-muted">{describe(r)}</p>
        <h2>
          {view.rounds.length
            ? tied.map((p) => p.name).join('、') + (tied.length > 1 ? ' 并列第一' : ' 获胜')
            : '未结算任何一局'}
        </h2>
        {view.ranking.map((p) => (
          <div key={p.i} className="m-result-row">
            <b>{view.ranking.findIndex((q) => q.score === p.score) + 1}</b>
            <div>
              <strong>{p.name}</strong>
              <small>
                胜 {p.wins} 局　犯规 {p.fouls} 次
                {r.mode === 'race' ? '　起始 ' + r.handicap[p.i] + ' 局' : ''}
              </small>
              <small>{winsText(p)}</small>
            </div>
            <strong>
              {p.score} {r.mode === 'race' ? '局' : '分'}
            </strong>
          </div>
        ))}
        {error && <p role="alert">生成图片失败，请尝试截图保存。</p>}
        {again && (
          <div className="m-actions">
            <button className="btn btn-primary" onClick={() => again(r)}>
              再来一场
            </button>
            <button className="btn" onClick={() => again(null)}>
              新建对局
            </button>
            {undo && (
              <button className="btn" onClick={undo}>
                撤销最后操作
              </button>
            )}
          </div>
        )}
      </section>
      <section className="m-card">
        <h2>逐局明细</h2>
        <p className="m-muted">比分顺序　{r.names.join(' / ')}</p>
        <Rounds match={match} view={view} />
        <Timeline view={view} />
      </section>
      {images && (
        <Sheet title="战报图片" close={() => show(null)}>
          <p>手机可长按图片保存。</p>
          {images.map((src, i) => (
            <div key={i}>
              <a
                className="btn"
                href={src}
                download={'CueSight-' + match.started + '-' + (i + 1) + '.png'}
              >
                下载 PNG {i + 1} / {images.length}
              </a>
              <img width="100%" alt={'战报第 ' + (i + 1) + ' 页'} src={src} />
            </div>
          ))}
        </Sheet>
      )}
    </div>
  );
}

const sayAvailable = () => !!window.speechSynthesis && !!window.SpeechSynthesisUtterance;
function readTurn(m, unavailable) {
  if (!sayAvailable()) {
    unavailable(true);
    return;
  }
  try {
    const view = board(m);
    window.speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(
      view.finished ? '本场结束' : '第' + view.number + '局，轮到' + m.rules.names[view.turn] + '击球'
    );
    speech.lang = 'zh-CN';
    speech.onerror = (e) => {
      if (!['interrupted', 'canceled'].includes(e.error)) unavailable(true);
    };
    window.speechSynthesis.speak(speech);
  } catch {
    unavailable(true);
  }
}

function Scoreboard({ match, voice, toggle, dispatch }) {
  const view = board(match),
    r = match.rules;
  const [popup, open] = useState(null);
  const [pending, suggest] = useState(null);
  const command = (type, data = {}) =>
    dispatch({ matchId: match.id, revision: match.revision, type, ...data });
  const close = () => open(null);
  const reset = () => {
    close();
    suggest(null);
  };
  useEffect(
    () =>
      connectTable(window, match, (p) => suggest((old) => (old?.revision === match.revision ? old : p))),
    [match]
  );
  const hardware = pending?.revision === match.revision ? pending : null;
  const ask = (type, fromDevice = false) =>
    open({ type, revision: match.revision, shotId: fromDevice ? hardware.shotId : undefined });
  const send = (type, data = {}) => {
    command(type, {
      ...data,
      shotId: popup?.shotId,
      overrideId: popup?.shotId ? undefined : hardware?.shotId,
    });
    reset();
  };
  const accept = () => {
    if (hardware.type === 'pass') {
      command('pass', { shotId: hardware.shotId });
      reset();
    } else ask(hardware.type, true);
  };
  const active = view.players[view.turn];
  return (
    <>
      <div className="m-head">
        <h1>{modes[r.mode]}</h1>
        <button className="btn" aria-pressed={voice} onClick={toggle}>
          语音{voice ? '开' : '关'}
        </button>
      </div>
      <div className="m-grid">
        <div>
          <section className="m-live" aria-live="polite">
            <div className="m-head">
              <span>
                第 {view.number} 局　/　{r.names[view.breaker]} 开球
              </span>
              <Ball n={r.mode === 'nine' ? 9 : 8} />
            </div>
            <p>当前击球</p>
            <h2>{active.name}</h2>
            <div className="m-head">
              <span>若换手　→　{r.names[view.next]}</span>
              <button onClick={() => ask('assign')}>指定球员</button>
            </div>
          </section>
          {hardware && (
            <div role="status" className="m-info">
              设备提示　可能{{ pass: '换手', foul: '犯规', rack: '结束本局' }[hardware.type]}
              。请核对台面。
              <div className="m-actions">
                <button
                  className="btn"
                  onClick={() => {
                    command('dismiss', { shotId: hardware.shotId });
                    reset();
                  }}
                >
                  忽略
                </button>
                <button className="btn" onClick={accept}>
                  {hardware.type === 'pass' ? '确认换手' : '查看并确认'}
                </button>
              </div>
            </div>
          )}
          <div className="m-controls">
            <button
              className="btn btn-primary"
              onClick={() => command('pass', { overrideId: hardware?.shotId })}
            >
              换手　→
            </button>
            <button className="btn" onClick={() => ask('foul')}>
              犯规
            </button>
            <button className="btn" onClick={() => ask('rack')}>
              结算本局
            </button>
          </div>
          <div className="m-actions">
            <button className="m-link" disabled={!match.events.length} onClick={() => ask('undo')}>
              ↶ 撤销上一步
            </button>
            <button className="m-link" onClick={() => ask('end')}>
              结束本场
            </button>
          </div>
          {view.log.length > 0 && <p className="m-muted">刚刚　{view.log.at(-1).text}</p>}
        </div>
        <section className="m-card">
          <div className="m-head">
            <h2>即时比分</h2>
            <small>{r.mode === 'race' ? '含起始局数' : '按固定顺序'}</small>
          </div>
          {view.players.map((p) => (
            <div className={'m-result-row ' + (p.i === view.turn ? 'm-active' : '')} key={p.i}>
              <b>{p.i + 1}</b>
              <div>
                <strong>{p.name}</strong>
                <small>
                  {p.wins} 胜　{p.fouls} 次犯规
                </small>
              </div>
              <strong>
                {p.score} {r.mode === 'race' ? '局' : '分'}
              </strong>
            </div>
          ))}
          <p className="m-muted">{describe(r)}</p>
          <details>
            <summary>逐局记录（{view.rounds.length}）</summary>
            <Rounds view={view} match={match} />
          </details>
          <Timeline view={view} />
        </section>
      </div>
      {popup?.revision === match.revision &&
        (popup.type === 'rack' ? (
          <ResultForm match={match} view={view} close={close} submit={(data) => send('rack', data)} />
        ) : (
          <Sheet
            title={
              { foul: '登记犯规', assign: '指定当前击球人', end: '结束本场', undo: '撤销上一步' }[
                popup.type
              ]
            }
            close={close}
          >
            {popup.type === 'assign' ? (
              <div className="m-actions">
                {view.players.map((p) => (
                  <button
                    disabled={p.i === view.turn}
                    key={p.i}
                    className="btn"
                    onClick={() => send('assign', { player: p.i })}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <p>
                  {popup.type === 'foul'
                    ? active.name + ' 记一次犯规，换 ' + r.names[view.next] + ' 上手。此操作不扣分。'
                    : popup.type === 'end'
                      ? '将按已结算的局生成战报。未结算的当前局不计胜负，已登记的犯规保留。'
                      : '撤销「' + view.log.at(-1)?.text + '」，恢复此前的比分和球权。'}
                </p>
                <button className="btn btn-primary" onClick={() => send(popup.type)}>
                  {{ foul: '确认犯规并换手', end: '确认结束', undo: '确认撤销' }[popup.type]}
                </button>
              </>
            )}
          </Sheet>
        ))}
    </>
  );
}

function initialBook() {
  try {
    return { data: loadBook() };
  } catch {
    return { data: blank(), blocked: true };
  }
}
export default function Match() {
  const [initial] = useState(initialBook);
  const [book, setBook] = useState(initial.data);
  const latest = useRef(book),
    stored = useRef(book.token);
  const [problem, warn] = useState(initial.blocked ? 'blocked' : '');
  const [noVoice, voiceError] = useState(false);
  const [setup, configure] = useState(null);
  const [history, browse] = useState(false);
  const [past, review] = useState(null);
  const current = book.current;
  useEffect(() => {
    const sync = (e) => {
      if ((e.key === MATCH_KEY || e.key === null) && e.newValue !== JSON.stringify(latest.current))
        warn('conflict');
    };
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.speechSynthesis?.cancel();
    };
  }, []);
  function persist(data) {
    if (initial.blocked || problem === 'conflict') return;
    try {
      if (!storeBook(data, stored.current)) {
        warn('conflict');
        return;
      }
      stored.current = data.token;
      warn('');
    } catch {
      warn('quota');
    }
  }
  function save(patch) {
    const next = { ...latest.current, ...patch, token: crypto.randomUUID() };
    latest.current = next;
    setBook(next);
    persist(next);
  }
  function dispatch(cmd) {
    const m = latest.current.current;
    if (!m) return;
    const updated = apply(m, cmd);
    if (m === updated) return;
    save({ current: updated });
    if (book.voice && cmd.type !== 'dismiss') readTurn(updated, voiceError);
    if (board(updated).finished || cmd.type === 'undo') window.scrollTo(0, 0);
  }
  function start(r) {
    const prev = latest.current.current;
    if (prev && !board(prev).finished) return;
    const m = newMatch(r);
    save({ current: m, history: prev ? [prev, ...book.history] : book.history });
    configure(null);
    if (book.voice) readTurn(m, voiceError);
    window.scrollTo(0, 0);
  }
  const toggle = () => {
    voiceError(false);
    save({ voice: !book.voice });
    if (!book.voice) readTurn(current, voiceError);
    else window.speechSynthesis?.cancel();
  };
  const entries = [current, ...book.history].filter(Boolean);
  const finished = current && board(current).finished;
  useEffect(() => {
    if (finished && !past && !setup && problem !== 'conflict')
      return connectTable(window, current, () => {});
  }, [current, finished, past, setup, problem]);
  useEffect(() => {
    if (!['quota', 'blocked'].includes(problem)) return;
    const leave = (e) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [problem]);
  return (
    <div className="app-shell match-shell">
      <header className="topbar">
        <a
          className="m-home"
          href="#"
          onClick={(e) => {
            if (
              (problem === 'quota' || problem === 'blocked') &&
              !confirm('本次更改没有保存，仍要离开吗？')
            )
              e.preventDefault();
          }}
        >
          ‹　CueSight
        </a>
        <button className="btn" disabled={problem === 'conflict'} onClick={() => browse(true)}>
          对局历史
        </button>
      </header>
      <main className="m-main">
        {problem && (
          <div className="m-error" role="alert">
            {problem === 'conflict'
              ? '本机对局已在其他页面更改。为避免覆盖，请刷新后继续。'
              : problem === 'blocked'
                ? '无法读取本机记录，本页暂不写入。请先检查浏览器存储。'
                : '尚未保存，关闭页面会丢失最近操作。'}
            {problem === 'quota' && (
              <button className="btn" onClick={() => persist(latest.current)}>
                重试保存
              </button>
            )}
          </div>
        )}
        {noVoice && book.voice && <p role="status">此设备无法语音播报，请以屏幕提示为准。</p>}
        {problem !== 'conflict' &&
          (past ? (
            <>
              <button className="m-link" onClick={() => review(null)}>
                ‹ 返回当前对局
              </button>
              <Summary key={past.id} match={past} />
            </>
          ) : !current || setup ? (
            <Setup
              initial={setup?.rules}
              start={start}
              cancel={current ? () => configure(null) : null}
              templates={book.templates}
              save={(t) => save({ templates: [t, ...book.templates.filter((v) => v.name !== t.name)] })}
              remove={(id) => save({ templates: book.templates.filter((v) => v.id !== id) })}
            />
          ) : finished ? (
            <Summary
              match={current}
              again={(rules) => {
                configure({ rules });
                window.scrollTo(0, 0);
              }}
              undo={() => {
                if (confirm('撤销最后一次操作，重新打开本场？'))
                  dispatch({ matchId: current.id, revision: current.revision, type: 'undo' });
              }}
            />
          ) : (
            <Scoreboard match={current} dispatch={dispatch} voice={book.voice} toggle={toggle} />
          ))}
        <p className="m-foot">
          {problem ? '请留意本机存储状态' : '对局自动保存在此浏览器'}　 /　 CueSight 1.1
        </p>
      </main>
      {history && problem !== 'conflict' && (
        <Sheet title="对局历史" close={() => browse(false)}>
          {!entries.length && <p>尚无本机对局。开局后会自动记录。</p>}
          {entries.map((m) => (
            <div className="m-archive" key={m.id}>
              <button
                className="m-link"
                onClick={() => {
                  review(m === current ? null : m);
                  configure(null);
                  browse(false);
                  window.scrollTo(0, 0);
                }}
              >
                <strong>
                  {modes[m.rules.mode]}　{board(m).finished ? '已结束' : '继续比赛'}
                </strong>
                <small>
                  {dateText(m.started)}　
                  {board(m)
                    .players.map((p) => p.name + ' ' + p.score)
                    .join(' / ')}
                </small>
              </button>
              <button
                className="btn"
                onClick={() => {
                  if (confirm('永久删除此场对局及全部明细？')) {
                    if (m === current) {
                      save({ current: null });
                      configure(null);
                    } else save({ history: book.history.filter((v) => v.id !== m.id) });
                    if (past === m) review(null);
                  }
                }}
              >
                删除
              </button>
            </div>
          ))}
        </Sheet>
      )}
    </div>
  );
}
