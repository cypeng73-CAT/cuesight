import { Journal, Sheet } from './components/Journal';
import Home from './components/Home';
import useLog from './components/useLog';
import {
  summary,
  progress,
  startPlan,
  checkDrill,
  withReport,
  validImpact,
  measures,
} from './engine/trainingLog';
import './studio.css';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import VideoOverlayStage from './components/VideoOverlayStage';
import WaveformChart from './components/WaveformChart';
import RadarHexagon from './components/RadarHexagon';
import { CameraGuideModal, WebcamRecorderModal } from './components/Modals';
import { SkillAssessmentModal, TrainingPlanPanel } from './components/TrainingPlanStudio';
import AIAssistantPanel from './components/AIAssistant';

import { analyzeBilliardsStroke } from './engine/strokeAnalyzer';
import { buildStrokeReportDataUrl, buildTrainingPlanDataUrl } from './engine/reportCardExporter';
import { DEFAULT_PLAYER_PROFILE, generateTrainingPlan } from './engine/trainingPlanGenerator';
import { createDefaultAiSettings, loadAiSettings, saveAiSettings } from './engine/aiAssistant';
import { applyThemeToDocument, persistTheme, resolveInitialTheme } from './theme';

const BASE_URL = import.meta.env.BASE_URL || './';
const PROFILE_STORAGE_KEY = 'cuesight_player_profile_v1';

const DEMO_CLIPS = [
  {
    id: 'pro_standard',
    title: '标准定杆发力示范',
    badgeClass: 'dot-good',
    videoUrl: `${BASE_URL}demos/pro_standard.mp4`,
  },
  {
    id: 'amateur_faults',
    title: '抬头与提前掉肘',
    badgeClass: 'dot-fault',
    videoUrl: `${BASE_URL}demos/amateur_faults.mp4`,
  },
  {
    id: 'poke_stroke',
    title: '触球减速与送杆不足',
    badgeClass: 'dot-warn',
    videoUrl: `${BASE_URL}demos/poke_stroke.mp4`,
  },
];

const INSPECTOR_TABS = [
  { id: 'diagnostics', label: '动作诊断' },
  { id: 'plan', label: '训练计划' },
  { id: 'ai', label: 'AI 助教' },
];

