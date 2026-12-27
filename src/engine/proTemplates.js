/**
 * Built-in Pro Biomechanical Reference Templates
 * Normalized relative to player's shoulder anchor and forearm length (L = 1.0 = ~26cm),
 * time-indexed by dt = (t - t_impact) in seconds so any user video aligns at exact ball contact (dt = 0).
 */

export const PRO_TEMPLATES = {
  pendulum: {
    id: 'pendulum',
    name: '经典钟摆式模板',
    subtitle: '斯诺克教科书发力（锁死大臂 · 纯小臂钟摆）',
    benchmarks: {
      forearmAngleAtImpact: 90.0,
      preImpactElbowDropCm: 0.3,
      headBobCm: 0.25,
      pauseDurationSec: 0.28,
      followThroughCm: 14.2,
      cuePitchDriftDeg: 0.2,
    },
    /**
     * Given dt = t - t_impact (seconds), returns normalized stroke phase kinematics:
     * - wristSwingRad: angle of forearm from vertical (+ = forward toward ball, - = pulled back)
     * - elbowDropRatio: vertical drop of elbow as fraction of forearm length
     * - headLiftRatio: vertical lift of head as fraction of forearm length
     */
    sampleAt(dt) {
      let wristSwingRad = 0;
      let elbowDropRatio = 0;

      if (dt < -1.15) {
        // Smooth warm-up feathering oscillations
        const phase = (dt + 1.15) * 5.2;
        wristSwingRad = -0.18 + 0.16 * Math.sin(phase);
      } else if (dt < -0.52) {
        // Final smooth slow pullback (-1.15s -> -0.52s)
        const u = (dt + 1.15) / 0.63;
        const ease = u * u * (3 - 2 * u);
        wristSwingRad = -0.04 + (-0.48 - -0.04) * ease;
      } else if (dt < -0.24) {
        // Crisp 0.28s backswing pause at apex (-0.52s -> -0.24s)
        wristSwingRad = -0.48;
      } else if (dt <= 0) {
        // Pure accelerating forward stroke (-0.24s -> 0.00s impact at vertical 0 rad)
        const u = (dt + 0.24) / 0.24;
        const accel = u * u * (2.2 - 1.2 * u);
        wristSwingRad = -0.48 * (1 - accel);
        elbowDropRatio = 0.01 * u;
      } else if (dt <= 0.28) {
        // Smooth follow-through past vertical (0.00s -> +0.28s)
        const u = dt / 0.28;
        const decel = 1 - Math.pow(1 - u, 2.4);
        wristSwingRad = 0.52 * decel;
        elbowDropRatio = 0.01 + 0.025 * decel;
      } else {
        // Freeze on finish (定杆延伸停住)
        wristSwingRad = 0.52;
        elbowDropRatio = 0.035;
      }

      return {
        wristSwingRad,
        elbowDropRatio,
        headLiftRatio: 0.004 * Math.sin(dt * 2),
      };
    },
  },

  piston: {
    id: 'piston',
    name: '现代活塞穿透式模板',
    subtitle: '中式/美式强穿透发力（触球前锁肘 · 触球后顺势送肩肘）',
    benchmarks: {
      forearmAngleAtImpact: 89.6,
      preImpactElbowDropCm: 0.45,
      headBobCm: 0.3,
      pauseDurationSec: 0.24,
      followThroughCm: 17.5,
      cuePitchDriftDeg: 0.15,
    },
    sampleAt(dt) {
      let wristSwingRad = 0;
      let elbowDropRatio = 0;

      if (dt < -1.05) {
        const phase = (dt + 1.05) * 5.6;
        wristSwingRad = -0.16 + 0.15 * Math.sin(phase);
      } else if (dt < -0.46) {
        const u = (dt + 1.05) / 0.59;
        const ease = u * u * (3 - 2 * u);
        wristSwingRad = -0.03 + (-0.52 - -0.03) * ease;
      } else if (dt < -0.22) {
        // 0.24s solid pause
        wristSwingRad = -0.52;
      } else if (dt <= 0) {
        const u = (dt + 0.22) / 0.22;
        const accel = Math.pow(u, 1.85);
        wristSwingRad = -0.52 * (1 - accel);
        elbowDropRatio = 0.015 * u;
      } else if (dt <= 0.3) {
        // Piston follow-through: after contact, elbow drops slightly so the wrist drives horizontally!
        const u = dt / 0.3;
        const decel = 1 - Math.pow(1 - u, 2.5);
        wristSwingRad = 0.62 * decel;
        elbowDropRatio = 0.015 + 0.095 * decel;
      } else {
        wristSwingRad = 0.62;
        elbowDropRatio = 0.11;
      }

      return {
        wristSwingRad,
        elbowDropRatio,
        headLiftRatio: 0.005 * Math.sin(dt * 2),
      };
    },
  },
};

/**
 * Projects a pro template at relative time `dt = t - t_impact` onto the user's anatomical scale & facing direction
 * so it can be drawn directly over the video canvas as a gold reference ghost skeleton.
 */
export function buildProOverlayPose({
  templateId = 'pendulum',
  dt,
  anchorElbowPx,
  anchorShoulderPx,
  anchorBridgePx,
  anchorHeadPx,
  forearmPx,
  facingDir = 1,
}) {
  const tpl = PRO_TEMPLATES[templateId] || PRO_TEMPLATES.pendulum;
  const k = tpl.sampleAt(dt);

  const elbow = {
    x: anchorElbowPx.x,
    y: anchorElbowPx.y + k.elbowDropRatio * forearmPx,
  };

  // Forearm hangs down from elbow; positive wristSwingRad swings wrist in `facingDir` (towards bridge/ball)
  const wrist = {
    x: elbow.x + facingDir * Math.sin(k.wristSwingRad) * forearmPx,
    y: elbow.y + Math.cos(k.wristSwingRad) * forearmPx,
  };

  const gripPoint = {
    x: elbow.x + facingDir * Math.sin(k.wristSwingRad) * (forearmPx * 1.12),
    y: elbow.y + Math.cos(k.wristSwingRad) * (forearmPx * 1.12),
  };

  const shoulder = {
    x: anchorShoulderPx.x,
    y: anchorShoulderPx.y + k.elbowDropRatio * forearmPx * 0.35,
  };

  const head = {
    x: anchorHeadPx.x,
    y: anchorHeadPx.y - k.headLiftRatio * forearmPx,
  };

  const bridge = {
    x: anchorBridgePx.x,
    y: anchorBridgePx.y,
  };

  // Cue line passes from gripPoint through bridge pivot and extends 0.45 * forearmPx to cue tip
  const dx = bridge.x - gripPoint.x;
  const dy = bridge.y - gripPoint.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;

  const cueButt = {
    x: gripPoint.x - ux * forearmPx * 0.7,
    y: gripPoint.y - uy * forearmPx * 0.7,
  };
  const cueTip = {
    x: bridge.x + ux * forearmPx * 0.55,
    y: bridge.y + uy * forearmPx * 0.55,
  };

  return {
    templateName: tpl.name,
    head,
    shoulder,
    elbow,
    wrist,
    gripPoint,
    bridge,
    cueButt,
    cueTip,
  };
}
