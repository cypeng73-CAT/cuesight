import React, { useState } from 'react';
import {
  GAME_TYPES,
  SKILL_LEVELS,
  PAIN_POINTS,
  WEEKLY_SCHEDULES,
} from '../engine/trainingPlanGenerator';

export function SkillAssessmentModal({
  open,
  onClose,
  profile,
  onSaveProfile,
  hasUserVideo,
  currentClipTitle,
  onTriggerUpload,
  onTriggerWebcam,
}) {
  const [draft, setDraft] = useState(profile);

  if (!open) return null;

  const togglePain = (painId) => {
    setDraft((prev) => {
      const exists = prev.painPoints.includes(painId);
      let next = exists ? prev.painPoints.filter((id) => id !== painId) : [...prev.painPoints, painId];
      if (next.length === 0) next = [painId];
      if (next.length > 3) next = next.slice(next.length - 3);
      return { ...prev, painPoints: next };
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSaveProfile(draft);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ width: 'min(680px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <h2>制定训练计划</h2>
          <button id="btn-close-assessment" type="button" className="btn btn-compact" onClick={onClose}>
            关闭
          </button>
        </div>

        <form onSubmit={handleSubmit} className="assessment-form">
          {/* Step 1: Confirm or Upload User's Own Stroke Video */}
          <div className="assess-step-box">
            <div className="assess-step-header">
              <span className="assess-badge">第 1 步</span>
              <strong>上传或确认你的出杆视频</strong>
            </div>
            <div className="assess-video-row">
              <span className="assess-video-status">
                {hasUserVideo
                  ? `已加载你的视频：${currentClipTitle}`
                  : `当前使用示范样本（${currentClipTitle}），建议上传你自己的侧面视频查看个人诊断`}
              </span>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  id="btn-wizard-upload"
                  type="button"
                  className="btn btn-compact btn-primary"
                  onClick={onTriggerUpload}
                >
                  {hasUserVideo ? '更换我的视频' : '上传我的打球视频'}
                </button>
                <button
                  id="btn-wizard-webcam"
                  type="button"
                  className="btn btn-compact"
                  onClick={onTriggerWebcam}
                >
                  现拍 5 秒
                </button>
              </div>
            </div>
          </div>

          {/* Step 2: Game Discipline */}
          <div className="assess-step-box">
            <div className="assess-step-header">
              <span className="assess-badge">第 2 步</span>
              <strong>你主攻的台球项目</strong>
            </div>
            <div className="option-chip-row">
              {GAME_TYPES.map((g) => (
                <button
                  key={g.id}
                  id={`opt-game-${g.id}`}
                  type="button"
                  className={`choice-chip ${draft.gameType === g.id ? 'selected' : ''}`}
                  onClick={() => setDraft((p) => ({ ...p, gameType: g.id }))}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          {/* Step 3: Self-Reported Current Skill Level */}
          <div className="assess-step-box">
            <div className="assess-step-header">
              <span className="assess-badge">第 3 步</span>
              <strong>你目前的实战水平阶段</strong>
            </div>
            <div className="level-cards-grid">
              {SKILL_LEVELS.map((lv) => (
                <button
                  key={lv.id}
                  id={`opt-level-${lv.id}`}
                  type="button"
                  className={`level-option-card ${draft.skillLevel === lv.id ? 'selected' : ''}`}
                  onClick={() => setDraft((p) => ({ ...p, skillLevel: lv.id }))}
                >
                  <div className="level-option-title">{lv.label}</div>
                  <div className="level-option-desc">{lv.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Step 4: Match Pain Points (Multi-select up to 3) */}
          <div className="assess-step-box">
            <div className="assess-step-header">
              <span className="assess-badge">第 4 步</span>
              <strong>实战中最困扰你的痛点（可选 1~3 项）</strong>
            </div>
            <div className="option-chip-row">
              {PAIN_POINTS.map((pp) => {
                const active = draft.painPoints.includes(pp.id);
                return (
                  <button
                    key={pp.id}
                    id={`opt-pain-${pp.id}`}
                    type="button"
                    className={`choice-chip ${active ? 'selected' : ''}`}
                    onClick={() => togglePain(pp.id)}
                  >
                    {pp.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 5: Weekly Practice Frequency */}
          <div className="assess-step-box">
            <div className="assess-step-header">
              <span className="assess-badge">第 5 步</span>
              <strong>每周可投入的练球时间</strong>
            </div>
            <div className="option-chip-row">
              {WEEKLY_SCHEDULES.map((ws) => (
                <button
                  key={ws.id}
                  id={`opt-sched-${ws.id}`}
                  type="button"
                  className={`choice-chip ${draft.weeklySchedule === ws.id ? 'selected' : ''}`}
                  onClick={() => setDraft((p) => ({ ...p, weeklySchedule: ws.id }))}
                >
                  {ws.label}
                </button>
              ))}
            </div>
          </div>

          <div className="assess-footer">
            <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              系统将融合视频实测短板与你的阶段目标，生成精确到分钟的专属课表
            </span>
            <button id="btn-generate-plan" type="submit" className="btn btn-primary">
              预览四周计划
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function TrainingPlanPanel({
  plan,
  checkedDrills,
  onToggleDrillCheck,
  onOpenAssessment,
  onExportPlanCard,
}) {
  const [showScoringRule, setShowScoringRule] = useState(false);

  if (!plan) return null;

  return (
    <div className="training-plan-wrap">
      {/* Profile Summary Header */}
      <div className="plan-summary-bar">
        <div>
          <div className="plan-tags-row">
            <span className="sev-tag sev-good">{plan.profileSummary.gameLabel}</span>
            <span className="sev-tag sev-medium">{plan.profileSummary.levelLabel}</span>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              {plan.profileSummary.scheduleLabel}
            </span>
          </div>
          <div style={{ fontSize: '0.77rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            阶段核心：{plan.profileSummary.focusTag}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {onOpenAssessment && (
            <button
              id="btn-edit-assessment"
              type="button"
              className="btn btn-compact"
              onClick={onOpenAssessment}
            >
              修改问卷
            </button>
          )}
          {onExportPlanCard && (
            <button
              id="btn-export-plan-png"
              type="button"
              className="btn btn-compact btn-brass"
              onClick={onExportPlanCard}
            >
              保存课表长图
            </button>
          )}
        </div>
      </div>

      {/* Coach Root-Cause Insights (Fusing Video + User Pain Points) */}
      <div className="plan-diagnosis-card">
        <div className="plan-subhead">本次训练重点</div>
        <p className="plan-calib-text">{plan.calibrationNote}</p>
        <ul className="plan-insights-list">
          {plan.rootCauseInsights.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      </div>

      {/* Timed Single-Session Practice Curriculum with Checkboxes */}
      <div className="plan-blocks-section">
        <div className="plan-subhead" style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>单次练习　{plan.profileSummary.minutesPerSession} 分钟</span>
          {onToggleDrillCheck && <small>勾选记录今日进度</small>}
        </div>

        <div className="diag-list">
          {plan.sessionBlocks.map((blk, idx) => {
            const checked = !!checkedDrills[idx];
            return (
              <div
                key={idx}
                className={`drill-block-card ${checked ? 'drill-checked' : ''}`}
                onClick={onToggleDrillCheck ? () => onToggleDrillCheck(idx) : undefined}
                style={{ cursor: onToggleDrillCheck ? 'pointer' : 'default' }}
              >
                <div className="drill-block-top">
                  <label className="drill-check-label" onClick={(e) => e.stopPropagation()}>
                    {onToggleDrillCheck && (
                      <input
                        id={`chk-drill-${idx}`}
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleDrillCheck(idx)}
                      />
                    )}
                    <span className="drill-phase-tag">{blk.phase}</span>
                  </label>
                  <span className="tabular drill-min-badge">{blk.durationMin} 分钟</span>
                </div>

                <div className="drill-title">{blk.title}</div>
                <p className="diag-impact">
                  <strong>摆球：</strong>
                  {blk.setup}
                </p>
                <p className="diag-impact">
                  <strong>要领：</strong>
                  {blk.execution}
                </p>
                <div className="drill-pass-box">
                  <div>
                    <strong>通关标准：</strong>
                    {blk.passCriteria}
                  </div>
                  <div className="tabular drill-metric-goal">数据目标：{blk.metricTarget}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4-Week Periodized Roadmap */}
      <div className="plan-roadmap-section">
        <div className="plan-subhead">四周进阶周期路线图</div>
        <div className="roadmap-grid">
          {plan.fourWeekRoadmap.map((wk, idx) => (
            <div key={idx} className="roadmap-item">
              <div className="roadmap-week">
                <span>{wk.week}</span>
                <strong>{wk.theme}</strong>
              </div>
              <p className="diag-impact">{wk.goal}</p>
              <div className="roadmap-check">考核点：{wk.checkpoint}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Transparent Scoring Benchmark Explanation */}
      <div className="scoring-rule-disclosure">
        <button
          id="btn-toggle-scoring-basis"
          type="button"
          className="scoring-toggle-btn"
          onClick={() => setShowScoringRule((v) => !v)}
        >
          <span>评分规则说明：当前分数是基于什么标准对比出来的？</span>
          <span>{showScoringRule ? '收起' : '展开'}</span>
        </button>
        {showScoringRule && (
          <div className="scoring-rule-body">
            <p>
              1. <strong>比例尺归一化（减小拍摄远近与身高差异的影响）</strong>
              ：系统先测算画面中你自己的小臂像素长度（折算成人标准小臂约 26
              cm），抬头、掉肘和送杆位移按比例估算，受机位和姿态识别影响。
            </p>
            <p>
              2. <strong>六维参考目标与计分权重</strong>：趴姿稳定占 22%（头部起伏 &lt; 0.55cm
              满分）、触球前锁肘占 20%（仅扣触球前提前掉肘，送杆顺势下沉不扣分）、触球小臂垂直度占
              16%（90°±1.5° 满分）、发力穿透力占 16%（监测触球前是否提前减速点球）、后摆停顿节奏占
              13%（建议 0.18~0.45s）、送杆延伸占 13%（10~18cm 平直送出且无挑杆）。
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
