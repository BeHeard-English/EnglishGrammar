/**
 * manifest-builder.js — Pure JS manifest generator matching scripts/build_manifest.py 1:1.
 * No DOM dependency; safe to run in both browser and Node.js.
 */

const DIFFICULTY_ORDER = ['easy', 'medium', 'hard'];
const CORE_SOURCES = new Set(['curated', 'manual']);
const RE_DIALOGUE_A = /^\s*A:\s*\S/m;
const RE_DIALOGUE_B = /^\s*B:\s*\S/m;

export function isMiniDialogueText(q) {
  return (
    typeof q === 'string' &&
    q.includes('\n') &&
    RE_DIALOGUE_A.test(q) &&
    RE_DIALOGUE_B.test(q)
  );
}

function orderedCounts(counts, keys) {
  const out = {};
  for (const k of keys) {
    out[k] = Number(counts[k] || 0);
  }
  return out;
}

function orderedPositiveCounts(counts, keys) {
  const out = {};
  for (const k of keys) {
    const val = Number(counts[k] || 0);
    if (val > 0) out[k] = val;
  }
  return out;
}

function resolvePayload(payloadsByTopicMode, topicId, modeId) {
  if (!payloadsByTopicMode) return null;
  const key = `${topicId}:${modeId}`;
  if (payloadsByTopicMode instanceof Map) {
    return payloadsByTopicMode.get(key) ?? null;
  }
  if (Object.prototype.hasOwnProperty.call(payloadsByTopicMode, key)) {
    return payloadsByTopicMode[key];
  }
  if (
    payloadsByTopicMode[topicId] &&
    typeof payloadsByTopicMode[topicId] === 'object' &&
    Object.prototype.hasOwnProperty.call(payloadsByTopicMode[topicId], modeId)
  ) {
    return payloadsByTopicMode[topicId][modeId];
  }
  return null;
}

/**
 * Builds the full data/manifest.json object from a registry and topic/mode payloads.
 * @param {object} registry - Parsed scripts/topics_registry.json
 * @param {Map|object} payloadsByTopicMode - Keyed by `${topicId}:${modeId}`
 * @param {{ updatedAt?: string }} [options]
 */
