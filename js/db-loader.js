/**
 * db-loader.js — Lazy-loading & normalization layer for question bank JSON files.
 * Uses strictly relative GitHub-Pages-safe paths (./data/...).
 * Pure ES module: safe to import in Node.js without a browser DOM.
 */

const LETTERS = ['A', 'B', 'C', 'D'];
const VALID_DIFFS = new Set(['easy', 'medium', 'hard']);

export function resolveAnswerIndex(answer) {
  if (typeof answer === 'number' && Number.isInteger(answer) && answer >= 0 && answer <= 3) {
    return answer;
  }
  if (typeof answer === 'string') {
    const trimmed = answer.trim().toUpperCase();
    const letterIdx = LETTERS.indexOf(trimmed);
    if (letterIdx !== -1) return letterIdx;
    if (/^[0-3]$/.test(trimmed)) return Number(trimmed);
  }
  return 0;
}

export function normalizeItem(raw, topicId = '', mode = '') {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Dữ liệu câu hỏi không hợp lệ.');
  }

  const tag = String(raw.tag || topicId || '').trim();
  const type = String(raw.type || mode || '').trim();
  const difficulty = VALID_DIFFS.has(raw.difficulty) ? raw.difficulty : 'medium';

  const base = {
    id: String(raw.id || `${tag}_${type}_legacy`).trim(),
    type,
    tag,
    subskill: typeof raw.subskill === 'string' ? raw.subskill : '',
    context: typeof raw.context === 'string' && raw.context ? raw.context : 'daily_life',
    difficulty,
    source: typeof raw.source === 'string' ? raw.source : 'authored',
    exp: typeof raw.exp === 'string' ? raw.exp : '',
    trans: typeof raw.trans === 'string' ? raw.trans : '',
    tip: typeof raw.tip === 'string' && raw.tip.trim() ? raw.tip.trim() : null,
    patternId:
      typeof raw.patternId === 'string' && raw.patternId.trim()
        ? raw.patternId.trim()
        : null,
    conceptId:
      typeof raw.conceptId === 'string' && raw.conceptId.trim()
        ? raw.conceptId.trim()
        : null,
  };

  if (type === 'mc') {
    const opts = Array.isArray(raw.opts) ? raw.opts.map((o) => String(o)) : [];
    const answerIndex = resolveAnswerIndex(raw.a);
    const optHints =
      Array.isArray(raw.optHints) && raw.optHints.length === opts.length
        ? raw.optHints.map((h) => String(h))
        : null;
    return {
      ...base,
      q: String(raw.q || ''),
      opts,
      optHints,
      a: LETTERS[answerIndex] || 'A',
      answerIndex,
    };
  }

  if (type === 'order') {
    let tokens;
    if (Array.isArray(raw.tokens) && raw.tokens.length > 0) {
      tokens = raw.tokens.map((t) => String(t).trim()).filter(Boolean);
    } else if (typeof raw.q === 'string' && raw.q.trim()) {
      // Legacy format: "often / how / you / do / exercise / ?"
      tokens = raw.q
        .split('/')
        .map((part) => part.trim())
        .filter(Boolean);
    } else {
      tokens = [];
    }
    const altAnswers = Array.isArray(raw.altAnswers)
      ? raw.altAnswers.map((s) => String(s)).filter((s) => s.trim().length > 0)
      : [];
    return {
      ...base,
      tokens,
      a: String(raw.a || ''),
      altAnswers,
    };
  }

  if (type === 'fill') {
    const altAnswers = Array.isArray(raw.altAnswers)
      ? raw.altAnswers.map((s) => String(s)).filter((s) => s.trim().length > 0)
      : [];
    return {
      ...base,
      q: String(raw.q || ''),
      hint: typeof raw.hint === 'string' ? raw.hint : '',
      posHint:
        typeof raw.posHint === 'string' && raw.posHint.trim()
          ? raw.posHint.trim()
          : null,
      a: String(raw.a || ''),
      altAnswers,
    };
  }

  if (type === 'error') {
    const opts = Array.isArray(raw.opts) ? raw.opts.map((o) => String(o)) : [];
    const answerIndex = resolveAnswerIndex(raw.a);
    return {
      ...base,
      q: String(raw.q || ''),
      opts,
      a: LETTERS[answerIndex] || 'A',
      answerIndex,
      correction: typeof raw.correction === 'string' ? raw.correction : '',
      correctedSentence:
        typeof raw.correctedSentence === 'string' ? raw.correctedSentence : '',
    };
  }

  return { ...base, ...raw };
}

