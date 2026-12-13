/**
 * quiz-engine.js — Pure quiz selection, quota allocation, anti-collision, and display prep.
 * Pure ES module: safe to import in Node.js without a browser DOM.
 */

import { DEFAULT_SETTINGS } from './storage.js';
import { resolveAnswerIndex } from './db-loader.js';

export const MODE_ORDER = Object.freeze(['mc', 'order', 'fill', 'error']);
const LETTERS = ['A', 'B', 'C', 'D'];
const DIFFICULTY_RANK = Object.freeze({ easy: 0, medium: 1, hard: 2 });
const MODE_LABELS_VI = Object.freeze({
  mc: 'Trắc nghiệm',
  order: 'Sắp xếp câu',
  fill: 'Điền từ',
  error: 'Tìm lỗi sai',
});

export function shuffleArray(arr, rng = Math.random) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function isMiniDialogue(item) {
  if (!item || typeof item.q !== 'string') return false;
  return /^\s*A:\s+/m.test(item.q) && /\r?\n\s*B:\s+/m.test(item.q);
}

export function isCoreSource(source) {
  return source === 'curated' || source === 'manual';
}

export function computeModeQuotas(config = {}) {
  const rawModes = Array.isArray(config.enabledModes)
    ? config.enabledModes
    : [...DEFAULT_SETTINGS.enabledModes];
  const validSet = new Set(MODE_ORDER);
  const enabledModes = MODE_ORDER.filter(
    (m) => validSet.has(m) && rawModes.includes(m)
  );

  const quotas = {};
  if (enabledModes.length === 0) return quotas;

  const countMode = config.countMode || DEFAULT_SETTINGS.countMode;
  if (countMode === 'total') {
    const total = Math.max(
      0,
      Math.floor(
        Number(
          config.totalCount !== undefined
            ? config.totalCount
            : DEFAULT_SETTINGS.totalCount
        ) || 0
      )
    );
    const base = Math.floor(total / enabledModes.length);
    const rem = total % enabledModes.length;
    enabledModes.forEach((mode, idx) => {
      quotas[mode] = base + (idx < rem ? 1 : 0);
    });
    return quotas;
  }

  const perModeCounts = config.perModeCounts || DEFAULT_SETTINGS.perModeCounts;
  for (const mode of enabledModes) {
    const raw =
      perModeCounts && perModeCounts[mode] !== undefined
        ? perModeCounts[mode]
        : DEFAULT_SETTINGS.perModeCounts[mode] || 10;
    quotas[mode] = Math.max(0, Math.min(200, Math.floor(Number(raw) || 0)));
  }
  return quotas;
}

/**
 * Allocates `quota` slots across `topicIds` given per-topic availability and strategy.
 * Supports object form `{ topicIds, availableByTopic, quota, strategy, topicStats, rng }`.
 */