const Match = React.lazy(() => import('./match/Match'));
export default function App() {
  const [route, setRoute] = useState(location.hash);
  useEffect(() => {
    function navigate() {
      setRoute(location.hash);
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  return route === '#match' ? (
    <React.Suspense fallback={<p role="status">正在打开记分板…</p>}>
      <Match />
    </React.Suspense>
  ) : (
    <Studio />
  );
}

function Studio() {
  const stageRef = useRef(null);
  const fileInputRef = useRef(null);
  const abortRef = useRef(null);
  const demoTracksCacheRef = useRef(null);
  const moreMenuRef = useRef(null);

  const [theme, setTheme] = useState(() => resolveInitialTheme());
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const [activeSourceId, setActiveSourceId] = useState(null);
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
  const journal = useLog();
  const { active, log, commit, date, failed, unreadable } = journal;
  const [sheet, setSheet] = useState(null);
  const [tools, setTools] = useState(false);
  const [preview, setPreview] = useState(null);
  const [returnPos, setReturnPos] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [savingError, setSavingError] = useState(false);
  const personal = activeSourceId === 'user';
  const stats = active && progress(active, date);
  const entry = useMemo(() => (personal && report ? summary(report) : null), [personal, report]);
  const baseline = log.reports.find((r) => r.id === active?.baseline);
  const saved = entry && log.reports.some((r) => r.id === entry.id);
  const canCompare = entry && log.reports.some((r) => r.id !== entry.id);
  const upload = () => {
    setSheet(null);
    fileInputRef.current?.click();
  };
  const openPlan = () => {
    setSheet('training');
    setPreview(null);
  };
  const closeSheet = () => setSheet(null);
  const busy = analyzingState.active;
  const validTrim =
    trimStart >= 0 &&
    trimEnd <= videoDuration &&
    trimEnd - trimStart >= 0.5 &&
    trimEnd - trimStart <= 6.50001;
  const storageAlert = (failed || unreadable || savingError) && (
    <div className="error-banner" role="alert">
      {unreadable ? '无法读取本机数据，当前更改仅在本页有效。' : '本次未保存。请检查浏览器存储空间。'}
      {!unreadable && (
        <button
          className="btn"
          onClick={() => {
            commit(log);
            if (savingError) setSavingError(!saveAiSettings(aiSettings));
          }}
        >
          重试保存
        </button>
      )}
    </div>
  );

  const [playerProfile, setPlayerProfile] = useState(() => {
    try {
      if (log.plans[0]?.profile) return log.plans[0].profile;
      const saved = localStorage.getItem(PROFILE_STORAGE_KEY);
      return saved ? { ...DEFAULT_PLAYER_PROFILE, ...JSON.parse(saved) } : DEFAULT_PLAYER_PROFILE;
    } catch {
      return DEFAULT_PLAYER_PROFILE;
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

  // Legacy camera, questionnaire and export overlays share keyboard handling.
  useEffect(() => {
    if (!(assessmentOpen || guideOpen || webcamOpen || exportPreview)) return;
    const modal = document.querySelector('.modal-backdrop .modal-card');
    const old = document.activeElement;
    const buttons = () => [...modal.querySelectorAll('button:not(:disabled), a[href], input, select')];
    buttons()[0]?.focus();
    const handle = (e) => {
      if (e.key === 'Escape') modal.parentElement.click();
      if (e.key !== 'Tab') return;
      const controls = buttons();
      const first = controls[0],
        last = controls.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      }
      if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', handle);
    return () => {
      document.removeEventListener('keydown', handle);
      old?.focus({ preventScroll: true });
    };
  }, [assessmentOpen, guideOpen, webcamOpen, exportPreview]);
  const handleSaveAiSettings = (next) => {
    setAiSettings(next);
    const success = saveAiSettings(next);
    setSavingError(!success);
    return success;
  };

  const handleSaveProfile = (profile) => {
    setPreview({ profile, course: generateTrainingPlan(report, profile) });
    setInspectorTab('plan');
    requestAnimationFrame(() =>
      document.querySelector('.inspector-stack')?.scrollIntoView({ block: 'start' })
    );
  };

  const begin = () => {
    if (!entry || !preview) return;
    commit(startPlan(log, preview.course, preview.profile, entry, date));
    setPlayerProfile(preview.profile);
    setPreview(null);
    requestAnimationFrame(() =>
      document.querySelector('.inspector-stack')?.scrollIntoView({ block: 'start' })
    );
  };

  const retest = upload;
  const exportCourse = (course, base, sample = false) => {
    const res = buildTrainingPlanDataUrl({
      plan: course,
      report: base || { overallScore: '—' },
      clipTitle: sample ? '体验样本' : base ? '个人测评' : '基线已删除',
    });
    if (res) {
      setSheet(null);
      setExportPreview(res);
    }
  };
  const today = active && (
    <>
      <div className="weekline">
        <b>
          第 {stats.week} 周　今日 {stats.count} / {stats.total} 项
        </b>
        <span>
          本周完成 {stats.sessions} 次，目标{stats.goal}
        </span>
      </div>
      <p>{active.course.fourWeekRoadmap[stats.week - 1].goal}</p>
      <button className={stats.count === stats.total ? 'btn btn-primary' : 'btn'} onClick={retest}>
        选择视频复测
      </button>
      <TrainingPlanPanel
        plan={active.course}
        checkedDrills={active.checks[date] || {}}
        onToggleDrillCheck={(i) => commit(checkDrill(log, active.id, i, date))}
        onExportPlanCard={() => exportCourse(active.course, baseline)}
      />
    </>
  );

  const cancelAnalysis = () => {
    seekTo(trimStart);
    abortRef.current?.abort();
    setAnalyzingState({ active: false });
    setTools(true);
  };
  function changeSource(id, clip) {
    if (id === activeSourceId && !clip) return;
    cancelAnalysis();
    setReport(null);
    setVideoDuration(0);
    setCurrentTime(0);
    setErrorMsg('');
    setTools(false);
    setDirty(false);
    setIsLockingMode(false);
    setLockPoint(null);
    setReturnPos(null);
    setAssessmentOpen(false);
    setPreview(null);
    setInspectorTab('diagnostics');
    if (clip) setUserClip(clip);
    setActiveSourceId(id);
    window.scrollTo(0, 0);
  }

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
      : DEMO_CLIPS.find((d) => d.id === activeSourceId)?.videoUrl || null;

  const currentClipTitle =
    activeSourceId === 'user' && userClip
      ? userClip.title
      : DEMO_CLIPS.find((d) => d.id === activeSourceId)?.title || '台球出杆样本';

  const aiReportKey = report?.id;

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
    async ({ customStart, customEnd, customLock, customHand } = {}) => {
      const vid = stageRef.current?.getVideoElement();
      if (!vid || !vid.duration) return;

      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setErrorMsg('');
      setReport(null);
      setDirty(false);
      setPreview(null);
      setReturnPos(null);
      setInspectorTab('diagnostics');
      setTools(false);
      setIsLockingMode(false);
      setAnalyzingState({
        active: true,
        progress: 0.02,
        label: '正在加载本地 MediaPipe Pose 逐帧解算骨骼与球杆轴线...',
        detail: '初始化推理管线...',
      });

      try {
        const startSec = customStart ?? trimStart;
        const endSec = customEnd ?? trimEnd;
        const { extractVideoPoseTrack } = await import('./engine/poseEngine');
        if (controller.signal.aborted) return;
        const trackData = await extractVideoPoseTrack(vid, {
          trimStart: startSec,
          trimEnd: endSec,
          sampleFps: 30,
          lockPoint: customLock !== undefined ? customLock : lockPoint,
          preferredHand: customHand ?? preferredHand,
          signal: controller.signal,
          onProgress: ({ progress, currentFrame, totalFrames, detectedCount }) => {
            if (controller.signal.aborted) return;
            setAnalyzingState({
              active: true,
              progress,
              label: '正在逐帧提取人体关键点与球杆轨迹...',
              detail: `已处理 ${currentFrame} / ${totalFrames} 帧（有效姿态 ${detectedCount} 帧）`,
            });
          },
        });

        if (controller.signal.aborted) return;
        const result = analyzeBilliardsStroke(trackData);
        if (!validImpact(trackData, result))
          throw Error('未能稳定识别击球过程，请从持杆手一侧重拍，拍全头、肩、肘及手腕。');
        setReport({ ...result, id: crypto.randomUUID(), time: Date.now() });
        setMpStatus(trackData.engineLabel);
        setAnalyzingState({ active: false, progress: 1, label: '', detail: '' });

        // Jump right to impact frame after analysis so the user immediately sees the key posture readout
        seekTo(result.phases.impact.time, true);
      } catch (err) {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setTools(true);
        seekTo(customStart ?? trimStart);
        setAnalyzingState({ active: false, progress: 0, label: '', detail: '' });
        setErrorMsg(err?.message || '视频骨骼分析失败，请尝试截取包含完整上半身出杆的 3~6 秒片段。');
      }
    },
    [trimStart, trimEnd, lockPoint, preferredHand, seekTo]
  );

  const loadBuiltInDemoReport = useCallback(
    async (demoId, handOverride = preferredHand) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        setErrorMsg('');
        if (!demoTracksCacheRef.current) {
          const resp = await fetch(`${BASE_URL}demos/demo_tracks.json`);
          demoTracksCacheRef.current = await resp.json();
        }
        if (controller.signal.aborted) return;
        const trackPayload = demoTracksCacheRef.current?.[demoId];
        if (!trackPayload) return;

        const analyzed = analyzeBilliardsStroke({
          ...trackPayload,
          preferredHand: handOverride,
        });
        setReport({ ...analyzed, id: crypto.randomUUID(), time: Date.now() });
        seekTo(analyzed.phases.impact.time, true);
      } catch (err) {
        if (controller.signal.aborted) return;
        setErrorMsg(`加载内置样本数据失败：${err?.message || '未知错误'}`);
      }
    },
    [preferredHand, seekTo]
  );

  const handleVideoLoadedMetadata = (vid) => {
    if (vid !== stageRef.current?.getVideoElement()) return;
    if (!Number.isFinite(vid.duration)) {
      vid.ondurationchange = () => {
        if (Number.isFinite(vid.duration)) {
          vid.ondurationchange = null;
          vid.currentTime = 0;
          handleVideoLoadedMetadata(vid);
        }
      };
      vid.currentTime = 1e9;
      return;
    }
    const dur = Math.floor(vid.duration * 1000) / 1000;
    setVideoDuration(dur);
    vid.playbackRate = playbackRate;
    const defaultEnd = Math.min(dur, 6.5);
    setTrimStart(0);
    setTrimEnd(defaultEnd);
    setIsPlaying(false);

    if (activeSourceId !== 'user') {
      loadBuiltInDemoReport(activeSourceId, preferredHand);
    } else if (dur > 6.5 || dur < 0.5) {
      setTools(true);
    } else {
      runLiveMediaPipeAnalysis({
        customStart: 0,
        customEnd: defaultEnd,
      });
    }
  };

  useEffect(() => {
    const vid = stageRef.current?.getVideoElement();
    if (!vid) return;
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => setIsPlaying(false);
    const stopAtEnd = () => {
      if (!vid.paused && vid.currentTime >= trimEnd && trimEnd > trimStart) vid.pause();
    };
    vid.addEventListener('timeupdate', stopAtEnd);
    vid.addEventListener('play', onPlay);
    vid.addEventListener('pause', onPause);
    vid.addEventListener('ended', onEnded);
    return () => {
      vid.removeEventListener('timeupdate', stopAtEnd);
      vid.removeEventListener('play', onPlay);
      vid.removeEventListener('pause', onPause);
      vid.removeEventListener('ended', onEnded);
    };
  }, [currentVideoUrl, trimStart, trimEnd]);

  const handleTogglePlay = () => {
    const vid = stageRef.current?.getVideoElement();
    if (!vid) return;
    vid.playbackRate = playbackRate;
    if (vid.paused) {
      if (vid.currentTime < trimStart || vid.currentTime >= trimEnd - 0.05) {
        vid.currentTime = trimStart;
      }
      vid.play().catch(() => setErrorMsg('无法播放，请使用浏览器支持的视频格式。'));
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
    changeSource('user', { url: URL.createObjectURL(file), title: file.name.replace(/\.[^.]+$/, '') });
    e.target.value = '';
  };
  const handleRecordedClip = (url, title) => changeSource('user', { url, title });
  const handleSelectDemo = (id) => changeSource(id);

  const handleToggleLayer = (key) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectLockPoint = (pt) => {
    setLockPoint(pt);
    setIsLockingMode(false);
    setDirty(true);
    setTools(true);
  };

  const handleExportPng = async () => {
    if (!report) return;
    const video = stageRef.current?.getVideoElement();
    if (!video) return;
    seekTo(report.phases.impact.time);
    if (video.seeking)
      await new Promise((resolve) => {
        const timeout = setTimeout(resolve, 1500);
        video.addEventListener(
          'seeked',
          () => {
            clearTimeout(timeout);
            resolve();
          },
          { once: true }
        );
      });
    if (video !== stageRef.current?.getVideoElement()) return;
    const snap = stageRef.current?.captureSnapshotCanvas();
    const res = buildStrokeReportDataUrl({
      report,
      clipTitle: personal ? '个人测评' : currentClipTitle,
      snapshotCanvas: snap,
    });
    if (res) setExportPreview(res);
  };

  const jumpToIssue = (issue) => {
    const layer =
      {
        'head-lift': 'headLine',
        'elbow-drop': 'elbowRing',
        'cue-pitch': 'cueAndTrail',
        'poke-stroke': 'cueAndTrail',
      }[issue.id] || 'skeleton';
    setLayers((old) => ({ ...old, [layer]: true }));
    seekTo(report.phases[issue.targetPhase].time);
    if (window.innerWidth <= 1080 && returnPos === null) setReturnPos(window.scrollY);
    document.getElementById('video-stage-viewport')?.scrollIntoView({ block: 'nearest' });
  };

  const activePhaseKey = (() => {
    if (!report) return null;
    for (const key of ['address', 'backswing', 'impact', 'follow']) {
      if (Math.abs(currentTime - report.phases[key]?.time) < 0.045) return key;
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
        <button className="brand-group" aria-label="返回首页" onClick={() => changeSource(null)}>
          <div className="brand-mark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <circle cx="15.5" cy="8.5" r="5.5" stroke="#f2faf7" strokeWidth="2" />
              <circle cx="15.5" cy="8.5" r="1.8" fill="#e8b24f" />
              <line
                x1="3"
                y1="21"
                x2="11.5"
                y2="12.5"
                stroke="#f2faf7"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div className="brand-title-wrap">
            <h1>
              CueSight <span className="brand-cn">杆感实验室</span>
            </h1>
          </div>
        </button>

        <div className="topbar-actions">
          <input
            ref={fileInputRef}
            id="input-video-file"
            type="file"
            accept="video/*"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
          {activeSourceId && (
            <button id="btn-upload-video" className="btn" onClick={upload}>
              <IconUpload /> 换视频
            </button>
          )}
          {!activeSourceId && (
            <a className="m-entry" href="#match">
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                stroke="currentColor"
                strokeWidth="1.8"
                viewBox="0 0 24 24"
                fill="none"
              >
                <rect x="2" y="5" width="20" height="15" rx="3" />
                <path d="M12 5v15M7 3v4m10-4v4M6 12h2v4M16 12h2v4h-2" />
              </svg>
              对局记分
            </a>
          )}
          <button className="btn history-button" onClick={() => setSheet('history')}>
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <path d="M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l4 2" />
            </svg>
            历史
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
                  className="menu-item"
                  role="menuitem"
                  id="btn-theme-toggle"
                  onClick={() => {
                    handleToggleTheme();
                    setMoreMenuOpen(false);
                  }}
                >
                  {theme === 'dark' ? <IconSun /> : <IconMoon />} 切换{theme === 'dark' ? '浅' : '深'}
                  色模式
                </button>
                <button
                  className="menu-item"
                  role="menuitem"
                  onClick={() => {
                    setSheet('settings');
                    setMoreMenuOpen(false);
                  }}
                >
                  <IconSparkle /> AI 设置
                </button>
                {active && (
                  <button
                    className="menu-item"
                    role="menuitem"
                    onClick={() => {
                      openPlan();
                      setMoreMenuOpen(false);
                    }}
                  >
                    今日训练
                  </button>
                )}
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

      {!sheet && storageAlert}
      {!activeSourceId ? (
        <Home
          demos={DEMO_CLIPS}
          select={handleSelectDemo}
          upload={upload}
          camera={() => setWebcamOpen(true)}
          guide={() => setGuideOpen(true)}
          stats={stats}
          active={active}
          openPlan={openPlan}
          previous={userClip}
        />
      ) : (
        <>
          <div className="source-row">
            <button className="back-home" onClick={() => changeSource(null)}>
              ‹ 首页
            </button>
            <span>
              {personal ? '我的视频' : '体验样本'}　{currentClipTitle}
            </span>
            <small>{personal ? '本机处理，不上传视频' : '不计入个人记录'}</small>
          </div>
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
              <VideoOverlayStage
                key={currentVideoUrl}
                ref={stageRef}
                onError={() => setErrorMsg('无法解码视频，请换用 MP4（H.264）格式或重新拍摄。')}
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

              {busy ? (
                <button className="btn" onClick={cancelAnalysis}>
                  取消分析
                </button>
              ) : (
                <>
                  {returnPos !== null && (
                    <button
                      className="btn"
                      onClick={() => {
                        window.scrollTo(0, returnPos);
                        setReturnPos(null);
                      }}
                    >
                      返回诊断 ↓
                    </button>
                  )}
                  <input
                    type="range"
                    aria-label="视频时间轴"
                    className="scrub"
                    min="0"
                    max={videoDuration}
                    step="0.001"
                    value={currentTime}
                    onChange={(e) => seekTo(Number(e.target.value))}
                  />

                  <div className="transport-bar">
                    <div className="transport-left">
                      <button
                        id="btn-play-pause"
                        type="button"
                        className="btn btn-compact"
                        onClick={handleTogglePlay}
                      >
                        {isPlaying ? '暂停' : '慢放回看'}
                      </button>
                      <button
                        id="btn-prev-frame"
                        type="button"
                        className="btn btn-compact"
                        onClick={() => seekTo(currentTime - 1 / (personal ? 30 : 60), true)}
                        title="后退一帧"
                      >
                        -1帧
                      </button>
                      <button
                        id="btn-next-frame"
                        type="button"
                        className="btn btn-compact"
                        onClick={() => seekTo(currentTime + 1 / (personal ? 30 : 60), true)}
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
                          { key: 'address', label: '架杆准备' },
                          { key: 'backswing', label: '后摆顶点' },
                          { key: 'impact', label: '触球瞬间' },
                          { key: 'follow', label: '送杆终点' },
                        ].map((ph) => (
                          <button
                            key={ph.key}
                            id={`btn-phase-${ph.key}`}
                            type="button"
                            className={`phase-btn ${activePhaseKey === ph.key ? 'current' : ''}`}
                            disabled={!report.phases[ph.key]}
                            title={report.phases[ph.key] ? ph.label : '缺少对应帧'}
                            onClick={() => seekTo(report.phases[ph.key].time, true)}
                          >
                            {ph.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    className="tools-button"
                    aria-expanded={tools}
                    onClick={() => setTools(!tools)}
                  >
                    回放工具{dirty ? '（更改待分析）' : ''}{' '}
                    <span>{tools ? '收起 −' : '辅助线、波形与区间 ＋'}</span>
                  </button>
                  {tools && (
                    <>
                      {personal && videoDuration > 0 && (
                        <div className="trim-area">
                          <b>选择分析区间</b>　单次出杆，建议 3–6 秒
                          {[trimStart, trimEnd].map((v, i) => (
                            <label key={i}>
                              {i ? '结束' : '开始'}
                              <input
                                aria-label={i ? '结束时间' : '开始时间'}
                                type="range"
                                min={0}
                                max={videoDuration}
                                value={v}
                                step=".01"
                                onChange={(e) => {
                                  const t = Number(e.target.value);
                                  if (i) setTrimEnd(t);
                                  else {
                                    setTrimStart(t);
                                    setTrimEnd(Math.min(videoDuration, t + 6.5));
                                  }
                                  setDirty(true);
                                  seekTo(t);
                                }}
                              />
                              {v.toFixed(2)} s
                            </label>
                          ))}
                          {!validTrim && (
                            <p role="alert">请选择 0.5 至 6.5 秒的片段，结束时间应晚于开始时间。</p>
                          )}
                        </div>
                      )}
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
                          hidden={!personal}
                          type="button"
                          className={`toggle-pill ${isLockingMode ? 'on' : ''}`}
                          onClick={() => setIsLockingMode((v) => !v)}
                          title="球房背景有其他人走动时，点选画面中的自己锁定追踪目标"
                        >
                          {isLockingMode
                            ? '请点选画面中的自己'
                            : lockPoint
                              ? '已锁定击球者 (重选)'
                              : '锁定击球者'}
                        </button>
                      </div>

                      <div className="trim-strip">
                        <label>
                          持杆手　
                          <select
                            id="select-handedness"
                            className="hand-select"
                            value={preferredHand}
                            onChange={(e) => {
                              setPreferredHand(e.target.value);
                              if (personal) setDirty(true);
                              else loadBuiltInDemoReport(activeSourceId, e.target.value);
                            }}
                          >
                            <option value="auto">自动识别</option>
                            <option value="right">右手</option>
                            <option value="left">左手</option>
                          </select>
                        </label>
                        {personal && (
                          <button
                            id="btn-run-mediapipe"
                            className={report ? 'btn' : 'btn btn-primary'}
                            disabled={!validTrim}
                            onClick={() => runLiveMediaPipeAnalysis()}
                          >
                            {report ? '重新分析' : '开始分析'}
                          </button>
                        )}
                      </div>
                      {report && (
                        <>
                          <WaveformChart
                            report={report}
                            currentTime={currentTime}
                            theme={theme}
                            onSeek={(t) => seekTo(t)}
                          />
                          <small>{personal ? mpStatus : '预录样本轨迹'}</small>
                        </>
                      )}
                    </>
                  )}
                </>
              )}
            </section>

            {/* Right: Biomechanical Scorecard + 6D Radar + Coaching Prescription */}
            <aside className="inspector-stack" aria-label="动作评分与教练诊断报告">
              {/* Segmented Tab Switcher: Diagnostics / Training Plan / AI Assistant */}
              <div
                className="inspector-tabs-bar"
                role="tablist"
                aria-label="诊断、训练计划与 AI 助教切换"
              >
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
                  <section className="panel result">
                    <div className="rating">
                      <div>
                        <span id="overall-score-value" className="score-big">
                          {report.overallScore}
                        </span>
                        <small> / 100</small>
                      </div>
                      <div>
                        <span className={'score-grade-tag ' + gradeClass}>
                          {report.rankBadge.grade} 级　{report.rankBadge.label}
                        </span>
                        <p>
                          {report.meta.gripSideLabel}　运杆 {report.metrics.warmUpStrokes} 次
                        </p>
                      </div>
                    </div>
                    {dirty && <p>下方仍是上次结果。应用工具更改后请重新分析。</p>}
                    {report.diagnostics.slice(0, 3).map((d, i) => {
                      const metric = measures(report.metrics)[
                        {
                          'head-lift': 2,
                          'elbow-drop': 1,
                          'forearm-angle': 0,
                          'cue-pitch': 7,
                          'poke-stroke': 5,
                          'rushed-backswing': 3,
                        }[d.id] ?? 0
                      ];
                      const item = (
                        <>
                          <p className="reading">
                            {metric.label} {metric.value}　目标 {metric.target}
                          </p>
                          <p>{d.impact}</p>
                          <p className="practice">{d.drill}</p>
                          <button
                            disabled={!report.phases[d.targetPhase]}
                            id={'btn-diag-jump-' + d.id}
                            className="btn"
                            onClick={() => jumpToIssue(d)}
                          >
                            ▷ 看这一帧
                          </button>
                        </>
                      );
                      return i ? (
                        <details key={d.id}>
                          <summary>{d.title}</summary>
                          {item}
                        </details>
                      ) : (
                        <article key={d.id}>
                          <small className="eyebrow">
                            {d.severity === 'good' ? '保持优势' : '优先改善'}
                          </small>
                          <h2>{d.title}</h2>
                          {item}
                        </article>
                      );
                    })}
                    <details>
                      <summary>全部指标与评分依据</summary>
                      <RadarHexagon radar={report.radar} />
                      {measures(report.metrics).map((m) => (
                        <div className="metric-line" key={m.label}>
                          <b>
                            {m.label}　{m.value}
                          </b>
                          <small>
                            {m.target}　{m.state}
                          </small>
                        </div>
                      ))}
                      <p>
                        以上为侧拍估算，参考目标不同于评分曲线。总分按头部稳定 22%、锁肘
                        20%、小臂垂直和发力各 16%、停顿和送杆各 13% 加权。
                      </p>
                    </details>
                    <div className="actions">
                      {personal ? (
                        <>
                          {canCompare && (
                            <button
                              className={active ? 'btn btn-primary' : 'btn'}
                              onClick={() => setSheet('compare')}
                            >
                              查看对比
                            </button>
                          )}
                          <button
                            className={active ? 'btn' : 'btn btn-primary'}
                            onClick={() => setAssessmentOpen(true)}
                          >
                            {active ? '制定新计划' : '制定训练计划'}
                          </button>
                          <button
                            className="btn"
                            disabled={saved && !failed}
                            onClick={() => commit(withReport(log, entry))}
                          >
                            {saved && !failed ? '已保存' : '保存到本机'}
                          </button>
                        </>
                      ) : (
                        <button className="btn btn-primary" onClick={upload}>
                          分析我的视频
                        </button>
                      )}
                      <button className="btn" id="btn-export-png-inline" onClick={handleExportPng}>
                        导出战报
                      </button>
                    </div>
                  </section>
                ) : (
                  <p className="panel placeholder">
                    {busy
                      ? '正在分析，请稍候…'
                      : errorMsg
                        ? '请检查视频或重试'
                        : personal
                          ? '选好区间后开始分析'
                          : '正在加载样本…'}
                  </p>
                ))}
              {inspectorTab === 'plan' && (
                <section className="panel result">
                  {preview ? (
                    <>
                      <h2>四周训练预览</h2>
                      <TrainingPlanPanel
                        plan={preview.course}
                        checkedDrills={{}}
                        onOpenAssessment={() => setAssessmentOpen(true)}
                        onExportPlanCard={() => exportCourse(preview.course, entry)}
                      />
                      <p>
                        启动后在本机保存测评摘要、问卷和打卡记录。
                        {active ? '原计划将归档，已完成的记录保留。' : ''}
                      </p>
                      <div className="actions">
                        <button className="btn" onClick={() => setPreview(null)}>
                          {active ? '保留原计划' : '取消'}
                        </button>
                        <button className="btn btn-primary" onClick={begin}>
                          {active ? '归档并启用新计划' : '开始计划'}
                        </button>
                      </div>
                    </>
                  ) : !personal && trainingPlan ? (
                    <>
                      <h2>体验课表</h2>
                      <p>示范仅供预览，不影响个人训练。</p>
                      <button className="btn" onClick={upload}>
                        上传练球视频
                      </button>
                      <TrainingPlanPanel
                        plan={trainingPlan}
                        checkedDrills={{}}
                        onExportPlanCard={() => exportCourse(trainingPlan, report, true)}
                      />
                    </>
                  ) : (
                    <>
                      {today || <p>根据个人诊断、球种与练习频次制定四周计划。</p>}
                      {entry && (
                        <button
                          className={active ? 'btn' : 'btn btn-primary'}
                          onClick={() => setAssessmentOpen(true)}
                        >
                          {active ? '调整问卷并预览新计划' : '制定训练计划'}
                        </button>
                      )}
                    </>
                  )}
                </section>
              )}

              {inspectorTab === 'ai' && (
                <AIAssistantPanel
                  key={aiReportKey || 'no-report'}
                  report={report}
                  plan={
                    personal
                      ? preview?.course || (baseline?.id === entry?.id ? active?.course : null)
                      : trainingPlan
                  }
                  clipTitle={personal ? '个人测评' : '体验样本'}
                  reportKey={aiReportKey}
                  settings={aiSettings}
                  onSaveSettings={handleSaveAiSettings}
                />
              )}
            </aside>
          </main>
        </>
      )}
      {sheet === 'training' && (
        <Sheet title="今日训练" close={closeSheet}>
          {storageAlert}
          {today || '计划已结束，请重新测评。'}
        </Sheet>
      )}
      {sheet === 'settings' && (
        <Sheet title="AI 设置" close={closeSheet}>
          {storageAlert}
          <AIAssistantPanel settings={aiSettings} onSaveSettings={handleSaveAiSettings} />
        </Sheet>
      )}
      {(sheet === 'history' || sheet === 'compare') && (
        <Journal
          {...journal}
          warning={storageAlert}
          close={closeSheet}
          retest={retest}
          current={sheet === 'compare' ? entry : null}
          baseline={baseline?.id}
        />
      )}
      <CameraGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      <WebcamRecorderModal
        open={webcamOpen}
        onClose={() => setWebcamOpen(false)}
        onClipRecorded={handleRecordedClip}
        onUpload={upload}
      />
      <SkillAssessmentModal
        key={String(assessmentOpen)}
        open={assessmentOpen}
        onClose={() => setAssessmentOpen(false)}
        profile={preview?.profile || playerProfile}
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
          <div className="modal-card" style={{ maxWidth: '480px' }} onClick={(e) => e.stopPropagation()}>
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
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 16V4" />
      <path d="M7 9l5-5 5 5" />
      <path d="M4 20h16" />
    </svg>
  );
}

function IconSun() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" />
    </svg>
  );
}

function IconMoon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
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
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="6.5" width="13" height="11" rx="2.5" />
      <path d="M16 10.5l5-3v9l-5-3z" />
    </svg>
  );
}

function IconCompass() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </svg>
  );
}

function IconDownload() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 4v11" />
      <path d="M7 10.5l5 5 5-5" />
      <path d="M4 20h16" />
    </svg>
  );
}
