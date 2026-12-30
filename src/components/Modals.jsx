import React, { useEffect, useRef, useState } from 'react';

export function CameraGuideModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <h2>标准侧面拍摄机位规范（决定测算精度的关键）</h2>
          <button id="btn-close-guide" type="button" className="btn btn-compact" onClick={onClose}>
            关闭
          </button>
        </div>

        <svg
          className="guide-diagram"
          viewBox="0 0 560 190"
          style={{
            width: '100%',
            borderRadius: '10px',
            border: '1px solid var(--line-subtle)',
          }}
        >
          {/* Pool table side profile */}
          <rect x="250" y="112" width="270" height="14" rx="3" fill="#237a61" />
          <rect x="258" y="126" width="254" height="22" fill="#25303b" />
          <rect x="280" y="148" width="14" height="32" fill="#1b242c" />
          <rect x="476" y="148" width="14" height="32" fill="#1b242c" />
          <circle cx="388" cy="105" r="7" fill="#f4f7f9" />
          <circle cx="468" cy="105" r="7" fill="#e6a93c" />

          {/* Player leaning side silhouette */}
          <circle cx="242" cy="66" r="13" fill="none" stroke="#46d4a8" strokeWidth="2.5" />
          <line x1="226" y1="70" x2="174" y2="94" stroke="#46d4a8" strokeWidth="3" />
          {/* Shoulder -> Elbow -> Vertical Forearm */}
          <line x1="215" y1="74" x2="188" y2="56" stroke="#f0b440" strokeWidth="3" />
          <line x1="188" y1="56" x2="188" y2="98" stroke="#f0b440" strokeWidth="3.2" />
          {/* Bridge arm */}
          <line x1="226" y1="74" x2="292" y2="106" stroke="#46d4a8" strokeWidth="2.5" />
          {/* Cue stick */}
          <line x1="154" y1="99" x2="366" y2="104" stroke="#38bde4" strokeWidth="2.5" />

          {/* Phone on tripod looking perpendicular at side */}
          <rect
            x="38"
            y="72"
            width="22"
            height="38"
            rx="4"
            fill="#1d2833"
            stroke="#38bde4"
            strokeWidth="2"
          />
          <line x1="49" y1="110" x2="36" y2="176" stroke="#5f7387" strokeWidth="2" />
          <line x1="49" y1="110" x2="62" y2="176" stroke="#5f7387" strokeWidth="2" />
          <line
            x1="64"
            y1="91"
            x2="172"
            y2="91"
            stroke="rgba(56, 189, 228, 0.55)"
            strokeDasharray="4 4"
            strokeWidth="1.5"
          />

          <text x="26" y="56" fill="var(--diagram-cyan-text)" fontSize="12" fontWeight="600">
            手机侧方正对持杆手 (距人 1.5~2.2m)
          </text>
          <text x="164" y="38" fill="var(--diagram-gold-text)" fontSize="12" fontWeight="600">
            完整拍入：头 · 肩 · 肘 · 手腕 · 手架手
          </text>
        </svg>

        <div className="guide-points">
          <div className="guide-box">
            <strong>1. 正侧面 90° 平行球杆</strong>
            <span>
              手机放在持杆手一侧（右手球员放右侧），镜头与球杆轴线严格垂直，避免斜拍造成小臂角度透视失真。
            </span>
          </div>
          <div className="guide-box">
            <strong>2. 镜头高度与肩膀/球台齐平</strong>
            <span>
              三脚架高度约 85~105 cm（与趴下后的肘部同高），能最准确抓出“提前掉大臂”和“抬头起身”。
            </span>
          </div>
          <div className="guide-box">
            <strong>3. 开启 60fps 或 120fps 慢动作</strong>
            <span>大力击球瞬间杆速超过 3 m/s，手机自带 60fps/120fps 可避免触球帧手腕运动模糊。</span>
          </div>
          <div className="guide-box">
            <strong>4. 球房多人干扰一键锁定</strong>
            <span>
              若背景有隔壁球桌走动人员，点击播放器上方“点击锁定击球者”点选自己即可排除路人干扰。
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function WebcamRecorderModal({ open, onClose, onClipRecorded, onUpload }) {
  const previewRef = useRef(null);
  const recorderRef = useRef(null);
  const timerRef = useRef(null);
  const streamRef = useRef(null);
  const [status, setStatus] = useState('idle'); // idle | recording | error
  const [errMsg, setErrMsg] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(5);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;

    (async () => {
      try {
        setErrMsg('');
        setStatus('idle');
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (previewRef.current) {
          previewRef.current.srcObject = stream;
        }
      } catch {
        setStatus('error');
        setErrMsg(
          '当前环境未授予摄像头权限或无可用摄像头，您可以直接上传本地手机录制的练球视频或体验内置测试样本。'
        );
      }
    })();

    return () => {
      cancelled = true;
      clearInterval(timerRef.current);
      if (recorderRef.current) recorderRef.current.onstop = null;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open]);

  if (!open) return null;

  const startFiveSecCapture = () => {
    const stream = streamRef.current;
    if (!stream) return;

    const chunks = [];
    let rec;
    try {
      const mimeType = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find((t) =>
        MediaRecorder.isTypeSupported(t)
      );
      rec = new MediaRecorder(stream, mimeType ? { mimeType } : {});
    } catch {
      setStatus('error');
      setErrMsg('此浏览器不支持录制，请改用系统相机拍摄后上传。');
      return;
    }
    recorderRef.current = rec;

    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    rec.onstop = () => {
      const blob = new Blob(chunks, { type: rec.mimeType });
      const url = URL.createObjectURL(blob);
      onClipRecorded(url, '摄像头实时录制片段');
      onClose();
    };

    setStatus('recording');
    setSecondsLeft(5);
    try {
      rec.start();
    } catch {
      setStatus('error');
      setErrMsg('无法开始录制，请选择本地视频。');
      return;
    }

    let remain = 5;
    const timer = (timerRef.current = setInterval(() => {
      remain -= 1;
      setSecondsLeft(remain);
      if (remain <= 0) {
        clearInterval(timer);
        if (rec.state === 'recording') rec.stop();
      }
    }, 1000));
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <h2>摄像头实时录制 5 秒出杆</h2>
          <button id="btn-close-webcam" type="button" className="btn btn-compact" onClick={onClose}>
            关闭
          </button>
        </div>

        {status === 'error' ? (
          <>
            <div className="error-banner">{errMsg}</div>
            <button
              className="btn"
              onClick={() => {
                onClose();
                onUpload();
              }}
            >
              选择本地视频
            </button>
          </>
        ) : (
          <>
            <div
              style={{
                position: 'relative',
                width: '100%',
                aspectRatio: '16 / 9',
                background: '#080b0e',
                borderRadius: '10px',
                overflow: 'hidden',
                marginBottom: '14px',
              }}
            >
              <video
                ref={previewRef}
                autoPlay
                playsInline
                muted
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                侧身面向摄像头模拟趴姿运杆与出杆，录制完成后自动进入骨骼解算。
              </span>
              <button
                id="btn-start-capture"
                type="button"
                className="btn btn-primary"
                disabled={status === 'recording'}
                onClick={startFiveSecCapture}
              >
                {status === 'recording' ? `录制中 (${secondsLeft}s)...` : '开始录制 5 秒'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
