import React, { useEffect, useRef, useImperativeHandle, forwardRef } from 'react';
import { buildProOverlayPose } from '../engine/proTemplates';

function computeContainRect(boxW, boxH, vidW, vidH) {
  if (!vidW || !vidH || !boxW || !boxH) {
    return { x: 0, y: 0, w: boxW || 1, h: boxH || 1, scale: 1 };
  }
  const scale = Math.min(boxW / vidW, boxH / vidH);
  const w = vidW * scale;
  const h = vidH * scale;
  return {
    x: (boxW - w) * 0.5,
    y: (boxH - h) * 0.5,
    w,
    h,
    scale,
  };
}

function findFrameAtTime(timeline, t) {
  if (!timeline || timeline.length === 0) return { frame: null, idx: -1 };
  let lo = 0;
  let hi = timeline.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (timeline[mid].time < t) lo = mid + 1;
    else hi = mid;
  }
  if (
    lo > 0 &&
    Math.abs(timeline[lo - 1].time - t) < Math.abs(timeline[lo].time - t)
  ) {
    return { frame: timeline[lo - 1], idx: lo - 1 };
  }
  return { frame: timeline[lo], idx: lo };
}

/**
 * Draws all biomechanical HUD overlays onto `ctx` using `mapPt(px, py)`.
 */