export function buildManifestFromData(registry, payloadsByTopicMode, options = {}) {
  const schemaVersion = Number(registry?.schemaVersion ?? 2);
  const version = String(registry?.manifestVersion ?? '3.4.0');
  const modesMeta = Array.isArray(registry?.modes) ? registry.modes : [];
  const categoriesMeta = Array.isArray(registry?.categories) ? registry.categories : [];
  const contextsMeta = Array.isArray(registry?.contexts) ? registry.contexts : [];
  const topicsMeta = Array.isArray(registry?.topics) ? registry.topics : [];

  const modeIds = modesMeta.map((m) => m.id);
  const contextIds = contextsMeta.map((c) => c.id);
  const updatedAt = options.updatedAt || new Date().toISOString().slice(0, 10);

  let totalQuestions = 0;
  let totalCoreQuestions = 0;
  const topicEntries = [];

  for (const tmeta of topicsMeta) {
    const tid = tmeta.id;
    const topicDiff = {};
    const topicCtx = {};
    const topicSrc = {};
    const topicSubskills = new Set();
    let topicTotal = 0;
    let topicCoreTotal = 0;
    let topicDialogues = 0;
    let topicTips = 0;
    const modesOut = {};

    for (const mid of modeIds) {
      const relPath = `data/topics/${tid}/${mid}.json`;
      const payload = resolvePayload(payloadsByTopicMode, tid, mid);

      if (!payload || !Array.isArray(payload.items)) {
        modesOut[mid] = {
          file: relPath,
          available: false,
          count: 0,
          difficulties: orderedCounts({}, DIFFICULTY_ORDER),
          contexts: {},
          subskills: [],
          sources: { curated: 0, authored: 0, manual: 0 },
          miniDialogues: 0,
          tips: 0,
          core: {
            count: 0,
            difficulties: orderedCounts({}, DIFFICULTY_ORDER),
            contexts: {},
            miniDialogues: 0,
          },
        };
        continue;
      }

      const items = payload.items;
      const mdiff = {};
      const mctx = {};
      const msrc = {};
      const msub = new Set();
      let mdlg = 0;
      let mtip = 0;
      let mcoreCnt = 0;
      const mcoreDiff = {};
      const mcoreCtx = {};
      let mcoreDlg = 0;

      for (const it of items) {
        if (!it || typeof it !== 'object') continue;
        const d = it.difficulty;
        const c = it.context;
        const s = it.source;
        const isCore = typeof s === 'string' && CORE_SOURCES.has(s);
        const isDlg = isMiniDialogueText(it.q);

        if (typeof d === 'string' && DIFFICULTY_ORDER.includes(d)) {
          mdiff[d] = (mdiff[d] || 0) + 1;
          topicDiff[d] = (topicDiff[d] || 0) + 1;
          if (isCore) mcoreDiff[d] = (mcoreDiff[d] || 0) + 1;
        }
        if (typeof c === 'string' && c) {
          mctx[c] = (mctx[c] || 0) + 1;
          topicCtx[c] = (topicCtx[c] || 0) + 1;
          if (isCore) mcoreCtx[c] = (mcoreCtx[c] || 0) + 1;
        }
        if (s === 'generated') {
          throw new Error(`Forbidden source='generated' found in ${relPath} (id=${it.id})`);
        }
        if (typeof s === 'string' && s) {
          msrc[s] = (msrc[s] || 0) + 1;
          topicSrc[s] = (topicSrc[s] || 0) + 1;
        }
        if (isCore) mcoreCnt += 1;
        if (typeof it.subskill === 'string' && it.subskill) {
          msub.add(it.subskill);
          topicSubskills.add(it.subskill);
        }
        if (isDlg) {
          mdlg += 1;
          topicDialogues += 1;
          if (isCore) mcoreDlg += 1;
        }
        if (typeof it.tip === 'string' && it.tip.trim()) {
          mtip += 1;
          topicTips += 1;
        }
      }

      const cnt = items.length;
      topicTotal += cnt;
      totalQuestions += cnt;
      topicCoreTotal += mcoreCnt;
      totalCoreQuestions += mcoreCnt;

      modesOut[mid] = {
        file: relPath,
        available: cnt > 0,
        count: cnt,
        difficulties: orderedCounts(mdiff, DIFFICULTY_ORDER),
        contexts: orderedPositiveCounts(mctx, contextIds),
        subskills: Array.from(msub).sort(),
        sources: {
          curated: Number(msrc.curated || 0),
          authored: Number(msrc.authored || 0),
          manual: Number(msrc.manual || 0),
        },
        miniDialogues: mdlg,
        tips: mtip,
        core: {
          count: mcoreCnt,
          difficulties: orderedCounts(mcoreDiff, DIFFICULTY_ORDER),
          contexts: orderedPositiveCounts(mcoreCtx, contextIds),
          miniDialogues: mcoreDlg,
        },
      };
    }

    topicEntries.push({
      id: tid,
      name: tmeta.name,
      nameVi: tmeta.nameVi,
      category: tmeta.category,
      level: tmeta.level,
      prefix: tmeta.prefix,
      icon: tmeta.icon || 'book-open',
      status: tmeta.status || 'published',
      count: topicTotal,
      coreCount: topicCoreTotal,
      difficulties: orderedCounts(topicDiff, DIFFICULTY_ORDER),
      contexts: orderedPositiveCounts(topicCtx, contextIds),
      subskills: Array.from(topicSubskills).sort(),
      sources: {
        curated: Number(topicSrc.curated || 0),
        authored: Number(topicSrc.authored || 0),
        manual: Number(topicSrc.manual || 0),
      },
      miniDialogues: topicDialogues,
      tips: topicTips,
      modes: modesOut,
    });
  }

  return {
    schemaVersion,
    version,
    updatedAt,
    totalQuestions,
    coreQuestions: totalCoreQuestions,
    modes: modesMeta,
    categories: categoriesMeta,
    contexts: contextsMeta,
    topics: topicEntries,
  };
}

export function serializeJson(obj) {
  return `${JSON.stringify(obj, null, 2)}\n`;
}
