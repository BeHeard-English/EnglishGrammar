/**
 * storage.js — Versioned persistence layer for Be Heard | Grammar Master (v2).
 * Pure ES module: safe to import in Node.js without a browser DOM.
 */

export const STORAGE_KEYS = Object.freeze({
  settings: 'beheard_grammar_v2_settings',
  progress: 'beheard_grammar_v2_progress',
  history: 'beheard_grammar_v2_history',
  theme: 'beheard_grammar_v2_theme',
});

const VALID_THEMES = new Set(['light', 'dark']);

export const BACKUP_VERSION = 2;
export const MAX_HISTORY = 50;

const VALID_MODES = ['mc', 'order', 'fill', 'error'];
const VALID_DIFFS = ['easy', 'medium', 'hard'];
const VALID_COUNT_MODES = new Set(['per_mode', 'total']);
const VALID_DIALOGUE_FILTERS = new Set(['all', 'single', 'dialogue']);
const VALID_TOPIC_DIST = new Set(['balanced', 'random', 'weak_first']);
const VALID_POOL_STRATEGY = new Set(['unseen_first', 'mistakes_only', 'all']);
const VALID_LAYOUT = new Set(['grouped', 'mixed']);
const VALID_VIEW = new Set(['scroll', 'focus']);
const VALID_FEEDBACK = new Set(['exam', 'instant']);
const VALID_TIMER = new Set(['none', 'total', 'per_question']);
const VALID_TAG_VIS = new Set(['after_grade', 'always', 'never']);
const VALID_SETUP_LAYOUT = new Set(['auto', 'wizard', 'full']);

export const DEFAULT_SETTINGS = Object.freeze({
  selectedTopics: Object.freeze(['present_simple']),
  enabledModes: Object.freeze(['mc', 'order']),
  setupLayout: 'auto',
  countMode: 'per_mode',
  perModeCounts: Object.freeze({ mc: 10, order: 10, fill: 10, error: 10 }),
  totalCount: 20,
  difficulties: Object.freeze(['easy', 'medium', 'hard']),
  sortByDifficulty: false,
  selectedContexts: Object.freeze([]),
  dialogueFilter: 'all',
  topicDistribution: 'balanced',
  poolStrategy: 'unseen_first',
  layoutMode: 'grouped',
  viewMode: 'focus',
  shuffleOptions: true,
  feedbackMode: 'instant',
  timerMode: 'none',
  timerMinutes: 15,
  timerSecondsPerQ: 45,
  autoSubmitOnTimeout: true,
  showTopicTag: 'after_grade',
  showDifficulty: true,
  showContextTag: 'after_grade',
  showTranslationHint: false,
  showExplanation: true,
  showSpeakingTip: true,
  showWordTypeHints: false,
  capitalizeOrderHint: false,
  useExpandedBank: true,
  passScore: 80,
});