export function allocateTopicQuotas({
  topicIds = [],
  availableByTopic = {},
  quota = 0,
  strategy = 'balanced',
  topicStats = {},
  rng = Math.random,
} = {}) {
  const uniqueTopics = [...new Set(topicIds)];
  const result = {};
  const avail = {};
  let totalAvail = 0;

  for (const t of uniqueTopics) {
    result[t] = 0;
    const count = Math.max(0, Math.floor(Number(availableByTopic[t]) || 0));
    avail[t] = count;
    totalAvail += count;
  }

  let remaining = Math.min(Math.max(0, Math.floor(Number(quota) || 0)), totalAvail);
  if (remaining === 0 || uniqueTopics.length === 0) return result;

  if (strategy === 'random') {
    // Draw uniformly without replacement across pooled item counts
    const remAvail = { ...avail };
    let poolSize = totalAvail;
    while (remaining > 0 && poolSize > 0) {
      let ticket = Math.floor(rng() * poolSize);
      for (const t of uniqueTopics) {
        if (remAvail[t] <= 0) continue;
        if (ticket < remAvail[t]) {
          result[t] += 1;
          remAvail[t] -= 1;
          poolSize -= 1;
          remaining -= 1;
          break;
        }
        ticket -= remAvail[t];
      }
    }
    return result;
  }

  if (strategy === 'weak_first') {
    const weights = {};
    for (const t of uniqueTopics) {
      const st = topicStats && topicStats[t];
      if (st && Number(st.total) > 0) {
        const acc = Math.max(0, Math.min(1, Number(st.correct || 0) / Number(st.total)));
        weights[t] = Math.max(0.2, 1.15 - acc);
      } else {
        weights[t] = 0.7;
      }
    }

    while (remaining > 0) {
      const active = uniqueTopics.filter((t) => result[t] < avail[t]);
      if (active.length === 0) break;

      const weightSum = active.reduce((sum, t) => sum + weights[t], 0);
      let addedThisRound = 0;
      const remainders = [];

      for (const t of active) {
        const exact = (remaining * weights[t]) / weightSum;
        const cap = avail[t] - result[t];
        const floorAdd = Math.min(Math.floor(exact), cap);
        if (floorAdd > 0) {
          result[t] += floorAdd;
          addedThisRound += floorAdd;
        }
        remainders.push({
          topic: t,
          frac: exact - Math.floor(exact),
          weight: weights[t],
          tie: rng(),
        });
      }

      remaining -= addedThisRound;

      if (addedThisRound === 0 && remaining > 0) {
        remainders.sort((a, b) => {
          if (Math.abs(b.frac - a.frac) > 1e-9) return b.frac - a.frac;
          if (Math.abs(b.weight - a.weight) > 1e-9) return b.weight - a.weight;
          return b.tie - a.tie;
        });
        for (const r of remainders) {
          if (remaining <= 0) break;
          if (result[r.topic] < avail[r.topic]) {
            result[r.topic] += 1;
            remaining -= 1;
          }
        }
      }
    }
    return result;
  }

  // Default: 'balanced' — even floor + random remainder + deficit redistribution
  while (remaining > 0) {
    const active = uniqueTopics.filter((t) => result[t] < avail[t]);
    if (active.length === 0) break;

    const base = Math.floor(remaining / active.length);
    if (base >= 1) {
      for (const t of active) {
        const add = Math.min(base, avail[t] - result[t]);
        result[t] += add;
        remaining -= add;
      }
    } else {
      const shuffled = shuffleArray(active, rng);
      for (const t of shuffled) {
        if (remaining <= 0) break;
        if (result[t] < avail[t]) {
          result[t] += 1;
          remaining -= 1;
        }
      }
    }
  }

  return result;
}

function pickWithAntiCollision(candidates, count, usedPatterns, usedConcepts, rng) {
  if (count <= 0 || candidates.length === 0) return [];
  const shuffled = shuffleArray(candidates, rng);
  const picked = [];
  const pickedIds = new Set();

  const tryPick = (predicate) => {
    for (const item of shuffled) {
      if (picked.length >= count) break;
      if (pickedIds.has(item.id)) continue;
      if (!predicate(item)) continue;
      picked.push(item);
      pickedIds.add(item.id);
      if (item.patternId) usedPatterns.add(item.patternId);
      if (item.conceptId) usedConcepts.add(item.conceptId);
    }
  };

  // Tier 1: fresh concept AND fresh pattern
  tryPick(
    (item) =>
      (!item.patternId || !usedPatterns.has(item.patternId)) &&
      (!item.conceptId || !usedConcepts.has(item.conceptId))
  );
  // Tier 2: fresh concept even if pattern repeats (or vice versa)
  tryPick(
    (item) =>
      (!item.conceptId || !usedConcepts.has(item.conceptId)) ||
      (!item.patternId || !usedPatterns.has(item.patternId))
  );
  // Tier 3: fill remaining quota without shortfall
  tryPick(() => true);

  return picked;
}