export function buildRelativeFileUrl(file, manifest) {
  // manifest topic.modes[mode].file is ALREADY "data/topics/<topic>/<mode>.json"
  const cleanFile = String(file || '').replace(/^\.?\//, '');
  const versionPart =
    manifest && (manifest.version || manifest.updatedAt)
      ? `${manifest.version || '2.0.0'}-${manifest.updatedAt || ''}`
      : '';
  return versionPart
    ? `./${cleanFile}?v=${encodeURIComponent(versionPart)}`
    : `./${cleanFile}`;
}

export function createDbLoader(fetchImpl) {
  const cache = new Map();

  function getFetch() {
    const fn = fetchImpl || (globalThis && globalThis.fetch);
    if (typeof fn !== 'function') {
      throw new Error('Trình duyệt hiện tại không hỗ trợ tải dữ liệu bài tập.');
    }
    return fn;
  }

  async function loadManifest() {
    const fn = getFetch();
    const res = await fn('./data/manifest.json', { cache: 'no-cache' });
    if (!res || !res.ok) {
      const status = res ? res.status : 'unknown';
      throw new Error(
        `Không thể tải dữ liệu bài tập (HTTP ${status}). Vui lòng mở ứng dụng qua đường dẫn trang web hoặc thử tải lại trang.`
      );
    }
    return res.json();
  }

  async function loadPools(manifest, topicIds, modeIds, onProgress = null, options = null) {
    if (!manifest || !Array.isArray(manifest.topics)) {
      throw new Error('Danh mục bài tập không hợp lệ.');
    }

    const topicMap = new Map(manifest.topics.map((t) => [t.id, t]));
    const uniqueTopics = [...new Set(topicIds || [])];
    const uniqueModes = [...new Set(modeIds || [])];
    const useExpandedBank = options?.useExpandedBank !== false;

    const targets = [];
    for (const topicId of uniqueTopics) {
      const topicMeta = topicMap.get(topicId);
      if (!topicMeta || !topicMeta.modes) continue;
      for (const mode of uniqueModes) {
        const modeMeta = topicMeta.modes[mode];
        if (!modeMeta || modeMeta.available === false || Number(modeMeta.count) <= 0 || !modeMeta.file) continue;
        if (!useExpandedBank) {
          const coreCount =
            typeof modeMeta.core?.count === 'number'
              ? modeMeta.core.count
              : (Number(modeMeta.sources?.curated) || 0) + (Number(modeMeta.sources?.manual) || 0);
          if (coreCount <= 0) continue;
        }
        targets.push({
          topicId,
          mode,
          key: `${topicId}:${mode}`,
          file: modeMeta.file,
        });
      }
    }

    const total = targets.length;
    let loaded = 0;
    const pools = {};
    const toFetch = [];

    for (const target of targets) {
      if (cache.has(target.key)) {
        pools[target.key] = [...cache.get(target.key)];
        loaded += 1;
        if (typeof onProgress === 'function') {
          onProgress({
            loaded,
            total,
            topicId: target.topicId,
            mode: target.mode,
            fromCache: true,
          });
        }
      } else {
        toFetch.push(target);
      }
    }

    if (toFetch.length > 0) {
      const fn = getFetch();
      await Promise.all(
        toFetch.map(async (target) => {
          const url = buildRelativeFileUrl(target.file, manifest);
          const res = await fn(url);
          if (!res || !res.ok) {
            const status = res ? res.status : 'unknown';
            throw new Error(
              `Không thể tải bộ câu hỏi (HTTP ${status}). Vui lòng kiểm tra kết nối và thử lại.`
            );
          }
          const payload = await res.json();
          const rawItems = Array.isArray(payload)
            ? payload
            : payload && Array.isArray(payload.items)
            ? payload.items
            : [];
          const normalized = rawItems.map((raw, idx) => {
            const item = normalizeItem(raw, target.topicId, target.mode);
            if (!raw.id) {
              item.id = `${target.topicId}_${target.mode}_${String(idx + 1).padStart(4, '0')}`;
            }
            return item;
          });
          cache.set(target.key, normalized);
          pools[target.key] = [...normalized];
          loaded += 1;
          if (typeof onProgress === 'function') {
            onProgress({
              loaded,
              total,
              topicId: target.topicId,
              mode: target.mode,
              fromCache: false,
            });
          }
        })
      );
    }

    return pools;
  }

  function clearCache() {
    cache.clear();
  }

  function getCachedKeys() {
    return [...cache.keys()];
  }

  return {
    loadManifest,
    loadPools,
    normalizeItem,
    clearCache,
    getCachedKeys,
  };
}

const defaultLoader = createDbLoader();

export const loadManifest = (...args) => defaultLoader.loadManifest(...args);
export const loadPools = (...args) => defaultLoader.loadPools(...args);
export const clearCache = (...args) => defaultLoader.clearCache(...args);

export default defaultLoader;
