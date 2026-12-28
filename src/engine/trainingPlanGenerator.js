/**
 * Personalized Billiards Training Plan Engine
 * Fuses quantitative video stroke biomechanics (`report`) with the player's self-reported
 * game discipline, current skill tier, match pain points, and weekly practice schedule.
 */

export const GAME_TYPES = [
  { id: 'chinese8', label: '中式八球 / 黑八', short: '中式台球' },
  { id: 'snooker', label: '斯诺克 (Snooker)', short: '斯诺克' },
  { id: 'nineball', label: '美式九球 / 十球', short: '美式九球' },
];

export const SKILL_LEVELS = [
  {
    id: 'L1',
    label: 'L1 零基础新手',
    desc: '刚接触台球，手架与趴姿未定型，近台直球常打偏',
    sessionFocus: '建立稳固手架与 90° 钟摆肌肉记忆',
    passMultiplier: 0.55,
  },
  {
    id: 'L2',
    label: 'L2 娱乐入门级',
    desc: '近台能进、中远台不稳，偶能连进 2~3 颗，走位靠随缘',
    sessionFocus: '消除抬头掉肘顽疾，掌握定杆与基础高低杆',
    passMultiplier: 0.72,
  },
  {
    id: 'L3',
    label: 'L3 进阶爱好者',
    desc: '懂高低杆与加塞，常连进 4~6 颗（偶有清台 / 斯诺克单杆 25+）',
    sessionFocus: '打磨皮头打点精度、发力穿透度与中远台走位成功率',
    passMultiplier: 0.88,
  },
  {
    id: 'L4',
    label: 'L4 俱乐部高阶',
    desc: '具备稳定清台能力或斯诺克单杆 50+，追求高压下极致一致性',
    sessionFocus: '极限远台抗压稳定性、毫米级母球停点与零失误连续性',
    passMultiplier: 1.0,
  },
];

export const PAIN_POINTS = [
  { id: 'long_miss', label: '远台准度差 / 经常莫名偏杆' },
  { id: 'weak_draw', label: '低杆拉不回来 / 定杆总往前跑' },
  { id: 'power_collapse', label: '发力越大越打不准（大力变形）' },
  { id: 'spin_error', label: '加塞球总算不准偏移（让点混乱）' },
  { id: 'inconsistent', label: '状态起伏极大，今天准明天崩' },
];

export const WEEKLY_SCHEDULES = [
  { id: 'casual', label: '每周 1~2 次（每次 60 分钟）', sessionsPerWeek: 2, minutesPerSession: 60 },
  { id: 'regular', label: '每周 3~4 次（每次 90 分钟）', sessionsPerWeek: 3.5, minutesPerSession: 90 },
  { id: 'intensive', label: '每周 5 次+（每次 120 分钟）', sessionsPerWeek: 5, minutesPerSession: 120 },
];

export const DEFAULT_PLAYER_PROFILE = {
  gameType: 'chinese8',
  skillLevel: 'L2',
  painPoints: ['weak_draw', 'long_miss'],
  weeklySchedule: 'regular',
};

function scaleReps(baseTen, mult) {
  return Math.max(4, Math.min(10, Math.round(baseTen * mult)));
}

/**
 * Generates a complete, personalized 4-week + per-session training plan combining
 * the video's measured biomechanical leaks and the player's answered profile.
 */