function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function uniqueStringArray(arr, allowedSet = null) {
  if (!Array.isArray(arr)) return null;
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    if (allowedSet && !allowedSet.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function cloneDefaultSettings() {
  return {
    ...DEFAULT_SETTINGS,
    selectedTopics: [...DEFAULT_SETTINGS.selectedTopics],
    enabledModes: [...DEFAULT_SETTINGS.enabledModes],
    perModeCounts: { ...DEFAULT_SETTINGS.perModeCounts },
    difficulties: [...DEFAULT_SETTINGS.difficulties],
    selectedContexts: [...DEFAULT_SETTINGS.selectedContexts],
  };
}

function sanitizeSettings(raw, base = null) {
  const seed = base ? sanitizeSettings(base) : cloneDefaultSettings();
  if (!isPlainObject(raw)) return seed;

  const modeSet = new Set(VALID_MODES);
  const diffSet = new Set(VALID_DIFFS);

  const selectedTopics = uniqueStringArray(raw.selectedTopics);
  if (selectedTopics !== null) seed.selectedTopics = selectedTopics;

  const enabledModes = uniqueStringArray(raw.enabledModes, modeSet);
  if (enabledModes !== null) seed.enabledModes = enabledModes;

  if (VALID_SETUP_LAYOUT.has(raw.setupLayout)) {
    seed.setupLayout = raw.setupLayout;
  }

  if (VALID_COUNT_MODES.has(raw.countMode)) seed.countMode = raw.countMode;

  if (isPlainObject(raw.perModeCounts)) {
    for (const m of VALID_MODES) {
      if (raw.perModeCounts[m] !== undefined) {
        seed.perModeCounts[m] = clampInt(
          raw.perModeCounts[m],
          1,
          200,
          seed.perModeCounts[m]
        );
      }
    }
  }

  if (raw.totalCount !== undefined) {
    seed.totalCount = clampInt(raw.totalCount, 1, 800, seed.totalCount);
  }

  const diffs = uniqueStringArray(raw.difficulties, diffSet);
  if (diffs !== null) seed.difficulties = diffs;

  if (typeof raw.sortByDifficulty === 'boolean') {
    seed.sortByDifficulty = raw.sortByDifficulty;
  }

  const contexts = uniqueStringArray(raw.selectedContexts);
  if (contexts !== null) seed.selectedContexts = contexts;

  if (VALID_DIALOGUE_FILTERS.has(raw.dialogueFilter)) {
    seed.dialogueFilter = raw.dialogueFilter;
  }
  if (VALID_TOPIC_DIST.has(raw.topicDistribution)) {
    seed.topicDistribution = raw.topicDistribution;
  }
  if (VALID_POOL_STRATEGY.has(raw.poolStrategy)) {
    seed.poolStrategy = raw.poolStrategy;
  }
  if (VALID_LAYOUT.has(raw.layoutMode)) seed.layoutMode = raw.layoutMode;
  if (VALID_VIEW.has(raw.viewMode)) seed.viewMode = raw.viewMode;
  if (typeof raw.shuffleOptions === 'boolean') {
    seed.shuffleOptions = raw.shuffleOptions;
  }
  if (VALID_FEEDBACK.has(raw.feedbackMode)) seed.feedbackMode = raw.feedbackMode;
  if (VALID_TIMER.has(raw.timerMode)) seed.timerMode = raw.timerMode;
  if (raw.timerMinutes !== undefined) {
    seed.timerMinutes = clampInt(raw.timerMinutes, 1, 180, seed.timerMinutes);
  }
  if (raw.timerSecondsPerQ !== undefined) {
    seed.timerSecondsPerQ = clampInt(
      raw.timerSecondsPerQ,
      5,
      600,
      seed.timerSecondsPerQ
    );
  }
  if (typeof raw.autoSubmitOnTimeout === 'boolean') {
    seed.autoSubmitOnTimeout = raw.autoSubmitOnTimeout;
  }
  if (VALID_TAG_VIS.has(raw.showTopicTag)) seed.showTopicTag = raw.showTopicTag;
  if (typeof raw.showDifficulty === 'boolean') {
    seed.showDifficulty = raw.showDifficulty;
  }
  if (VALID_TAG_VIS.has(raw.showContextTag)) {
    seed.showContextTag = raw.showContextTag;
  }
  if (typeof raw.showTranslationHint === 'boolean') {
    seed.showTranslationHint = raw.showTranslationHint;
  }
  if (typeof raw.showExplanation === 'boolean') {
    seed.showExplanation = raw.showExplanation;
  }
  if (typeof raw.showSpeakingTip === 'boolean') {
    seed.showSpeakingTip = raw.showSpeakingTip;
  }
  if (typeof raw.showWordTypeHints === 'boolean') {
    seed.showWordTypeHints = raw.showWordTypeHints;
  }
  if (typeof raw.capitalizeOrderHint === 'boolean') {
    seed.capitalizeOrderHint = raw.capitalizeOrderHint;
  }
  if (typeof raw.useExpandedBank === 'boolean') {
    seed.useExpandedBank = raw.useExpandedBank;
  }
  if (raw.passScore !== undefined) {
    seed.passScore = clampInt(raw.passScore, 10, 100, seed.passScore);
  }

  return seed;
}

function emptyProgress() {
  return { seen: {}, wrong: {}, topicStats: {} };
}

function sanitizeProgress(raw) {
  const out = emptyProgress();
  if (!isPlainObject(raw)) return out;

  if (isPlainObject(raw.seen)) {
    for (const [key, list] of Object.entries(raw.seen)) {
      if (typeof key !== 'string' || !Array.isArray(list)) continue;
      const deduped = uniqueStringArray(list);
      if (deduped && deduped.length > 0) {
        out.seen[key] = deduped;
      }
    }
  }

  if (isPlainObject(raw.wrong)) {
    for (const [id, info] of Object.entries(raw.wrong)) {
      if (typeof id !== 'string' || !id.trim() || !isPlainObject(info)) continue;
      const tag = typeof info.tag === 'string' ? info.tag : '';
      const type = typeof info.type === 'string' ? info.type : '';
      const count = clampInt(info.count, 1, 999999, 1);
      const lastAt =
        typeof info.lastAt === 'string' && info.lastAt
          ? info.lastAt
          : new Date().toISOString();
      out.wrong[id] = { tag, type, count, lastAt };
    }
  }

  if (isPlainObject(raw.topicStats)) {
    for (const [topicId, st] of Object.entries(raw.topicStats)) {
      if (typeof topicId !== 'string' || !topicId.trim() || !isPlainObject(st)) {
        continue;
      }
      const total = clampInt(st.total, 0, 9999999, 0);
      const correct = clampInt(st.correct, 0, total, 0);
      out.topicStats[topicId] = { correct, total };
    }
  }

  return out;
}

function sanitizeBreakdown(raw) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!isPlainObject(v)) continue;
    const total = clampInt(v.total, 0, 100000, 0);
    const correct = clampInt(v.correct, 0, total, 0);
    const wrong = clampInt(v.wrong, 0, total, Math.max(0, total - correct));
    const unanswered = clampInt(v.unanswered, 0, total, 0);
    const percent = total === 0 ? 0 : Math.round((correct / total) * 100);
    out[k] = { correct, wrong, unanswered, total, percent };
  }
  return out;
}

