import { useState } from 'react';
import { defaults, checkRules, describe, modes } from './rules.js';

export function Choice({ items, value, change, label }) {
  return (
    <div className="m-choice" role="group" aria-label={label}>
      {items.map(([id, name]) => (
        <button type="button" key={id} aria-pressed={value === id} onClick={() => change(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}
export function NumberField({ title, value, change, min = 0, max = 999 }) {
  return (
    <label>
      {title}
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step="1"
        value={value}
        onChange={(e) => change(e.target.value === '' ? '' : Number(e.target.value))}
      />
    </label>
  );
}
export function Ball({ n }) {
  return (
    <span aria-hidden="true" className={'m-ball ball-' + n}>
      <i>{n}</i>
    </span>
  );
}
export default function Setup({ initial, start, templates, save, remove, cancel }) {
  const [r, set] = useState(() => initial || defaults());
  const [templateName, rename] = useState('');
  const [note, message] = useState('');
  const update = (patch) => {
    set({ ...r, ...patch });
    message('');
  };
  const nine = r.mode === 'nine',
    race = r.mode === 'race';
  const count = (n) => {
    const names = Array.from({ length: n }, (_, i) => r.names[i] ?? '球友 ' + 'ABCD'[i]);
    update({ names, first: r.first < n ? r.first : 0 });
  };
  const switchTo = (mode) => {
    if (r.mode === mode) return;
    const next = defaults(mode);
    next.names = mode === 'nine' ? r.names : r.names.slice(0, 2);
    next.first = r.first < next.names.length ? r.first : 0;
    set(next);
    message('');
  };
  let error;
  try {
    checkRules(r);
  } catch (e) {
    error = e.message;
  }
  const order = r.names.map((_, i) => r.names[(i + r.first) % r.names.length]);
  const clean = () => ({ ...r, names: r.names.map((s) => s.trim()) });
  const example = nine
    ? order[0] +
      ' 普胜，若只选 ' +
      order[1] +
      ' 扣分，双方分别 +' +
      r.values.普胜 +
      '、−' +
      r.values.普胜 +
      '。'
    : race
      ? '让局计入总局数，实际胜局另计。'
      : r.mode === 'balls'
        ? '若败方剩 3 球，胜方得 ' + (r.base + r.per * 3) + ' 分。'
        : '每局只选一种胜法，不叠加。';
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!error) start(clean());
      }}
    >
      <div className="m-head">
        <h1>新建对局</h1>
        {cancel && (
          <button className="btn" type="button" onClick={cancel}>
            取消
          </button>
        )}
      </div>
      {templates.length > 0 && (
        <div className="m-templates">
          <select
            aria-label="常用模板"
            value=""
            onChange={(e) => {
              const t = templates.find((x) => x.id === e.target.value);
              if (t) {
                set(t.rules);
                rename(t.name);
                message('已套用 ' + t.name);
              }
            }}
          >
            <option value="">套用常用模板</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {modes[t.rules.mode]}
              </option>
            ))}
          </select>
          {templates.map((t) => (
            <button
              className="m-link"
              key={t.id}
              type="button"
              onClick={() => {
                if (confirm('删除模板“' + t.name + '”？')) remove(t.id);
              }}
            >
              删除 {t.name}
            </button>
          ))}
        </div>
      )}
      <div className="m-grid">
        <section className="m-card">
          <h2>选择玩法</h2>
          <div className="m-games">
            {[true, false].map((flag) => (
              <button
                key={String(flag)}
                type="button"
                aria-pressed={nine === flag}
                onClick={() => switchTo(flag ? 'nine' : 'race')}
              >
                <Ball n={flag ? 9 : 8} />
                {flag ? '9 球追分' : '黑八'}
              </button>
            ))}
          </div>
          {!nine && (
            <Choice
              label="黑八计分"
              items={[
                ['race', '按赢局'],
                ['balls', '按剩球'],
                ['finish', '按胜法'],
              ]}
              value={r.mode}
              change={switchTo}
            />
          )}
          <div className="m-head">
            <h2>球员与顺序</h2>
            {nine && (
              <Choice
                label="人数"
                items={[2, 3, 4].map((n) => [n, n + ' 人'])}
                value={r.names.length}
                change={count}
              />
            )}
          </div>
          {r.names.map((name, i) => (
            <div className="m-seat" key={i}>
              <b>{i + 1}</b>
              <input
                aria-label={'玩家 ' + (i + 1)}
                maxLength={12}
                value={name}
                onFocus={(e) => e.target.select()}
                onChange={(e) =>
                  update({ names: r.names.map((v, j) => (i === j ? e.target.value : v)) })
                }
              />
              <button type="button" aria-pressed={r.first === i} onClick={() => update({ first: i })}>
                {r.first === i ? '首局开球' : '设为开球'}
              </button>
            </div>
          ))}
          <p className="m-muted">按名单循环换手，每局轮流开球。结算时可以另选下局开球人。</p>
        </section>
        <section className="m-card">
          <h2>本桌规则</h2>
          {race ? (
            <>
              <NumberField
                title="抢几局"
                value={r.target}
                min={1}
                max={9999}
                change={(target) => update({ target })}
              />
              <div className="m-fields">
                {r.handicap.map((v, i) => (
                  <NumberField
                    key={i}
                    title={(r.names[i] || '球友') + ' 起始局数'}
                    value={v}
                    max={r.target - 1}
                    change={(x) => update({ handicap: r.handicap.map((n, j) => (i === j ? x : n)) })}
                  />
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="m-fields">
                {r.mode === 'balls' ? (
                  <>
                    <NumberField title="基础分" value={r.base} change={(base) => update({ base })} />
                    <NumberField
                      title="每球分值"
                      value={r.per}
                      min={1}
                      change={(per) => update({ per })}
                    />
                  </>
                ) : (
                  Object.entries(r.values).map(([k, v]) => (
                    <NumberField
                      title={k}
                      key={k}
                      value={v}
                      min={1}
                      change={(x) => update({ values: { ...r.values, [k]: x } })}
                    />
                  ))
                )}
              </div>
              {nine ? (
                <p className="m-muted">以上为每名扣分人的预设分值。每局手选得失分人，分值可单独改。</p>
              ) : (
                <Choice
                  label="积分方式"
                  items={[
                    [false, '胜方累加'],
                    [true, '双方加减'],
                  ]}
                  value={r.transfer}
                  change={(transfer) => update({ transfer })}
                />
              )}
              <h3>结束条件</h3>
              <Choice
                label="结束条件"
                items={[
                  ['manual', '手动结束'],
                  ['rounds', '固定局数'],
                  ['score', '目标分'],
                ]}
                value={r.limit}
                change={(limit) => update({ limit })}
              />
              {r.limit !== 'manual' && (
                <NumberField
                  title={r.limit === 'rounds' ? '总局数' : '目标分'}
                  value={r.target}
                  min={1}
                  max={9999}
                  change={(target) => update({ target })}
                />
              )}
            </>
          )}
          <div className="m-info" aria-live="polite">
            {error ? (
              <span role="alert">{error}</span>
            ) : (
              <>
                <strong>{order.join(' → ')}</strong>
                <br />
                {describe(r)}
                <br />
                {example}
              </>
            )}
          </div>
          <details>
            <summary>保存为常用模板</summary>
            <div className="m-templates">
              <input
                aria-label="模板名"
                placeholder="模板名称"
                maxLength={20}
                value={templateName}
                onChange={(e) => rename(e.target.value)}
              />
              <button
                type="button"
                className="btn"
                disabled={!!error || !templateName.trim()}
                onClick={() => {
                  const name = templateName.trim();
                  if (templates.some((t) => t.name === name) && !confirm('替换同名模板？')) return;
                  save({ name, rules: clean(), id: crypto.randomUUID() });
                  message('已添加模板 ' + name);
                }}
              >
                保存模板
              </button>
            </div>
          </details>
          {note && <p role="status">{note}</p>}
          <button type="submit" disabled={!!error} className="btn btn-primary m-wide">
            开始对局　→
          </button>
        </section>
      </div>
    </form>
  );
}
