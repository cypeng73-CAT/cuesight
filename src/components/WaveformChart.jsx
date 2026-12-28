import React, { useEffect, useRef, useState } from 'react';

function readChartColors() {
  const css = getComputedStyle(document.documentElement);
  const tok = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  return {
    axis: tok('--chart-axis', '#6f8294'),
    grid: tok('--chart-grid', 'rgba(210, 225, 238, 0.14)'),
    playhead: tok('--chart-playhead', '#f4f8fb'),
    velocity: tok('--chart-velocity', '#35b890'),
    velocityFill: tok('--chart-velocity-fill', 'rgba(53, 184, 144, 0.18)'),
    axial: tok('--chart-axial', 'rgba(56, 189, 228, 0.8)'),
    head: tok('--chart-head', '#e25b45'),
    elbow: tok('--chart-elbow', '#f0b440'),
    warn: tok('--chart-warn', 'rgba(226, 91, 69, 0.45)'),
    phaseAddress: tok('--chart-phase-address', 'rgba(160, 180, 198, 0.35)'),
    phaseBackswing: tok('--chart-phase-backswing', 'rgba(56, 189, 228, 0.6)'),
    phaseImpact: tok('--chart-phase-impact', 'rgba(240, 180, 64, 0.85)'),
    phaseFollow: tok('--chart-phase-follow', 'rgba(53, 184, 144, 0.65)'),
  };
}

