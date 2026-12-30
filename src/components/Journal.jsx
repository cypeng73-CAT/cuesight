import { useState, useEffect, useRef } from 'react';
import { measures, difference, progress, forgetReport } from '../engine/trainingLog';
import { TrainingPlanPanel } from './TrainingPlanStudio';

export function Sheet({ title, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog className="sheet modal-card" ref={ref} aria-label={title} onCancel={close}>
      <header className="modal-header">
        <h2>{title}</h2>
        <button className="btn" onClick={close}>
          关闭
        </button>
      </header>
      {children}
    </dialog>
  );
}

const stamp = (r) =>
  !r
    ? '已删除'
    : new Date(r.time).toLocaleString('zh-CN', { hour12: false }) + '　' + r.overallScore + ' 分';
export function Compare({ entries, baseline, current }) {
  const [ids, setIds] = useState([baseline, current?.id]);
  const [agree, setAgree] = useState(false);
  const newer =
    entries.find((r) => r.id === ids[1]) || entries.find((r) => r.id !== baseline) || entries[0];
  const options = entries.filter((r) => r.id !== newer?.id);
  const older = options.find((r) => r.id === ids[0]) || options[0];
  if (!older) return <p>再完成一次测评，即可比较两杆。</p>;
  const same =
    older.version && older.version === newer.version && older.hand && older.hand === newer.hand;
  const before = measures(older.metrics);
  return (
    <section className="compare">
      <h3>两杆对比</h3>
      {[older, newer].map((r, i) => (
        <label key={i}>
          {i ? '复测' : '基线'}
          <select
            value={r.id}
            onChange={(e) => {
              const next = [...ids];
              next[1 - i] = i ? older.id : newer.id;
              next[i] = e.target.value;
              if (next[1 - i] === next[i]) next[1 - i] = r.id;
              setIds(next);
              setAgree(false);
            }}
          >
            {entries.map((x) => (
              <option key={x.id} value={x.id}>
                {stamp(x)} {x.hand}
              </option>
            ))}
          </select>
        </label>
      ))}
      {same ? (
        <label>
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          两杆类型相同，机位和力度相近
        </label>
      ) : (
        <p>持杆手或评分版本不同，仅并列展示。</p>
      )}
      <table>
        <thead>
          <tr>
            <th>指标</th>
            <th>基线</th>
            <th>复测</th>
            {same && agree && <th>相对目标</th>}
          </tr>
        </thead>
        <tbody>
          {measures(newer.metrics).map((m, i) => (
            <tr key={m.label}>
              <td>
                {m.label}
                {agree && same && <small>{m.target}</small>}
              </td>
              <td>{before[i].value}</td>
              <td>{m.value}</td>
              {same && agree && <td>{difference(before[i], m)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <small>
        仅供单次参考。{current ? '当前结果不会自动保存或替换基线。' : '可切换日期选择其他测评。'}
      </small>
    </section>
  );
}

export function Journal({
  log,
  commit,
  date,
  legacy,
  clear,
  baseline,
  current,
  close,
  retest,
  warning,
}) {
  const entries = current ? [current, ...log.reports.filter((r) => r.id !== current.id)] : log.reports;
  return (
    <Sheet title={current ? '复测结果' : '本机历史'} close={close}>
      {warning}
      {entries.length > 0 && (
        <Compare
          key={entries.map((e) => e.id).join()}
          entries={entries}
          current={current}
          baseline={baseline}
        />
      )}
      <h3>测评记录　{log.reports.length}</h3>
      <p>仅保存在此浏览器，不含视频。回放需重新选片，清除浏览器数据后无法恢复。</p>
      {log.reports.map((r) => (
        <details key={r.id}>
          <summary>
            {stamp(r)}　{r.hand}
            <small>{r.diagnostics[0]?.title}</small>
          </summary>
          {measures(r.metrics).map((m) => (
            <p className="pair" key={m.label}>
              {m.label}
              <b>{m.value}</b>
            </p>
          ))}
          {r.diagnostics.map((d) => (
            <p key={d.id}>{d.drill}</p>
          ))}
          <button
            className="btn danger"
            onClick={() => {
              if (confirm('删除此测评？关联计划将失去基线，打卡仍保留。'))
                commit(forgetReport(log, r.id));
            }}
          >
            删除测评
          </button>
        </details>
      ))}
      <button className="btn" onClick={retest}>
        选择视频复测
      </button>
      <h3>训练计划　{log.plans.length}</h3>
      {log.plans.map((p) => {
        const state = progress(p, date);
        return (
          <details key={p.id}>
            <summary>
              {p.start}　{state.active ? '进行中' : p.archived ? '已归档' : '已结束'}　完成{' '}
              {state.completed.length} 次
            </summary>
            <p>
              {p.baseline
                ? '基线测评 ' + stamp(log.reports.find((r) => r.id === p.baseline))
                : '已解除基线关联'}
            </p>
            {Object.entries(p.checks).map(([day, checks]) => (
              <p key={day}>
                {day}　完成 {Object.values(checks).filter(Boolean).length} / {state.total} 项
              </p>
            ))}
            <TrainingPlanPanel plan={p.course} checkedDrills={p.checks[date] || {}} />
            <button
              className="btn danger"
              onClick={() => {
                if (confirm('删除计划和该计划全部打卡？测评记录将保留。'))
                  commit({ ...log, plans: log.plans.filter((x) => x.id !== p.id) });
              }}
            >
              删除计划
            </button>
          </details>
        );
      })}
      {legacy.length > 0 && <p>旧版进度（无日期，未计入今天）　已完成第 {legacy.join('、')} 项</p>}
      <button className="btn danger" onClick={clear}>
        清空 CueSight 本机数据
      </button>
    </Sheet>
  );
}
