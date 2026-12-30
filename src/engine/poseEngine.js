import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

let landmarkerInstance = null;
let activeDelegate = '未加载';
let initPromise = null;
let monotonicClockMs = 1000;

/**
 * Ensures the local MediaPipe PoseLandmarker is initialized.
 * Uses local /wasm and /models/pose_landmarker_lite.task so zero external CDN calls are required.
 */
export async function ensurePoseLandmarker() {
  if (landmarkerInstance) {
    return { landmarker: landmarkerInstance, delegate: activeDelegate };
  }
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    const baseHref = new URL(import.meta.env.BASE_URL || './', window.location.href).href;
    const wasmUrl = `${baseHref}wasm`;
    const modelUrl = `${baseHref}models/pose_landmarker_lite.task`;

    const vision = await FilesetResolver.forVisionTasks(wasmUrl);
    const commonOptions = {
      runningMode: 'VIDEO',
      numPoses: 3,
      minPoseDetectionConfidence: 0.35,
      minPosePresenceConfidence: 0.35,
      minTrackingConfidence: 0.35,
    };

    try {
      landmarkerInstance = await PoseLandmarker.createFromOptions(vision, {
        ...commonOptions,
        baseOptions: {
          modelAssetPath: modelUrl,
          delegate: 'GPU',
        },
      });
      activeDelegate = 'WebGL GPU';
    } catch (gpuErr) {
      console.warn('GPU delegate unavailable, falling back to WASM CPU:', gpuErr);
      landmarkerInstance = await PoseLandmarker.createFromOptions(vision, {
        ...commonOptions,
        baseOptions: {
          modelAssetPath: modelUrl,
          delegate: 'CPU',
        },
      });
      activeDelegate = 'WASM CPU';
    }

    return { landmarker: landmarkerInstance, delegate: activeDelegate };
  })();

  try {
    return await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

function upperBodyCentroid(landmarks) {
  const indices = [0, 11, 12, 13, 14, 15, 16];
  let sx = 0;
  let sy = 0;
  let count = 0;
  for (const idx of indices) {
    const pt = landmarks[idx];
    if (pt && (pt.visibility ?? 1) > 0.2) {
      sx += pt.x;
      sy += pt.y;
      count += 1;
    }
  }
  if (count === 0) return { x: 0.5, y: 0.5 };
  return { x: sx / count, y: sy / count };
}

/**
 * Selects the active billiards player among up to 3 people in a busy pool hall.
 * Prioritizes:
 * 1. Explicit user click-to-lock point (if set) + temporal continuity with previous frame
 * 2. Bent-over horizontal torso posture (characteristic of leaning over a pool table vs standing bystanders)
 * 3. Arm keypoint visibility and proximity to center
 */
function selectTargetPose(allLandmarks, lockPoint, prevCentroid) {
  if (!allLandmarks || allLandmarks.length === 0) return null;
  if (allLandmarks.length === 1) return allLandmarks[0];

  const anchor = prevCentroid || lockPoint;
  if (anchor) {
    let best = allLandmarks[0];
    let bestDist = Infinity;
    for (const lm of allLandmarks) {
      const c = upperBodyCentroid(lm);
      const d = Math.hypot(c.x - anchor.x, c.y - anchor.y);
      if (d < bestDist) {
        bestDist = d;
        best = lm;
      }
    }
    if (bestDist < 0.35) return best;
  }

  let bestPose = allLandmarks[0];
  let bestScore = -Infinity;

  for (const lm of allLandmarks) {
    const ls = lm[11];
    const rs = lm[12];
    const lh = lm[23];
    const rh = lm[24];
    const midShoulderX = ((ls?.x ?? 0.5) + (rs?.x ?? 0.5)) * 0.5;
    const midShoulderY = ((ls?.y ?? 0.5) + (rs?.y ?? 0.5)) * 0.5;
    const midHipX = ((lh?.x ?? 0.5) + (rh?.x ?? 0.5)) * 0.5;
    const midHipY = ((lh?.y ?? 0.5) + (rh?.y ?? 0.5)) * 0.5;

    const torsoDx = Math.abs(midShoulderX - midHipX);
    const torsoDy = Math.abs(midShoulderY - midHipY) + 0.04;
    // Leaning over a pool table yields higher horizontal-to-vertical torso ratio
    const leanScore = Math.min(2.2, torsoDx / torsoDy);

    const armVis =
      ((lm[11]?.visibility ?? 0.5) +
        (lm[12]?.visibility ?? 0.5) +
        (lm[13]?.visibility ?? 0.5) +
        (lm[14]?.visibility ?? 0.5) +
        (lm[15]?.visibility ?? 0.5) +
        (lm[16]?.visibility ?? 0.5)) /
      6;

    const centerDist = Math.hypot(midShoulderX - 0.5, midShoulderY - 0.5);
    const score = leanScore * 0.45 + armVis * 0.45 - centerDist * 0.25;

    if (score > bestScore) {
      bestScore = score;
      bestPose = lm;
    }
  }

  return bestPose;
}

/**
 * Refines cue-stick shaft line inside the corridor between grip hand and bridge hand
 * by scanning vertical image gradients along candidate rays on the frame canvas.
 */
export function estimateCueLineOnCanvas(ctx, width, height, landmarks, gripSide = 'right') {
  const isRight = gripSide === 'right';
  const elbow = landmarks[isRight ? 14 : 13];
  const wrist = landmarks[isRight ? 16 : 15];
  const bridgeWrist = landmarks[isRight ? 15 : 16];

  if (!elbow || !wrist || !bridgeWrist) return null;

  const ex = elbow.x * width;
  const ey = elbow.y * height;
  const wx = wrist.x * width;
  const wy = wrist.y * height;
  const bx = bridgeWrist.x * width;
  const by = bridgeWrist.y * height;

  // Cue sits slightly below the wrist center (in the fingers) and slightly above/at bridge wrist
  const forearmDx = wx - ex;
  const forearmDy = wy - ey;
  const gripX = wx + forearmDx * 0.13;
  const gripY = wy + forearmDy * 0.13;
  const pivotX = bx;
  const pivotY = by - Math.hypot(forearmDx, forearmDy) * 0.04;

  const baseDx = pivotX - gripX;
  const baseDy = pivotY - gripY;
  const span = Math.hypot(baseDx, baseDy);
  if (span < 18) return null;

  let bestGripY = gripY;
  let bestPivotY = pivotY;
  let bestEdgeEnergy = 0;

  // Sample an ROI bounding box for vertical brightness edge contrast of the rigid cue shaft
  const minX = Math.max(2, Math.floor(Math.min(gripX, pivotX) - 8));
  const maxX = Math.min(width - 3, Math.ceil(Math.max(gripX, pivotX) + 8));
  const minY = Math.max(2, Math.floor(Math.min(gripY, pivotY) - 24));
  const maxY = Math.min(height - 3, Math.ceil(Math.max(gripY, pivotY) + 24));
  const roiW = maxX - minX;
  const roiH = maxY - minY;

  if (roiW > 16 && roiH > 10 && roiW * roiH <= 260000) {
    try {
      const img = ctx.getImageData(minX, minY, roiW, roiH).data;
      const lumAt = (px, py) => {
        const ix = Math.max(0, Math.min(roiW - 1, Math.round(px - minX)));
        const iy = Math.max(0, Math.min(roiH - 1, Math.round(py - minY)));
        const o = (iy * roiW + ix) * 4;
        return img[o] * 0.299 + img[o + 1] * 0.587 + img[o + 2] * 0.114;
      };

      const offsets = [-8, -4, 0, 4, 8];
      for (const dgy of offsets) {
        for (const dpy of offsets) {
          const gy = gripY + dgy;
          const py = pivotY + dpy;
          let energy = 0;
          const steps = 20;
          for (let s = 2; s < steps - 1; s++) {
            const t = s / steps;
            const sx = gripX + (pivotX - gripX) * t;
            const sy = gy + (py - gy) * t;
            const grad = Math.abs(lumAt(sx, sy - 2) - lumAt(sx, sy + 2));
            energy += grad;
          }
          // Mild prior favoring anatomical alignment
          const priorPenalty = (Math.abs(dgy) + Math.abs(dpy)) * 1.1;
          const totalScore = energy - priorPenalty;
          if (totalScore > bestEdgeEnergy) {
            bestEdgeEnergy = totalScore;
            bestGripY = gy;
            bestPivotY = py;
          }
        }
      }
    } catch {
      // Tainted canvas or tiny ROI fallback to anatomical cue line
    }
  }

  const dx = pivotX - gripX;
  const dy = bestPivotY - bestGripY;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const forearmLen = Math.hypot(forearmDx, forearmDy) || 60;

  return {
    butt: {
      x: (gripX - ux * forearmLen * 0.65) / width,
      y: (bestGripY - uy * forearmLen * 0.65) / height,
    },
    grip: {
      x: gripX / width,
      y: bestGripY / height,
    },
    bridge: {
      x: pivotX / width,
      y: bestPivotY / height,
    },
    tip: {
      x: (pivotX + ux * forearmLen * 0.55) / width,
      y: (bestPivotY + uy * forearmLen * 0.55) / height,
    },
    pitchDeg: (Math.atan2(-dy, Math.abs(dx)) * 180) / Math.PI,
    edgeConfidence: Math.min(1, bestEdgeEnergy / 380),
  };
}

function seekVideo(videoEl, targetTimeSec) {
  return new Promise((resolve) => {
    const clamped = Math.max(0, Math.min(videoEl.duration || 0, targetTimeSec));
    if (Math.abs(videoEl.currentTime - clamped) < 0.002 && videoEl.readyState >= 2) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      videoEl.removeEventListener('seeked', onSeeked);
      clearTimeout(timer);
      resolve();
    };
    const onSeeked = () => finish();
    const timer = setTimeout(finish, 900);
    videoEl.addEventListener('seeked', onSeeked, { once: true });
    videoEl.currentTime = clamped;
  });
}

