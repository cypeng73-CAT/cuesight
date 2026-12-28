/**
 * Renders a high-resolution 1080x1360 PNG diagnostic battle-card for sharing in billiard communities.
 */

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const chars = Array.from(text || '');
  let line = '';
  let curY = y;
  for (let i = 0; i < chars.length; i++) {
    const testLine = line + chars[i];
    if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
      ctx.fillText(line, x, curY);
      line = chars[i];
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

export function buildStrokeReportDataUrl({ report, clipTitle = '侧面出杆测试', snapshotCanvas = null }) {
  if (!report) return null;

  const W = 1080;
  const H = 1380;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Studio background
  ctx.fillStyle = '#0e1317';
  ctx.fillRect(0, 0, W, H);

  // Header bar
  ctx.fillStyle = '#151c22';
  roundRect(ctx, 44, 40, W - 88, 132, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(220, 235, 245, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#e7eef4';
  ctx.font = '700 34px "Noto Sans SC", system-ui, sans-serif';
  ctx.fillText('CueSight 杆感实验室 · 出杆诊断报告', 76, 98);

  ctx.fillStyle = '#8b9cad';
  ctx.font = '400 21px "Noto Sans SC", system-ui, sans-serif';
  const dateStr = new Date().toLocaleDateString('zh-CN');
  ctx.fillText(
    `样本：${clipTitle}  ·  ${report.meta.gripSideLabel}  ·  ${dateStr}`,
    76,
    138
  );

  // Score badge in header
  const gradeColor =
    report.overallScore >= 85 ? '#35b890' : report.overallScore >= 70 ? '#e8a938' : '#e05d48';
  ctx.fillStyle = gradeColor;
  ctx.font = '700 62px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${report.overallScore}`, W - 148, 118);

  ctx.fillStyle = '#9aaab9';
  ctx.font = '600 22px "Noto Sans SC", sans-serif';
  ctx.fillText(`/${report.rankBadge.grade}级`, W - 74, 116);
  ctx.textAlign = 'left';

  // Snapshot + Radar two-column row
  const rowY = 198;
  const rowH = 420;

  // Left: Video / Impact Frame Snapshot
  ctx.fillStyle = '#141b21';
  roundRect(ctx, 44, rowY, 550, rowH, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(220, 235, 245, 0.08)';
  ctx.stroke();

  if (snapshotCanvas) {
    ctx.save();
    roundRect(ctx, 58, rowY + 52, 522, rowH - 68, 10);
    ctx.clip();
    const scale = Math.min(522 / snapshotCanvas.width, (rowH - 68) / snapshotCanvas.height);
    const dw = snapshotCanvas.width * scale;
    const dh = snapshotCanvas.height * scale;
    const dx = 58 + (522 - dw) * 0.5;
    const dy = rowY + 52 + (rowH - 68 - dh) * 0.5;
    ctx.fillStyle = '#090d10';
    ctx.fillRect(58, rowY + 52, 522, rowH - 68);
    ctx.drawImage(snapshotCanvas, dx, dy, dw, dh);
    ctx.restore();
  }

  ctx.fillStyle = '#c8d6e2';
  ctx.font = '600 20px "Noto Sans SC", sans-serif';
  ctx.fillText('触球瞬间骨骼与辅助线定格', 64, rowY + 36);

  // Right: 6D Radar Hexagon
  const radarBoxX = 616;
  const radarBoxW = W - 44 - radarBoxX;
  ctx.fillStyle = '#141b21';
  roundRect(ctx, radarBoxX, rowY, radarBoxW, rowH, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(220, 235, 245, 0.08)';
  ctx.stroke();

  ctx.fillStyle = '#c8d6e2';
  ctx.font = '600 20px "Noto Sans SC", sans-serif';
  ctx.fillText('六维基本功雷达', radarBoxX + 24, rowY + 36);

  const cx = radarBoxX + radarBoxW / 2;
  const cy = rowY + 232;
  const maxR = 122;
  const items = report.radar;

  for (const ring of [0.33, 0.66, 1.0]) {
    ctx.beginPath();
    items.forEach((_, idx) => {
      const ang = -Math.PI / 2 + (idx * Math.PI * 2) / items.length;
      const px = cx + Math.cos(ang) * maxR * ring;
      const py = cy + Math.sin(ang) * maxR * ring;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(200, 218, 232, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Filled polygon
  ctx.beginPath();
  items.forEach((item, idx) => {
    const ang = -Math.PI / 2 + (idx * Math.PI * 2) / items.length;
    const r = (item.score / 100) * maxR;
    const px = cx + Math.cos(ang) * r;
    const py = cy + Math.sin(ang) * r;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(53, 184, 144, 0.24)';
  ctx.fill();
  ctx.strokeStyle = '#35b890';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  items.forEach((item, idx) => {
    const ang = -Math.PI / 2 + (idx * Math.PI * 2) / items.length;
    const lx = cx + Math.cos(ang) * (maxR + 36);
    const ly = cy + Math.sin(ang) * (maxR + 30);
    ctx.fillStyle = '#dce6ef';
    ctx.font = '600 17px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${item.label} ${item.score}`, lx, ly + 6);
  });
  ctx.textAlign = 'left';

  // Core Metrics Grid (6 tiles, 3x2)
  const gridY = 644;
  const m = report.metrics;
  const metricCards = [
    { label: '触球小臂夹角', val: `${m.forearmAngleAtImpact}°`, ref: '标准 88°~92°' },
    { label: '触球前大臂位移', val: `${Math.abs(m.preImpactElbowDropCm).toFixed(1)} cm`, ref: '标准 < 1.0 cm' },
    { label: '击球期头部起伏', val: `${m.headBobCm.toFixed(1)} cm`, ref: '标准 < 0.8 cm' },
    { label: '后摆顶点停顿', val: `${m.pauseDurationSec.toFixed(2)} s`, ref: '标准 0.18~0.45 s' },
    { label: '出杆峰值速度', val: `${m.peakSpeedMS.toFixed(2)} m/s`, ref: `运杆 ${m.warmUpStrokes} 次` },
    { label: '触球后送杆延伸', val: `${m.followThroughCm.toFixed(1)} cm`, ref: '标准 10~18 cm' },
  ];

  const cardW = (W - 88 - 32) / 3;
  const cardH = 122;
  metricCards.forEach((mc, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 44 + col * (cardW + 16);
    const y = gridY + row * (cardH + 16);

    ctx.fillStyle = '#141b21';
    roundRect(ctx, x, y, cardW, cardH, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(220, 235, 245, 0.08)';
    ctx.stroke();

    ctx.fillStyle = '#8b9cad';
    ctx.font = '500 18px "Noto Sans SC", sans-serif';
    ctx.fillText(mc.label, x + 22, y + 36);

    ctx.fillStyle = '#eef4f8';
    ctx.font = '700 32px "JetBrains Mono", monospace';
    ctx.fillText(mc.val, x + 22, y + 78);

    ctx.fillStyle = '#6c7e90';
    ctx.font = '400 16px "Noto Sans SC", sans-serif';
    ctx.fillText(mc.ref, x + 22, y + 106);
  });

  // Coaching Prescription Section
  const diagY = 934;
  ctx.fillStyle = '#141b21';
  roundRect(ctx, 44, diagY, W - 88, 396, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(220, 235, 245, 0.08)';
  ctx.stroke();

  ctx.fillStyle = '#e7eef4';
  ctx.font = '700 24px "Noto Sans SC", sans-serif';
  ctx.fillText('核心诊断与训练处方', 74, diagY + 46);

  let curY = diagY + 90;
  report.diagnostics.slice(0, 2).forEach((d, idx) => {
    const tagColor = d.severity === 'high' ? '#e05d48' : d.severity === 'medium' ? '#e8a938' : '#35b890';
    ctx.fillStyle = tagColor;
    ctx.font = '700 21px "Noto Sans SC", sans-serif';
    ctx.fillText(`${idx + 1}. ${d.title}`, 74, curY);
    curY += 32;

    ctx.fillStyle = '#9fb0c1';
    ctx.font = '400 18px "Noto Sans SC", sans-serif';
    curY = wrapText(ctx, d.impact, 74, curY, W - 156, 26);
    curY += 4;

    ctx.fillStyle = '#cfe5dd';
    ctx.font = '500 18px "Noto Sans SC", sans-serif';
    curY = wrapText(ctx, d.drill, 74, curY, W - 156, 26);
    curY += 22;
  });

  const filename = `CueSight-台球动作诊断-${dateStr.replace(/\//g, '-')}.png`;
  const dataUrl = canvas.toDataURL('image/png');
  return { dataUrl, filename };
}

/**
 * Renders a 1080x1480 PNG shareable/saveable Training Plan Card for players to keep on their phone at the pool hall.
 */
export function buildTrainingPlanDataUrl({ plan, report, clipTitle = '我的动作样本' }) {
  if (!plan || !report) return null;

  const W = 1080;
  const H = 1480;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0e1317';
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.fillStyle = '#151d24';
  roundRect(ctx, 42, 36, W - 84, 138, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(220, 235, 245, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#eef4f8';
  ctx.font = '700 33px "Noto Sans SC", system-ui, sans-serif';
  ctx.fillText('CueSight 专属台球周期训练课表', 72, 92);

  ctx.fillStyle = '#5ae0b5';
  ctx.font = '500 20px "Noto Sans SC", system-ui, sans-serif';
  ctx.fillText(
    `${plan.profileSummary.gameLabel} · ${plan.profileSummary.levelLabel} · ${plan.profileSummary.scheduleLabel}`,
    72,
    134
  );

  ctx.fillStyle = '#f0b440';
  ctx.font = '700 36px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`基线 ${report.overallScore}分`, W - 72, 106);
  ctx.fillStyle = '#8b9cad';
  ctx.font = '400 17px "Noto Sans SC", sans-serif';
  ctx.fillText(`样本: ${clipTitle.slice(0, 12)}`, W - 72, 138);
  ctx.textAlign = 'left';

  // Root-cause Diagnosis Box
  let y = 198;
  ctx.fillStyle = '#141b21';
  roundRect(ctx, 42, y, W - 84, 196, 16);
  ctx.fill();

  ctx.fillStyle = '#f0b440';
  ctx.font = '700 22px "Noto Sans SC", sans-serif';
  ctx.fillText('教练会诊与痛点破案', 70, y + 40);

  ctx.fillStyle = '#c8d6e2';
  ctx.font = '400 18px "Noto Sans SC", sans-serif';
  let ty = wrapText(ctx, plan.calibrationNote, 70, y + 74, W - 140, 26);
  if (plan.rootCauseInsights[0]) {
    ctx.fillStyle = '#9fd8c4';
    wrapText(ctx, plan.rootCauseInsights[0], 70, ty + 8, W - 140, 25);
  }

  // Single-Session Timed Curriculum (3 blocks)
  y = 418;
  ctx.fillStyle = '#eef4f8';
  ctx.font = '700 24px "Noto Sans SC", sans-serif';
  ctx.fillText(`单次练球标准课表（共 ${plan.profileSummary.minutesPerSession} 分钟）`, 48, y);
  y += 20;

  plan.sessionBlocks.forEach((blk) => {
    ctx.fillStyle = '#141b21';
    roundRect(ctx, 42, y, W - 84, 212, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(220, 235, 245, 0.08)';
    ctx.stroke();

    ctx.fillStyle = '#35b890';
    ctx.font = '700 19px "Noto Sans SC", sans-serif';
    ctx.fillText(`${blk.phase}  [${blk.durationMin} 分钟]`, 68, y + 36);

    ctx.fillStyle = '#eef4f8';
    ctx.font = '700 22px "Noto Sans SC", sans-serif';
    ctx.fillText(blk.title, 68, y + 68);

    ctx.fillStyle = '#9fb0c1';
    ctx.font = '400 17px "Noto Sans SC", sans-serif';
    let cy = wrapText(ctx, `练法：${blk.execution}`, 68, y + 100, W - 136, 24);

    ctx.fillStyle = '#f2c15e';
    ctx.font = '600 17px "Noto Sans SC", sans-serif';
    wrapText(ctx, `通关标准：${blk.passCriteria}`, 68, cy + 6, W - 136, 24);

    y += 226;
  });

  // 4-Week Milestones Footer
  ctx.fillStyle = '#141b21';
  roundRect(ctx, 42, y + 4, W - 84, 296, 14);
  ctx.fill();

  ctx.fillStyle = '#eef4f8';
  ctx.font = '700 22px "Noto Sans SC", sans-serif';
  ctx.fillText('四周进阶周期目标', 68, y + 42);

  let wy = y + 74;
  plan.fourWeekRoadmap.forEach((wk) => {
    ctx.fillStyle = '#5ae0b5';
    ctx.font = '700 18px "Noto Sans SC", sans-serif';
    ctx.fillText(`${wk.week} · ${wk.theme}`, 68, wy);
    ctx.fillStyle = '#9fb0c1';
    ctx.font = '400 16px "Noto Sans SC", sans-serif';
    ctx.fillText(wk.checkpoint, 68, wy + 24);
    wy += 54;
  });

  const dateStr = new Date().toLocaleDateString('zh-CN').replace(/\//g, '-');
  return {
    dataUrl: canvas.toDataURL('image/png'),
    filename: `CueSight-专属训练计划-${dateStr}.png`,
  };
}
