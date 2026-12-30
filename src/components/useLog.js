import { MATCH_KEY } from '../match/storage';
import { useState, useEffect } from 'react';
import { LOG_KEY, OLD_CHECKS, PROFILE, localDate, progress, emptyLog } from '../engine/trainingLog';
import { AI_REPORT_STORAGE_KEY, AI_SETTINGS_STORAGE_KEY } from '../engine/aiAssistant';
import { THEME_STORAGE_KEY } from '../theme';

function read() {
  try {
    const log = JSON.parse(localStorage.getItem(LOG_KEY)) || emptyLog();
    if (!Array.isArray(log.reports) || !Array.isArray(log.plans)) throw Error();
    const old = JSON.parse(localStorage.getItem(OLD_CHECKS)) || {};
    return {
      log,
      legacy: Object.keys(old)
        .filter((k) => old[k])
        .map((i) => Number(i) + 1),
    };
  } catch {
    return { log: emptyLog(), legacy: [], unreadable: true };
  }
}

export default function useLog() {
  const [initial] = useState(read);
  const [log, setLog] = useState(initial.log);
  const [date, setDate] = useState(localDate);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const sync = () => setDate(localDate());
    const timer = setInterval(sync, 1000);
    window.addEventListener('focus', sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', sync);
    };
  }, []);
  function commit(next) {
    setLog(next);
    try {
      if (initial.unreadable) throw Error();
      localStorage.setItem(LOG_KEY, JSON.stringify(next));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  function clear() {
    if (
      !confirm(
        '清空本机的对局、记分模板、测评、计划、打卡、问卷、主题、AI 缓存和密钥设置？此操作无法撤销。'
      )
    )
      return;
    try {
      for (const key of [
        MATCH_KEY,
        LOG_KEY,
        OLD_CHECKS,
        PROFILE,
        AI_REPORT_STORAGE_KEY,
        AI_SETTINGS_STORAGE_KEY,
        THEME_STORAGE_KEY,
      ])
        localStorage.removeItem(key);
      location.reload();
    } catch {
      alert('浏览器拒绝清理，请检查网站存储权限。');
    }
  }
  const active = log.plans.find((p) => progress(p, date).active);
  return {
    log,
    commit,
    date,
    active,
    clear,
    failed,
    legacy: initial.legacy,
    unreadable: initial.unreadable,
  };
}