/**
 * Steps through `[trimStart, trimEnd]` on an HTMLVideoElement and runs local MediaPipe PoseLandmarker
 * + ROI Cue Shaft Line Detection frame by frame.
 */
export async function extractVideoPoseTrack(videoEl, {
  trimStart = 0,
  trimEnd = null,
  sampleFps = 30,
  lockPoint = null,
  preferredHand = 'auto',
  onProgress = null,
  signal = null,
} = {}) {
  const { landmarker, delegate } = await ensurePoseLandmarker();

  const duration = videoEl.duration || 0;
  const start = Math.max(0, Math.min(duration, trimStart));
  const end = Math.max(start + 0.4, Math.min(duration, trimEnd ?? Math.min(duration, start + 6.5)));

  const srcW = videoEl.videoWidth || 1280;
  const srcH = videoEl.videoHeight || 720;
  const scale = Math.min(1, 640 / Math.max(srcW, 1));
  const workW = Math.max(160, Math.round(srcW * scale));
  const workH = Math.max(120, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = workW;
  canvas.height = workH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const totalSpan = end - start;
  const maxFrames = 195;
  const effectiveFps = Math.min(sampleFps, Math.max(15, Math.floor(maxFrames / totalSpan)));
  const dt = 1 / effectiveFps;
  const timestamps = [];
  for (let t = start; t <= end + 1e-4; t += dt) {
    if (t <= duration) timestamps.push(Number(t.toFixed(4)));
  }

  videoEl.pause();

  // Advance monotonic clock base so MediaPipe VIDEO mode always sees strictly increasing ms
  monotonicClockMs += 15000;
  const rawFrames = [];
  let prevCentroid = null;
  let detectedCount = 0;

  for (let i = 0; i < timestamps.length; i++) {
    if (signal?.aborted) {
      throw new DOMException('Analysis aborted', 'AbortError');
    }

    const t = timestamps[i];
    await seekVideo(videoEl, t);
    if (signal?.aborted) throw new DOMException("Analysis aborted", "AbortError");
    ctx.drawImage(videoEl, 0, 0, workW, workH);

    const mpTimestampMs = monotonicClockMs + Math.round((t - start) * 1000) + i;
    const result = landmarker.detectForVideo(canvas, mpTimestampMs);
    const chosen = selectTargetPose(result?.landmarks, lockPoint, prevCentroid);

    if (chosen) {
      detectedCount += 1;
      prevCentroid = upperBodyCentroid(chosen);
      // Clone landmarks immediately since MediaPipe reuses buffers across calls
      const clonedLandmarks = chosen.map((pt) => ({
        x: pt.x,
        y: pt.y,
        z: pt.z ?? 0,
        visibility: pt.visibility ?? 1,
      }));

      // Estimate cue line for both hands initially if auto, or preferredHand
      const cueRight = estimateCueLineOnCanvas(ctx, workW, workH, clonedLandmarks, 'right');
      const cueLeft = estimateCueLineOnCanvas(ctx, workW, workH, clonedLandmarks, 'left');

      rawFrames.push({
        frameIndex: i,
        time: t,
        hasPose: true,
        landmarks: clonedLandmarks,
        cueCandidates: { right: cueRight, left: cueLeft },
      });
    } else {
      rawFrames.push({
        frameIndex: i,
        time: t,
        hasPose: false,
        landmarks: null,
        cueCandidates: null,
      });
    }

    if (onProgress) {
      onProgress({
        progress: (i + 1) / timestamps.length,
        currentFrame: i + 1,
        totalFrames: timestamps.length,
        detectedCount,
      });
    }

    // Yield every 4 frames so UI progress bar stays responsive at 60fps
    if (i % 4 === 3) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  return {
    frames: rawFrames,
    videoWidth: srcW,
    videoHeight: srcH,
    trimStart: start,
    trimEnd: end,
    sampleFps: effectiveFps,
    detectedCount,
    totalFrames: timestamps.length,
    engineLabel: `MediaPipe Pose (${delegate})`,
    preferredHand,
  };
}
