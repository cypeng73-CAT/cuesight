import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeBilliardsStroke } from '../src/engine/strokeAnalyzer.js';
import {
  generateTrainingPlan,
  DEFAULT_PLAYER_PROFILE,
  WEEKLY_SCHEDULES,
} from '../src/engine/trainingPlanGenerator.js';
import { buildCoachContext, createDefaultAiSettings } from '../src/engine/aiAssistant.js';
import {
  progress,
  summary,
  withReport,
  emptyLog,
  startPlan,
  checkDrill,
  forgetReport,
  measures,
  difference,
  validImpact,
} from '../src/engine/trainingLog.js';

const samples = JSON.parse(readFileSync(new URL('../public/demos/demo_tracks.json', import.meta.url)));
const report = { ...analyzeBilliardsStroke(samples.amateur_faults), id: 'first', time: 1 };
const baseline = summary(report);
const course = generateTrainingPlan(report);
const initial = () => startPlan(emptyLog(), course, DEFAULT_PLAYER_PROFILE, baseline, '2026-12-30');

test('legacy demo scores and valid impact', () => {
  for (const [id, expected] of Object.entries({
    pro_standard: 97,
    amateur_faults: 61,
    poke_stroke: 85,
  })) {
    const result = analyzeBilliardsStroke(samples[id]);
    assert.equal(result.overallScore, expected);
    assert.ok(validImpact(samples[id], result));
    assert.ok(!validImpact({ frames: [] }, result));
    assert.ok(
      !validImpact({ frames: samples[id].frames.map((f) => ({ ...f, landmarks: null })) }, result)
    );
  }
});
test('timed blocks match all schedules', () => {
  for (const option of WEEKLY_SCHEDULES) {
    const plan = generateTrainingPlan(report, { ...DEFAULT_PLAYER_PROFILE, weeklySchedule: option.id });
    assert.equal(
      plan.sessionBlocks.reduce((n, b) => n + b.durationMin, 0),
      option.minutesPerSession
    );
    assert.equal(plan.fourWeekRoadmap.length, 4);
  }
});
test('undo, midnight, week boundary and expiry', () => {
  const first = initial(),
    id = first.plans[0].id;
  const tick = (log, i) => checkDrill(log, id, i, '2026-12-30');
  const done = [0, 1, 2].reduce(tick, first);
  assert.equal(progress(done.plans[0], '2026-12-30').sessions, 1);
  assert.equal(progress(tick(done, 0).plans[0], '2026-12-30').sessions, 0);
  assert.equal(progress(tick(tick(done, 0), 0).plans[0], '2026-12-30').sessions, 1);
  assert.equal(progress(done.plans[0], '2026-12-31').count, 0);
  assert.equal(progress(done.plans[0], '2027-01-06').sessions, 0);
  assert.equal(progress(done.plans[0], '2027-01-06').week, 2);
  assert.equal(progress(done.plans[0], '2027-01-26').active, true);
  assert.equal(progress(done.plans[0], '2027-01-27').active, false);
  assert.deepEqual(checkDrill(done, id, 0, '2027-01-27'), done);
});
test('do not duplicate, rewrite or lose progress when replacing a plan or removing a baseline', () => {
  const first = initial();
  const checked = checkDrill(first, first.plans[0].id, 0, '2026-12-30');
  const next = startPlan(
    withReport(checked, baseline),
    course,
    DEFAULT_PLAYER_PROFILE,
    baseline,
    '2027-01-01'
  );
  assert.equal(next.reports.length, 1);
  assert.equal(next.plans[1].archived, true);
  assert.deepEqual(next.plans[1].checks, checked.plans[0].checks);
  assert.deepEqual(next.plans[0].checks, {});
  const cleared = forgetReport(next, 'first');
  assert.ok(cleared.plans.every((p) => !p.baseline));
  assert.deepEqual(cleared.plans[1].checks, checked.plans[0].checks);
});
test('direction is relative to the target interval, speed alone is neutral', () => {
  const a = measures({ forearmAngleAtImpact: 96, headBobCm: 0.9, peakSpeedMS: 2 });
  const b = measures({ forearmAngleAtImpact: 93, peakSpeedMS: 3 });
  assert.equal(difference(a[0], b[0]), '靠近 3°');
  assert.equal(difference(a[4], b[4]), '仅作参考');
  assert.equal(a[2].state, '容许范围内，未达目标');
  assert.equal(difference(a[2], b[2]), '无法比较');
});
test('no video, raw timeline, filename or implicit plan in persisted or AI data', () => {
  const payload = { ...report, clipTitle: 'private-filename', video: 'blob:private' };
  for (const obj of [
    summary(payload),
    buildCoachContext({ report: payload, clipTitle: payload.clipTitle }),
  ]) {
    assert.doesNotMatch(
      JSON.stringify(obj),
      /private-filename|blob:private|landmarks|timeline|四周路线/
    );
  }
  assert.equal(createDefaultAiSettings().remember, false);
});
