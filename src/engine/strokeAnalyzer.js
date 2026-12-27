/**
 * Billiards Stroke Biomechanical Signal Processing & Diagnostic Engine
 * Converts per-frame MediaPipe Pose + Cue Shaft tracks into calibrated cm/degree kinematics,
 * automatic shot phase keyframes, 6D radar scores, and prioritized table drills.
 */

const ADULT_FOREARM_CM = 26.0;

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5;
}

function percentile(values, q) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function smoothSeries(arr) {
  const n = arr.length;
  if (n < 5) return [...arr];
  const kernel = [0.06, 0.24, 0.4, 0.24, 0.06];
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    let acc = 0;
    let wsum = 0;
    for (let k = -2; k <= 2; k++) {
      const idx = Math.min(n - 1, Math.max(0, i + k));
      const w = kernel[k + 2];
      acc += arr[idx] * w;
      wsum += w;
    }
    out[i] = acc / wsum;
  }
  return out;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Interpolates brief missing pose frames so velocity derivatives stay continuous.
 */
function fillMissingPoseFrames(rawFrames) {
  const validIndices = [];
  for (let i = 0; i < rawFrames.length; i++) {
    if (rawFrames[i].hasPose && rawFrames[i].landmarks) {
      validIndices.push(i);
    }
  }
  if (validIndices.length < 6) {
    return null;
  }

  const filled = rawFrames.map((f) => ({ ...f }));

  for (let i = 0; i < filled.length; i++) {
    if (filled[i].hasPose && filled[i].landmarks) continue;

    // Find nearest valid left and right neighbors
    let left = -1;
    let right = -1;
    for (const vi of validIndices) {
      if (vi < i) left = vi;
      if (vi > i && right === -1) right = vi;
    }

    if (left !== -1 && right !== -1) {
      const alpha = (i - left) / (right - left);
      const lmA = rawFrames[left].landmarks;
      const lmB = rawFrames[right].landmarks;
      filled[i].landmarks = lmA.map((pt, idx) => ({
        x: pt.x + (lmB[idx].x - pt.x) * alpha,
        y: pt.y + (lmB[idx].y - pt.y) * alpha,
        z: (pt.z ?? 0) + ((lmB[idx].z ?? 0) - (pt.z ?? 0)) * alpha,
        visibility: Math.min(pt.visibility ?? 0.5, lmB[idx].visibility ?? 0.5),
      }));
      filled[i].cueCandidates = rawFrames[left].cueCandidates;
      filled[i].hasPose = true;
      filled[i].interpolated = true;
    } else {
      const srcIdx = left !== -1 ? left : right;
      filled[i].landmarks = rawFrames[srcIdx].landmarks.map((pt) => ({ ...pt }));
      filled[i].cueCandidates = rawFrames[srcIdx].cueCandidates;
      filled[i].hasPose = true;
      filled[i].interpolated = true;
    }
  }

  return filled;
}

/**
 * Automatically detects which arm is stroking the cue (higher horizontal oscillation + visibility)
 * vs acting as the stationary bridge arm.
 */
function resolveHandAndDirection(frames, videoWidth, preferredHand = 'auto') {
  const leftWristX = frames.map((f) => f.landmarks[15].x * videoWidth);
  const rightWristX = frames.map((f) => f.landmarks[16].x * videoWidth);

  const leftVis = median(frames.map((f) => f.landmarks[15].visibility ?? 0.5));
  const rightVis = median(frames.map((f) => f.landmarks[16].visibility ?? 0.5));

  const leftSpan = (percentile(leftWristX, 0.92) - percentile(leftWristX, 0.08)) * (0.4 + 0.6 * leftVis);
  const rightSpan = (percentile(rightWristX, 0.92) - percentile(rightWristX, 0.08)) * (0.4 + 0.6 * rightVis);

  let gripSide = 'right';
  if (preferredHand === 'left' || preferredHand === 'right') {
    gripSide = preferredHand;
  } else {
    gripSide = leftSpan > rightSpan * 1.12 ? 'left' : 'right';
  }

  const gripIdx = gripSide === 'right' ? 16 : 15;
  const bridgeIdx = gripSide === 'right' ? 15 : 16;
  const shoulderIdx = gripSide === 'right' ? 12 : 11;
  const hipIdx = gripSide === 'right' ? 24 : 23;

  const medGripX = median(frames.map((f) => f.landmarks[gripIdx].x * videoWidth));
  const medBridgeX = median(frames.map((f) => f.landmarks[bridgeIdx].x * videoWidth));
  const medShoulderX = median(frames.map((f) => f.landmarks[shoulderIdx].x * videoWidth));
  const medHipX = median(frames.map((f) => f.landmarks[hipIdx].x * videoWidth));

  // Facing direction: +1 means shooting rightward (bridge hand is to the right of grip hand / shoulder right of hip)
  let facingDir = 1;
  if (Math.abs(medBridgeX - medGripX) > videoWidth * 0.04) {
    facingDir = medBridgeX >= medGripX ? 1 : -1;
  } else {
    facingDir = medShoulderX >= medHipX ? 1 : -1;
  }

  return { gripSide, facingDir };
}