export default function WaveformChart({ report, currentTime, theme, onSeek }) {
  const [chartMode, setChartMode] = useState('velocity'); // 'velocity' | 'stability'
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const isDraggingRef = useRef(false);

  const seekFromClientX = (clientX) => {
    const wrap = wrapRef.current;
    if (!wrap || !report?.timeline?.length) return;
    const rect = wrap.getBoundingClientRect();
    const padL = 44;
    const padR = 16;
    const plotW = Math.max(10, rect.width - padL - padR);
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left - padL) / plotW));
    const t0 = report.timeline[0].time;
    const t1 = report.timeline[report.timeline.length - 1].time;
    onSeek(t0 + ratio * (t1 - t0));
  };

  useEffect(() => {
    const draw = () => {
      const wrap = wrapRef.current;
      const canvas = canvasRef.current;
      if (!wrap || !canvas || !report?.timeline?.length) return;

      const C = readChartColors();

      const dpr = window.devicePixelRatio || 1;
      const W = wrap.clientWidth;
      const H = wrap.clientHeight;
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
      }

      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const tl = report.timeline;
      const t0 = tl[0].time;
      const t1 = Math.max(t0 + 0.01, tl[tl.length - 1].time);
      const padL = 44;
      const padR = 16;
      const padT = 22;
      const padB = 22;
      const plotW = Math.max(20, W - padL - padR);
      const plotH = Math.max(20, H - padT - padB);

      const xOf = (t) => padL + ((t - t0) / (t1 - t0)) * plotW;

      // Phase vertical reference markers
      const phaseList = [
        { key: 'address', color: C.phaseAddress, short: '架杆' },
        { key: 'backswing', color: C.phaseBackswing, short: '后摆顶点' },
        { key: 'impact', color: C.phaseImpact, short: '触球' },
        { key: 'follow', color: C.phaseFollow, short: '送杆终点' },
      ];

      let prevLabelX = -999;
      let prevRow = 0;
      phaseList.forEach((p) => {
        const ph = report.phases[p.key];
        if (!ph) return;
        const px = xOf(ph.time);
        const lx = clampX(px, padL + 18, W - padR - 22);
        const row = Math.abs(lx - prevLabelX) < 52 ? 1 - prevRow : 0;
        prevLabelX = lx;
        prevRow = row;

        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(px, padT - 2);
        ctx.lineTo(px, padT + plotH);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = p.color;
        ctx.font = '600 11px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(p.short, lx, row === 0 ? 12 : 22);
        ctx.restore();
      });

      if (chartMode === 'velocity') {
        const vels = tl.map((f) => f.velocityMS);
        const axials = tl.map((f) => f.axialCm);
        const minV = Math.min(-0.6, ...vels);
        const maxV = Math.max(1.2, ...vels) * 1.1;
        const yOfV = (v) => padT + plotH - ((v - minV) / (maxV - minV)) * plotH;

        const minS = Math.min(-8, ...axials);
        const maxS = Math.max(8, ...axials) * 1.08;
        const yOfS = (s) => padT + plotH - ((s - minS) / (maxS - minS)) * plotH;

        // Zero speed baseline
        const zeroY = yOfV(0);
        ctx.strokeStyle = C.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, zeroY);
        ctx.lineTo(padL + plotW, zeroY);
        ctx.stroke();

        ctx.fillStyle = C.axis;
        ctx.font = '500 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${maxV.toFixed(1)}`, padL - 6, padT + 8);
        ctx.fillText('0.0', padL - 6, zeroY + 4);
        ctx.fillText('m/s', padL - 6, padT + plotH);

        // Filled velocity curve
        ctx.beginPath();
        ctx.moveTo(xOf(tl[0].time), zeroY);
        tl.forEach((f) => ctx.lineTo(xOf(f.time), yOfV(f.velocityMS)));
        ctx.lineTo(xOf(tl[tl.length - 1].time), zeroY);
        ctx.closePath();
        ctx.fillStyle = C.velocityFill;
        ctx.fill();

        ctx.beginPath();
        tl.forEach((f, i) => {
          const px = xOf(f.time);
          const py = yOfV(f.velocityMS);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = C.velocity;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Axial wrist position curve (cyan)
        ctx.beginPath();
        tl.forEach((f, i) => {
          const px = xOf(f.time);
          const py = yOfS(f.axialCm);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = C.axial;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        // Head Lift (cm) vs Elbow Drop (cm)
        const vals = tl.flatMap((f) => [f.headLiftCm, f.elbowDropCm, -1.5, 2.5]);
        const minC = Math.min(...vals) - 0.4;
        const maxC = Math.max(...vals) + 0.5;
        const yOfC = (c) => padT + plotH - ((c - minC) / (maxC - minC)) * plotH;

        const zeroY = yOfC(0);
        ctx.strokeStyle = C.grid;
        ctx.beginPath();
        ctx.moveTo(padL, zeroY);
        ctx.lineTo(padL + plotW, zeroY);
        ctx.stroke();

        // +1.5cm warning line
        const warnY = yOfC(1.5);
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = C.warn;
        ctx.beginPath();
        ctx.moveTo(padL, warnY);
        ctx.lineTo(padL + plotW, warnY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = C.axis;
        ctx.font = '500 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText('+1.5', padL - 6, warnY + 4);
        ctx.fillText('0.0', padL - 6, zeroY + 4);
        ctx.fillText('cm', padL - 6, padT + plotH);

        // Head lift curve (coral)
        ctx.beginPath();
        tl.forEach((f, i) => {
          const px = xOf(f.time);
          const py = yOfC(f.headLiftCm);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = C.head;
        ctx.lineWidth = 2.1;
        ctx.stroke();

        // Elbow drop curve (brass)
        ctx.beginPath();
        tl.forEach((f, i) => {
          const px = xOf(f.time);
          const py = yOfC(f.elbowDropCm);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = C.elbow;
        ctx.lineWidth = 2.0;
        ctx.stroke();
      }

      // Time ticks along bottom
      ctx.fillStyle = C.axis;
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${t0.toFixed(2)}s`, padL, H - 5);
      ctx.textAlign = 'right';
      ctx.fillText(`${t1.toFixed(2)}s`, W - padR, H - 5);

      // Active playhead cursor
      const curX = xOf(Math.max(t0, Math.min(t1, currentTime)));
      ctx.strokeStyle = C.playhead;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(curX, padT - 4);
      ctx.lineTo(curX, padT + plotH + 2);
      ctx.stroke();

      ctx.fillStyle = C.playhead;
      ctx.beginPath();
      ctx.arc(curX, padT - 4, 3.5, 0, Math.PI * 2);
      ctx.fill();
    };

    draw();
    window.addEventListener('resize', draw);
    return () => window.removeEventListener('resize', draw);
  }, [report, currentTime, chartMode, theme]);

  return (
    <div className="waveform-section">
      <div className="waveform-header">
        <span className="waveform-title">
          {chartMode === 'velocity'
            ? '绿线：出杆速度 (m/s)  ·  青线：手腕运杆轨迹 (cm)  — 拖动波形逐帧复盘'
            : '红线：头部上抬幅度 (cm)  ·  金线：大臂手肘下沉 (cm)  — 虚线为 1.5cm 警戒线'}
        </span>
        <div className="speed-group">
          <button
            id="tab-waveform-velocity"
            type="button"
            className={`speed-btn ${chartMode === 'velocity' ? 'active' : ''}`}
            onClick={() => setChartMode('velocity')}
          >
            杆速与运杆节奏
          </button>
          <button
            id="tab-waveform-stability"
            type="button"
            className={`speed-btn ${chartMode === 'stability' ? 'active' : ''}`}
            onClick={() => setChartMode('stability')}
          >
            头肘稳定性曲线
          </button>
        </div>
      </div>

      <div
        ref={wrapRef}
        id="waveform-scrubber"
        className="waveform-canvas-wrap"
        onPointerDown={(e) => {
          isDraggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          seekFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (isDraggingRef.current) {
            seekFromClientX(e.clientX);
          }
        }}
        onPointerUp={() => {
          isDraggingRef.current = false;
        }}
      >
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
      </div>
    </div>
  );
}

function clampX(val, min, max) {
  return Math.max(min, Math.min(max, val));
}