function drawStrokeHud(ctx, {
  report,
  currentTime,
  layers,
  proTemplateId,
  lockPoint,
  rect,
  videoW,
  videoH,
}) {
  if (!report || !report.timeline?.length) return;

  const { frame, idx } = findFrameAtTime(report.timeline, currentTime);
  if (!frame) return;

  const mapX = (px) => rect.x + (px / videoW) * rect.w;
  const mapY = (py) => rect.y + (py / videoH) * rect.h;
  const s = rect.scale;

  const anchors = report.anchors;
  const impactTime = report.phases.impact.time;

  // 1. Head Level Guardrail (头顶水平警戒线)
  if (layers.headLine) {
    const refY = mapY(anchors.baseHeadY);
    const curHeadY = mapY(frame.head.y);
    const isLifting = Math.abs(frame.headLiftCm) > 1.45;
    const lineColor = isLifting ? '#e25b45' : 'rgba(53, 184, 144, 0.78)';

    ctx.save();
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = isLifting ? 2.2 : 1.6;
    const spanLeft = Math.max(rect.x + 14, mapX(frame.head.x) - 135);
    const spanRight = Math.min(rect.x + rect.w - 14, mapX(frame.head.x) + 165);
    ctx.beginPath();
    ctx.moveTo(spanLeft, refY);
    ctx.lineTo(spanRight, refY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Vertical displacement bar from baseline to current head
    if (Math.abs(curHeadY - refY) > 2) {
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(mapX(frame.head.x), refY);
      ctx.lineTo(mapX(frame.head.x), curHeadY);
      ctx.stroke();
    }

    // Pill tag placed clear of the upper back / elbow joints
    const tagText = isLifting
      ? `抬头偏离 ${frame.headLiftCm > 0 ? '+' : ''}${frame.headLiftCm.toFixed(1)} cm`
      : `头部基准 ${frame.headLiftCm >= 0 ? '+' : ''}${frame.headLiftCm.toFixed(1)} cm`;
    ctx.font = '600 12px "Noto Sans SC", sans-serif';
    const tw = ctx.measureText(tagText).width + 14;
    const tx = Math.min(rect.x + rect.w - tw - 10, mapX(frame.head.x) + 26);
    const ty = Math.max(rect.y + 8, refY - 26);
    ctx.fillStyle = isLifting ? 'rgba(185, 44, 28, 0.9)' : 'rgba(14, 26, 24, 0.86)';
    ctx.fillRect(tx, ty, tw, 20);
    ctx.fillStyle = '#f2f7fa';
    ctx.fillText(tagText, tx + 7, ty + 14);
    ctx.restore();
  }

  // 2. Elbow Lock Target Ring (锁肘定力圈)
  if (layers.elbowRing) {
    const refEx = mapX(anchors.anchorElbowPx.x);
    const refEy = mapY(anchors.anchorElbowPx.y);
    const curEx = mapX(frame.elbow.x);
    const curEy = mapY(frame.elbow.y);
    const preImpact = currentTime <= impactTime + 0.03;
    const elbowWarn = preImpact && Math.abs(frame.elbowDropCm) > 1.55;

    ctx.save();
    ctx.strokeStyle = elbowWarn ? '#e25b45' : 'rgba(232, 169, 56, 0.82)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(refEx, refEy, Math.max(14, anchors.forearmPx * s * 0.16), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (Math.hypot(curEx - refEx, curEy - refEy) > 3) {
      ctx.strokeStyle = elbowWarn ? '#e25b45' : 'rgba(232, 169, 56, 0.9)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(refEx, refEy);
      ctx.lineTo(curEx, curEy);
      ctx.stroke();
    }

    if (elbowWarn) {
      ctx.font = '600 12px "Noto Sans SC", sans-serif';
      const label = `掉肘 ${Math.abs(frame.elbowDropCm).toFixed(1)} cm`;
      const lw = ctx.measureText(label).width + 12;
      ctx.fillStyle = 'rgba(185, 44, 28, 0.9)';
      ctx.fillRect(refEx - lw * 0.5, refEy - 34, lw, 19);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, refEx - lw * 0.5 + 6, refEy - 20);
    }
    ctx.restore();
  }

  // 3. Wrist Motion Trail & Cue Shaft Line (手腕轨迹与球杆轴线)
  if (layers.cueAndTrail) {
    ctx.save();
    // Draw recent 24 frames of wrist trajectory colored by speed
    const trailStart = Math.max(0, idx - 26);
    for (let i = trailStart + 1; i <= idx; i++) {
      const p0 = report.timeline[i - 1].wrist;
      const p1 = report.timeline[i].wrist;
      const alpha = ((i - trailStart) / (idx - trailStart + 1)) * 0.9;
      const spd = Math.abs(report.timeline[i].velocityMS);
      ctx.strokeStyle =
        spd > 1.3
          ? `rgba(53, 214, 178, ${alpha})`
          : `rgba(56, 189, 228, ${alpha * 0.85})`;
      ctx.lineWidth = 2.2 + Math.min(2.5, spd * 0.9);
      ctx.beginPath();
      ctx.moveTo(mapX(p0.x), mapY(p0.y));
      ctx.lineTo(mapX(p1.x), mapY(p1.y));
      ctx.stroke();
    }

    // Cue shaft axis
    if (frame.cue) {
      const bx = rect.x + frame.cue.butt.x * rect.w;
      const by = rect.y + frame.cue.butt.y * rect.h;
      const tx = rect.x + frame.cue.tip.x * rect.w;
      const ty = rect.y + frame.cue.tip.y * rect.h;

      ctx.strokeStyle = 'rgba(72, 206, 238, 0.92)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      // Cue tip marker
      ctx.fillStyle = '#38bde4';
      ctx.beginPath();
      ctx.arc(tx, ty, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. Pro Reference Ghost Skeleton (同屏叠加职业标准骨架，以触球帧 dt = 0 自动对齐)
  if (layers.proGhost) {
    const dt = currentTime - impactTime;
    const pro = buildProOverlayPose({
      templateId: proTemplateId,
      dt,
      anchorElbowPx: anchors.anchorElbowPx,
      anchorShoulderPx: anchors.anchorShoulderPx,
      anchorBridgePx: anchors.anchorBridgePx,
      anchorHeadPx: anchors.anchorHeadPx,
      forearmPx: anchors.forearmPx,
      facingDir: anchors.facingDir,
    });

    ctx.save();
    ctx.strokeStyle = 'rgba(240, 180, 64, 0.85)';
    ctx.fillStyle = 'rgba(240, 180, 64, 0.9)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 4]);

    // Pro Cue
    ctx.beginPath();
    ctx.moveTo(mapX(pro.cueButt.x), mapY(pro.cueButt.y));
    ctx.lineTo(mapX(pro.cueTip.x), mapY(pro.cueTip.y));
    ctx.stroke();

    // Pro Torso -> Shoulder -> Elbow -> Wrist & Bridge
    ctx.beginPath();
    ctx.moveTo(mapX(pro.head.x), mapY(pro.head.y));
    ctx.lineTo(mapX(pro.shoulder.x), mapY(pro.shoulder.y));
    ctx.lineTo(mapX(pro.elbow.x), mapY(pro.elbow.y));
    ctx.lineTo(mapX(pro.wrist.x), mapY(pro.wrist.y));
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(mapX(pro.shoulder.x), mapY(pro.shoulder.y));
    ctx.lineTo(mapX(pro.bridge.x), mapY(pro.bridge.y));
    ctx.stroke();

    ctx.setLineDash([]);
    for (const pt of [pro.head, pro.shoulder, pro.elbow, pro.wrist, pro.bridge]) {
      ctx.beginPath();
      ctx.arc(mapX(pt.x), mapY(pt.y), 4.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Legend badge in top-right of video rect
    const badge = `金色虚线：${pro.templateName} (触球帧同步 dt=${dt >= 0 ? '+' : ''}${dt.toFixed(2)}s)`;
    ctx.font = '600 12px "Noto Sans SC", sans-serif';
    const bw = ctx.measureText(badge).width + 16;
    const bx = rect.x + rect.w - bw - 12;
    const by = rect.y + 12;
    ctx.fillStyle = 'rgba(22, 18, 10, 0.86)';
    ctx.fillRect(bx, by, bw, 22);
    ctx.strokeStyle = 'rgba(240, 180, 64, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, bw, 22);
    ctx.fillStyle = '#f3bf56';
    ctx.fillText(badge, bx + 8, by + 15);
    ctx.restore();
  }

  // 5. Player Skeleton & Forearm Verticality Plumb-Line Arc (骨骼与小臂垂直度)
  if (layers.skeleton) {
    const sh = { x: mapX(frame.shoulder.x), y: mapY(frame.shoulder.y) };
    const el = { x: mapX(frame.elbow.x), y: mapY(frame.elbow.y) };
    const wr = { x: mapX(frame.wrist.x), y: mapY(frame.wrist.y) };
    const br = { x: mapX(frame.bridge.x), y: mapY(frame.bridge.y) };
    const hp = { x: mapX(frame.hip.x), y: mapY(frame.hip.y) };
    const hd = { x: mapX(frame.head.x), y: mapY(frame.head.y) };

    ctx.save();
    // Plumb vertical reference from elbow straight down
    const forearmScreenLen = Math.hypot(wr.x - el.x, wr.y - el.y);
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(215, 230, 242, 0.52)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(el.x, el.y);
    ctx.lineTo(el.x, el.y + Math.max(36, forearmScreenLen * 1.08));
    ctx.stroke();
    ctx.setLineDash([]);

    // Torso & bridge arm
    ctx.strokeStyle = 'rgba(53, 184, 144, 0.65)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(hp.x, hp.y);
    ctx.lineTo(sh.x, sh.y);
    ctx.lineTo(br.x, br.y);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(hd.x, hd.y);
    ctx.lineTo(sh.x, sh.y);
    ctx.stroke();

    // Primary stroking arm (Shoulder -> Elbow -> Wrist)
    const angleDiff = Math.abs(frame.forearmDeg - 90);
    const nearImpact = Math.abs(currentTime - impactTime) < 0.05;
    const armColor =
      nearImpact && angleDiff > 6.5 ? '#e25b45' : '#35b890';

    ctx.strokeStyle = armColor;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(sh.x, sh.y);
    ctx.lineTo(el.x, el.y);
    ctx.lineTo(wr.x, wr.y);
    ctx.stroke();

    // Keypoint joints
    for (const pt of [hd, sh, hp, br]) {
      ctx.fillStyle = '#2ea882';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const pt of [el, wr]) {
      ctx.fillStyle = '#0d151a';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = armColor;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    // Live forearm verticality readout next to forearm midpoint
    const midX = (el.x + wr.x) * 0.5 + 12;
    const midY = (el.y + wr.y) * 0.5;
    const angLabel = `小臂 ${frame.forearmDeg.toFixed(1)}°`;
    ctx.font = '600 12px "JetBrains Mono", monospace';
    const aw = ctx.measureText(angLabel).width + 12;
    ctx.fillStyle = 'rgba(11, 17, 22, 0.86)';
    ctx.fillRect(midX, midY - 11, aw, 20);
    ctx.fillStyle = angleDiff <= 4.5 ? '#5ae0b5' : '#f2b84b';
    ctx.fillText(angLabel, midX + 6, midY + 3);
    ctx.restore();
  }

  // 6. Optional target-lock reticle
  if (lockPoint) {
    const lx = rect.x + lockPoint.x * rect.w;
    const ly = rect.y + lockPoint.y * rect.h;
    ctx.save();
    ctx.strokeStyle = '#38bde4';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(lx, ly, 10, 0, Math.PI * 2);
    ctx.moveTo(lx - 14, ly);
    ctx.lineTo(lx + 14, ly);
    ctx.moveTo(lx, ly - 14);
    ctx.lineTo(lx, ly + 14);
    ctx.stroke();
    ctx.restore();
  }

  // 7. Bottom-left live telemetry HUD pill
  ctx.save();
  const hudText = `t = ${frame.time.toFixed(2)}s  |  杆速 ${frame.velocityMS.toFixed(2)} m/s  |  位移 ${frame.axialCm >= 0 ? '+' : ''}${frame.axialCm.toFixed(1)} cm`;
  ctx.font = '600 12px "JetBrains Mono", monospace';
  const hw = ctx.measureText(hudText).width + 18;
  const hx = rect.x + 12;
  const hy = rect.y + rect.h - 32;
  ctx.fillStyle = 'rgba(10, 15, 20, 0.82)';
  ctx.fillRect(hx, hy, hw, 22);
  ctx.fillStyle = '#d3e1ec';
  ctx.fillText(hudText, hx + 9, hy + 15);
  ctx.restore();
}

const VideoOverlayStage = forwardRef(function VideoOverlayStage(
  {
    videoSrc,
    report,
    currentTime,
    onTimeUpdate,
    onLoadedMetadata, onError,
    layers,
    proTemplateId,
    isLockingMode,
    lockPoint,
    onSelectLockPoint,
    analyzingState,
  },
  ref
) {
  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  useImperativeHandle(ref, () => ({
    getVideoElement: () => videoRef.current,
    captureSnapshotCanvas: () => {
      const vid = videoRef.current;
      if (!vid || !vid.videoWidth) return null;
      const snap = document.createElement('canvas');
      snap.width = vid.videoWidth;
      snap.height = vid.videoHeight;
      const sctx = snap.getContext('2d');
      sctx.drawImage(vid, 0, 0, snap.width, snap.height);
      drawStrokeHud(sctx, {
        report,
        currentTime: vid.currentTime,
        layers,
        proTemplateId,
        lockPoint: null,
        rect: { x: 0, y: 0, w: snap.width, h: snap.height, scale: 1 },
        videoW: snap.width,
        videoH: snap.height,
      });
      return snap;
    },
  }));

  useEffect(() => {
    let rafId = null;

    const renderOverlay = () => {
      const box = containerRef.current;
      const canvas = canvasRef.current;
      const vid = videoRef.current;
      if (!box || !canvas || !vid) return;

      const dpr = window.devicePixelRatio || 1;
      const cw = box.clientWidth;
      const ch = box.clientHeight;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }

      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      if (report && vid.videoWidth) {
        const rect = computeContainRect(cw, ch, vid.videoWidth, vid.videoHeight);
        drawStrokeHud(ctx, {
          report,
          currentTime: vid.paused ? currentTime : vid.currentTime,
          layers,
          proTemplateId,
          lockPoint,
          rect,
          videoW: vid.videoWidth,
          videoH: vid.videoHeight,
        });
      }

      if (!vid.paused && !vid.ended) {
        onTimeUpdate(vid.currentTime);
        rafId = requestAnimationFrame(renderOverlay);
      }
    };

    renderOverlay();

    const vid = videoRef.current;
    const onPlay = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(renderOverlay);
    };
    const onPauseOrSeek = () => {
      cancelAnimationFrame(rafId);
      renderOverlay();
    };

    vid?.addEventListener('play', onPlay);
    vid?.addEventListener('pause', onPauseOrSeek);
    vid?.addEventListener('seeked', onPauseOrSeek);
    window.addEventListener('resize', onPauseOrSeek);

    return () => {
      cancelAnimationFrame(rafId);
      vid?.removeEventListener('play', onPlay);
      vid?.removeEventListener('pause', onPauseOrSeek);
      vid?.removeEventListener('seeked', onPauseOrSeek);
      window.removeEventListener('resize', onPauseOrSeek);
    };
  }, [report, currentTime, layers, proTemplateId, lockPoint, onTimeUpdate]);

  const handleViewportClick = (e) => {
    if (!isLockingMode) return;
    const box = containerRef.current;
    const vid = videoRef.current;
    if (!box || !vid || !vid.videoWidth) return;

    const bounds = box.getBoundingClientRect();
    const clickX = e.clientX - bounds.left;
    const clickY = e.clientY - bounds.top;
    const rect = computeContainRect(bounds.width, bounds.height, vid.videoWidth, vid.videoHeight);

    const nx = Math.max(0, Math.min(1, (clickX - rect.x) / rect.w));
    const ny = Math.max(0, Math.min(1, (clickY - rect.y) / rect.h));
    onSelectLockPoint({ x: nx, y: ny });
  };

  return (
    <div
      ref={containerRef}
      id="video-stage-viewport"
      className={`video-viewport ${isLockingMode ? 'locking-cursor' : ''}`}
      onClick={handleViewportClick}
    >
      <video
        ref={videoRef}
        id="stroke-video-player"
        className="video-el"
        src={videoSrc} onError={onError}
        playsInline
        muted
        preload="auto"
        onLoadedMetadata={(e) => onLoadedMetadata?.(e.currentTarget)}
        onTimeUpdate={(e) => onTimeUpdate?.(e.currentTarget.currentTime)}
      />
      <canvas ref={canvasRef} id="stroke-hud-canvas" className="overlay-canvas" />

      {isLockingMode && (
        <div className="lock-banner">
          请点击画面中的击球者身体中心，以排除球房背景路人干扰
        </div>
      )}

      {analyzingState.active && (
        <div className="analysis-overlay" role="status" aria-live="polite">
          <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
            {analyzingState.label || '正在逐帧提取骨骼与出杆轨迹...'}
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${Math.round((analyzingState.progress || 0) * 100)}%` }}
            />
          </div>
          <div className="tabular" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            {analyzingState.detail || `${Math.round((analyzingState.progress || 0) * 100)}%`}
          </div>
        </div>
      )}
    </div>
  );
});

export default VideoOverlayStage;