export function generateTrainingPlan(report, profile = DEFAULT_PLAYER_PROFILE) {
  if (!report) return null;

  const game = GAME_TYPES.find((g) => g.id === profile.gameType) || GAME_TYPES[0];
  const level = SKILL_LEVELS.find((l) => l.id === profile.skillLevel) || SKILL_LEVELS[1];
  const sched = WEEKLY_SCHEDULES.find((w) => w.id === profile.weeklySchedule) || WEEKLY_SCHEDULES[1];
  const selectedPains = (profile.painPoints?.length ? profile.painPoints : ['long_miss']).map(
    (pid) => PAIN_POINTS.find((p) => p.id === pid) || PAIN_POINTS[0]
  );

  const m = report.metrics;
  const totalMin = sched.minutesPerSession;

  // 1. Cross-reference Player's Pain Points with Measured Video Biomechanics ("痛点破案归因")
  const rootCauseInsights = [];

  for (const pain of selectedPains) {
    if (pain.id === 'weak_draw') {
      if (Math.abs(m.preImpactElbowDropCm) > 1.35 || m.cuePitchDriftDeg > 1.8) {
        rootCauseInsights.push(
          `【低杆/定杆痛点破案】你反馈“低杆拉不回来、定杆往前跑”，视频实测找到了直接病因：触球前大臂下沉了 ${Math.abs(m.preImpactElbowDropCm).toFixed(1)} cm（球杆仰角变化 ${m.cuePitchDriftDeg > 0 ? '+' : ''}${m.cuePitchDriftDeg}°），导致瞄准时的低杆打点在撞球瞬间上移成了中杆。`
        );
      } else if (m.velAtImpactRatio < 82 || m.followThroughCm < 8.0) {
        rootCauseInsights.push(
          `【低杆/定杆痛点破案】你的锁肘不错，但触球瞬间速度保持率仅 ${m.velAtImpactRatio}%、送杆仅 ${m.followThroughCm} cm（典型触球前减速“点球”），皮头与母球作用时间过短，旋转吃不进去。`
        );
      } else {
        rootCauseInsights.push(
          `【低杆/定杆进阶】你的侧面发力框架已较扎实（送杆 ${m.followThroughCm} cm），定杆跑球主要源于瞄准时皮头离母球过远（> 1.5cm）或后手握拳过紧锁死了手腕顺势释放。`
        );
      }
    } else if (pain.id === 'power_collapse') {
      if (m.pauseDurationSec < 0.14 || m.headBobCm > 1.3) {
        rootCauseInsights.push(
          `【大力变形痛点破案】你一发力就失准，视频显示后摆停顿仅 ${m.pauseDurationSec} s、击球期头部起伏 ${m.headBobCm} cm——拉杆未停稳就靠肩膀猛拽，身体上抬直接拉偏了出杆直线。`
        );
      } else {
        rootCauseInsights.push(
          `【大力发力优化】你的节奏稳定（后停顿 ${m.pauseDurationSec} s），发大力失准时重点检查后手最后三指是否在触球前突然攥紧导致杆头侧甩。`
        );
      }
    } else if (pain.id === 'long_miss') {
      if (m.headBobCm > 1.2) {
        rootCauseInsights.push(
          `【远台偏杆痛点破案】远台容错角不足 0.5°，而视频测出你在击球瞬间头部起伏达 ${m.headBobCm} cm——提前抬头看球牵动肩部微倾，是远台莫名偏杆的头号元凶。`
        );
      } else if (Math.abs(m.forearmDeviationDeg) > 5.0) {
        rootCauseInsights.push(
          `【远台偏杆痛点破案】触球瞬间小臂夹角为 ${m.forearmAngleAtImpact}°（偏离垂直线 ${m.forearmDeviationDeg > 0 ? '+' : ''}${m.forearmDeviationDeg}°），握距偏差使皮头在接触母球时未处于最平直轨道。`
        );
      } else {
        rootCauseInsights.push(
          `【远台准度精进】侧面基本功达标（${report.overallScore}分），远台偏杆建议进一步结合正后方机位排查主视眼是否偏离球杆垂直平面，以及小臂是否存在内外翻。`
        );
      }
    } else if (pain.id === 'spin_error') {
      rootCauseInsights.push(
        `【加塞偏移提示】加塞稳定性高度依赖出杆速度一致性与平直送杆。你当前峰值杆速 ${m.peakSpeedMS} m/s、送杆 ${m.followThroughCm} cm；${
          report.overallScore < 78
            ? '建议先按本计划把中杆不加塞动作稳定到 80 分以上，再练固定一档力度的先角平行加塞。'
            : '可在保持当前顺滑送杆的前提下，专项建立“小力偏杆多、大力下塞弧线前冲”的固定力度让点表。'
        }`
      );
    } else if (pain.id === 'inconsistent') {
      rootCauseInsights.push(
        `【状态起伏破案】状态时好时坏的核心原因往往是“运杆与后停顿节奏不固定”。当前测得运杆 ${m.warmUpStrokes} 次、后摆停顿 ${m.pauseDurationSec} s，需通过固化“固定运杆次数 + 0.3s 顶点停顿”把动作变成自动化程序。`
      );
    }
  }

  // Level vs Biomechanics Gap Check (认知与动作匹配度评估)
  let calibrationNote = '';
  if ((level.id === 'L3' || level.id === 'L4') && report.overallScore < 72) {
    calibrationNote = `你在${game.short}已有不错的实战经验（${level.label}），但视频暴露了明显的基本功代偿漏点（综合 ${report.overallScore} 分）。这正是限制你突破更高清台率的“隐形天花板”，前两周务必降速重塑定帧动作。`;
  } else if ((level.id === 'L1' || level.id === 'L2') && report.overallScore >= 84) {
    calibrationNote = `你的出杆动作框架非常干净（综合 ${report.overallScore} 分），远超同阶段${level.label}球友！你目前欠缺的不是发力姿势，而是瞄准点感与母球分离角经验，训练重心可直接向实战球形倾斜。`;
  } else {
    calibrationNote = `结合你的【${level.label}】定位与视频实测（${report.overallScore}分 · ${report.rankBadge.grade}级），本计划按“${sched.label}”为你分配了“姿势纠偏 + 杆法控制 + ${game.short}实战通关”三段式课表。`;
  }

  // 2. Build Single-Session Timed Drill Blocks (精确到分钟、组数与等级达标线)
  const mult = level.passMultiplier;
  const sessionBlocks = [];

  // Block 1 (25% time): Targeted Biomechanics Fix Drill from Video's #1 Weakness
  const min1 = Math.round(totalMin * 0.25);
  if (m.headBobCm > 1.35) {
    sessionBlocks.push({
      phase: '第一阶段 · 病灶定型热身',
      durationMin: min1,
      title: '下巴贴杆“盲听进袋”定帧热身',
      setup: '将目标球放在中袋或底袋袋口前 1 颗球位置，母球摆在开球线形成半台直球。',
      execution: '正常运杆出杆，击球瞬间眼睛盯死母球原本所在的台呢印记，绝对不抬头看目标球，听球落袋声并在心里默数“1、2”后再起身。',
      passCriteria: `打 3 组 × 10 颗；要求至少 ${scaleReps(9, mult)}/10 进袋且全程下巴零上抬（下次复拍头部起伏压至 < 0.9 cm）。`,
      metricTarget: `当前头部起伏 ${m.headBobCm} cm → 目标 < 0.9 cm`,
    });
  } else if (Math.abs(m.preImpactElbowDropCm) > 1.45) {
    sessionBlocks.push({
      phase: '第一阶段 · 病灶定型热身',
      durationMin: min1,
      title: '空瓶口锁肘水平直刺 + 近台定杆',
      setup: '先将矿泉水瓶平放球台练空杆 3 分钟，随后摆中近台（相距 3 颗球宽）直球。',
      execution: '感受大臂手肘像挂在空中固定挂钩上，仅靠小臂像钟摆一样自然下荡触球；皮头伸入瓶口 12 cm 不碰塑料瓶内壁。',
      passCriteria: `空瓶直刺连续 ${Math.round(25 * mult)} 次不碰壁；随后近台定杆 20 颗，成功定住 ${scaleReps(9, mult) * 2} 颗。`,
      metricTarget: `当前触球前掉肘 ${Math.abs(m.preImpactElbowDropCm)} cm → 目标 < 1.0 cm`,
    });
  } else if (m.pauseDurationSec < 0.12) {
    sessionBlocks.push({
      phase: '第一阶段 · 节奏固化热身',
      durationMin: min1,
      title: '“三运一停”呼吸节拍空杆与直球',
      setup: '开球区摆中台直球（母球与目标球相距约 60 cm）。',
      execution: '严格执行固定节奏：匀速平缓运杆 3 次 → 最后一次向后拉到顶点完全停住，心里默念“停—”（约 0.3 秒） → 由慢到快柔顺加速穿过母球。',
      passCriteria: `连续 20 颗直球每一杆都做到肉眼可见的后停顿，进球率达到 ${scaleReps(9, mult)}/10。`,
      metricTarget: `当前后摆停顿 ${m.pauseDurationSec} s → 目标 0.22~0.38 s`,
    });
  } else {
    sessionBlocks.push({
      phase: '第一阶段 · 手感激活热身',
      durationMin: min1,
      title: game.id === 'snooker' ? '斯诺克蓝球点中台直球定帧激活' : '中台五分点直球纯中杆激活',
      setup: game.id === 'snooker' ? '粉球/蓝球置点位，母球在 D 区开球线摆正中台直球。' : '目标球置球台中心五分点，母球置开球线正中。',
      execution: `保持你当前 ${m.forearmAngleAtImpact}° 的小臂触球角度与 ${m.pauseDurationSec}s 后停顿，击球后手腕送至胸口定格 1.5 秒检验母球是否走纯直线不带侧旋。`,
      passCriteria: `2 组 × 15 颗；每组进袋不少于 ${Math.round(14 * mult)} 颗，且母球跟进撞库后沿原线直线弹回。`,
      metricTarget: `保持小臂角 88°~92° · 送杆 12~16 cm`,
    });
  }

  // Block 2 (35% time): Cue-Ball Control & Penetration Ladder (穿透力与杆法阶梯)
  const min2 = Math.round(totalMin * 0.35);
  sessionBlocks.push({
    phase: '第二阶段 · 发力穿透与杆法控制',
    durationMin: min2,
    title:
      m.velAtImpactRatio < 82 || m.followThroughCm < 8.5 || profile.painPoints?.includes('weak_draw')
        ? '定杆 / 缩杆五档退台阶梯科目 (Dr. Dave F2/F4)'
        : `${game.short}高、中、低三杆同点位走位控制`,
    setup: '目标球距底袋口约 35 cm 摆直球；在目标球后方每隔 25 cm 用巧克粉做 1~5 号距离标记点。',
    execution:
      '母球从 1 号近点开始打纯定杆（或拉回一库低杆）：打成则母球后退一档增大距离，打丢或母球向前跑超过半颗球则前进一档。重点体会“瞄准母球前方 12 cm 持续加速穿透”，严禁触球前刹车。',
    passCriteria:
      level.id === 'L1'
        ? '在 1~2 号距离档位完成 10 进 6 的稳定定杆（母球停留误差 < 2 颗球）。'
        : level.id === 'L2'
        ? '在 10 杆内成功退台推进到第 3 号中台标记点，定杆母球向前滑动不超过 1 颗球。'
        : level.id === 'L3'
        ? '10 杆内推进并通关第 4 号中远台定杆（停球误差 < 3 cm），且 3 号位低杆稳定拉回开球线。'
        : '10 杆内打通第 5 号远台定杆 + 4 号位强低杆拉回顶库，全程不靠抡大臂代偿。',
    metricTarget: `触球速度保持率 ≥ 90% · 送杆延伸 ≥ 11 cm（当前 ${m.followThroughCm} cm）`,
  });

  // Block 3 (40% time): Game-Specific Tactical / Pain-Point Drill
  const min3 = totalMin - min1 - min2;
  const gameDrillMap = {
    chinese8: {
      L1: {
        title: '中式半台“三角三球”顺毛走位通关',
        setup: '在底袋与中袋之间半台区域摆 3 颗开放角度球（无贴库球），自由球开局。',
        execution: '每杆只用推杆或定杆叫下一颗球最舒服的自然角度，禁止大力猛抽。',
        pass: '连续完成 4 局三球清台（中途失误重计当前局）。',
      },
      L2: {
        title: '中式五分点远台直球 + L 型五球简化清台',
        setup: '前 15 分钟打开球线→五分点→底袋远台直球；后半段在半台摆 L 型 5 颗球自由球清台。',
        execution: '远台球严格执行“后摆停 0.25s + 出杆不抬头”；L 型清台只允许用一库以内自然走位。',
        pass: '远台直球 20 进 9 以上；L 型五球清台成功完成 4 次。',
      },
      L3: {
        title: '中式八球“小蛇彩 6 球”中线走位 + 远台薄球攻坚',
        setup: '沿球台中线均匀摆 6 颗球（小蛇彩），自由球起步，按顺序不碰其他球清完。',
        execution: '严格控制小角度分离角与母球走位距离，体会“轻推深送”而非顿挫点球。',
        pass: '单次训练内完成 3 把 6 球零失误清台；远台 15°~30° 薄球 15 进 9。',
      },
      L4: {
        title: '中式全台 9 球蛇彩抗压清台 + 极限贴库/远台组合',
        setup: '中线摆满 9 颗球（含两颗紧贴顶底库边球），自由球开局，打丢一颗即全部重摆。',
        execution: '在长局高压下保持第 9 颗球与第 1 颗球完全相同的运杆次数与后摆停顿节奏。',
        pass: '单次课内至少打通 2 把完整 9 球蛇彩，或完成连续 3 局标准炸清/接清模拟。',
      },
    },
    snooker: {
      L1: {
        title: '斯诺克黑球/粉球点位双侧摆球入门',
        setup: '黑球放点位，在黑球两侧各摆 3 颗半台红球，形成“一红一彩”基础衔接。',
        execution: '下巴轻触球杆保持主视眼居中，打进红球后利用自然推杆或小定杆叫黑球。',
        pass: '单杆连续打进“2 红 + 2 彩”（14~16 分）累计成功 5 次。',
      },
      L2: {
        title: '斯诺克 T 字区“一红一黑”连续围绕练习',
        setup: '粉球与黑球之间中线摆 5 颗红球，黑球归位，从自由球开始围绕黑球/粉球连续进攻。',
        execution: '专注小臂纯钟摆垂直触球，严控母球每次走位停在黑球上方 15~30° 舒服角度。',
        pass: '单杆拿到 24 分以上（3 红 3 彩）累计达成 3 次；蓝球远台直球 15 进 7。',
      },
      L3: {
        title: '斯诺克单杆 40+ 蛇彩围球 + 顶库远台红球精准进攻',
        setup: '摆标准 6 颗彩球 + 粉黑之间 6 颗直线红球；另抽 15 分钟练 D 区打底袋远台红球。',
        execution: '每一杆后摆顶点保持 0.3s 静止，远台红球出杆后下巴锁死在台面高度直到红球进袋。',
        pass: '围球练习打出 2 杆单杆 40+；远台红球 20 进 10 且母球安全贴回顶库。',
      },
      L4: {
        title: '斯诺克整台 15 红清彩抗压模拟 & 极限窄袋远台',
        setup: '标准六彩归位 + 10~15 颗半散开红球局，按正式比赛规则单杆破百冲击模拟。',
        execution: '重点监控第 50 分以后的呼吸与运杆节奏，杜绝高压球加快运杆或手腕僵硬。',
        pass: '单次课打出至少 2 杆 60+（或清完六彩 27 分连续 3 次零失误）。',
      },
    },
    nineball: {
      L1: {
        title: '美式半台 4 球顺序清台（自由球起步）',
        setup: '随机在半台散放 1~4 号球，每次从手中自由球开始按号码顺序清完。',
        execution: '体会顺滑活塞式送杆延伸，靠自然推杆和一库走位衔接下一颗号码球。',
        pass: '单次课内零失误清完 4 球累计 6 局。',
      },
      L2: {
        title: '美式九球 L 型 6 球多库走位通关',
        setup: '沿长短库摆 L 型 6 颗号码球，自由球起步按顺序清台。',
        execution: '利用两库自然迎球线路走位（顺赛自然延伸），避免强行死拉低杆急刹车。',
        pass: '成功无失误清完 6 球累计 4 局。',
      },
      L3: {
        title: '美式九球“幽灵局 (Ghost Drill)” 7 球对抗赛',
        setup: '开球散放 7 颗球后拿自由球上手，与“幽灵”抢 5 局（中途一旦打丢即算幽灵赢该局）。',
        execution: '大跨度走位前先规划好三库母球路线，出杆时保持手腕放松穿透，严禁戳球。',
        pass: '在 7 球幽灵对抗中以 5:3 或更优比分击败幽灵。',
      },
      L4: {
        title: '美式 9 球 / 10 球标准“冲球 + 清台”幽灵抢 7 考核',
        setup: '含标准冲球（追求一号球控位与母球停中台）+ 9 球幽灵局高压对抗。',
        execution: '冲球与长台薄球全程保持锁肘不抬头，检验大发力与轻柔走位切换时的节奏稳定性。',
        pass: '9 球自由球幽灵局抢 7 获胜，且冲球有球进袋兼母球停中台率 ≥ 65%。',
      },
    },
  };

  const gd = (gameDrillMap[game.id] || gameDrillMap.chinese8)[level.id];
  sessionBlocks.push({
    phase: `第三阶段 · ${game.short}实战转化考核`,
    durationMin: min3,
    title: gd.title,
    setup: gd.setup,
    execution: gd.execution,
    passCriteria: gd.pass,
    metricTarget: `实战压力下维持综合动作评分 ≥ ${Math.min(94, Math.max(78, report.overallScore + 10))} 分`,
  });

  // 3. Four-Week Progressive Roadmap
  const fourWeekRoadmap = [
    {
      week: '第 1 周',
      theme: '病灶剥离与空杆/近台定帧',
      goal:
        report.diagnostics[0]?.severity !== 'good'
          ? `集中纠正头号扣分项【${report.diagnostics[0].title.split('（')[0]}】，先不管远台进球率，只考核动作定格达标率。`
          : '固化当前优质发力节奏，建立固定运杆次数与后摆顶点停顿仪式感。',
      checkpoint: `每次练球前拍 3 杆侧面慢动作自查：头部起伏 < 1.1 cm、触球前掉肘 < 1.2 cm。`,
    },
    {
      week: '第 2 周',
      theme: '握距校准与母球穿透力进阶',
      goal: '校准握杆位置使触球瞬间小臂稳定在 88°~92° 垂直区间，打通定杆/低杆退台阶梯。',
      checkpoint: `触球速度保持率稳定在 88% 以上，送杆自然延伸达到 11~16 cm。`,
    },
    {
      week: '第 3 周',
      theme: `${selectedPains[0].label.split(' ')[0]}专项突破`,
      goal: `将稳固的侧面发力迁移到中远台与连续走位球形中，消除发力增大时的身体代偿。`,
      checkpoint: `完成单次课表第二、三阶段的通关及格线，高压球不抢节奏。`,
    },
    {
      week: '第 4 周',
      theme: `${game.short}抗压通关与视频复测对比`,
      goal: '在计分对抗或连续清台考核压力下检验动作不变形能力，复拍视频对比首周数据。',
      checkpoint: `上传新侧面视频复测：目标综合评分从 ${report.overallScore} 分提升至 ${Math.min(96, report.overallScore + 12)} 分以上！`,
    },
  ];

  return {
    profileSummary: {
      gameLabel: game.short,
      levelLabel: level.label,
      scheduleLabel: sched.label,
      minutesPerSession: totalMin,
      sessionsPerWeek: sched.sessionsPerWeek,
      focusTag: level.sessionFocus,
    },
    calibrationNote,
    rootCauseInsights,
    sessionBlocks,
    fourWeekRoadmap,
  };
}