export function analyzeBilliardsStroke(trackData) {
  const {
    frames: rawFrames,
    videoWidth = 1280,
    videoHeight = 720,
    engineLabel = 'MediaPipe Pose',
    preferredHand = 'auto',
  } = trackData;

  const frames = fillMissingPoseFrames(rawFrames);
  if (!frames || frames.length < 8) {
    throw new Error('画面中未能持续识别到完整的击球者上半身姿态，请确保侧面拍摄清晰包含头部、肩膀、手肘与手腕。');
  }

  const { gripSide, facingDir } = resolveHandAndDirection(frames, videoWidth, preferredHand);
  const isRight = gripSide === 'right';
  const idxShoulder = isRight ? 12 : 11;
  const idxElbow = isRight ? 14 : 13;
  const idxWrist = isRight ? 16 : 15;
  const idxBridge = isRight ? 15 : 16;
  const idxEar = isRight ? 8 : 7;
  const idxEye = isRight ? 5 : 2;
  const idxHip = isRight ? 24 : 23;

  // Compute aspect-true pixel coordinates for every frame
  const kinematics = frames.map((f) => {
    const lm = f.landmarks;
    const shoulder = { x: lm[idxShoulder].x * videoWidth, y: lm[idxShoulder].y * videoHeight };
    const elbow = { x: lm[idxElbow].x * videoWidth, y: lm[idxElbow].y * videoHeight };
    const wrist = { x: lm[idxWrist].x * videoWidth, y: lm[idxWrist].y * videoHeight };
    const bridge = { x: lm[idxBridge].x * videoWidth, y: lm[idxBridge].y * videoHeight };
    const hip = { x: lm[idxHip].x * videoWidth, y: lm[idxHip].y * videoHeight };

    // Head reference: blend nose (0), camera-side ear, and eye for low-jitter head level tracking
    const nose = lm[0];
    const ear = lm[idxEar];
    const eye = lm[idxEye];
    const head = {
      x: (nose.x * 0.45 + ear.x * 0.35 + eye.x * 0.2) * videoWidth,
      y: (nose.y * 0.45 + ear.y * 0.35 + eye.y * 0.2) * videoHeight,
    };

    const forearmPx = Math.hypot(wrist.x - elbow.x, wrist.y - elbow.y);

    // Forearm verticality angle: 90° = straight vertical down;
    // > 90° = wrist ahead of elbow toward ball; < 90° = wrist pulled back behind elbow
    const forwardDx = (wrist.x - elbow.x) * facingDir;
    const downDy = Math.max(1e-3, wrist.y - elbow.y);
    const swingFromVerticalDeg = (Math.atan2(forwardDx, downDy) * 180) / Math.PI;
    const forearmVerticalDeg = 90 + swingFromVerticalDeg;

    // Upper-arm-to-forearm interior elbow angle
    const u1x = shoulder.x - elbow.x;
    const u1y = shoulder.y - elbow.y;
    const u2x = wrist.x - elbow.x;
    const u2y = wrist.y - elbow.y;
    const dot = u1x * u2x + u1y * u2y;
    const mag = (Math.hypot(u1x, u1y) * Math.hypot(u2x, u2y)) || 1;
    const elbowInteriorDeg = (Math.acos(clamp(dot / mag, -1, 1)) * 180) / Math.PI;

    const cue = f.cueCandidates?.[gripSide] || null;
    const cuePitchDeg = cue
      ? cue.pitchDeg
      : (Math.atan2(-(bridge.y - wrist.y), Math.abs(bridge.x - wrist.x) + 1) * 180) / Math.PI;

    return {
      time: f.time,
      frameIndex: f.frameIndex,
      shoulder,
      elbow,
      wrist,
      bridge,
      hip,
      head,
      cue,
      forearmPx,
      forearmVerticalDeg,
      elbowInteriorDeg,
      cuePitchDeg,
      landmarks: lm,
    };
  });

  // Normalize pixel scale using median forearm length (~26.0 cm)
  const validForearms = kinematics.map((k) => k.forearmPx).filter((v) => v > 12);
  const medianForearmPx = Math.max(24, median(validForearms));
  const cmPerPx = ADULT_FOREARM_CM / medianForearmPx;

  // Axial forward wrist displacement in cm (positive = moving forward toward cue ball)
  const originX = kinematics[0].wrist.x;
  const rawAxialCm = kinematics.map((k) => (k.wrist.x - originX) * facingDir * cmPerPx);
  const axialCm = smoothSeries(smoothSeries(rawAxialCm));
  const headYSmoothed = smoothSeries(kinematics.map((k) => k.head.y));
  const elbowYSmoothed = smoothSeries(kinematics.map((k) => k.elbow.y));
  const forearmDegSmoothed = smoothSeries(kinematics.map((k) => k.forearmVerticalDeg));
  const cuePitchSmoothed = smoothSeries(kinematics.map((k) => k.cuePitchDeg));

  const n = kinematics.length;
  const velocityCmS = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const dt = Math.max(0.008, kinematics[i + 1].time - kinematics[i - 1].time);
    velocityCmS[i] = (axialCm[i + 1] - axialCm[i - 1]) / dt;
  }
  velocityCmS[0] = velocityCmS[1] || 0;
  velocityCmS[n - 1] = velocityCmS[n - 2] || 0;
  const smoothVelCmS = smoothSeries(velocityCmS);

  const accelCmS2 = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const dt = Math.max(0.008, kinematics[i + 1].time - kinematics[i - 1].time);
    accelCmS2[i] = (smoothVelCmS[i + 1] - smoothVelCmS[i - 1]) / dt;
  }

  // 1. Locate all candidate forward strokes [valley -> peak rollout] and select the true delivery shot
  // (Warm-up feathering strokes oscillate behind the cue ball; the actual delivery shot drives furthest forward into follow-through)
  const globalMaxAxial = Math.max(...axialCm);
  const globalMinAxial = Math.min(...axialCm);
  const minStrokeAmp = Math.max(1.8, (globalMaxAxial - globalMinAxial) * 0.18);

  const candidates = [];
  let iCursor = 1;
  while (iCursor < n - 2) {
    // Find start of a forward motion segment
    if (smoothVelCmS[iCursor] > 6) {
      let valley = iCursor - 1;
      while (valley > 0 && axialCm[valley - 1] <= axialCm[valley] + 0.05) {
        valley -= 1;
      }
      let peakEnd = iCursor;
      let segPeakVelIdx = iCursor;
      let segMaxVel = smoothVelCmS[iCursor];
      while (peakEnd < n - 1 && (smoothVelCmS[peakEnd] > -6 || peakEnd < iCursor + 2)) {
        if (smoothVelCmS[peakEnd] > segMaxVel) {
          segMaxVel = smoothVelCmS[peakEnd];
          segPeakVelIdx = peakEnd;
        }
        if (axialCm[peakEnd + 1] < axialCm[peakEnd] - 0.35 && peakEnd > segPeakVelIdx + 1) {
          break;
        }
        peakEnd += 1;
      }
      // Refine peakEnd to exact max axial reach in that forward window
      let bestEnd = segPeakVelIdx;
      for (let k = segPeakVelIdx; k <= Math.min(n - 1, peakEnd + 4); k++) {
        if (axialCm[k] >= axialCm[bestEnd]) bestEnd = k;
      }
      const amp = axialCm[bestEnd] - axialCm[valley];
      if (amp >= minStrokeAmp && segMaxVel > 12) {
        const distFromMaxReach = Math.max(0, globalMaxAxial - axialCm[bestEnd]);
        const reachWeight = Math.exp(-distFromMaxReach / Math.max(3.5, (globalMaxAxial - globalMinAxial) * 0.28));
        const score = segMaxVel * (0.35 + 0.65 * reachWeight) + amp * 4.5 * reachWeight;
        candidates.push({
          valley,
          segPeakVelIdx,
          bestEnd,
          segMaxVel,
          amp,
          score,
        });
      }
      iCursor = Math.max(iCursor + 1, bestEnd);
    } else {
      iCursor += 1;
    }
  }

  let backswingIdx = 0;
  let peakVelIdx = Math.floor(n * 0.5);
  let followIdx = Math.min(n - 1, peakVelIdx + 4);
  let maxForwardVel = Math.max(15, ...smoothVelCmS);

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score);
    const chosen = candidates[0];
    backswingIdx = chosen.valley;
    peakVelIdx = chosen.segPeakVelIdx;
    followIdx = chosen.bestEnd;
    maxForwardVel = chosen.segMaxVel;
  } else {
    // Fallback global peak velocity
    const margin = Math.min(3, Math.floor(n * 0.08));
    maxForwardVel = -Infinity;
    for (let i = margin; i < n - margin; i++) {
      if (smoothVelCmS[i] > maxForwardVel) {
        maxForwardVel = smoothVelCmS[i];
        peakVelIdx = i;
      }
    }
    backswingIdx = Math.max(0, peakVelIdx - 1);
    for (let i = peakVelIdx - 1; i >= 0; i--) {
      if (axialCm[i] <= axialCm[backswingIdx]) backswingIdx = i;
      else if (axialCm[i] > axialCm[backswingIdx] + 1.4 && i < peakVelIdx - 3) break;
    }
    followIdx = peakVelIdx;
    for (let i = peakVelIdx; i < n; i++) {
      if (kinematics[i].time - kinematics[peakVelIdx].time > 0.58) break;
      if (axialCm[i] >= axialCm[followIdx]) followIdx = i;
    }
  }

  // Refine Impact Frame:
  // Normal accelerating strokes peak velocity right at ball contact (>= 40% of backswing->follow travel).
  // Premature-deceleration "poke" strokes peak velocity too early (< 38% of travel) and decelerate into the cue ball (~66% of travel).
  const totalForwardTravel = Math.max(1, axialCm[followIdx] - axialCm[backswingIdx]);
  const peakTravelFraction = (axialCm[peakVelIdx] - axialCm[backswingIdx]) / totalForwardTravel;

  let impactIdx = peakVelIdx;
  if (peakTravelFraction < 0.39) {
    const contactTargetCm = axialCm[backswingIdx] + totalForwardTravel * 0.68;
    let bestDist = Infinity;
    for (let i = peakVelIdx; i <= followIdx; i++) {
      const d = Math.abs(axialCm[i] - contactTargetCm);
      if (d < bestDist) {
        bestDist = d;
        impactIdx = i;
      }
    }
  }

  // 4. Measure Backswing Pause Duration around backswingIdx
  const pauseVelThresh = Math.max(14, maxForwardVel * 0.13);
  const apexPos = axialCm[backswingIdx];
  let pauseStartIdx = backswingIdx;
  let pauseEndIdx = backswingIdx;
  while (
    pauseStartIdx > 0 &&
    Math.abs(smoothVelCmS[pauseStartIdx - 1]) <= pauseVelThresh &&
    Math.abs(axialCm[pauseStartIdx - 1] - apexPos) <= 1.15
  ) {
    pauseStartIdx -= 1;
  }
  while (
    pauseEndIdx < impactIdx - 1 &&
    Math.abs(smoothVelCmS[pauseEndIdx + 1]) <= pauseVelThresh &&
    Math.abs(axialCm[pauseEndIdx + 1] - apexPos) <= 1.15
  ) {
    pauseEndIdx += 1;
  }
  const pauseDurationSec = Math.max(
    0,
    kinematics[pauseEndIdx].time - kinematics[pauseStartIdx].time
  );

  // 5. Locate Address / Set frame (front-most aiming position right before final backswing pullback)
  let addressIdx = Math.max(0, pauseStartIdx - 1);
  for (let i = pauseStartIdx; i >= 1; i--) {
    if (axialCm[i - 1] < axialCm[i] - 0.05 && i < pauseStartIdx - 3) {
      addressIdx = i;
      break;
    }
    addressIdx = i - 1;
  }

  let featherCount = 0;
  let lastExtremumVal = axialCm[0];
  let direction = 0;
  for (let i = 1; i <= pauseStartIdx; i++) {
    if (direction >= 0 && axialCm[i] > lastExtremumVal) {
      lastExtremumVal = axialCm[i];
    } else if (direction <= 0 && axialCm[i] < lastExtremumVal) {
      lastExtremumVal = axialCm[i];
    }
    if (direction >= 0 && lastExtremumVal - axialCm[i] > 2.2) {
      direction = -1;
      lastExtremumVal = axialCm[i];
      featherCount += 0.5;
    } else if (direction <= 0 && axialCm[i] - lastExtremumVal > 2.2) {
      direction = 1;
      lastExtremumVal = axialCm[i];
      featherCount += 0.5;
    }
  }
  // Subtract the 0.5 half-cycle of the final pullback itself so only preceding warm-up cycles are counted
  const warmUpStrokes = Math.max(0, Math.round(featherCount - 0.5));

  // 6. Compute Core Biomechanical Metrics
  const forearmAngleAtImpact = forearmDegSmoothed[impactIdx];
  const forearmDeviationDeg = forearmAngleAtImpact - 90;

  // Pre-impact elbow stability (backswing apex -> impact): positive = dropped downward
  const refElbowY = elbowYSmoothed[backswingIdx];
  let maxPreElbowShiftPx = 0;
  for (let i = backswingIdx; i <= impactIdx; i++) {
    const shift = elbowYSmoothed[i] - refElbowY;
    if (Math.abs(shift) > Math.abs(maxPreElbowShiftPx)) {
      maxPreElbowShiftPx = shift;
    }
  }
  const preImpactElbowDropCm = maxPreElbowShiftPx * cmPerPx;
  const postImpactElbowDropCm = (elbowYSmoothed[followIdx] - elbowYSmoothed[impactIdx]) * cmPerPx;

  // Head & Chin stability (address/backswing -> impact + 0.28s)
  const refHeadY = median(
    headYSmoothed.slice(Math.max(0, addressIdx), Math.max(addressIdx + 2, backswingIdx + 1))
  );
  let minHeadY = refHeadY;
  let maxHeadY = refHeadY;
  for (let i = backswingIdx; i < n; i++) {
    if (kinematics[i].time - kinematics[impactIdx].time > 0.3) break;
    if (headYSmoothed[i] < minHeadY) minHeadY = headYSmoothed[i];
    if (headYSmoothed[i] > maxHeadY) maxHeadY = headYSmoothed[i];
  }
  // Upward head lift corresponds to smaller Y pixel coordinate
  const headLiftCm = Math.max(0, (refHeadY - minHeadY) * cmPerPx);
  const headBobCm = Math.max(headLiftCm, (maxHeadY - minHeadY) * cmPerPx);

  // Stroke Penetration & Acceleration Profile
  const forwardSpanFrames = Math.max(2, impactIdx - backswingIdx);
  let accelFrames = 0;
  for (let i = backswingIdx + 1; i <= impactIdx; i++) {
    if (smoothVelCmS[i] >= smoothVelCmS[i - 1] - 3) {
      accelFrames += 1;
    }
  }
  const accelContinuityRatio = clamp(accelFrames / forwardSpanFrames, 0, 1);
  const velAtImpactRatio = clamp(smoothVelCmS[impactIdx] / Math.max(25, maxForwardVel), 0, 1);
  const peakSpeedMS = Math.max(0, maxForwardVel) / 100;

  // Follow-through length & Cue Pitch Drift (compared between set-near-ball address and impact, eliminating natural pendulum arc)
  const backswingLengthCm = Math.max(0, axialCm[impactIdx] - axialCm[backswingIdx]);
  const followThroughCm = Math.max(0, axialCm[followIdx] - axialCm[impactIdx]);
  const cuePitchAtSet = cuePitchSmoothed[addressIdx];
  const cuePitchAtImpact = cuePitchSmoothed[impactIdx];
  const cuePitchDriftDeg = cuePitchAtImpact - cuePitchAtSet;

  // 7. Score All 6 Radar Dimensions (0 - 100)
  const scoreVerticality = Math.round(
    clamp(100 - Math.max(0, Math.abs(forearmDeviationDeg) - 1.5) * 5.2, 25, 100)
  );

  const scoreElbowLock = Math.round(
    clamp(100 - Math.max(0, Math.abs(preImpactElbowDropCm) - 0.65) * 15.5, 20, 100)
  );

  const scoreHeadStability = Math.round(
    clamp(100 - Math.max(0, headBobCm - 0.55) * 17.5, 18, 100)
  );

  let scoreRhythm = 96;
  if (pauseDurationSec < 0.16) {
    scoreRhythm = Math.round(clamp(42 + (pauseDurationSec / 0.16) * 50, 32, 92));
  } else if (pauseDurationSec > 0.75) {
    scoreRhythm = Math.round(clamp(96 - (pauseDurationSec - 0.75) * 28, 60, 96));
  }

  const scorePenetration = Math.round(
    clamp(accelContinuityRatio * 52 + Math.pow(velAtImpactRatio, 1.4) * 48, 25, 100)
  );

  let followLenScore = 96;
  if (followThroughCm < 8.5) {
    followLenScore = clamp(35 + (followThroughCm / 8.5) * 58, 28, 93);
  } else if (followThroughCm > 24) {
    followLenScore = clamp(96 - (followThroughCm - 24) * 2.5, 70, 96);
  }
  const pitchPenalty = Math.max(0, Math.abs(cuePitchDriftDeg) - 1.0) * 8.5;
  const scoreFollowThrough = Math.round(clamp(followLenScore - pitchPenalty, 22, 100));

  const overallScore = Math.round(
    scoreHeadStability * 0.22 +
      scoreElbowLock * 0.2 +
      scoreVerticality * 0.16 +
      scorePenetration * 0.16 +
      scoreRhythm * 0.13 +
      scoreFollowThrough * 0.13
  );

  let rankBadge = { grade: 'B', label: '进阶打磨期', summary: '动作框架初具雏形，解决关键发力漏点后准度将明显跃升。' };
  if (overallScore >= 90) {
    rankBadge = { grade: 'S', label: '职业级基本功', summary: '锁肘、趴姿与穿透发力高度稳定，出杆重复性极佳。' };
  } else if (overallScore >= 80) {
    rankBadge = { grade: 'A', label: '俱乐部高手', summary: '整体发力顺畅，仅在细微停顿或延伸细节上有精进空间。' };
  } else if (overallScore < 65) {
    rankBadge = { grade: 'C', label: '基础定型期', summary: '检测到明显的身体起伏或发力脱节，建议优先做空杆定型训练。' };
  }

  // 8. Build Prioritized Coaching Diagnostics & Table Drills
  const diagnostics = [];

  if (headBobCm > 1.45) {
    diagnostics.push({
      id: 'head-lift',
      severity: headBobCm > 2.6 ? 'high' : 'medium',
      title: `击球期头部起伏偏大（上抬 ${headLiftCm.toFixed(1)} cm）`,
      impact: '出杆瞬间提前抬头看球会牵动肩膀上提，直接导致球杆向侧面偏斜并抬高母球打点。',
      drill: '专项训练【盲听进袋定格法】：出杆完成后下巴保持贴近球杆不动，只用余光看球或听球进袋声，默数 2 秒后再起身。',
      targetPhase: 'impact',
    });
  }

  if (Math.abs(preImpactElbowDropCm) > 1.55) {
    const dirWord = preImpactElbowDropCm > 0 ? '提前下沉掉肘' : '上耸抬肘';
    diagnostics.push({
      id: 'elbow-drop',
      severity: Math.abs(preImpactElbowDropCm) > 2.8 ? 'high' : 'medium',
      title: `触球前大臂${dirWord}（位移 ${Math.abs(preImpactElbowDropCm).toFixed(1)} cm）`,
      impact: '触球前掉大臂会让皮头走弧线（常见“低杆变中杆”），远台定杆和缩杆极易向前跑球。',
      drill: '专项训练【高架锁肘钟摆练习】：用另一只手轻轻托住持杆手肘尖作为触觉反馈，练习仅靠小臂自然下摆到触球点，触球后再允许顺势送肘。',
      targetPhase: 'impact',
    });
  }

  if (pauseDurationSec < 0.1) {
    diagnostics.push({
      id: 'rushed-backswing',
      severity: pauseDurationSec < 0.05 ? 'high' : 'medium',
      title: `后摆顶点急出杆（停顿仅 ${pauseDurationSec.toFixed(2)} s）`,
      impact: '拉杆尚未到位就开始向前发力，肌肉反向拉扯极易造成手腕翻转与出杆画龙。',
      drill: '专项训练【三拍呼吸停顿法】：最后一次拉杆到顶点时在心里默念“停—”（约 0.25~0.35 秒），感受球杆重量完全静止后再柔顺加速前送。',
      targetPhase: 'backswing',
    });
  }

  if (Math.abs(forearmDeviationDeg) > 5.5) {
    const gripAdvice =
      forearmDeviationDeg < 0
        ? `触球时小臂仍向后倾斜（${forearmAngleAtImpact.toFixed(1)}°），建议握杆手向杆尾方向后移约 ${Math.max(2, Math.round(Math.abs(forearmDeviationDeg) * 0.45))} cm`
        : `触球时小臂已越过垂直线向前（${forearmAngleAtImpact.toFixed(1)}°），建议握杆手向前移约 ${Math.max(2, Math.round(Math.abs(forearmDeviationDeg) * 0.45))} cm`;
    diagnostics.push({
      id: 'forearm-angle',
      severity: Math.abs(forearmDeviationDeg) > 10 ? 'high' : 'medium',
      title: `触球瞬间小臂未垂直地面（偏差 ${forearmDeviationDeg > 0 ? '+' : ''}${forearmDeviationDeg.toFixed(1)}°）`,
      impact: '小臂在触球点不是垂直最低点时，皮头正处于上下圆弧运动中，母球高低打点误差会被放大。',
      drill: `专项调整【握距校准】：${gripAdvice}，趴好将皮头贴住母球定格自查小臂是否刚好 90° 垂直。`,
      targetPhase: 'impact',
    });
  }

  if (scorePenetration < 74 || followThroughCm < 7.0) {
    diagnostics.push({
      id: 'poke-stroke',
      severity: followThroughCm < 5.0 || velAtImpactRatio < 0.78 ? 'high' : 'medium',
      title: `发力穿透不足 / 触球减速“点球”（送杆 ${followThroughCm.toFixed(1)} cm）`,
      impact: '大脑把母球表面当成了终点而提前刹车，母球旋转弱、旋转衰减快，拉杆和塞球吃不进力。',
      drill: '专项训练【假想目标穿透法】：瞄准母球前方 12 cm 处的台呢目标点持续加速送杆，送杆到位后虎口轻触胸口定住 1 秒。',
      targetPhase: 'follow',
    });
  }

  if (Math.abs(cuePitchDriftDeg) > 2.2) {
    diagnostics.push({
      id: 'cue-pitch',
      severity: 'medium',
      title: `出杆过程球杆仰角漂移（变化 ${cuePitchDriftDeg > 0 ? '+' : ''}${cuePitchDriftDeg.toFixed(1)}°）`,
      impact: '送杆时过度压腕或翘杆尾会导致皮头在触球瞬间上挑，破坏原本瞄准的母球打点高度。',
      drill: '专项训练【空瓶口水平直刺】：将矿泉水瓶平放台面，练习皮头平直伸入瓶口 12 cm 而不碰瓶壁。',
      targetPhase: 'follow',
    });
  }

  if (diagnostics.length === 0) {
    diagnostics.push({
      id: 'excellent-form',
      severity: 'good',
      title: '全链路发力结构高度标准',
      impact: '后摆停顿清晰、触球瞬间小臂接近 90° 垂直且头肘零多余晃动，已具备极高出杆稳定性。',
      drill: '进阶挑战【远台直球定杆十连测】：在远台连续打 10 颗中力定杆，检验高压距离下皮头打点高度的一致性。',
      targetPhase: 'impact',
    });
  }

  // Enrich per-frame telemetry array for synchronized video HUD & interactive charts
  const baseHeadY = refHeadY;
  const anchorElbowPx = {
    x: kinematics[backswingIdx].elbow.x,
    y: kinematics[backswingIdx].elbow.y,
  };
  const anchorShoulderPx = {
    x: kinematics[backswingIdx].shoulder.x,
    y: kinematics[backswingIdx].shoulder.y,
  };
  const anchorBridgePx = {
    x: median(kinematics.map((k) => k.bridge.x)),
    y: median(kinematics.map((k) => k.bridge.y)),
  };
  const anchorHeadPx = {
    x: kinematics[backswingIdx].head.x,
    y: baseHeadY,
  };

  const timeline = kinematics.map((k, i) => ({
    frameIndex: i,
    time: k.time,
    relTime: Number((k.time - kinematics[impactIdx].time).toFixed(3)),
    axialCm: Number((axialCm[i] - axialCm[impactIdx]).toFixed(2)),
    velocityMS: Number((smoothVelCmS[i] / 100).toFixed(2)),
    accelMS2: Number((accelCmS2[i] / 100).toFixed(2)),
    forearmDeg: Number(forearmDegSmoothed[i].toFixed(1)),
    elbowDropCm: Number(((elbowYSmoothed[i] - refElbowY) * cmPerPx).toFixed(2)),
    headLiftCm: Number(((baseHeadY - headYSmoothed[i]) * cmPerPx).toFixed(2)),
    cuePitchDeg: Number(cuePitchSmoothed[i].toFixed(2)),
    shoulder: k.shoulder,
    elbow: k.elbow,
    wrist: k.wrist,
    bridge: k.bridge,
    hip: k.hip,
    head: k.head,
    cue: k.cue,
  }));

  return {
    meta: {
      engineLabel,
      videoWidth,
      videoHeight,
      gripSide,
      gripSideLabel: gripSide === 'right' ? '右手持杆' : '左手持杆',
      facingDir,
      cmPerPx,
      medianForearmPx,
      sampleCount: n,
      durationSec: Number((kinematics[n - 1].time - kinematics[0].time).toFixed(2)),
    },
    overallScore,
    rankBadge,
    phases: {
      address: {
        index: addressIdx,
        time: kinematics[addressIdx].time,
        label: '架杆准备',
      },
      backswing: {
        index: backswingIdx,
        time: kinematics[backswingIdx].time,
        label: '后摆顶点',
      },
      impact: {
        index: impactIdx,
        time: kinematics[impactIdx].time,
        label: '触球瞬间',
      },
      follow: {
        index: followIdx,
        time: kinematics[followIdx].time,
        label: '送杆终点',
      },
    },
    metrics: {
      forearmAngleAtImpact: Number(forearmAngleAtImpact.toFixed(1)),
      forearmDeviationDeg: Number(forearmDeviationDeg.toFixed(1)),
      preImpactElbowDropCm: Number(preImpactElbowDropCm.toFixed(2)),
      postImpactElbowDropCm: Number(postImpactElbowDropCm.toFixed(2)),
      headBobCm: Number(headBobCm.toFixed(2)),
      headLiftCm: Number(headLiftCm.toFixed(2)),
      pauseDurationSec: Number(pauseDurationSec.toFixed(2)),
      warmUpStrokes,
      peakSpeedMS: Number(peakSpeedMS.toFixed(2)),
      velAtImpactRatio: Number((velAtImpactRatio * 100).toFixed(0)),
      backswingLengthCm: Number(backswingLengthCm.toFixed(1)),
      followThroughCm: Number(followThroughCm.toFixed(1)),
      cuePitchDriftDeg: Number(cuePitchDriftDeg.toFixed(1)),
    },
    radar: [
      { key: 'head', label: '趴姿稳定', score: scoreHeadStability, valueText: `${headBobCm.toFixed(1)} cm` },
      { key: 'elbow', label: '锁肘定力', score: scoreElbowLock, valueText: `${Math.abs(preImpactElbowDropCm).toFixed(1)} cm` },
      { key: 'vertical', label: '小臂垂直', score: scoreVerticality, valueText: `${forearmAngleAtImpact.toFixed(1)}°` },
      { key: 'rhythm', label: '停顿节奏', score: scoreRhythm, valueText: `${pauseDurationSec.toFixed(2)} s` },
      { key: 'penetration', label: '发力穿透', score: scorePenetration, valueText: `${peakSpeedMS.toFixed(2)} m/s` },
      { key: 'follow', label: '送杆延伸', score: scoreFollowThrough, valueText: `${followThroughCm.toFixed(1)} cm` },
    ],
    diagnostics,
    anchors: {
      baseHeadY,
      refElbowY,
      anchorElbowPx,
      anchorShoulderPx,
      anchorBridgePx,
      anchorHeadPx,
      forearmPx: medianForearmPx,
      facingDir,
    },
    timeline,
  };
}