function quickOrderKey(str) {
  return String(str || '')
    .replace(/[’‘ʼ`]/g, "'")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}'\- ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function capitalizeFirstMatchingToken(displayTokens, answerSentence) {
  if (!Array.isArray(displayTokens) || displayTokens.length === 0 || !answerSentence) {
    return displayTokens;
  }
  const match = String(answerSentence)
    .trim()
    .match(/^["“'‘(\[]*([^\s.,!?;:"”)\]]+)/);
  if (!match) return displayTokens;
  const targetLower = match[1].replace(/[’‘ʼ`]/g, "'").toLowerCase();

  const out = [...displayTokens];
  for (let i = 0; i < out.length; i += 1) {
    const tok = out[i];
    const tokCore = tok
      .replace(/^["“'‘(\[]+|[.,!?;:"”)\]]+$/g, '')
      .replace(/[’‘ʼ`]/g, "'")
      .toLowerCase();
    if (tokCore === targetLower) {
      if (/^[a-z]/.test(tok)) {
        out[i] = tok.charAt(0).toUpperCase() + tok.slice(1);
      }
      break; // Only capitalize a single matching chip!
    }
  }
  return out;
}

function prepareDisplayItem(item, cfg, rng) {
  if (item.type === 'mc') {
    const baseOpts = Array.isArray(item.opts) ? [...item.opts] : [];
    const baseHints =
      Array.isArray(item.optHints) && item.optHints.length === baseOpts.length
        ? [...item.optHints]
        : null;
    const baseCorrect = resolveAnswerIndex(
      typeof item.answerIndex === 'number' ? item.answerIndex : item.a
    );
    const indices = baseOpts.map((_, idx) => idx);
    const perm = cfg.shuffleOptions ? shuffleArray(indices, rng) : indices;
    const displayOpts = perm.map((i) => baseOpts[i]);
    const displayOptHints = baseHints ? perm.map((i) => baseHints[i]) : null;
    const correctIndex = perm.indexOf(baseCorrect);
    const safeCorrectIndex = correctIndex >= 0 ? correctIndex : 0;

    return {
      ...item,
      opts: baseOpts,
      optHints: baseHints,
      displayOpts,
      displayOptHints,
      correctIndex: safeCorrectIndex,
      correctLetter: LETTERS[safeCorrectIndex] || 'A',
    };
  }

  if (item.type === 'error') {
    // CRITICAL: NEVER shuffle opts for Error Identification — keeps [A:]..[D:] aligned left-to-right!
    const baseOpts = Array.isArray(item.opts) ? [...item.opts] : [];
    const correctIndex = resolveAnswerIndex(
      typeof item.answerIndex === 'number' ? item.answerIndex : item.a
    );
    return {
      ...item,
      opts: baseOpts,
      displayOpts: [...baseOpts],
      correctIndex,
      correctLetter: LETTERS[correctIndex] || 'A',
    };
  }

  if (item.type === 'order') {
    const baseTokens = Array.isArray(item.tokens) ? [...item.tokens] : [];
    const targetNorm = quickOrderKey(item.a);
    let shuffled = shuffleArray(baseTokens, rng);

    if (baseTokens.length > 1) {
      const hasDistinct = new Set(baseTokens.map((t) => quickOrderKey(t))).size > 1;
      if (hasDistinct) {
        for (let attempt = 0; attempt < 12; attempt += 1) {
          if (quickOrderKey(shuffled.join(' ')) !== targetNorm) break;
          shuffled = shuffleArray(baseTokens, rng);
        }
      }
    }

    const displayTokens = cfg.capitalizeOrderHint
      ? capitalizeFirstMatchingToken(shuffled, item.a)
      : shuffled;

    return {
      ...item,
      tokens: baseTokens,
      displayTokens,
      altAnswers: Array.isArray(item.altAnswers) ? [...item.altAnswers] : [],
    };
  }

  // 'fill' or fallback
  return {
    ...item,
    altAnswers: Array.isArray(item.altAnswers) ? [...item.altAnswers] : [],
  };
}

function stableSortByDifficulty(items) {
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const ra = DIFFICULTY_RANK[a.item.difficulty] ?? 1;
      const rb = DIFFICULTY_RANK[b.item.difficulty] ?? 1;
      if (ra !== rb) return ra - rb;
      return a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

export function buildQuiz({
  pools = {},
  config = {},
  progress = {},
  rng = Math.random,
} = {}) {
  const cfg = {
    ...DEFAULT_SETTINGS,
    ...config,
    perModeCounts: {
      ...DEFAULT_SETTINGS.perModeCounts,
      ...(config.perModeCounts || {}),
    },
  };

  // Supports UNLIMITED selected topics (1 -> all 14+)
  const selectedTopics = [...new Set(Array.isArray(cfg.selectedTopics) ? cfg.selectedTopics : [])];
  const modeQuotas = computeModeQuotas(cfg);
  const enabledModes = Object.keys(modeQuotas);
  const requestedTotal = Object.values(modeQuotas).reduce((s, n) => s + n, 0);

  const diffSet =
    Array.isArray(cfg.difficulties) && cfg.difficulties.length > 0
      ? new Set(cfg.difficulties)
      : new Set(['easy', 'medium', 'hard']);
  const contextSet =
    Array.isArray(cfg.selectedContexts) && cfg.selectedContexts.length > 0
      ? new Set(cfg.selectedContexts)
      : null;
  const dialogueFilter = cfg.dialogueFilter || 'all';
  const poolStrategy = cfg.poolStrategy || 'unseen_first';
  const topicDistribution = cfg.topicDistribution || 'balanced';
  const useExpandedBank = cfg.useExpandedBank !== false;

  const seenMap = (progress && progress.seen) || {};
  const wrongMap = (progress && progress.wrong) || {};
  const topicStats = (progress && progress.topicStats) || {};

  const warnings = [];
  const cycledSet = new Set();
  const usedPatterns = new Set();
  const usedConcepts = new Set();
  const byModePicked = {};

  if (selectedTopics.length === 0) {
    warnings.push('Vui lòng chọn ít nhất 1 chủ đề ngữ pháp.');
    return {
      items: [],
      warnings,
      cycledKeys: [],
      requestedTotal,
      actualTotal: 0,
      modeQuotas,
    };
  }

  if (enabledModes.length === 0) {
    warnings.push('Vui lòng chọn ít nhất 1 thể loại bài tập.');
    return {
      items: [],
      warnings,
      cycledKeys: [],
      requestedTotal: 0,
      actualTotal: 0,
      modeQuotas,
    };
  }

  for (const mode of enabledModes) {
    const quota = modeQuotas[mode] || 0;
    byModePicked[mode] = [];
    if (quota <= 0) continue;

    // Order & Error never contain A/B mini-dialogues
    if (dialogueFilter === 'dialogue' && (mode === 'order' || mode === 'error')) {
      warnings.push(
        `Dạng "${MODE_LABELS_VI[mode]}" không có câu hội thoại A/B (bộ lọc chỉ hội thoại trả về 0 câu cho dạng này).`
      );
      continue;
    }

    const topicBuckets = {};
    const availableByTopic = {};
    const unseenAvailByTopic = {};

    for (const topicId of selectedTopics) {
      const key = `${topicId}:${mode}`;
      const rawPool = Array.isArray(pools[key]) ? pools[key] : [];

      const filtered = rawPool.filter((item) => {
        if (!item) return false;
        if (!useExpandedBank && !isCoreSource(item.source)) return false;
        if (!diffSet.has(item.difficulty || 'medium')) return false;
        if (contextSet && !contextSet.has(item.context || 'daily_life')) return false;
        if (mode === 'mc' || mode === 'fill') {
          if (dialogueFilter === 'dialogue' && !isMiniDialogue(item)) return false;
          if (dialogueFilter === 'single' && isMiniDialogue(item)) return false;
        }
        return true;
      });

      if (poolStrategy === 'mistakes_only') {
        const mistakes = filtered.filter((item) => Boolean(wrongMap[item.id]));
        topicBuckets[topicId] = { key, all: mistakes, unseen: mistakes, seen: [] };
        availableByTopic[topicId] = mistakes.length;
        unseenAvailByTopic[topicId] = mistakes.length;
      } else if (poolStrategy === 'unseen_first') {
        const seenOrder = Array.isArray(seenMap[key]) ? seenMap[key] : [];
        const seenIndex = new Map();
        seenOrder.forEach((id, idx) => {
          if (!seenIndex.has(id)) seenIndex.set(id, idx);
        });

        const unseen = [];
        const seen = [];
        for (const item of filtered) {
          if (seenIndex.has(item.id)) {
            seen.push({ item, order: seenIndex.get(item.id) });
          } else {
            unseen.push(item);
          }
        }
        // Strictly oldest-seen first
        seen.sort((a, b) => a.order - b.order);
        const orderedSeen = seen.map((s) => s.item);

        topicBuckets[topicId] = {
          key,
          all: filtered,
          unseen,
          seen: orderedSeen,
        };
        availableByTopic[topicId] = filtered.length;
        unseenAvailByTopic[topicId] = unseen.length;
      } else {
        topicBuckets[topicId] = { key, all: filtered, unseen: filtered, seen: [] };
        availableByTopic[topicId] = filtered.length;
        unseenAvailByTopic[topicId] = filtered.length;
      }
    }

    const picked = [];

    if (poolStrategy === 'unseen_first' && topicDistribution === 'random') {
      // Strictly exhaust pooled unseen across topics first, then oldest-seen
      const allUnseen = [];
      for (const topicId of selectedTopics) {
        allUnseen.push(...topicBuckets[topicId].unseen);
      }
      const fromUnseen = pickWithAntiCollision(
        allUnseen,
        Math.min(quota, allUnseen.length),
        usedPatterns,
        usedConcepts,
        rng
      );
      picked.push(...fromUnseen);

      const needSeen = quota - picked.length;
      if (needSeen > 0) {
        // Gather seen tagged with their relative seen index & key
        const seenEntries = [];
        for (const topicId of selectedTopics) {
          const bucket = topicBuckets[topicId];
          bucket.seen.forEach((item, idx) => {
            seenEntries.push({ item, idx, key: bucket.key, tie: rng() });
          });
        }
        seenEntries.sort((a, b) => (a.idx !== b.idx ? a.idx - b.idx : a.tie - b.tie));
        for (const entry of seenEntries.slice(0, needSeen)) {
          picked.push(entry.item);
          cycledSet.add(entry.key);
          if (entry.item.patternId) usedPatterns.add(entry.item.patternId);
          if (entry.item.conceptId) usedConcepts.add(entry.item.conceptId);
        }
      }
    } else {
      const topicQuotas = allocateTopicQuotas({
        topicIds: selectedTopics,
        availableByTopic,
        quota,
        strategy: topicDistribution,
        topicStats,
        rng,
      });

      for (const topicId of selectedTopics) {
        const take = topicQuotas[topicId] || 0;
        if (take <= 0) continue;
        const bucket = topicBuckets[topicId];

        if (poolStrategy === 'unseen_first') {
          const fromUnseen = pickWithAntiCollision(
            bucket.unseen,
            Math.min(take, bucket.unseen.length),
            usedPatterns,
            usedConcepts,
            rng
          );
          picked.push(...fromUnseen);

          const spill = take - fromUnseen.length;
          if (spill > 0 && bucket.seen.length > 0) {
            const fromSeen = bucket.seen.slice(0, spill);
            for (const item of fromSeen) {
              picked.push(item);
              if (item.patternId) usedPatterns.add(item.patternId);
              if (item.conceptId) usedConcepts.add(item.conceptId);
            }
            cycledSet.add(bucket.key);
          }
        } else {
          const chosen = pickWithAntiCollision(
            bucket.all,
            take,
            usedPatterns,
            usedConcepts,
            rng
          );
          picked.push(...chosen);
        }
      }
    }

    if (picked.length < quota) {
      if (poolStrategy === 'mistakes_only') {
        warnings.push(
          `Dạng "${MODE_LABELS_VI[mode]}" chỉ có ${picked.length}/${quota} câu trong kho câu sai theo bộ lọc hiện tại.`
        );
      } else {
        warnings.push(
          `Dạng "${MODE_LABELS_VI[mode]}" chỉ có ${picked.length}/${quota} câu khả dụng theo bộ lọc hiện tại.`
        );
      }
    }

    const displayPicked = picked.map((item) => prepareDisplayItem(item, cfg, rng));
    byModePicked[mode] = cfg.sortByDifficulty
      ? stableSortByDifficulty(shuffleArray(displayPicked, rng))
      : shuffleArray(displayPicked, rng);
  }

  let finalItems = [];
  if (cfg.layoutMode === 'mixed') {
    const allItems = enabledModes.flatMap((m) => byModePicked[m] || []);
    const shuffled = shuffleArray(allItems, rng);
    finalItems = cfg.sortByDifficulty ? stableSortByDifficulty(shuffled) : shuffled;
  } else {
    // 'grouped' in canonical MODE_ORDER
    for (const m of MODE_ORDER) {
      if (byModePicked[m] && byModePicked[m].length > 0) {
        finalItems.push(...byModePicked[m]);
      }
    }
  }

  return {
    items: finalItems,
    warnings,
    cycledKeys: [...cycledSet],
    requestedTotal,
    actualTotal: finalItems.length,
    modeQuotas,
  };
}
