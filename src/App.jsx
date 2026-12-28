import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import VideoOverlayStage from './components/VideoOverlayStage';
import WaveformChart from './components/WaveformChart';
import RadarHexagon from './components/RadarHexagon';
import { CameraGuideModal, WebcamRecorderModal } from './components/Modals';
import { SkillAssessmentModal, TrainingPlanPanel } from './components/TrainingPlanStudio';
import AIAssistantPanel from './components/AIAssistant';
import { extractVideoPoseTrack, ensurePoseLandmarker } from './engine/poseEngine';
import { analyzeBilliardsStroke } from './engine/strokeAnalyzer';
import {
  buildStrokeReportDataUrl,
  buildTrainingPlanDataUrl,
} from './engine/reportCardExporter';
import {
  DEFAULT_PLAYER_PROFILE,
  generateTrainingPlan,
} from './engine/trainingPlanGenerator';
import {
  createDefaultAiSettings,
  isAiConfigured,
  loadAiSettings,
  saveAiSettings,
} from './engine/aiAssistant';
import {
  applyThemeToDocument,
  persistTheme,
  resolveInitialTheme,
} from './theme';

const BASE_URL = import.meta.env.BASE_URL || './';
const PROFILE_STORAGE_KEY = 'cuesight_player_profile_v1';
const CHECKS_STORAGE_KEY = 'cuesight_drill_checks_v1';

const DEMO_CLIPS = [
  {
    id: 'pro_standard',
    title: '标准定杆发力示范',
    badgeClass: 'dot-good',
    videoUrl: `${BASE_URL}demos/pro_standard.mp4`,
  },
  {
    id: 'amateur_faults',
    title: '业余典型：抬头 + 提前掉肘 + 急出杆',
    badgeClass: 'dot-fault',
    videoUrl: `${BASE_URL}demos/amateur_faults.mp4`,
  },
  {
    id: 'poke_stroke',
    title: '发力不透：触球减速“点球”',
    badgeClass: 'dot-warn',
    videoUrl: `${BASE_URL}demos/poke_stroke.mp4`,
  },
];

const INSPECTOR_TABS = [
  { id: 'diagnostics', label: '动作诊断' },
  { id: 'plan', label: '周期训练计划' },
  { id: 'ai', label: 'AI 助教' },
];