function sanitizeHistoryEntry(entry) {
  if (!isPlainObject(entry)) return null;
  const total = clampInt(entry.total, 0, 100000, 0);
  const score = clampInt(entry.score, 0, total, 0);
  const percent =
    total === 0
      ? 0
      : clampInt(entry.percent, 0, 100, Math.round((score / total) * 100));
  const passScore = clampInt(entry.passScore, 10, 100, DEFAULT_SETTINGS.passScore);
  const durationSec = clampInt(entry.durationSec, 0, 86400 * 7, 0);
  const date =
    typeof entry.date === 'string' && entry.date
      ? entry.date
      : new Date().toISOString();
  const id =
    typeof entry.id === 'string' && entry.id
      ? entry.id
      : `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    date,
    topics: uniqueStringArray(entry.topics) || [],
    modes: uniqueStringArray(entry.modes, new Set(VALID_MODES)) || [],
    score,
    total,
    percent,
    durationSec,
    pass: typeof entry.pass === 'boolean' ? entry.pass : percent >= passScore,
    passScore,
    byTopic: sanitizeBreakdown(entry.byTopic),
    byMode: sanitizeBreakdown(entry.byMode),
  };
}

function sanitizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    const clean = sanitizeHistoryEntry(item);
    if (clean) out.push(clean);
    if (out.length >= MAX_HISTORY) break;
  }
  return out;
}

export function createMemoryAdapter() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(String(key), String(value));
    },
    removeItem(key) {
      store.delete(String(key));
    },
  };
}

function resolveDefaultAdapter() {
  try {
    const ls = globalThis && globalThis.localStorage;
    if (!ls || typeof ls.getItem !== 'function' || typeof ls.setItem !== 'function') {
      return createMemoryAdapter();
    }
    const probeKey = '__beheard_storage_probe__';
    ls.setItem(probeKey, '1');
    ls.removeItem(probeKey);
    return ls;
  } catch {
    return createMemoryAdapter();
  }
}

export function createStorage(adapter) {
  const backend = adapter || resolveDefaultAdapter();
  const fallback = createMemoryAdapter();

  function safeGet(key) {
    try {
      const raw = backend.getItem(key);
      if (raw === null || raw === undefined) return null;
      return JSON.parse(raw);
    } catch {
      try {
        const fb = fallback.getItem(key);
        return fb === null ? null : JSON.parse(fb);
      } catch {
        return null;
      }
    }
  }

  function safeSet(key, value) {
    const serialized = JSON.stringify(value);
    try {
      backend.setItem(key, serialized);
    } catch {
      // Quota exceeded or restricted storage: mirror to in-memory fallback
      fallback.setItem(key, serialized);
    }
  }

  function safeRemove(key) {
    try {
      backend.removeItem(key);
    } catch {
      // Ignore removal errors
    }
    fallback.removeItem(key);
  }

  function loadSettings() {
    const raw = safeGet(STORAGE_KEYS.settings);
    return sanitizeSettings(raw);
  }

  function saveSettings(nextSettings) {
    const current = loadSettings();
    const merged = sanitizeSettings(nextSettings, current);
    safeSet(STORAGE_KEYS.settings, merged);
    return merged;
  }

  function resetSettings() {
    const fresh = cloneDefaultSettings();
    safeSet(STORAGE_KEYS.settings, fresh);
    return fresh;
  }

  function loadProgress() {
    const raw = safeGet(STORAGE_KEYS.progress);
    return sanitizeProgress(raw);
  }

  function saveProgress(progress) {
    const clean = sanitizeProgress(progress);
    safeSet(STORAGE_KEYS.progress, clean);
    return clean;
  }

  function markSeen(items) {
    const progress = loadProgress();
    if (!Array.isArray(items) || items.length === 0) return progress;

    for (const item of items) {
      if (!item || typeof item.id !== 'string' || !item.id) continue;
      const tag = item.tag;
      const type = item.type;
      if (typeof tag !== 'string' || !tag || typeof type !== 'string' || !type) {
        continue;
      }
      const key = `${tag}:${type}`;
      const list = Array.isArray(progress.seen[key]) ? progress.seen[key] : [];
      const existingIdx = list.indexOf(item.id);
      if (existingIdx !== -1) {
        // Move re-seen item to end so index order tracks oldest-seen first (LRU rotation)
        list.splice(existingIdx, 1);
      }
      list.push(item.id);
      progress.seen[key] = list;
    }

    safeSet(STORAGE_KEYS.progress, progress);
    return progress;
  }

  function recordGradingResults(input) {
    const results = Array.isArray(input)
      ? input
      : input && Array.isArray(input.results)
      ? input.results
      : [];
    const progress = loadProgress();
    if (results.length === 0) return progress;

    const now = new Date().toISOString();

    for (const r of results) {
      if (!r || typeof r !== 'object') continue;
      const id = r.id ?? r.item?.id;
      const tag = r.tag ?? r.item?.tag;
      const type = r.type ?? r.item?.type;
      if (typeof id !== 'string' || !id) continue;

      if (typeof tag === 'string' && tag) {
        if (!progress.topicStats[tag]) {
          progress.topicStats[tag] = { correct: 0, total: 0 };
        }
        progress.topicStats[tag].total += 1;
        if (r.correct === true) {
          progress.topicStats[tag].correct += 1;
        }
      }

      if (r.correct === true) {
        delete progress.wrong[id];
      } else if (r.unanswered !== true) {
        const prev = progress.wrong[id];
        progress.wrong[id] = {
          tag: typeof tag === 'string' ? tag : prev?.tag || '',
          type: typeof type === 'string' ? type : prev?.type || '',
          count: (prev?.count || 0) + 1,
          lastAt: now,
        };
      }
    }

    safeSet(STORAGE_KEYS.progress, progress);
    return progress;
  }

  function resetSeen(topicIds = null, modeIds = null) {
    const progress = loadProgress();
    const hasTopics = Array.isArray(topicIds) && topicIds.length > 0;
    const hasModes = Array.isArray(modeIds) && modeIds.length > 0;

    if (!hasTopics && !hasModes) {
      progress.seen = {};
    } else {
      const topicSet = hasTopics ? new Set(topicIds) : null;
      const modeSet = hasModes ? new Set(modeIds) : null;
      for (const key of Object.keys(progress.seen)) {
        const sepIdx = key.lastIndexOf(':');
        if (sepIdx === -1) continue;
        const t = key.slice(0, sepIdx);
        const m = key.slice(sepIdx + 1);
        const matchTopic = !topicSet || topicSet.has(t);
        const matchMode = !modeSet || modeSet.has(m);
        if (matchTopic && matchMode) {
          delete progress.seen[key];
        }
      }
    }

    safeSet(STORAGE_KEYS.progress, progress);
    return progress;
  }

  function clearWrong(ids = null) {
    const progress = loadProgress();
    if (!Array.isArray(ids)) {
      progress.wrong = {};
    } else {
      for (const id of ids) {
        delete progress.wrong[id];
      }
    }
    safeSet(STORAGE_KEYS.progress, progress);
    return progress;
  }

  function loadHistory() {
    const raw = safeGet(STORAGE_KEYS.history);
    return sanitizeHistory(raw);
  }

  function addHistory(entry) {
    const clean = sanitizeHistoryEntry(entry);
    const list = loadHistory();
    if (!clean) return list;
    const updated = [clean, ...list].slice(0, MAX_HISTORY);
    safeSet(STORAGE_KEYS.history, updated);
    return updated;
  }

  function loadTheme() {
    try {
      const raw = backend.getItem(STORAGE_KEYS.theme);
      if (VALID_THEMES.has(raw)) return raw;
    } catch {
      // Fallback below
    }
    try {
      const fb = fallback.getItem(STORAGE_KEYS.theme);
      return VALID_THEMES.has(fb) ? fb : null;
    } catch {
      return null;
    }
  }

  function saveTheme(theme) {
    if (!VALID_THEMES.has(theme)) return null;
    try {
      backend.setItem(STORAGE_KEYS.theme, theme);
    } catch {
      fallback.setItem(STORAGE_KEYS.theme, theme);
    }
    return theme;
  }

  function clearTheme() {
    safeRemove(STORAGE_KEYS.theme);
  }

  function clearAll() {
    safeRemove(STORAGE_KEYS.settings);
    safeRemove(STORAGE_KEYS.progress);
    safeRemove(STORAGE_KEYS.history);
    // Preserve user's light/dark theme preference on learning data reset
  }

  function exportBackup() {
    const payload = {
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      settings: loadSettings(),
      progress: loadProgress(),
      history: loadHistory(),
    };
    return JSON.stringify(payload, null, 2);
  }

  function importBackup(rawJson) {
    if (typeof rawJson !== 'string' || !rawJson.trim()) {
      throw new Error('Tệp sao lưu đang trống hoặc không hợp lệ.');
    }

    let parsed;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('Không thể đọc tệp sao lưu. Vui lòng chọn đúng tệp đã tải về từ ứng dụng.');
    }

    if (!isPlainObject(parsed)) {
      throw new Error('Cấu trúc tệp sao lưu không hợp lệ.');
    }

    if (parsed.version !== BACKUP_VERSION) {
      throw new Error('Phiên bản tệp sao lưu này không tương thích với ứng dụng hiện tại.');
    }

    if (!isPlainObject(parsed.settings)) {
      throw new Error('Tệp sao lưu bị thiếu thông tin cài đặt.');
    }

    if (
      !isPlainObject(parsed.progress) ||
      !isPlainObject(parsed.progress.seen) ||
      !isPlainObject(parsed.progress.wrong) ||
      !isPlainObject(parsed.progress.topicStats)
    ) {
      throw new Error('Tệp sao lưu bị thiếu dữ liệu tiến độ học tập.');
    }

    if (!Array.isArray(parsed.history)) {
      throw new Error('Tệp sao lưu bị thiếu dữ liệu lịch sử làm bài.');
    }

    for (const h of parsed.history) {
      if (
        !isPlainObject(h) ||
        typeof h.score !== 'number' ||
        typeof h.total !== 'number'
      ) {
        throw new Error('Một mục trong lịch sử làm bài không hợp lệ.');
      }
    }

    const cleanSettings = sanitizeSettings(parsed.settings);
    const cleanProgress = sanitizeProgress(parsed.progress);
    const cleanHistory = sanitizeHistory(parsed.history);

    safeSet(STORAGE_KEYS.settings, cleanSettings);
    safeSet(STORAGE_KEYS.progress, cleanProgress);
    safeSet(STORAGE_KEYS.history, cleanHistory);

    return {
      settings: cleanSettings,
      progress: cleanProgress,
      history: cleanHistory,
    };
  }

  return {
    loadSettings,
    saveSettings,
    resetSettings,
    loadProgress,
    saveProgress,
    markSeen,
    recordGradingResults,
    resetSeen,
    clearWrong,
    loadHistory,
    addHistory,
    loadTheme,
    saveTheme,
    clearTheme,
    clearAll,
    exportBackup,
    importBackup,
  };
}

const defaultStorage = createStorage();

export const loadSettings = (...args) => defaultStorage.loadSettings(...args);
export const saveSettings = (...args) => defaultStorage.saveSettings(...args);
export const resetSettings = (...args) => defaultStorage.resetSettings(...args);
export const loadProgress = (...args) => defaultStorage.loadProgress(...args);
export const markSeen = (...args) => defaultStorage.markSeen(...args);
export const recordGradingResults = (...args) =>
  defaultStorage.recordGradingResults(...args);
export const resetSeen = (...args) => defaultStorage.resetSeen(...args);
export const clearWrong = (...args) => defaultStorage.clearWrong(...args);
export const loadHistory = (...args) => defaultStorage.loadHistory(...args);
export const addHistory = (...args) => defaultStorage.addHistory(...args);
export const loadTheme = (...args) => defaultStorage.loadTheme(...args);
export const saveTheme = (...args) => defaultStorage.saveTheme(...args);
export const clearTheme = (...args) => defaultStorage.clearTheme(...args);
export const clearAll = (...args) => defaultStorage.clearAll(...args);
export const exportBackup = (...args) => defaultStorage.exportBackup(...args);
export const importBackup = (...args) => defaultStorage.importBackup(...args);

export default defaultStorage;
