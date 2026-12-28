import React, { useEffect, useRef, useState } from 'react';
import MarkdownLite from './MarkdownLite';
import {
  AI_PROVIDERS,
  AI_QUICK_PROMPTS,
  AI_SYSTEM_PROMPT,
  buildCoachContext,
  buildCoachUserPrompt,
  getAiProvider,
  isAiConfigured,
  loadAiReport,
  normalizeAiSettings,
  saveAiReport,
  streamAiCompletion,
  testAiConnection,
} from '../engine/aiAssistant';

function formatStamp(ts) {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return '';
  }
}

function SparkleIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3l1.9 5.4L19.3 10l-5.4 1.6L12 17l-1.9-5.4L4.7 10l5.4-1.6L12 3z"
        fill="currentColor"
      />
      <path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" fill="currentColor" opacity="0.75" />
    </svg>
  );
}

export default function AIAssistantPanel({
  report,
  plan,
  clipTitle,
  reportKey,
  settings,
  onSaveSettings,
}) {
  const configured = isAiConfigured(settings);
  const [editing, setEditing] = useState(!configured);
  const [draft, setDraft] = useState(() => normalizeAiSettings(settings));
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [formMsg, setFormMsg] = useState(null); // { type: 'ok' | 'err', text }

  // 仅当保存的报告属于当前这份分析结果时才恢复；父组件通过 key={reportKey} 在数据变化时重置本面板
  const [savedInit] = useState(() => {
    const saved = loadAiReport();
    if (saved && reportKey && saved.key === reportKey) return saved;
    if (saved) saveAiReport(null);
    return null;
  });

  const [question, setQuestion] = useState('');
  const [activeQuick, setActiveQuick] = useState('report');
  const [answer, setAnswer] = useState(savedInit?.text || '');
  const [streaming, setStreaming] = useState(false);
  const [aiError, setAiError] = useState('');
  const [meta, setMeta] = useState(savedInit || null);
  const [copied, setCopied] = useState(false);

  const abortRef = useRef(null);

  const draftProvider = getAiProvider(draft.providerId);

  // 组件卸载时中止未完成的请求
  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const selectProvider = (p) => {
    setDraft((prev) => ({
      ...prev,
      providerId: p.id,
      providerName: p.name,
      apiStyle: p.apiStyle,
      baseUrl: p.baseUrl,
      model: p.defaultModel,
    }));
    setFormMsg(null);
  };

  const handleTest = async () => {
    const normalized = normalizeAiSettings(draft);
    if (!isAiConfigured(normalized)) {
      setFormMsg({ type: 'err', text: '请先完整填写接口地址、模型名称与 API Key。' });
      return;
    }
    setTesting(true);
    setFormMsg(null);
    try {
      await testAiConnection(normalized);
      setFormMsg({ type: 'ok', text: '连接成功，模型响应正常，可以保存启用。' });
    } catch (err) {
      setFormMsg({ type: 'err', text: err?.message || '连接失败，请检查配置。' });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e) => {
    e.preventDefault();
    const normalized = normalizeAiSettings(draft);
    if (!isAiConfigured(normalized)) {
      setFormMsg({ type: 'err', text: '请完整填写接口地址、模型名称与 API Key。' });
      return;
    }
    onSaveSettings(normalized);
    setFormMsg(null);
    setShowKey(false);
    setEditing(false);
  };

  const handleCancelEdit = () => {
    setDraft(normalizeAiSettings(settings));
    setFormMsg(null);
    setEditing(false);
  };

  const handleClearKey = () => {
    const cleared = { ...normalizeAiSettings(settings), ...normalizeAiSettings(draft), apiKey: '' };
    onSaveSettings(cleared);
    setDraft((prev) => ({ ...prev, apiKey: '' }));
    setFormMsg({ type: 'ok', text: '已清除本机保存的密钥。' });
    setEditing(true);
  };

  const handleOpenEdit = () => {
    setDraft(normalizeAiSettings(settings));
    setFormMsg(null);
    setEditing(true);
  };

  const handleStop = () => {
    if (abortRef.current) abortRef.current.abort();
  };

  const runGenerate = async (questionOverride) => {
    if (!configured) {
      setEditing(true);
      return;
    }
    if (!report) return;

    const q = questionOverride !== undefined ? questionOverride : question;
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStreaming(true);
    setAiError('');
    setAnswer('');
    setMeta(null);
    setCopied(false);

    const context = buildCoachContext({ report, plan, clipTitle });
    const userPrompt = buildCoachUserPrompt({ context, question: q });
    let acc = '';

    try {
      const full = await streamAiCompletion({
        settings,
        system: AI_SYSTEM_PROMPT,
        user: userPrompt,
        signal: controller.signal,
        onDelta: (delta) => {
          acc += delta;
          setAnswer(acc);
        },
      });
      const record = {
        key: reportKey,
        text: full,
        model: settings.model,
        providerName: settings.providerName || 'AI',
        createdAt: Date.now(),
      };
      setAnswer(full);
      setMeta(record);
      saveAiReport(record);
    } catch (err) {
      if (err?.name === 'AbortError') {
        if (acc.trim()) {
          const record = {
            key: reportKey,
            text: acc,
            model: settings.model,
            providerName: settings.providerName || 'AI',
            createdAt: Date.now(),
            partial: true,
          };
          setMeta(record);
          saveAiReport(record);
        } else {
          setAiError('已停止生成。');
        }
      } else {
        setAiError(err?.message || '生成失败，请稍后重试。');
        if (acc.trim()) {
          setAnswer(acc);
        }
      }
    } finally {
      setStreaming(false);
    }
  };

  const handleQuick = (p) => {
    setActiveQuick(p.id);
    setQuestion(p.question);
    runGenerate(p.question);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(answer);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setAiError('复制失败，请长按或手动选择报告文本复制。');
    }
  };

  const handleDownload = () => {
    if (!answer) return;
    const stamp = new Date(meta?.createdAt || Date.now());
    const dateStr = `${stamp.getFullYear()}-${String(stamp.getMonth() + 1).padStart(2, '0')}-${String(
      stamp.getDate()
    ).padStart(2, '0')}`;
    const header = [
      '# CueSight AI 复盘报告',
      '',
      `- 样本：${clipTitle || '我的出杆样本'}`,
      report ? `- 综合评分：${report.overallScore} 分（${report.rankBadge.grade}级）` : '',
      meta ? `- 模型：${meta.providerName} · ${meta.model}` : '',
      `- 生成时间：${stamp.toLocaleString('zh-CN')}`,
      '',
      '---',
      '',
    ]
      .filter(Boolean)
      .join('\n');
    const blob = new Blob([`${header}${answer}\n`], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CueSight-AI复盘报告-${dateStr}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const showForm = editing || !configured;

  return (
    <section className="panel coaching-panel ai-panel" id="ai-assistant-panel" aria-label="AI 助教">
      <header className="ai-panel-head">
        <div className="ai-avatar" aria-hidden="true">
          <SparkleIcon size={18} />
        </div>
        <div className="ai-panel-title">
          <h2>CueSight AI 助教</h2>
          <p>
            {configured
              ? `${settings.providerName} · ${settings.model}`
              : '挂载你自己的 AI API Key，基于本次出杆数据生成专属复盘报告与训练建议'}
          </p>
        </div>
        <span className={`ai-conn-badge ${configured ? 'online' : ''}`}>
          {configured ? '已挂载' : '未挂载'}
        </span>
      </header>

      {showForm ? (
        <form className="ai-form" onSubmit={handleSave}>
          <div className="ai-field">
            <span className="ai-field-label">选择 AI 服务商</span>
            <div className="ai-provider-grid">
              {AI_PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`ai-provider-chip ${draft.providerId === p.id ? 'selected' : ''}`}
                  onClick={() => selectProvider(p)}
                >
                  {p.name}
                </button>
              ))}
            </div>
            {draftProvider.hint && <span className="ai-field-hint">{draftProvider.hint}</span>}
          </div>

          <div className="ai-form-row">
            <label className="ai-field">
              <span className="ai-field-label">接口地址 Base URL</span>
              <input
                id="input-ai-base-url"
                className="ai-input"
                type="text"
                value={draft.baseUrl}
                onChange={(e) => setDraft((prev) => ({ ...prev, baseUrl: e.target.value }))}
                placeholder="https://api.example.com/v1"
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="off"
              />
            </label>
            <label className="ai-field">
              <span className="ai-field-label">模型名称</span>
              <input
                id="input-ai-model"
                className="ai-input"
                type="text"
                list="ai-model-options"
                value={draft.model}
                onChange={(e) => setDraft((prev) => ({ ...prev, model: e.target.value }))}
                placeholder="例如 deepseek-chat"
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="off"
              />
              <datalist id="ai-model-options">
                {(draftProvider.models || []).map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </label>
          </div>

          <label className="ai-field">
            <span className="ai-field-label">
              <span>API Key</span>
              {draftProvider.keyUrl && (
                <a href={draftProvider.keyUrl} target="_blank" rel="noopener noreferrer">
                  获取 {draftProvider.name} Key ↗
                </a>
              )}
            </span>
            <div className="ai-key-row">
              <input
                id="input-ai-key"
                className="ai-input"
                type={showKey ? 'text' : 'password'}
                value={draft.apiKey}
                onChange={(e) => setDraft((prev) => ({ ...prev, apiKey: e.target.value }))}
                placeholder="粘贴你的 API Key"
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="off"
              />
              <button type="button" className="btn btn-compact" onClick={() => setShowKey((v) => !v)}>
                {showKey ? '隐藏' : '显示'}
              </button>
            </div>
          </label>

          <label className="ai-remember">
            <input
              type="checkbox"
              checked={!!draft.remember}
              onChange={(e) => setDraft((prev) => ({ ...prev, remember: e.target.checked }))}
            />
            <span>在本机浏览器记住该密钥（取消勾选则关闭页面后自动失效）</span>
          </label>

          {formMsg && (
            <div className={`ai-form-msg ${formMsg.type}`} role={formMsg.type === 'err' ? 'alert' : 'status'}>
              {formMsg.text}
            </div>
          )}

          <div className="ai-form-actions">
            <button
              id="btn-ai-test"
              type="button"
              className="btn"
              disabled={testing}
              onClick={handleTest}
            >
              {testing ? '测试中…' : '测试连接'}
            </button>
            <button id="btn-ai-save" type="submit" className="btn btn-primary">
              {configured ? '保存修改' : '保存并启用 AI 助教'}
            </button>
            {configured && (
              <button type="button" className="btn btn-ghost" onClick={handleCancelEdit}>
                取消
              </button>
            )}
            {draft.apiKey && (
              <button type="button" className="link-danger" onClick={handleClearKey}>
                清除密钥
              </button>
            )}
          </div>

          <p className="ai-note">
            密钥只保存在你本机浏览器中，请求由浏览器直接发往服务商，不经过 CueSight 任何服务器。公共电脑请勿勾选“记住密钥”。
          </p>
        </form>
      ) : (
        <>
          <div className="ai-model-bar">
            <span>
              当前模型：<strong>{settings.providerName}</strong> ·{' '}
              <span className="tabular">{settings.model}</span>
            </span>
            <button id="btn-ai-edit" type="button" className="btn btn-compact btn-ghost" onClick={handleOpenEdit}>
              更换密钥 / 模型
            </button>
          </div>

          {!report ? (
            <div className="ai-empty-hint">
              <strong>还没有可分析的数据</strong>
              <span>请先在左侧选择体验样本，或上传一段侧面出杆视频；完成分析后回到这里即可生成 AI 复盘报告。</span>
            </div>
          ) : (
            <>
              <div className="ai-quick-row" aria-label="快捷提问">
                {AI_QUICK_PROMPTS.map((p) => (
                  <button
                    key={p.id}
                    id={`btn-ai-quick-${p.id}`}
                    type="button"
                    className={`ai-quick-chip ${activeQuick === p.id ? 'selected' : ''}`}
                    onClick={() => handleQuick(p)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <textarea
                id="input-ai-question"
                className="ai-textarea"
                rows={2}
                value={question}
                onChange={(e) => {
                  setQuestion(e.target.value);
                  setActiveQuick('custom');
                }}
                placeholder="也可以直接向助教提问，例如：我的后摆停顿够不够？应该如何练习？（留空则生成完整体检报告）"
              />

              <div className="ai-actions">
                <button
                  id="btn-ai-generate"
                  type="button"
                  className="btn btn-primary"
                  disabled={streaming}
                  onClick={() => runGenerate()}
                >
                  {streaming ? 'AI 正在分析…' : answer ? '重新生成' : '生成 AI 复盘报告'}
                </button>
                {streaming && (
                  <button id="btn-ai-stop" type="button" className="btn" onClick={handleStop}>
                    停止
                  </button>
                )}
                <span className="ai-actions-hint">仅发送本次实测数据，不上传视频画面</span>
              </div>
            </>
          )}

          {streaming && !answer && (
            <div className="ai-thinking" role="status" aria-live="polite">
              <span className="ai-spinner" />
              正在结合你的六维数据与诊断结果撰写报告…
            </div>
          )}

          {aiError && (
            <div className="ai-error" role="alert">
              {aiError}
            </div>
          )}

          {answer && (
            <div className="ai-result">
              <div className="ai-result-head">
                <span>
                  {meta
                    ? `${meta.providerName} · ${meta.model} · ${formatStamp(meta.createdAt)}`
                    : 'AI 复盘报告'}
                </span>
                <div className="ai-result-actions">
                  <button id="btn-ai-copy" type="button" className="btn btn-compact" onClick={handleCopy}>
                    {copied ? '已复制' : '复制文本'}
                  </button>
                  <button
                    id="btn-ai-download"
                    type="button"
                    className="btn btn-compact"
                    onClick={handleDownload}
                  >
                    导出 .md
                  </button>
                </div>
              </div>
              <MarkdownLite text={answer} />
              {streaming && (
                <div className="ai-typing">
                  <span className="ai-spinner" />
                  正在继续生成…
                </div>
              )}
            </div>
          )}

          <p className="ai-note">
            报告由大模型根据实测数据生成，仅供训练参考；涉及身体伤病请咨询专业教练或医生。
          </p>
        </>
      )}
    </section>
  );
}
