// Date-only keys preserve the day of practice across DST and time zone changes.
export const LOG_KEY = 'cuesight.training.v2';
export const OLD_CHECKS = 'cuesight_drill_checks_v1';
export const PROFILE = 'cuesight_player_profile_v1';
export const emptyLog = () => ({ reports: [], plans: [] });

export function localDate(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');
}
const days = (a, b) => (Date.parse(a) - Date.parse(b)) / 86400000;
export function progress(plan, date) {
  const day = days(date, plan.start);
  const week = Math.max(1, Math.min(4, Math.floor(day / 7) + 1));
  const total = plan.course.sessionBlocks.length;
  const count = (key) => plan.course.sessionBlocks.filter((_, i) => plan.checks[key]?.[i]).length;
  const completed = Object.keys(plan.checks).filter((key) => count(key) === total);
  return {
    active: !plan.archived && day >= 0 && day < 28,
    week,
    total,
    count: count(date),
    sessions: completed.filter((key) => Math.floor(days(key, plan.start) / 7) === week - 1).length,
    completed,
    goal: plan.course.profileSummary.scheduleLabel.split('（')[0],
  };
}

export function summary(result) {
  const { id, time, meta, overallScore, rankBadge, metrics, diagnostics } = result;
  return {
    id,
    time,
    hand: meta.gripSideLabel,
    version: 1,
    overallScore,
    rankBadge,
    metrics,
    diagnostics: diagnostics.slice(0, 3),
  };
}

export function withReport(log, entry) {
  if (log.reports.some((r) => r.id === entry.id)) return log;
  return { ...log, reports: [entry, ...log.reports].sort((a, b) => b.time - a.time) };
}

export function startPlan(log, course, profile, baseline, date) {
  const next = withReport(log, baseline);
  const plan = {
    id: crypto.randomUUID(),
    course,
    profile,
    start: date,
    checks: {},
    baseline: baseline.id,
  };
  return { ...next, plans: [plan, ...log.plans.map((p) => ({ ...p, archived: true }))] };
}

export function checkDrill(log, id, index, date) {
  return {
    ...log,
    plans: log.plans.map((p) => {
      if (p.id !== id || !progress(p, date).active) return p;
      const today = p.checks[date] || {};
      return { ...p, checks: { ...p.checks, [date]: { ...today, [index]: !today[index] } } };
    }),
  };
}

export function forgetReport(log, id) {
  return {
    reports: log.reports.filter((r) => r.id !== id),
    plans: log.plans.map((p) => (p.baseline === id ? { ...p, baseline: null } : p)),
  };
}

// The displayed reference target is distinct from the scoring curve.
export function measures(m) {
  const abs = (n) => (Number.isFinite(n) ? Math.abs(n) : null);
  function row(label, value, unit, low, high, target, tolerant, strict = false) {
    const ok = Number.isFinite(value);
    const distance = ok ? Math.max(0, low - value, value - high) : null;
    const onTarget = distance === 0 && (!strict || value < high);
    const state = !ok
      ? '无法比较'
      : onTarget
        ? '达到目标'
        : tolerant
          ? '容许范围内，未达目标'
          : '偏离目标';
    return { label, value: ok ? value + unit : '—', distance, onTarget, unit, target, state };
  }
  const elbow = abs(m.preImpactElbowDropCm);
  return [
    row('触球小臂角', m.forearmAngleAtImpact, '°', 88, 92, '88–92°', abs(m.forearmDeviationDeg) <= 4),
    row('触球前肘位移', elbow, ' cm', 0, 1, '≤1 cm', elbow <= 1.2),
    row('头部起伏', m.headBobCm, ' cm', 0, 0.8, '<0.8 cm', m.headBobCm <= 1.1, true),
    row('后摆停顿', m.pauseDurationSec, ' s', 0.18, 0.45, '0.18–0.45 s', m.pauseDurationSec >= 0.15),
    {
      ...row('峰值出杆速', m.peakSpeedMS, ' m/s', 0, Infinity, '随击球力度变化', true),
      distance: undefined,
      state: '仅作参考',
    },
    row(
      '送杆延伸',
      m.followThroughCm,
      ' cm',
      10,
      18,
      '10–18 cm',
      m.followThroughCm >= 8.5 && abs(m.cuePitchDriftDeg) <= 2
    ),
    row('触球速度保持率', m.velAtImpactRatio, '%', 88, 100, '≥88%', m.velAtImpactRatio >= 85),
    row('球杆仰角漂移', abs(m.cuePitchDriftDeg), '°', 0, 2, '≤2°', false),
  ];
}
export function difference(a, b) {
  if (a.value === '—' || b.value === '—') return '无法比较';
  if (a.distance === undefined) return '仅作参考';
  if (a.onTarget && b.onTarget) return '均达目标';
  const change = Number((a.distance - b.distance).toFixed(2));
  if (!change) return a.onTarget === b.onTarget ? '距离不变' : b.state;
  return (change > 0 ? '靠近 ' : '远离 ') + Math.abs(change) + b.unit;
}

export function validImpact(track, result) {
  const { impact, backswing, follow } = result.phases;
  const side = result.meta.gripSide === 'right' ? 1 : 0;
  const visible = (f) =>
    [0, 11 + side, 13 + side, 15 + side].every((i) => (f.landmarks?.[i]?.visibility ?? 0) >= 0.3);
  return (
    Number.isFinite(result.overallScore) &&
    result.metrics.backswingLengthCm > 0 &&
    impact.time > backswing.time &&
    impact.time < follow.time &&
    track.frames.filter(visible).length >= Math.max(6, track.frames.length * 0.5) &&
    track.frames.some((f) => Math.abs(f.time - impact.time) < 0.05 && visible(f))
  );
}