export default function App() {
  const stageRef = useRef(null);
  const fileInputRef = useRef(null);
  const abortRef = useRef(null);
  const demoTracksCacheRef = useRef(null);
  const moreMenuRef = useRef(null);

  const [theme, setTheme] = useState(() => resolveInitialTheme());
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const [activeSourceId, setActiveSourceId] = useState('amateur_faults');
  const [userClip, setUserClip] = useState(null); // { url, title }
  const [videoDuration, setVideoDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(0.5);

  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(5.0);
  const [preferredHand, setPreferredHand] = useState('auto');
  const [lockPoint, setLockPoint] = useState(null);
  const [isLockingMode, setIsLockingMode] = useState(false);

  const [layers, setLayers] = useState({
    skeleton: true,
    headLine: true,
    elbowRing: true,
    cueAndTrail: true,
    proGhost: false,
  });
  const [proTemplateId, setProTemplateId] = useState('pendulum');

  const [report, setReport] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [mpStatus, setMpStatus] = useState('本地姿态引擎就绪中...');
  const [analyzingState, setAnalyzingState] = useState({
    active: false,
    progress: 0,
    label: '',
    detail: '',
  });

  const [guideOpen, setGuideOpen] = useState(false);
  const [webcamOpen, setWebcamOpen] = useState(false);
  const [assessmentOpen, setAssessmentOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState('diagnostics'); // 'diagnostics' | 'plan' | 'ai'
  const [exportPreview, setExportPreview] = useState(null); // { dataUrl, filename }

  const [aiSettings, setAiSettings] = useState(() => loadAiSettings() || createDefaultAiSettings());
  const aiConfigured = isAiConfigured(aiSettings);

  const [playerProfile, setPlayerProfile] = useState(() => {
    try {
      const saved = localStorage.getItem(PROFILE_STORAGE_KEY);
      return saved ? { ...DEFAULT_PLAYER_PROFILE, ...JSON.parse(saved) } : DEFAULT_PLAYER_PROFILE;
    } catch {
      return DEFAULT_PLAYER_PROFILE;
    }
  });

  const [checkedDrills, setCheckedDrills] = useState(() => {
    try {
      const saved = localStorage.getItem(CHECKS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const trainingPlan = useMemo(
    () => generateTrainingPlan(report, playerProfile),
    [report, playerProfile]
  );

  // Apply + persist light/dark theme
  useEffect(() => {
    applyThemeToDocument(theme);
    persistTheme(theme);
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Close "more" dropdown on outside click / Escape
  useEffect(() => {
    if (!moreMenuOpen) return undefined;
    const onDown = (e) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
        setMoreMenuOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreMenuOpen]);

  const handleSaveAiSettings = (next) => {
    setAiSettings(next);
    saveAiSettings(next);
  };

  const handleOpenAiAssistant = () => {
    setInspectorTab('ai');
    if (typeof window !== 'undefined' && window.innerWidth <= 1080) {
      window.setTimeout(() => {
        document.getElementById('ai-assistant-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
  };

  const handleSaveProfile = (nextProfile) => {
    setPlayerProfile(nextProfile);
    setCheckedDrills({});
    setInspectorTab('plan');
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(nextProfile));
      localStorage.removeItem(CHECKS_STORAGE_KEY);
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleToggleDrillCheck = (idx) => {
    setCheckedDrills((prev) => {
      const next = { ...prev, [idx]: !prev[idx] };
      try {
        localStorage.setItem(CHECKS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  // Pre-warm MediaPipe PoseLandmarker WASM in the background so user uploads analyze immediately
  useEffect(() => {
    let mounted = true;
    ensurePoseLandmarker()
      .then(({ delegate }) => {
        if (mounted) setMpStatus(`MediaPipe Pose 已就绪 (${delegate})`);
      })
      .catch(() => {
        if (mounted) setMpStatus('MediaPipe Pose 按需加载');
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Revoke blob URLs on unmount or new upload
  useEffect(() => {
    return () => {
      if (userClip?.url?.startsWith('blob:')) {
        URL.revokeObjectURL(userClip.url);
      }
    };
  }, [userClip]);

  const currentVideoUrl =
    activeSourceId === 'user' && userClip
      ? userClip.url
      : DEMO_CLIPS.find((d) => d.id === activeSourceId)?.videoUrl || DEMO_CLIPS[0].videoUrl;

  const currentClipTitle =
    activeSourceId === 'user' && userClip
      ? userClip.title
      : DEMO_CLIPS.find((d) => d.id === activeSourceId)?.title || '台球出杆样本';

  // Stable fingerprint of the current analysis result; AI report is tied to it.
  const aiReportKey = useMemo(() => {
    if (!report) return null;
    return [
      report.overallScore,
      report.meta.durationSec,
      report.meta.sampleCount,
      report.metrics.peakSpeedMS,
      report.metrics.pauseDurationSec,
      report.phases.impact.time,
    ].join('|');
  }, [report]);

  const seekTo = useCallback((t, pauseFirst = true) => {
    const vid = stageRef.current?.getVideoElement();
    if (!vid) return;
    if (pauseFirst && !vid.paused) {
      vid.pause();
      setIsPlaying(false);
    }
    const clamped = Math.max(0, Math.min(vid.duration || 100, t));
    vid.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const runLiveMediaPipeAnalysis = useCallback(
    async ({
      customStart,
      customEnd,
      customLock,
      customHand,
      promptAssessmentOnFinish = false,
    } = {}) => {
      const vid = stageRef.current?.getVideoElement();
      if (!vid || !vid.duration) return;

      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setErrorMsg('');
      setAnalyzingState({
        active: true,
        progress: 0.02,
        label: '正在加载本地 MediaPipe Pose 逐帧解算骨骼与球杆轴线...',
        detail: '初始化推理管线...',
      });

      try {
        const startSec = customStart ?? trimStart;
        const endSec = customEnd ?? trimEnd;
        const trackData = await extractVideoPoseTrack(vid, {
          trimStart: startSec,
          trimEnd: endSec,
          sampleFps: 30,
          lockPoint: customLock !== undefined ? customLock : lockPoint,
          preferredHand: customHand ?? preferredHand,
          signal: controller.signal,
          onProgress: ({ progress, currentFrame, totalFrames, detectedCount }) => {
            setAnalyzingState({
              active: true,
              progress,
              label: '正在逐帧提取人体关键点与球杆轨迹...',
              detail: `已处理 ${currentFrame} / ${totalFrames} 帧（有效姿态 ${detectedCount} 帧）`,
            });
          },
        });

        const result = analyzeBilliardsStroke(trackData);
        setReport(result);
        setMpStatus(trackData.engineLabel);
        setAnalyzingState({ active: false, progress: 1, label: '', detail: '' });

        // Jump right to impact frame after analysis so the user immediately sees the key posture readout
        seekTo(result.phases.impact.time, true);
        if (promptAssessmentOnFinish) {
          setAssessmentOpen(true);
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
        setAnalyzingState({ active: false, progress: 0, label: '', detail: '' });
        setErrorMsg(err?.message || '视频骨骼分析失败，请尝试截取包含完整上半身出杆的 3~6 秒片段。');
      }
    },
    [trimStart, trimEnd, lockPoint, preferredHand, seekTo]
  );

  const loadBuiltInDemoReport = useCallback(
    async (demoId, handOverride = preferredHand) => {
      try {
        setErrorMsg('');
        if (!demoTracksCacheRef.current) {
          const resp = await fetch(`${BASE_URL}demos/demo_tracks.json`);
          demoTracksCacheRef.current = await resp.json();
        }
        const trackPayload = demoTracksCacheRef.current?.[demoId];
        if (!trackPayload) return;

        const analyzed = analyzeBilliardsStroke({
          ...trackPayload,
          preferredHand: handOverride,
        });
        setReport(analyzed);
        seekTo(analyzed.phases.impact.time, true);
      } catch (err) {
        setErrorMsg(`加载内置样本数据失败：${err?.message || '未知错误'}`);
      }
    },
    [preferredHand, seekTo]
  );

  const handleVideoLoadedMetadata = (vid) => {
    const dur = Number((vid.duration || 0).toFixed(2));
    setVideoDuration(dur);
    vid.playbackRate = playbackRate;
    const defaultEnd = Number(Math.min(dur, 6.5).toFixed(2));
    setTrimStart(0);
    setTrimEnd(defaultEnd);
    setIsPlaying(false);

    if (activeSourceId !== 'user') {
      loadBuiltInDemoReport(activeSourceId, preferredHand);
    } else {
      runLiveMediaPipeAnalysis({
        customStart: 0,
        customEnd: defaultEnd,
        promptAssessmentOnFinish: true,
      });
    }
  };

  useEffect(() => {
    const vid = stageRef.current?.getVideoElement();
    if (!vid) return;
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => setIsPlaying(false);
    vid.addEventListener('play', onPlay);
    vid.addEventListener('pause', onPause);
    vid.addEventListener('ended', onEnded);
    return () => {
      vid.removeEventListener('play', onPlay);
      vid.removeEventListener('pause', onPause);
      vid.removeEventListener('ended', onEnded);
    };
  }, [currentVideoUrl]);

  const handleTogglePlay = () => {
    const vid = stageRef.current?.getVideoElement();
    if (!vid) return;
    vid.playbackRate = playbackRate;
    if (vid.paused) {
      if (vid.currentTime >= (vid.duration || 0) - 0.05) {
        vid.currentTime = trimStart;
      }
      vid.play();
    } else {
      vid.pause();
    }
  };

  const handleChangeSpeed = (rate) => {
    setPlaybackRate(rate);
    const vid = stageRef.current?.getVideoElement();
    if (vid) vid.playbackRate = rate;
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setLockPoint(null);
    setIsLockingMode(false);
    setReport(null);
    setUserClip({ url, title: file.name.replace(/\.[^.]+$/, '') });
    setActiveSourceId('user');
    e.target.value = '';
  };

  const handleRecordedClip = (blobUrl, label) => {
    setLockPoint(null);
    setIsLockingMode(false);
    setReport(null);
    setUserClip({ url: blobUrl, title: label });
    setActiveSourceId('user');
  };

  const handleSelectDemo = (demoId) => {
    if (abortRef.current) abortRef.current.abort();
    setAnalyzingState({ active: false, progress: 0, label: '', detail: '' });
    setIsLockingMode(false);
    setLockPoint(null);
    setActiveSourceId(demoId);
  };

  const handleToggleLayer = (key) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectLockPoint = (pt) => {
    setLockPoint(pt);
    setIsLockingMode(false);
    runLiveMediaPipeAnalysis({ customLock: pt });
  };

  const handleExportPng = () => {
    if (!report) return;
    const snap = stageRef.current?.captureSnapshotCanvas();
    const res = buildStrokeReportDataUrl({
      report,
      clipTitle: currentClipTitle,
      snapshotCanvas: snap,
    });
    if (res) setExportPreview(res);
  };

  const handleExportPlanPng = () => {
    if (!trainingPlan || !report) return;
    const res = buildTrainingPlanDataUrl({
      plan: trainingPlan,
      report,
      clipTitle: currentClipTitle,
    });
    if (res) setExportPreview(res);
  };

  const activePhaseKey = (() => {
    if (!report) return null;
    for (const key of ['address', 'backswing', 'impact', 'follow']) {
      if (Math.abs(currentTime - report.phases[key].time) < 0.045) return key;
    }
    return null;
  })();

  const gradeClass =
    report?.rankBadge?.grade === 'S' || report?.rankBadge?.grade === 'A'
      ? 'grade-s'
      : report?.rankBadge?.grade === 'B'
      ? 'grade-b'
      : 'grade-c';

  return (
    <div className="app-shell">
      {/* Top Studio Header */}
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <circle cx="15.5" cy="8.5" r="5.5" stroke="#f2faf7" strokeWidth="2" />
              <circle cx="15.5" cy="8.5" r="1.8" fill="#e8b24f" />
              <line x1="3" y1="21" x2="11.5" y2="12.5" stroke="#f2faf7" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </div>
          <div className="brand-title-wrap">
            <h1>
              CueSight <span className="brand-cn">杆感实验室</span>
            </h1>
            <p className="brand-subtitle">浏览器本地骨骼追踪 · 出杆诊断与周期训练计划</p>
          </div>
        </div>

        <div className="topbar-actions">
          <input
            ref={fileInputRef}
            id="input-video-file"
            type="file"
            accept="video/*"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
          <button
            id="btn-open-ai"
            type="button"
            className={`btn btn-ai ${inspectorTab === 'ai' ? 'is-active' : ''}`}
            onClick={handleOpenAiAssistant}
          >
            <IconSparkle />
            AI 助教
            <span className={`ai-dot ${aiConfigured ? 'on' : ''}`} aria-hidden="true" />
          </button>
          <button
            id="btn-open-assessment"
            type="button"
            className="btn btn-soft"
            onClick={() => setAssessmentOpen(true)}
          >
            定制训练计划
          </button>
          <button
            id="btn-upload-video"
            type="button"
            className="btn btn-primary"
            onClick={() => fileInputRef.current?.click()}
          >
            <IconUpload />
            上传练球视频
          </button>

          <div className="topbar-divider" aria-hidden="true" />

          <button
            id="btn-theme-toggle"
            type="button"
            className="icon-btn"
            onClick={handleToggleTheme}
            aria-label={theme === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
            title={theme === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
          >
            {theme === 'dark' ? <IconSun /> : <IconMoon />}
          </button>

          <div className="more-menu-wrap" ref={moreMenuRef}>
            <button
              id="btn-more-menu"
              type="button"
              className="icon-btn"
              aria-haspopup="menu"
              aria-expanded={moreMenuOpen}
              aria-label="更多操作"
              title="更多操作"
              onClick={() => setMoreMenuOpen((v) => !v)}
            >
              <IconMore />
            </button>
            {moreMenuOpen && (
              <div className="more-menu" role="menu">
                <button
                  id="btn-record-camera"
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setWebcamOpen(true);
                  }}
                >
                  <IconCamera />
                  摄像头录 5 秒
                </button>
                <button
                  id="btn-camera-guide"
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setGuideOpen(true);
                  }}
                >
                  <IconCompass />
                  拍摄机位指南
                </button>
                <button
                  id="btn-export-png"
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  disabled={!report}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    handleExportPng();
                  }}
                >
                  <IconDownload />
                  导出战报图
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Demo & Uploaded Source Strip */}
      <nav className="source-strip" aria-label="测试视频样本切换">
        <div className="source-tabs">
          <span className="source-label">体验样本</span>
          {DEMO_CLIPS.map((clip) => (
            <button
              key={clip.id}
              id={`btn-sample-${clip.id}`}
              type="button"
              className={`chip-tab ${activeSourceId === clip.id ? 'active' : ''}`}
              onClick={() => handleSelectDemo(clip.id)}
            >
              <span className={`chip-dot ${clip.badgeClass}`} />
              {clip.title}
            </button>
          ))}
          {userClip && (
            <button
              id="btn-sample-user"
              type="button"
              className={`chip-tab ${activeSourceId === 'user' ? 'active' : ''}`}
              onClick={() => setActiveSourceId('user')}
            >
              <span className="chip-dot dot-user" />
              我的视频：{userClip.title}
            </button>
          )}
        </div>

        <div className="engine-status">
          <span className="engine-dot" aria-hidden="true" />
          <span>本地隐私计算 · 视频不上传</span>
          <span className="engine-sep">/</span>
          <span className="tabular">{mpStatus}</span>
        </div>
      </nav>

      {errorMsg && (
        <div className="error-banner" role="alert">
          <span>{errorMsg}</span>
          <button
            id="btn-dismiss-error"
            type="button"
            className="btn btn-compact"
            onClick={() => setErrorMsg('')}
          >
            知道了
          </button>
        </div>
      )}

      {/* Main Two-Column Studio */}
      <main className="workspace-grid">
        {/* Left: Video HUD Stage + Transport + Waveform */}
        <section className="panel stage-panel" aria-label="视频辅助线回放与出杆波形">
          <div className="hud-toolbar">
            <div className="hud-toggles">
              <button
                id="toggle-hud-skeleton"
                type="button"
                className={`toggle-pill ${layers.skeleton ? 'on' : ''}`}
                onClick={() => handleToggleLayer('skeleton')}
              >
                骨骼与小臂角
              </button>
              <button
                id="toggle-hud-headline"
                type="button"
                className={`toggle-pill ${layers.headLine ? 'on' : ''}`}
                onClick={() => handleToggleLayer('headLine')}
              >
                头顶警戒线
              </button>
              <button
                id="toggle-hud-elbow"
                type="button"
                className={`toggle-pill ${layers.elbowRing ? 'on' : ''}`}
                onClick={() => handleToggleLayer('elbowRing')}
              >
                锁肘定力圈
              </button>
              <button
                id="toggle-hud-cue"
                type="button"
                className={`toggle-pill ${layers.cueAndTrail ? 'on' : ''}`}
                onClick={() => handleToggleLayer('cueAndTrail')}
              >
                球杆与手腕轨迹
              </button>
              <button
                id="toggle-hud-pro"
                type="button"
                className={`toggle-pill ${layers.proGhost ? 'on-brass' : ''}`}
                onClick={() => handleToggleLayer('proGhost')}
              >
                叠加职业标准骨架
              </button>
              {layers.proGhost && (
                <select
                  id="select-pro-template"
                  className="pro-select"
                  value={proTemplateId}
                  onChange={(e) => setProTemplateId(e.target.value)}
                >
                  <option value="pendulum">经典钟摆式模板</option>
                  <option value="piston">现代活塞穿透模板</option>
                </select>
              )}
            </div>

            <button
              id="btn-lock-subject"
              type="button"
              className={`toggle-pill ${isLockingMode ? 'on' : ''}`}
              onClick={() => setIsLockingMode((v) => !v)}
              title="球房背景有其他人走动时，点选画面中的自己锁定追踪目标"
            >
              {lockPoint ? '已锁定击球者 (重选)' : '锁定击球者'}
            </button>
          </div>

          <VideoOverlayStage
            ref={stageRef}
            videoSrc={currentVideoUrl}
            report={report}
            currentTime={currentTime}
            onTimeUpdate={setCurrentTime}
            onLoadedMetadata={handleVideoLoadedMetadata}
            layers={layers}
            proTemplateId={proTemplateId}
            isLockingMode={isLockingMode}
            lockPoint={lockPoint}
            onSelectLockPoint={handleSelectLockPoint}
            analyzingState={analyzingState}
          />

          {/* Transport & Keyframe Phase Jumps */}
          <div className="transport-bar">
            <div className="transport-left">
              <button
                id="btn-play-pause"
                type="button"
                className="btn btn-compact btn-primary"
                onClick={handleTogglePlay}
              >
                {isPlaying ? '暂停' : '慢放回看'}
              </button>
              <button
                id="btn-prev-frame"
                type="button"
                className="btn btn-compact"
                onClick={() => seekTo(currentTime - 1 / 60, true)}
                title="后退一帧"
              >
                -1帧
              </button>
              <button
                id="btn-next-frame"
                type="button"
                className="btn btn-compact"
                onClick={() => seekTo(currentTime + 1 / 60, true)}
                title="前进一帧"
              >
                +1帧
              </button>

              <div className="speed-group" aria-label="回放倍速">
                {[0.25, 0.5, 1.0].map((spd) => (
                  <button
                    key={spd}
                    id={`btn-speed-${spd}`}
                    type="button"
                    className={`speed-btn ${playbackRate === spd ? 'active' : ''}`}
                    onClick={() => handleChangeSpeed(spd)}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>

            {report && (
              <div className="phase-jumps" aria-label="出杆关键帧跳转">
                {[
                  { key: 'address', label: '1. 架杆准备' },
                  { key: 'backswing', label: '2. 后摆顶点' },
                  { key: 'impact', label: '3. 触球瞬间' },
                  { key: 'follow', label: '4. 送杆终点' },
                ].map((ph) => (
                  <button
                    key={ph.key}
                    id={`btn-phase-${ph.key}`}
                    type="button"
                    className={`phase-btn ${activePhaseKey === ph.key ? 'current' : ''}`}
                    onClick={() => seekTo(report.phases[ph.key].time, true)}
                  >
                    {ph.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Trim Range & Live MediaPipe Re-Run Controls */}
          <div className="trim-strip">
            <div className="trim-inputs">
              <label htmlFor="input-trim-start">
                分析区间(秒)
                <input
                  id="input-trim-start"
                  type="number"
                  step="0.1"
                  min="0"
                  max={Math.max(0, trimEnd - 0.5)}
                  value={trimStart}
                  onChange={(e) => setTrimStart(Math.max(0, Number(e.target.value)))}
                  className="num-input"
                />
              </label>
              <span style={{ color: 'var(--text-muted)' }}>至</span>
              <label htmlFor="input-trim-end">
                <input
                  id="input-trim-end"
                  type="number"
                  step="0.1"
                  min={trimStart + 0.5}
                  max={Math.max(trimStart + 0.5, videoDuration || 30)}
                  value={trimEnd}
                  onChange={(e) =>
                    setTrimEnd(Math.min(videoDuration || 60, Math.max(trimStart + 0.5, Number(e.target.value))))
                  }
                  className="num-input"
                />
              </label>

              <label htmlFor="select-handedness">
                持杆手
                <select
                  id="select-handedness"
                  className="hand-select"
                  value={preferredHand}
                  onChange={(e) => {
                    const nextHand = e.target.value;
                    setPreferredHand(nextHand);
                    if (activeSourceId !== 'user') {
                      loadBuiltInDemoReport(activeSourceId, nextHand);
                    }
                  }}
                >
                  <option value="auto">自动识别</option>
                  <option value="right">右手持杆</option>
                  <option value="left">左手持杆</option>
                </select>
              </label>
            </div>

            <button
              id="btn-run-mediapipe"
              type="button"
              className="btn btn-compact"
              disabled={analyzingState.active}
              onClick={() => runLiveMediaPipeAnalysis()}
            >
              运行 MediaPipe 骨骼重测
            </button>
          </div>

          {/* Synchronized Waveform Scrubber */}
          {report && (
            <WaveformChart
              report={report}
              currentTime={currentTime}
              theme={theme}
              onSeek={(t) => seekTo(t, true)}
            />
          )}
        </section>

        {/* Right: Biomechanical Scorecard + 6D Radar + Coaching Prescription */}
        <aside className="inspector-stack" aria-label="动作评分与教练诊断报告">
          {report ? (
            <section className="panel score-header-panel">
              <div className="score-top-row">
                <div className="score-number-block">
                  <span id="overall-score-value" className="score-big">
                    {report.overallScore}
                  </span>
                  <span className={`score-grade-tag ${gradeClass}`}>
                    {report.rankBadge.grade}级 · {report.rankBadge.label}
                  </span>
                </div>
                <div className="score-meta-block">
                  <span className="tabular score-meta-text">
                    {report.meta.gripSideLabel} · 运杆 {report.metrics.warmUpStrokes} 次
                  </span>
                  <button
                    id="btn-export-png-inline"
                    type="button"
                    className="btn btn-compact btn-ghost"
                    onClick={handleExportPng}
                  >
                    导出战报图
                  </button>
                </div>
              </div>

              <p className="score-summary">{report.rankBadge.summary}</p>

              <div className="radar-metrics-wrap">
                <RadarHexagon radar={report.radar} />

                <div className="metrics-mini-grid">
                  <MetricTile
                    label="触球小臂角"
                    value={`${report.metrics.forearmAngleAtImpact}°`}
                    refText="理想 88°~92°"
                    status={
                      Math.abs(report.metrics.forearmDeviationDeg) <= 4
                        ? 'ok'
                        : Math.abs(report.metrics.forearmDeviationDeg) <= 8
                        ? 'warn'
                        : 'bad'
                    }
                  />
                  <MetricTile
                    label="触球前锁肘"
                    value={`${Math.abs(report.metrics.preImpactElbowDropCm).toFixed(1)} cm`}
                    refText={`送杆后 ${Math.abs(report.metrics.postImpactElbowDropCm).toFixed(1)} cm`}
                    status={
                      Math.abs(report.metrics.preImpactElbowDropCm) <= 1.2
                        ? 'ok'
                        : Math.abs(report.metrics.preImpactElbowDropCm) <= 2.4
                        ? 'warn'
                        : 'bad'
                    }
                  />
                  <MetricTile
                    label="头部起伏"
                    value={`${report.metrics.headBobCm.toFixed(1)} cm`}
                    refText="理想 < 0.8 cm"
                    status={
                      report.metrics.headBobCm <= 1.1
                        ? 'ok'
                        : report.metrics.headBobCm <= 2.2
                        ? 'warn'
                        : 'bad'
                    }
                  />
                  <MetricTile
                    label="后摆停顿"
                    value={`${report.metrics.pauseDurationSec.toFixed(2)} s`}
                    refText="理想 0.18~0.45 s"
                    status={
                      report.metrics.pauseDurationSec >= 0.15
                        ? 'ok'
                        : report.metrics.pauseDurationSec >= 0.08
                        ? 'warn'
                        : 'bad'
                    }
                  />
                  <MetricTile
                    label="峰值出杆速"
                    value={`${report.metrics.peakSpeedMS.toFixed(2)} m/s`}
                    refText={`触球保持 ${report.metrics.velAtImpactRatio}%`}
                    status={report.metrics.velAtImpactRatio >= 85 ? 'ok' : 'warn'}
                  />
                  <MetricTile
                    label="送杆延伸"
                    value={`${report.metrics.followThroughCm.toFixed(1)} cm`}
                    refText={`仰角漂移 ${report.metrics.cuePitchDriftDeg > 0 ? '+' : ''}${report.metrics.cuePitchDriftDeg}°`}
                    status={
                      report.metrics.followThroughCm >= 8.5 &&
                      Math.abs(report.metrics.cuePitchDriftDeg) <= 2.0
                        ? 'ok'
                        : 'warn'
                    }
                  />
                </div>
              </div>
            </section>
          ) : (
            <section className="panel score-header-panel score-empty-panel">
              <div className="score-top-row">
                <div className="score-number-block">
                  <span className="score-big score-big-muted">--</span>
                  <span className="score-grade-tag grade-empty">待测</span>
                </div>
                <span className="score-meta-text">本地 MediaPipe Pose · 六维生物力学</span>
              </div>
              <p className="score-summary">
                在左侧选择体验样本，或上传一段侧面出杆视频，约 10 秒即可完成本地骨骼解算与六维评分。
              </p>
            </section>
          )}

          {/* Segmented Tab Switcher: Diagnostics / Training Plan / AI Assistant */}
          <div className="inspector-tabs-bar" role="tablist" aria-label="诊断、训练计划与 AI 助教切换">
            {INSPECTOR_TABS.map((tab) => (
              <button
                key={tab.id}
                id={`tab-view-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={inspectorTab === tab.id}
                className={`inspector-tab-btn ${inspectorTab === tab.id ? 'active' : ''} ${
                  tab.id === 'ai' ? 'tab-ai' : ''
                }`}
                onClick={() => setInspectorTab(tab.id)}
              >
                {tab.id === 'ai' && <IconSparkle size={13} />}
                {tab.label}
              </button>
            ))}
          </div>

          {inspectorTab === 'diagnostics' &&
            (report ? (
              <section className="panel coaching-panel">
                <h2 className="section-heading">
                  <span>教练诊断与即时纠偏动作</span>
                  <span className="section-heading-note">按扣分权重排序</span>
                </h2>

                <div className="diag-list">
                  {report.diagnostics.map((d) => (
                    <article key={d.id} className="diag-item">
                      <div className="diag-item-top">
                        <div className="diag-title-row">
                          <span
                            className={`sev-tag ${
                              d.severity === 'high'
                                ? 'sev-high'
                                : d.severity === 'medium'
                                ? 'sev-medium'
                                : 'sev-good'
                            }`}
                          >
                            {d.severity === 'high'
                              ? '重点纠正'
                              : d.severity === 'medium'
                              ? '细节优化'
                              : '动作标杆'}
                          </span>
                          <span className="diag-title">{d.title}</span>
                        </div>

                        {d.targetPhase && report.phases[d.targetPhase] && (
                          <button
                            id={`btn-diag-jump-${d.id}`}
                            type="button"
                            className="btn btn-compact"
                            onClick={() => seekTo(report.phases[d.targetPhase].time, true)}
                          >
                            定格该帧
                          </button>
                        )}
                      </div>

                      <p className="diag-impact">{d.impact}</p>
                      <p className="diag-drill">{d.drill}</p>
                    </article>
                  ))}
                </div>

                <div className="plan-cta-banner">
                  <span className="plan-cta-text">
                    结合你的实战水平与痛点，生成精确到分钟的四周球房课表
                  </span>
                  <button
                    id="btn-banner-open-plan"
                    type="button"
                    className="btn btn-compact btn-primary"
                    onClick={() => setAssessmentOpen(true)}
                  >
                    回答当前水平 · 定制训练计划
                  </button>
                </div>
              </section>
            ) : (
              <section className="panel coaching-panel">
                <h2 className="section-heading">等待视频分析结果</h2>
                <p className="empty-hint-text">
                  请上传一段侧面视角的台球击球视频（建议 60fps 慢动作），或点选上方体验样本，即可查看教练诊断与纠偏处方。
                </p>
              </section>
            ))}

          {inspectorTab === 'plan' &&
            (report && trainingPlan ? (
              <section className="panel coaching-panel">
                <h2 className="section-heading">
                  <span>专属周期训练计划（视频数据 × 实战水平）</span>
                </h2>
                <TrainingPlanPanel
                  plan={trainingPlan}
                  checkedDrills={checkedDrills}
                  onToggleDrillCheck={handleToggleDrillCheck}
                  onOpenAssessment={() => setAssessmentOpen(true)}
                  onExportPlanCard={handleExportPlanPng}
                />
              </section>
            ) : (
              <section className="panel coaching-panel">
                <h2 className="section-heading">专属周期训练计划</h2>
                <p className="empty-hint-text">
                  先完成一次出杆分析，再点“定制训练计划”填写当前水平与练球频率，系统会生成精确到分钟的四周课表。
                </p>
                <div className="plan-cta-banner">
                  <span className="plan-cta-text">约 30 秒完成问卷，生成你的专属球房课表</span>
                  <button
                    id="btn-empty-open-plan"
                    type="button"
                    className="btn btn-compact btn-primary"
                    onClick={() => setAssessmentOpen(true)}
                  >
                    定制训练计划
                  </button>
                </div>
              </section>
            ))}

          {inspectorTab === 'ai' && (
            <AIAssistantPanel
              key={aiReportKey || 'no-report'}
              report={report}
              plan={trainingPlan}
              clipTitle={currentClipTitle}
              reportKey={aiReportKey}
              settings={aiSettings}
              onSaveSettings={handleSaveAiSettings}
            />
          )}
        </aside>
      </main>

      <CameraGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      <WebcamRecorderModal
        open={webcamOpen}
        onClose={() => setWebcamOpen(false)}
        onClipRecorded={handleRecordedClip}
      />
      <SkillAssessmentModal
        open={assessmentOpen}
        onClose={() => setAssessmentOpen(false)}
        profile={playerProfile}
        onSaveProfile={handleSaveProfile}
        hasUserVideo={!!userClip && activeSourceId === 'user'}
        currentClipTitle={currentClipTitle}
        onTriggerUpload={() => fileInputRef.current?.click()}
        onTriggerWebcam={() => {
          setAssessmentOpen(false);
          setWebcamOpen(true);
        }}
      />

      {exportPreview && (
        <div
          className="modal-backdrop"
          onClick={() => setExportPreview(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="modal-card"
            style={{ maxWidth: '480px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2>微信 / 手机端长按图片即可保存到相册</h2>
              <div style={{ display: 'flex', gap: '8px' }}>
                <a
                  id="link-download-report"
                  href={exportPreview.dataUrl}
                  download={exportPreview.filename}
                  className="btn btn-compact btn-primary"
                  style={{ textDecoration: 'none' }}
                >
                  下载 PNG
                </a>
                <button
                  id="btn-close-export-modal"
                  type="button"
                  className="btn btn-compact"
                  onClick={() => setExportPreview(null)}
                >
                  关闭
                </button>
              </div>
            </div>
            <img
              src={exportPreview.dataUrl}
              alt="CueSight 台球出杆诊断战报"
              style={{
                width: '100%',
                borderRadius: '10px',
                border: '1px solid var(--line-subtle)',
                display: 'block',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function MetricTile({ label, value, refText, status = 'ok' }) {
  const statusClass =
    status === 'ok' ? 'status-ok' : status === 'warn' ? 'status-warn' : 'status-bad';
  const dotText = status === 'ok' ? '达标' : status === 'warn' ? '偏离' : '预警';

  return (
    <div className="metric-cell">
      <div className="metric-label">
        <span>{label}</span>
        <span className={statusClass} style={{ fontWeight: 600 }}>
          {dotText}
        </span>
      </div>
      <div className="metric-val">{value}</div>
      <div className="metric-ref">{refText}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Small inline icons (stroke = currentColor)                         */
/* ------------------------------------------------------------------ */

function IconSparkle({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 3l1.9 5.4L19.3 10l-5.4 1.6L12 17l-1.9-5.4L4.7 10l5.4-1.6L12 3z" />
      <path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" opacity="0.75" />
    </svg>
  );
}

function IconUpload() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 16V4" />
      <path d="M7 9l5-5 5 5" />
      <path d="M4 20h16" />
    </svg>
  );
}

function IconSun() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" />
    </svg>
  );
}

function IconMoon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.8 6.8 0 0 0 10.7 10.7z" />
    </svg>
  );
}

function IconMore() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="19" cy="12" r="1.7" />
    </svg>
  );
}

function IconCamera() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="6.5" width="13" height="11" rx="2.5" />
      <path d="M16 10.5l5-3v9l-5-3z" />
    </svg>
  );
}

function IconCompass() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </svg>
  );
}

function IconDownload() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4v11" />
      <path d="M7 10.5l5 5 5-5" />
      <path d="M4 20h16" />
    </svg>
  );
}
