#!/usr/bin/env node
/**
 * test_engine.mjs — Automated Node.js unit & full-bank integrity test suite
 * for Be Heard | Grammar Master (storage, db-loader, quiz-engine, grader).
 *
 * Run:
 *   node scripts/test_engine.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  STORAGE_KEYS,
  BACKUP_VERSION,
  MAX_HISTORY,
  DEFAULT_SETTINGS,
  cloneDefaultSettings,
  createMemoryAdapter,
  createStorage,
} from '../js/storage.js';
import {
  createDbLoader,
  normalizeItem,
  buildRelativeFileUrl,
  resolveAnswerIndex,
} from '../js/db-loader.js';
import {
  MODE_ORDER,
  isMiniDialogue,
  computeModeQuotas,
  allocateTopicQuotas,
  buildQuiz,
} from '../js/quiz-engine.js';
import {
  normalizeText,
  expandContractions,
  normalizeUkUs,
  formatOrderTokens,
  gradeItem,
  gradeQuiz,
} from '../js/grader.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '..');

/* ---------- Deterministic Seeded PRNG ---------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- Mock fetch backed by real local files ---------- */
function createFsFetch(baseDir, log = []) {
  return async function fsFetch(url, options = {}) {
    log.push({ url: String(url), options });
    const rawUrl = String(url);
    assert.ok(
      rawUrl.startsWith('./'),
      `Expected strictly relative URL starting with "./", got: ${rawUrl}`
    );
    assert.ok(
      !rawUrl.startsWith('./data/data/'),
      `Detected double-prefixed "./data/data/" URL: ${rawUrl}`
    );
    const cleanPath = rawUrl.split('?')[0].replace(/^\.\//, '');
    const fullPath = path.resolve(baseDir, cleanPath);
    if (!fullPath.startsWith(baseDir + path.sep)) {
      return { ok: false, status: 403, json: async () => ({}) };
    }
    try {
      const text = await fs.readFile(fullPath, 'utf8');
      return {
        ok: true,
        status: 200,
        json: async () => JSON.parse(text),
      };
    } catch {
      return { ok: false, status: 404, json: async () => ({}) };
    }
  };
}

/* ---------- Lightweight Test Runner ---------- */
const results = [];
let currentSuite = '';

async function suite(name, fn) {
  currentSuite = name;
  console.log(`\n=== ${name} ===`);
  await fn();
}

async function test(name, fn) {
  const start = performance.now();
  try {
    await fn();
    const ms = (performance.now() - start).toFixed(1);
    results.push({ suite: currentSuite, name, ok: true });
    console.log(`  [PASS] ${name} (${ms}ms)`);
  } catch (err) {
    const ms = (performance.now() - start).toFixed(1);
    results.push({ suite: currentSuite, name, ok: false, err });
    console.error(`  [FAIL] ${name} (${ms}ms)`);
    console.error(`         ${err.message}`);
  }
}

/* ---------- Preload real bank via createDbLoader ---------- */
const fetchLog = [];
const loader = createDbLoader(createFsFetch(APP_ROOT, fetchLog));
const manifest = await loader.loadManifest();
const ALL_TOPIC_IDS = manifest.topics.map((t) => t.id);
const ALL_CONTEXT_IDS = manifest.contexts.map((c) => c.id);
const getManifestModeCount = (topicId, modeId) => {
  const topic = manifest.topics.find((t) => t.id === topicId);
  assert.ok(topic, `Topic ${topicId} missing from manifest`);
  const mode = topic.modes?.[modeId];
  assert.ok(mode, `Mode ${topicId}:${modeId} missing from manifest`);
  assert.equal(Boolean(mode.available), mode.count > 0, `${topicId}:${modeId} available flag mismatch`);
  return mode.count || 0;
};

/* ==================== 1. DB-LOADER ==================== */
await suite('1. db-loader (real manifest + lazy loading + caching + legacy)', async () => {
  await test('loadManifest fetches ./data/manifest.json with cache: no-cache', () => {
    assert.equal(fetchLog.length, 1);
    assert.equal(fetchLog[0].url, './data/manifest.json');
    assert.equal(fetchLog[0].options?.cache, 'no-cache');
    assert.ok(
      manifest.topics.length >= 14,
      `Expected at least 14 topics in manifest, got ${manifest.topics.length}`
    );
    assert.equal(
      new Set(ALL_TOPIC_IDS).size,
      manifest.topics.length,
      'Expected unique topic IDs in manifest'
    );
    assert.equal(manifest.contexts.length, 10, 'Expected 10 contexts in manifest');
    const summedQuestions = manifest.topics.reduce((sum, t) => {
      const modeSum = MODE_ORDER.reduce((ms, m) => {
        const modeMeta = t.modes[m];
        assert.ok(modeMeta, `${t.id}:${m} mode entry must exist`);
        assert.ok(modeMeta.count >= 0, `${t.id}:${m} count must be >= 0`);
        assert.equal(
          Boolean(modeMeta.available),
          modeMeta.count > 0,
          `${t.id}:${m} available must match count > 0`
        );
        return ms + modeMeta.count;
      }, 0);
      if (t.status !== 'draft') {
        assert.ok(modeSum > 0, `Published topic ${t.id} must have > 0 total items across 4 modes`);
      }
      assert.equal(t.count, modeSum, `Topic ${t.id} count must equal sum of mode counts`);
      return sum + modeSum;
    }, 0);
    assert.ok(summedQuestions > 0, 'Expected non-empty question bank');
    assert.equal(
      manifest.totalQuestions,
      summedQuestions,
      `Expected manifest.totalQuestions (${manifest.totalQuestions}) to equal summed mode counts (${summedQuestions})`
    );
    const summedCore = manifest.topics.reduce((sum, t) => {
      const modeCoreSum = MODE_ORDER.reduce((ms, m) => {
        const meta = t.modes[m];
        const expectedModeCore = (meta.sources?.curated || 0) + (meta.sources?.manual || 0);
        assert.equal(
          meta.core.count,
          expectedModeCore,
          `${t.id}:${m} core.count must equal curated + manual`
        );
        return ms + meta.core.count;
      }, 0);
      assert.equal(t.coreCount, modeCoreSum, `${t.id}.coreCount must equal sum of mode core.count`);
      return sum + modeCoreSum;
    }, 0);
    assert.equal(
      manifest.coreQuestions,
      summedCore,
      `Expected manifest.coreQuestions (${manifest.coreQuestions}) to equal summed core counts (${summedCore})`
    );
    const pacManifest = manifest.topics.find((t) => t.id === 'past_cont');
    assert.equal(pacManifest.coreCount, 0, 'Added tenses should have 0 core items');
  });

  await test('buildRelativeFileUrl avoids double data/ prefix and leading slash', () => {
    const url = buildRelativeFileUrl('data/topics/present_simple/mc.json', manifest);
    assert.match(url, /^\.\/data\/topics\/present_simple\/mc\.json\?v=/);
    assert.ok(!url.includes('/data/data/'));
    assert.ok(!url.startsWith('/'));

    const urlSlash = buildRelativeFileUrl('/data/topics/passive/fill.json', null);
    assert.equal(urlSlash, './data/topics/passive/fill.json');
  });

  await test('loadPools fetches strictly requested ./data/topics/... and caches repeats', async () => {
    const localLog = [];
    const localLoader = createDbLoader(createFsFetch(APP_ROOT, localLog));
    const progressEvents = [];

    const psMcCount = getManifestModeCount('present_simple', 'mc');
    const psErrCount = getManifestModeCount('present_simple', 'error');
    const first = await localLoader.loadPools(
      manifest,
      ['present_simple'],
      ['mc'],
      (ev) => progressEvents.push(ev)
    );
    assert.equal(localLog.length, 1, 'Only 1 JSON file should be fetched');
    assert.match(localLog[0].url, /^\.\/data\/topics\/present_simple\/mc\.json(\?|$)/);
    assert.ok(!localLog[0].url.includes('data/data/'));
    assert.equal(first['present_simple:mc'].length, psMcCount);
    assert.equal(progressEvents.length, 1);
    assert.equal(progressEvents[0].fromCache, false);

    // Repeat call should hit cache (0 new fetches)
    const cachedEvents = [];
    const second = await localLoader.loadPools(
      manifest,
      ['present_simple'],
      ['mc'],
      (ev) => cachedEvents.push(ev)
    );
    assert.equal(localLog.length, 1, 'Repeat call must NOT re-fetch');
    assert.equal(second['present_simple:mc'].length, psMcCount);
    assert.equal(cachedEvents[0].fromCache, true);
    assert.deepEqual(localLoader.getCachedKeys(), ['present_simple:mc']);

    // Partial cache hit: add 1 more mode -> only 1 additional fetch
    const third = await localLoader.loadPools(
      manifest,
      ['present_simple'],
      ['mc', 'error']
    );
    assert.equal(localLog.length, 2, 'Should fetch only uncached present_simple:error');
    assert.match(localLog[1].url, /^\.\/data\/topics\/present_simple\/error\.json(\?|$)/);
    assert.equal(third['present_simple:error'].length, psErrCount);

    // clearCache forces fresh fetch
    localLoader.clearCache();
    assert.equal(localLoader.getCachedKeys().length, 0);
    await localLoader.loadPools(manifest, ['present_simple'], ['mc']);
    assert.equal(localLog.length, 3, 'After clearCache, loadPools must re-fetch');
  });

  await test('loadPools returns shallow copy so caller mutation does not corrupt cache', async () => {
    const localLoader = createDbLoader(createFsFetch(APP_ROOT, []));
    const passiveMcCount = getManifestModeCount('passive', 'mc');
    const p1 = await localLoader.loadPools(manifest, ['passive'], ['mc']);
    p1['passive:mc'].pop();
    const p2 = await localLoader.loadPools(manifest, ['passive'], ['mc']);
    assert.equal(p2['passive:mc'].length, passiveMcCount);
  });

  await test('loadPools throws clean error on HTTP 404', async () => {
    const badLoader = createDbLoader(async () => ({ ok: false, status: 404 }));
    await assert.rejects(() => badLoader.loadManifest(), /HTTP 404/);
    await assert.rejects(
      () => badLoader.loadPools(manifest, ['present_simple'], ['mc']),
      /HTTP 404/
    );
  });

  await test('loadPools skips empty 0-core modes and topics when options.useExpandedBank is false', async () => {
    const coreLog = [];
    const coreLoader = createDbLoader(createFsFetch(APP_ROOT, coreLog));
    const pools = await coreLoader.loadPools(
      manifest,
      ['present_simple', 'past_cont'],
      ['mc', 'fill'],
      null,
      { useExpandedBank: false }
    );
    assert.equal(coreLog.length, 1, 'Should only fetch present_simple:mc (skip fill and past_cont)');
    assert.match(coreLog[0].url, /^\.\/data\/topics\/present_simple\/mc\.json(\?|$)/);
    assert.ok(Array.isArray(pools['present_simple:mc']));
    assert.equal(pools['present_simple:fill'], undefined);
    assert.equal(pools['past_cont:mc'], undefined);
  });

  await test('loadPools skips empty 0-item modes (available: false / count: 0) and buildQuiz works on partial-mode topics', async () => {
    const partialManifest = {
      version: '3.6.1',
      topics: [
        {
          id: 'partial_topic',
          name: 'Partial Topic',
          nameVi: 'Chủ đề 2 dạng bài',
          status: 'published',
          modes: {
            mc: { file: 'data/topics/present_simple/mc.json', available: true, count: 10 },
            order: { file: 'data/topics/present_simple/order.json', available: true, count: 10 },
            fill: { file: 'data/topics/present_simple/fill.json', available: false, count: 0 },
            error: { file: 'data/topics/present_simple/error.json', available: false, count: 0 },
          },
        },
        {
          id: 'full_topic',
          name: 'Full Topic',
          nameVi: 'Chủ đề đủ 4 dạng',
          status: 'published',
          modes: {
            mc: { file: 'data/topics/past_simple/mc.json', available: true, count: 10 },
            order: { file: 'data/topics/past_simple/order.json', available: true, count: 10 },
            fill: { file: 'data/topics/past_simple/fill.json', available: true, count: 10 },
            error: { file: 'data/topics/past_simple/error.json', available: true, count: 10 },
          },
        },
      ],
    };
    const partialLog = [];
    const partialLoader = createDbLoader(createFsFetch(APP_ROOT, partialLog));
    const pools = await partialLoader.loadPools(
      partialManifest,
      ['partial_topic', 'full_topic'],
      ['mc', 'order', 'fill', 'error']
    );
    assert.equal(partialLog.length, 6, 'Should only fetch 2 modes for partial_topic + 4 modes for full_topic');
    assert.equal(pools['partial_topic:fill'], undefined);
    assert.equal(pools['partial_topic:error'], undefined);
    assert.ok(Array.isArray(pools['partial_topic:mc']));
    assert.ok(Array.isArray(pools['partial_topic:order']));

    // Partial-only quiz with mc + order
    const quizPartialOnly = buildQuiz({
      pools,
      config: {
        selectedTopics: ['partial_topic'],
        enabledModes: ['mc', 'order'],
        countMode: 'per_mode',
        perModeCounts: { mc: 5, order: 5 },
        poolStrategy: 'all',
      },
      rng: mulberry32(101),
    });
    assert.equal(quizPartialOnly.actualTotal, 10);
    assert.equal(quizPartialOnly.warnings.length, 0);

    // Mixed quiz: partial + full across all 4 modes
    const quizMixed = buildQuiz({
      pools,
      config: {
        selectedTopics: ['partial_topic', 'full_topic'],
        enabledModes: ['mc', 'order', 'fill', 'error'],
        countMode: 'per_mode',
        perModeCounts: { mc: 4, order: 4, fill: 4, error: 4 },
        poolStrategy: 'all',
      },
      rng: mulberry32(102),
    });
    assert.equal(quizMixed.actualTotal, 16);
    assert.equal(quizMixed.warnings.length, 0);
  });

  await test('normalizeItem supports legacy order q: "a / b / c" and numeric mc.a', () => {
    const legacyOrder = normalizeItem(
      {
        id: 'legacy_ord_1',
        q: 'often / how / you / do / exercise / ?',
        a: 'How often do you exercise?',
        exp: 'Test',
        trans: 'Test',
      },
      'present_simple',
      'order'
    );
    assert.deepEqual(legacyOrder.tokens, ['often', 'how', 'you', 'do', 'exercise', '?']);
    assert.equal(legacyOrder.type, 'order');
    assert.equal(legacyOrder.tag, 'present_simple');
    assert.equal(legacyOrder.difficulty, 'medium');

    const numericMc0 = normalizeItem(
      { q: 'She ____ here.', opts: ['lives', 'live', 'living', 'lived'], a: 0 },
      'present_simple',
      'mc'
    );
    assert.equal(numericMc0.a, 'A');
    assert.equal(numericMc0.answerIndex, 0);

    const numericMc3 = normalizeItem(
      { q: 'She ____ here.', opts: ['a', 'b', 'c', 'd'], a: 3 },
      'present_simple',
      'mc'
    );
    assert.equal(numericMc3.a, 'D');
    assert.equal(numericMc3.answerIndex, 3);

    const strNumericMc = normalizeItem(
      { q: 'She ____ here.', opts: ['a', 'b', 'c', 'd'], a: '2' },
      'present_simple',
      'mc'
    );
    assert.equal(strNumericMc.a, 'C');
    assert.equal(strNumericMc.answerIndex, 2);

    assert.equal(resolveAnswerIndex('b'), 1);
    assert.equal(resolveAnswerIndex('D'), 3);
    assert.equal(resolveAnswerIndex(1), 1);
    assert.equal(resolveAnswerIndex('invalid'), 0);
  });
});

// Load all pools (topics x modes) once for all remaining tests
const allPools = await loader.loadPools(manifest, ALL_TOPIC_IDS, [...MODE_ORDER]);
const allPoolKeys = Object.keys(allPools);
const expectedPoolCount = manifest.topics.reduce(
  (sum, t) => sum + MODE_ORDER.filter((m) => t.modes[m]?.available && t.modes[m].count > 0).length,
  0
);
assert.equal(allPoolKeys.length, expectedPoolCount, `Expected ${expectedPoolCount} available topic:mode pools`);
const totalLoadedItems = Object.values(allPools).reduce((s, arr) => s + arr.length, 0);
assert.equal(
  totalLoadedItems,
  manifest.totalQuestions,
  `Expected ${manifest.totalQuestions} total loaded items`
);

/* ==================== 2. QUIZ-ENGINE ==================== */
await suite('2. quiz-engine (unlimited topics, quotas, filters, distributions, unseen-first)', async () => {
  await test(`Unlimited topic selection: 1, 5, and all ${ALL_TOPIC_IDS.length} topics x 1, 2, 3, and 4 modes`, () => {
    const allCount = ALL_TOPIC_IDS.length;
    const topicSets = [
      ALL_TOPIC_IDS.slice(0, 1),
      ALL_TOPIC_IDS.slice(0, 5),
      [...ALL_TOPIC_IDS],
    ];
    const modeSets = [
      ['mc'],
      ['mc', 'order'],
      ['mc', 'order', 'fill'],
      ['mc', 'order', 'fill', 'error'],
    ];

    for (const topics of topicSets) {
      for (const modes of modeSets) {
        const res = buildQuiz({
          pools: allPools,
          config: {
            selectedTopics: topics,
            enabledModes: modes,
            countMode: 'per_mode',
            perModeCounts: { mc: allCount, order: allCount, fill: allCount, error: allCount },
            topicDistribution: 'balanced',
            poolStrategy: 'all',
          },
          rng: mulberry32(42 + topics.length * 10 + modes.length),
        });

        assert.equal(res.actualTotal, modes.length * allCount);
        assert.equal(res.warnings.length, 0);

        const uniqueIds = new Set(res.items.map((it) => it.id));
        assert.equal(uniqueIds.size, res.actualTotal, 'No duplicate IDs inside a quiz');

        const seenTopics = new Set(res.items.map((it) => it.tag));
        for (const t of topics) {
          const hasItems = modes.some((m) => (allPools[`${t}:${m}`]?.length || 0) > 0);
          if (hasItems) {
            assert.ok(
              seenTopics.has(t),
              `Topic ${t} missing when quota=${allCount} and ${topics.length} topics selected`
            );
          } else {
            assert.equal(
              seenTopics.has(t),
              false,
              `Empty topic ${t} should not appear when its selected modes have 0 items`
            );
          }
        }

        const seenModes = new Set(res.items.map((it) => it.type));
        assert.deepEqual([...seenModes].sort(), [...modes].sort());
      }
    }
  });

  await test(`All ${ALL_TOPIC_IDS.length} topics x 4 modes huge per_mode quota (200/mode -> 800 total items)`, () => {
    const res = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: ALL_TOPIC_IDS,
        enabledModes: [...MODE_ORDER],
        countMode: 'per_mode',
        perModeCounts: { mc: 200, order: 200, fill: 200, error: 200 },
        poolStrategy: 'all',
      },
      rng: mulberry32(99),
    });
    assert.equal(res.actualTotal, 800);
    assert.equal(new Set(res.items.map((i) => i.id)).size, 800);
  });

  await test('countMode: per_mode & total quota split + auto-clamping when requested > available', () => {
    const split10 = computeModeQuotas({
      enabledModes: ['mc', 'order', 'fill'],
      countMode: 'total',
      totalCount: 10,
    });
    assert.deepEqual(split10, { mc: 4, order: 3, fill: 3 });

    const split21 = computeModeQuotas({
      enabledModes: ['mc', 'order', 'fill', 'error'],
      countMode: 'total',
      totalCount: 21,
    });
    assert.deepEqual(split21, { mc: 6, order: 5, fill: 5, error: 5 });

    // 1 topic x 1 mode -> request above pool size auto-clamps to pool length + 1 warning
    // (computeModeQuotas caps per_mode at 200, so slice to 150 if bank grows >= 200/mode)
    const psMcFull = allPools['present_simple:mc'];
    const psFillLen = allPools['present_simple:fill'].length;
    const perModePool = psMcFull.length < 200 ? psMcFull : psMcFull.slice(0, 150);
    const reqPerMode = Math.min(200, perModePool.length + 50);
    const clampedPerMode = buildQuiz({
      pools: { 'present_simple:mc': perModePool },
      config: {
        selectedTopics: ['present_simple'],
        enabledModes: ['mc'],
        countMode: 'per_mode',
        perModeCounts: { mc: reqPerMode },
        poolStrategy: 'all',
      },
      rng: mulberry32(7),
    });
    assert.equal(clampedPerMode.requestedTotal, reqPerMode);
    assert.equal(clampedPerMode.actualTotal, perModePool.length);
    assert.equal(clampedPerMode.warnings.length, 1);

    // Requests above the 200/mode engine cap are clamped to 200
    assert.deepEqual(
      computeModeQuotas({ enabledModes: ['mc'], countMode: 'per_mode', perModeCounts: { mc: 250 } }),
      { mc: 200 }
    );

    // 1 topic x 2 modes -> request above both pools auto-clamps to sum + 2 warnings
    const reqTotal = Math.max(psMcFull.length, psFillLen) * 2 + 50;
    const clampedTotal = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: ['present_simple'],
        enabledModes: ['mc', 'fill'],
        countMode: 'total',
        totalCount: reqTotal,
        poolStrategy: 'all',
      },
      rng: mulberry32(8),
    });
    assert.equal(clampedTotal.requestedTotal, reqTotal);
    assert.equal(clampedTotal.actualTotal, psMcFull.length + psFillLen);
    assert.equal(clampedTotal.warnings.length, 2);
  });

  await test('Filtering by difficulties (easy / medium / hard / pairs)', () => {
    for (const diff of ['easy', 'medium', 'hard']) {
      const res = buildQuiz({
        pools: allPools,
        config: {
          selectedTopics: ALL_TOPIC_IDS,
          enabledModes: [...MODE_ORDER],
          countMode: 'per_mode',
          perModeCounts: { mc: 20, order: 20, fill: 20, error: 20 },
          difficulties: [diff],
          poolStrategy: 'all',
        },
        rng: mulberry32(101),
      });
      assert.equal(res.actualTotal, 80);
      assert.ok(res.items.every((it) => it.difficulty === diff));
    }

    const pairRes = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: ALL_TOPIC_IDS,
        enabledModes: ['mc', 'fill'],
        countMode: 'per_mode',
        perModeCounts: { mc: 30, fill: 30 },
        difficulties: ['easy', 'hard'],
        poolStrategy: 'all',
      },
      rng: mulberry32(102),
    });
    assert.equal(pairRes.actualTotal, 60);
    assert.ok(pairRes.items.every((it) => it.difficulty === 'easy' || it.difficulty === 'hard'));
  });

  await test('Filtering by all 10 selectedContexts individually and in subset', () => {
    assert.equal(ALL_CONTEXT_IDS.length, 10);
    for (const ctx of ALL_CONTEXT_IDS) {
      const res = buildQuiz({
        pools: allPools,
        config: {
          selectedTopics: ALL_TOPIC_IDS,
          enabledModes: [...MODE_ORDER],
          countMode: 'per_mode',
          perModeCounts: { mc: 10, order: 10, fill: 10, error: 10 },
          selectedContexts: [ctx],
          poolStrategy: 'all',
        },
        rng: mulberry32(200),
      });
      assert.ok(res.actualTotal > 0, `Context ${ctx} returned 0 items across all topics`);
      assert.ok(
        res.items.every((it) => it.context === ctx),
        `Context filter leaked non-${ctx} item`
      );
    }

    const subset = ['food_cafe', 'travel_airport'];
    const subRes = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: ALL_TOPIC_IDS,
        enabledModes: ['mc', 'order'],
        countMode: 'per_mode',
        perModeCounts: { mc: 25, order: 25 },
        selectedContexts: subset,
        poolStrategy: 'all',
      },
      rng: mulberry32(201),
    });
    assert.equal(subRes.actualTotal, 50);
    assert.ok(subRes.items.every((it) => subset.includes(it.context)));
  });

  await test('Filtering by dialogueFilter: all, single, dialogue (and order/error 0 + warning)', () => {
    const dlgAll = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: ALL_TOPIC_IDS,
        enabledModes: [...MODE_ORDER],
        countMode: 'per_mode',
        perModeCounts: { mc: 30, order: 10, fill: 30, error: 10 },
        dialogueFilter: 'dialogue',
        poolStrategy: 'all',
      },
      rng: mulberry32(301),
    });
    const mcItems = dlgAll.items.filter((i) => i.type === 'mc');
    const fillItems = dlgAll.items.filter((i) => i.type === 'fill');
    const orderItems = dlgAll.items.filter((i) => i.type === 'order');
    const errorItems = dlgAll.items.filter((i) => i.type === 'error');
    assert.equal(mcItems.length, 30);
    assert.equal(fillItems.length, 30);
    assert.equal(orderItems.length, 0, 'order must return 0 on dialogue filter');
    assert.equal(errorItems.length, 0, 'error must return 0 on dialogue filter');
    assert.ok(mcItems.every((i) => isMiniDialogue(i)), 'All mc items must be mini-dialogues');
    assert.ok(fillItems.every((i) => isMiniDialogue(i)), 'All fill items must be mini-dialogues');
    assert.ok(
      dlgAll.warnings.length >= 2,
      `Expected warnings for order & error on dialogue filter, got: ${JSON.stringify(dlgAll.warnings)}`
    );

    const singleRes = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: ALL_TOPIC_IDS,
        enabledModes: [...MODE_ORDER],
        countMode: 'per_mode',
        perModeCounts: { mc: 30, order: 10, fill: 30, error: 10 },
        dialogueFilter: 'single',
        poolStrategy: 'all',
      },
      rng: mulberry32(302),
    });
    assert.equal(singleRes.actualTotal, 80);
    assert.ok(singleRes.items.every((i) => !isMiniDialogue(i)), 'No mini-dialogues in single mode');

    const allRes = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: ALL_TOPIC_IDS,
        enabledModes: ['mc'],
        countMode: 'per_mode',
        perModeCounts: { mc: 200 },
        dialogueFilter: 'all',
        poolStrategy: 'all',
      },
      rng: mulberry32(303),
    });
    assert.ok(allRes.items.some((i) => isMiniDialogue(i)), 'all filter should include dialogues');
    assert.ok(allRes.items.some((i) => !isMiniDialogue(i)), 'all filter should include singles');
  });

  await test('topicDistribution: balanced, weak_first (weak gets higher quota), random', () => {
    const topics = ['present_simple', 'past_simple', 'passive'];
    const avail = { present_simple: 50, past_simple: 50, passive: 50 };

    // balanced
    const bal = allocateTopicQuotas({
      topicIds: topics,
      availableByTopic: avail,
      quota: 30,
      strategy: 'balanced',
      rng: mulberry32(401),
    });
    assert.deepEqual(bal, { present_simple: 10, past_simple: 10, passive: 10 });

    // balanced with deficit redistribution
    const balDef = allocateTopicQuotas({
      topicIds: topics,
      availableByTopic: { present_simple: 2, past_simple: 50, passive: 50 },
      quota: 20,
      strategy: 'balanced',
      rng: mulberry32(402),
    });
    assert.equal(balDef.present_simple, 2);
    assert.equal(balDef.past_simple + balDef.passive, 18);
    assert.ok(Math.abs(balDef.past_simple - balDef.passive) <= 1);

    // weak_first: present_simple=10% acc (very weak), past_simple=unseen, passive=95% acc (strong)
    const topicStats = {
      present_simple: { correct: 1, total: 10 },
      passive: { correct: 19, total: 20 },
    };
    const weak = allocateTopicQuotas({
      topicIds: topics,
      availableByTopic: avail,
      quota: 30,
      strategy: 'weak_first',
      topicStats,
      rng: mulberry32(403),
    });
    assert.equal(weak.present_simple + weak.past_simple + weak.passive, 30);
    assert.ok(
      weak.present_simple > weak.past_simple && weak.past_simple > weak.passive,
      `Expected weak > unseen > strong, got ${JSON.stringify(weak)}`
    );

    // Verify end-to-end inside buildQuiz
    const weakQuiz = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: topics,
        enabledModes: ['mc'],
        countMode: 'per_mode',
        perModeCounts: { mc: 30 },
        topicDistribution: 'weak_first',
        poolStrategy: 'all',
      },
      progress: { seen: {}, wrong: {}, topicStats },
      rng: mulberry32(404),
    });
    const counts = { present_simple: 0, past_simple: 0, passive: 0 };
    for (const it of weakQuiz.items) counts[it.tag] += 1;
    assert.ok(counts.present_simple > counts.passive, `buildQuiz weak_first failed: ${JSON.stringify(counts)}`);

    // random
    const rand = allocateTopicQuotas({
      topicIds: topics,
      availableByTopic: avail,
      quota: 30,
      strategy: 'random',
      rng: mulberry32(405),
    });
    assert.equal(rand.present_simple + rand.past_simple + rand.passive, 30);
    for (const t of topics) assert.ok(rand[t] >= 0 && rand[t] <= 50);
  });

  await test('Unseen-First zero-repeat: full pool sweep on present_simple:mc gives 0 repeats, next quiz cycles oldest-first', () => {
    const store = createStorage(createMemoryAdapter());
    const poolLen = allPools['present_simple:mc'].length;
    const batchSize = 10;
    const batchIds = [];
    const allSeenIds = new Set();

    let remaining = poolLen;
    let round = 0;
    while (remaining > 0) {
      round += 1;
      const take = Math.min(batchSize, remaining);
      const progress = store.loadProgress();
      const quiz = buildQuiz({
        pools: allPools,
        config: {
          selectedTopics: ['present_simple'],
          enabledModes: ['mc'],
          countMode: 'per_mode',
          perModeCounts: { mc: take },
          poolStrategy: 'unseen_first',
          topicDistribution: 'balanced',
        },
        progress,
        rng: mulberry32(500 + round),
      });
      assert.equal(quiz.actualTotal, take, `Round ${round} must return ${take} items`);
      assert.deepEqual(quiz.cycledKeys, [], `Round ${round} must NOT cycle yet`);

      const ids = quiz.items.map((it) => it.id);
      batchIds.push(ids);
      for (const id of ids) {
        assert.ok(!allSeenIds.has(id), `Duplicate ID ${id} found in round ${round}!`);
        allSeenIds.add(id);
      }
      store.markSeen(quiz.items);
      remaining -= take;
    }

    assert.equal(
      allSeenIds.size,
      poolLen,
      `${round} quizzes must cover all ${poolLen} unique IDs with 0 repeats`
    );

    // Next quiz after exhaustion -> must populate cycledKeys and wrap oldest-first (exact Round 1 IDs!)
    const wrapQuiz1 = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: ['present_simple'],
        enabledModes: ['mc'],
        countMode: 'per_mode',
        perModeCounts: { mc: batchSize },
        poolStrategy: 'unseen_first',
        topicDistribution: 'balanced',
      },
      progress: store.loadProgress(),
      rng: mulberry32(500 + round + 1),
    });
    assert.equal(wrapQuiz1.actualTotal, batchSize);
    assert.deepEqual(wrapQuiz1.cycledKeys, ['present_simple:mc']);
    assert.deepEqual(
      wrapQuiz1.items.map((it) => it.id).sort(),
      [...batchIds[0]].sort(),
      `Quiz #${round + 1} must wrap strictly to the ${batchSize} oldest-seen items (Round 1)`
    );

    // Partial spillover check: mark wrapQuiz1 seen, verify Round 2 becomes the next oldest!
    store.markSeen(wrapQuiz1.items);
    const wrapQuiz2 = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: ['present_simple'],
        enabledModes: ['mc'],
        countMode: 'per_mode',
        perModeCounts: { mc: batchSize },
        poolStrategy: 'unseen_first',
      },
      progress: store.loadProgress(),
      rng: mulberry32(500 + round + 2),
    });
    assert.deepEqual(
      wrapQuiz2.items.map((it) => it.id).sort(),
      [...batchIds[1]].sort(),
      `Quiz #${round + 2} must wrap to Round 2 items after Round 1 LRU rotation`
    );
  });

  await test('Unseen-First with random distribution across 2 topics exhausts all unseen before cycling', () => {
    const store = createStorage(createMemoryAdapter());
    const twoTopicLen =
      allPools['present_simple:fill'].length + allPools['past_simple:fill'].length;
    const batchSize = 20;
    const seen = new Set();
    let remaining = twoTopicLen;
    let r = 0;
    while (remaining > 0) {
      r += 1;
      const take = Math.min(batchSize, remaining);
      const q = buildQuiz({
        pools: allPools,
        config: {
          selectedTopics: ['present_simple', 'past_simple'],
          enabledModes: ['fill'],
          countMode: 'per_mode',
          perModeCounts: { fill: take },
          poolStrategy: 'unseen_first',
          topicDistribution: 'random',
        },
        progress: store.loadProgress(),
        rng: mulberry32(550 + r),
      });
      assert.equal(q.actualTotal, take);
      assert.deepEqual(q.cycledKeys, []);
      for (const it of q.items) seen.add(it.id);
      store.markSeen(q.items);
      remaining -= take;
    }
    assert.equal(seen.size, twoTopicLen);

    const qWrap = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: ['present_simple', 'past_simple'],
        enabledModes: ['fill'],
        countMode: 'per_mode',
        perModeCounts: { fill: 5 },
        poolStrategy: 'unseen_first',
        topicDistribution: 'random',
      },
      progress: store.loadProgress(),
      rng: mulberry32(550 + r + 1),
    });
    assert.equal(qWrap.actualTotal, 5);
    assert.ok(
      qWrap.cycledKeys.length >= 1,
      `Expected cycledKeys populated after all ${twoTopicLen} seen`
    );
  });

  await test('mistakes_only draws strictly from recorded wrong IDs and deletes fixed IDs', () => {
    const store = createStorage(createMemoryAdapter());
    const sample = allPools['word_type:mc'].slice(0, 6);
    const wrongTargets = sample.slice(0, 4);
    const rightTargets = sample.slice(4, 6);

    // Record 4 wrong, 2 right
    const answers = {};
    for (const it of wrongTargets) {
      answers[it.id] = (it.answerIndex + 1) % 4;
    }
    for (const it of rightTargets) {
      answers[it.id] = it.answerIndex;
    }
    const graded1 = gradeQuiz(sample, answers);
    store.recordGradingResults(graded1);

    const p1 = store.loadProgress();
    assert.equal(Object.keys(p1.wrong).length, 4);
    for (const it of wrongTargets) assert.ok(p1.wrong[it.id]);
    for (const it of rightTargets) assert.ok(!p1.wrong[it.id]);

    // Build mistakes_only quiz asking for 10 -> returns strictly those 4 + warning
    const mQuiz = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: ['word_type'],
        enabledModes: ['mc'],
        countMode: 'per_mode',
        perModeCounts: { mc: 10 },
        poolStrategy: 'mistakes_only',
      },
      progress: p1,
      rng: mulberry32(601),
    });
    assert.equal(mQuiz.actualTotal, 4);
    assert.equal(mQuiz.warnings.length, 1);
    assert.deepEqual(
      mQuiz.items.map((it) => it.id).sort(),
      wrongTargets.map((it) => it.id).sort()
    );

    // Answer 2 correctly, 1 wrong again, 1 unanswered
    const fixAnswers = new Map();
    fixAnswers.set(mQuiz.items[0].id, mQuiz.items[0].correctIndex);
    fixAnswers.set(mQuiz.items[1].id, mQuiz.items[1].correctIndex);
    fixAnswers.set(mQuiz.items[2].id, (mQuiz.items[2].correctIndex + 1) % 4);
    // mQuiz.items[3] left unanswered

    const graded2 = gradeQuiz(mQuiz.items, fixAnswers);
    store.recordGradingResults(graded2);

    const p2 = store.loadProgress();
    assert.ok(!p2.wrong[mQuiz.items[0].id], 'Fixed mistake #0 must be removed from wrong');
    assert.ok(!p2.wrong[mQuiz.items[1].id], 'Fixed mistake #1 must be removed from wrong');
    assert.equal(p2.wrong[mQuiz.items[2].id].count, 2, 'Repeat mistake must increment count');
    assert.equal(p2.wrong[mQuiz.items[3].id].count, 1, 'Unanswered mistake must stay in wrong with count=1');
  });

  await test('mc option shuffle preserves exact correct option text AND aligns optHints on real word_type/mc.json', () => {
    const wtItems = allPools['word_type:mc'];
    const withHints = wtItems.filter((it) => Array.isArray(it.optHints) && it.optHints.length === 4);
    assert.equal(
      withHints.length,
      wtItems.length,
      `All ${wtItems.length} real word_type:mc items should have 4 optHints`
    );

    let anyOrderChanged = false;
    for (let seed = 1; seed <= 10; seed += 1) {
      const quiz = buildQuiz({
        pools: allPools,
        config: {
          selectedTopics: ['word_type'],
          enabledModes: ['mc'],
          countMode: 'per_mode',
          perModeCounts: { mc: wtItems.length },
          shuffleOptions: true,
          poolStrategy: 'all',
        },
        rng: mulberry32(700 + seed),
      });

      for (const it of quiz.items) {
        const orig = wtItems.find((o) => o.id === it.id);
        assert.ok(orig);
        // Correct text preserved
        assert.equal(it.displayOpts[it.correctIndex], orig.opts[orig.answerIndex]);
        // Exact (opt, hint) pair alignment preserved after shuffle
        const origPairs = new Map(orig.opts.map((opt, idx) => [opt, orig.optHints[idx]]));
        assert.equal(it.displayOptHints.length, it.displayOpts.length);
        for (let i = 0; i < it.displayOpts.length; i += 1) {
          assert.equal(
            it.displayOptHints[i],
            origPairs.get(it.displayOpts[i]),
            `optHint misaligned on ${it.id} (seed ${seed})`
          );
        }
        if (it.displayOpts.some((opt, idx) => opt !== orig.opts[idx])) {
          anyOrderChanged = true;
        }
      }
    }
    assert.ok(anyOrderChanged, 'shuffleOptions: true should actually shuffle option order');

    // shuffleOptions: false must preserve exact original order
    const unshuffled = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: ['word_type'],
        enabledModes: ['mc'],
        countMode: 'per_mode',
        perModeCounts: { mc: wtItems.length },
        shuffleOptions: false,
        poolStrategy: 'all',
      },
      rng: mulberry32(799),
    });
    for (const it of unshuffled.items) {
      const orig = wtItems.find((o) => o.id === it.id);
      assert.deepEqual(it.displayOpts, orig.opts);
      assert.deepEqual(it.displayOptHints, orig.optHints);
      assert.equal(it.correctIndex, orig.answerIndex);
    }
  });

  await test('error mode NEVER shuffles opts out of inline [A:]..[D:] left-to-right order across 50 runs', () => {
    const slotRegex = /\[([A-D]):([^\]]+)\]/g;
    for (let run = 1; run <= 50; run += 1) {
      const quiz = buildQuiz({
        pools: allPools,
        config: {
          selectedTopics: ALL_TOPIC_IDS,
          enabledModes: ['error'],
          countMode: 'per_mode',
          perModeCounts: { error: 40 },
          shuffleOptions: true, // even with shuffleOptions ON!
          poolStrategy: 'all',
        },
        rng: mulberry32(800 + run),
      });

      assert.equal(quiz.actualTotal, 40);
      for (const it of quiz.items) {
        assert.deepEqual(
          it.displayOpts,
          it.opts,
          `error opts were shuffled on run ${run}, item ${it.id}`
        );
        assert.equal(it.correctIndex, it.answerIndex);

        const matches = [...it.q.matchAll(slotRegex)];
        assert.equal(matches.length, 4, `Expected 4 inline slots in ${it.id}`);
        assert.deepEqual(
          matches.map((m) => m[1]),
          ['A', 'B', 'C', 'D'],
          `Inline slots not A,B,C,D left-to-right in ${it.id}`
        );
        assert.deepEqual(
          it.displayOpts,
          matches.map((m) => m[2]),
          `displayOpts do not match inline [A:]..[D:] segments in ${it.id}`
        );
      }
    }
  });

  await test('layoutMode grouped vs mixed, sortByDifficulty, capitalizeOrderHint, empty config guards', () => {
    const grouped = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: ['present_simple', 'passive'],
        enabledModes: ['error', 'mc', 'fill', 'order'],
        countMode: 'per_mode',
        perModeCounts: { mc: 3, order: 3, fill: 3, error: 3 },
        layoutMode: 'grouped',
        sortByDifficulty: true,
        capitalizeOrderHint: true,
        poolStrategy: 'all',
      },
      rng: mulberry32(901),
    });
    assert.deepEqual(
      grouped.items.map((i) => i.type),
      ['mc', 'mc', 'mc', 'order', 'order', 'order', 'fill', 'fill', 'fill', 'error', 'error', 'error']
    );
    const rank = { easy: 0, medium: 1, hard: 2 };
    for (const m of MODE_ORDER) {
      const sub = grouped.items.filter((i) => i.type === m);
      for (let i = 1; i < sub.length; i += 1) {
        assert.ok(rank[sub[i - 1].difficulty] <= rank[sub[i].difficulty]);
      }
    }

    // capitalizeOrderHint capitalizes ONLY ONE chip when first word duplicates
    const dupOrderPool = {
      'test:order': [
        {
          id: 'dup_1',
          type: 'order',
          tag: 'test',
          difficulty: 'easy',
          context: 'daily_life',
          tokens: ['the', 'dog', 'chased', 'the', 'cat', '.'],
          a: 'The dog chased the cat.',
          altAnswers: [],
        },
      ],
    };
    const capRes = buildQuiz({
      pools: dupOrderPool,
      config: {
        selectedTopics: ['test'],
        enabledModes: ['order'],
        countMode: 'per_mode',
        perModeCounts: { order: 1 },
        capitalizeOrderHint: true,
        poolStrategy: 'all',
      },
      rng: mulberry32(902),
    });
    const capTheCount = capRes.items[0].displayTokens.filter((t) => t === 'The').length;
    const lowTheCount = capRes.items[0].displayTokens.filter((t) => t === 'the').length;
    assert.equal(capTheCount, 1, 'Only ONE duplicate starting token should be capitalized');
    assert.equal(lowTheCount, 1, 'Second duplicate token must stay lowercase');

    // Empty topics / empty modes return clean warnings
    const noTopics = buildQuiz({ pools: allPools, config: { selectedTopics: [], enabledModes: ['mc'] } });
    assert.equal(noTopics.actualTotal, 0);
    assert.equal(noTopics.warnings.length, 1);

    const noModes = buildQuiz({ pools: allPools, config: { selectedTopics: ['present_simple'], enabledModes: [] } });
    assert.equal(noModes.actualTotal, 0);
    assert.equal(noModes.warnings.length, 1);
  });

  await test('useExpandedBank=false returns ONLY curated/manual items and returns 0 for empty core modes/topics', () => {
    const perMode = { mc: 30, order: 30, fill: 10, error: 10 };
    const coreReal = buildQuiz({
      pools: allPools,
      config: {
        selectedTopics: ['present_simple', 'past_cont'],
        enabledModes: ['mc', 'order', 'fill', 'error'],
        countMode: 'per_mode',
        perModeCounts: perMode,
        poolStrategy: 'all',
        useExpandedBank: false,
      },
      rng: mulberry32(1101),
    });
    const expectedCoreTotal = ['mc', 'order', 'fill', 'error'].reduce((sum, m) => {
      const avail = [...(allPools[`present_simple:${m}`] || []), ...(allPools[`past_cont:${m}`] || [])]
        .filter((it) => it.source === 'curated' || it.source === 'manual').length;
      return sum + Math.min(perMode[m], avail);
    }, 0);
    assert.equal(coreReal.actualTotal, expectedCoreTotal, 'Should yield all available curated+manual items up to perMode cap');
    assert.ok(
      coreReal.items.every(
        (it) =>
          (it.source === 'curated' || it.source === 'manual') &&
          (it.tag === 'present_simple' || it.tag === 'past_cont')
      ),
      'Every returned item when useExpandedBank=false must be curated or manual'
    );

    const mockMixedPool = {
      'present_simple:mc': [
        { id: 'c1', type: 'mc', tag: 'present_simple', difficulty: 'easy', context: 'daily_life', source: 'curated', q: 'C ____.', opts: ['a', 'b', 'c', 'd'], a: 'A' },
        { id: 'm1', type: 'mc', tag: 'present_simple', difficulty: 'medium', context: 'daily_life', source: 'manual', q: 'M ____.', opts: ['a', 'b', 'c', 'd'], a: 'B' },
        { id: 'a1', type: 'mc', tag: 'present_simple', difficulty: 'easy', context: 'daily_life', source: 'authored', q: 'A ____.', opts: ['a', 'b', 'c', 'd'], a: 'C' },
      ],
    };
    const coreMock = buildQuiz({
      pools: mockMixedPool,
      config: {
        selectedTopics: ['present_simple'],
        enabledModes: ['mc'],
        countMode: 'per_mode',
        perModeCounts: { mc: 10 },
        poolStrategy: 'all',
        useExpandedBank: false,
      },
      rng: mulberry32(1102),
    });
    assert.deepEqual(
      coreMock.items.map((it) => it.id).sort(),
      ['c1', 'm1'],
      'Mock pool must retain BOTH curated and manual items and exclude authored items'
    );

    const expandedMock = buildQuiz({
      pools: mockMixedPool,
      config: {
        selectedTopics: ['present_simple'],
        enabledModes: ['mc'],
        countMode: 'per_mode',
        perModeCounts: { mc: 10 },
        poolStrategy: 'all',
        useExpandedBank: true,
      },
      rng: mulberry32(1103),
    });
    assert.equal(expandedMock.actualTotal, 3, 'Expanded mode must include curated, manual, and authored');
  });
});

/* ==================== 3. GRADER ==================== */
await suite(`3. grader (edge cases + ALL ${manifest.totalQuestions.toLocaleString('en-US')} real items + ALL altAnswers)`, async () => {
  await test('order edge cases: altAnswers, trailing apostrophes, Shh!, ? spacing, commas/spaces, curly apostrophes', () => {
    // altAnswers
    const altItem = {
      id: 'ord_alt',
      type: 'order',
      tag: 'present_simple',
      a: 'We usually eat dinner at seven.',
      altAnswers: ['Usually, we eat dinner at seven.'],
    };
    assert.equal(gradeItem(altItem, 'We usually eat dinner at seven.').correct, true);
    assert.equal(gradeItem(altItem, 'Usually, we eat dinner at seven.').correct, true);
    assert.equal(gradeItem(altItem, ['Usually', 'we', 'eat', 'dinner', 'at', 'seven', '.']).correct, true);
    assert.equal(gradeItem(altItem, 'At seven dinner eat we usually.').correct, false);

    // Trailing plural possessive apostrophes preserved (parents', teachers')
    const possParents = {
      id: 'ord_parents',
      type: 'order',
      tag: 'possessive',
      a: "We visited my parents' house last weekend.",
      altAnswers: [],
    };
    assert.equal(gradeItem(possParents, "We visited my parents' house last weekend.").correct, true);
    assert.equal(gradeItem(possParents, 'We visited my parents’ house last weekend.').correct, true);
    assert.equal(
      gradeItem(possParents, 'We visited my parents house last weekend.').correct,
      false,
      "Dropped trailing apostrophe on parents' must NOT be accepted"
    );

    const possTeachers = {
      id: 'ord_teachers',
      type: 'order',
      tag: 'possessive',
      a: "The teachers' lounge is on the second floor.",
      altAnswers: [],
    };
    assert.equal(gradeItem(possTeachers, "the  teachers'  lounge is on the second floor").correct, true);
    assert.equal(gradeItem(possTeachers, 'the teachers’ lounge is on the second floor.').correct, true);
    assert.equal(gradeItem(possTeachers, 'the teachers lounge is on the second floor.').correct, false);

    // Interjection Shh!
    const shhItem = {
      id: 'ord_shh',
      type: 'order',
      tag: 'present_cont',
      a: 'Shh! The baby is sleeping right now.',
      altAnswers: [],
    };
    assert.equal(gradeItem(shhItem, ['Shh!', 'the', 'baby', 'is', 'sleeping', 'right', 'now', '.']).correct, true);
    assert.equal(gradeItem(shhItem, 'shh the baby is sleeping right now').correct, true);

    // ? spacing ("exercise ?" == "exercise?")
    const qItem = {
      id: 'ord_q',
      type: 'order',
      tag: 'present_simple',
      a: 'How often do you exercise?',
      altAnswers: [],
    };
    assert.equal(gradeItem(qItem, 'How often do you exercise ?').correct, true);
    assert.equal(gradeItem(qItem, 'How often do you exercise?').correct, true);
    assert.equal(gradeItem(qItem, ['How', 'often', 'do', 'you', 'exercise', '?']).userText, 'How often do you exercise?');

    // Commas & double-space collapse + curly apostrophes
    const commaItem = {
      id: 'ord_comma',
      type: 'order',
      tag: 'cond_3',
      a: "If she'd studied harder, she would have passed.",
      altAnswers: [],
    };
    assert.equal(
      gradeItem(commaItem, 'If   she’d   studied harder  she  would  have  passed .').correct,
      true
    );

    // Unanswered order forms
    assert.equal(gradeItem(qItem, []).unanswered, true);
    assert.equal(gradeItem(qItem, '   ').unanswered, true);
    assert.equal(gradeItem(qItem, null).unanswered, true);
    assert.equal(gradeItem(qItem, undefined).unanswered, true);

    // formatOrderTokens attaches punctuation without extra space
    assert.equal(formatOrderTokens(['Hey', ',', 'are', 'you', 'ready', '?']), 'Hey, are you ready?');
  });

  await test('fill edge cases: contractions, possessive \'s NOT mangled, \'d NOT mangled, UK/US twins', () => {
    const checkFill = (expected, user, shouldPass, msg = '') => {
      const r = gradeItem({ id: 'f', type: 'fill', tag: 't', a: expected, altAnswers: [] }, user);
      assert.equal(r.correct, shouldPass, msg || `expected "${expected}" vs user "${user}" -> ${shouldPass}`);
    };

    // Contractions
    checkFill("doesn't", 'does not', true);
    checkFill('does not', "doesn't", true);
    checkFill('does not', 'doesn’t', true);
    checkFill("won't", 'will not', true);
    checkFill('will not', "won't", true);
    checkFill("can't", 'cannot', true);
    checkFill("can't", 'can not', true);
    checkFill('cannot', 'can not', true);
    checkFill("I've", 'I have', true);
    checkFill('I have', "i've", true);
    checkFill("I'm", 'I am', true);
    checkFill("we'll", 'we will', true);
    checkFill("they're", 'they are', true);
    checkFill("didn't", 'did not', true);
    checkFill("haven't", 'have not', true);
    checkFill("wouldn't have", 'would not have', true);

    // Possessive 's MUST NOT be mangled to "is"
    checkFill("Tom's", 'Tom is', false, "Tom's must NOT equal Tom is");
    checkFill('Tom is', "Tom's", false, "Tom is must NOT equal Tom's");
    checkFill("James's", 'James is', false);
    checkFill("boss's", 'boss is', false);
    checkFill("Tom's", 'Tom’s', true);
    checkFill("parents'", "parents'", true);
    checkFill("parents'", 'parents', false);

    // Ambiguous 'd MUST NOT be mangled
    assert.equal(expandContractions("she'd"), "she'd");
    checkFill("she'd", 'she had', false);
    checkFill("she'd", 'she would', false);

    // UK / US twins
    checkFill('gotten', 'got', true);
    checkFill('got', 'gotten', true);
    checkFill('traveled', 'travelled', true);
    checkFill('travelled', 'traveled', true);
    checkFill('canceled', 'cancelled', true);
    checkFill('cancelled', 'canceled', true);
    checkFill('favorite', 'favourite', true);
    checkFill('color', 'colour', true);
    checkFill('learned', 'learnt', true);
    assert.equal(normalizeUkUs('travelled to the theatre'), 'traveled to the theater');
    assert.equal(normalizeText('  "Hello",   world!  ', { keepApostrophe: true }), 'hello world');
    assert.equal(normalizeText("my parents’ house!", { keepApostrophe: true }), "my parents' house");
    assert.equal(normalizeText("my parents' house!", { keepApostrophe: false }), 'my parents house');
  });

  await test('mc & error: integer index grading, null/undefined/invalid = unanswered', () => {
    const mcItem = { id: 'm1', type: 'mc', tag: 'ps', opts: ['a', 'b', 'c', 'd'], a: 'C', answerIndex: 2 };
    assert.equal(gradeItem(mcItem, 2).correct, true);
    assert.equal(gradeItem(mcItem, 0).correct, false);
    assert.equal(gradeItem(mcItem, 0).answered, true);
    for (const bad of [null, undefined, -1, 4, 1.5, 'C', '']) {
      const r = gradeItem(mcItem, bad);
      assert.equal(r.unanswered, true, `Expected unanswered for ${JSON.stringify(bad)}`);
      assert.equal(r.correct, false);
    }

    const errItem = { id: 'e1', type: 'error', tag: 'ps', opts: ['a', 'b', 'c', 'd'], a: 'B', answerIndex: 1 };
    assert.equal(gradeItem(errItem, 1).correct, true);
    assert.equal(gradeItem(errItem, 3).correct, false);
    assert.equal(gradeItem(errItem, null).unanswered, true);
    assert.equal(gradeItem(errItem, undefined).unanswered, true);
  });

  const expectedOrderTotal = ALL_TOPIC_IDS.reduce((s, t) => s + getManifestModeCount(t, 'order'), 0);
  const expectedFillTotal = ALL_TOPIC_IDS.reduce((s, t) => s + getManifestModeCount(t, 'fill'), 0);
  const expectedMcTotal = ALL_TOPIC_IDS.reduce((s, t) => s + getManifestModeCount(t, 'mc'), 0);
  const expectedErrorTotal = ALL_TOPIC_IDS.reduce((s, t) => s + getManifestModeCount(t, 'error'), 0);
  const sortedWordMultiset = (text) =>
    normalizeText(text, { keepApostrophe: true }).split(' ').filter(Boolean).sort();

  await test(`ALL ${expectedOrderTotal} real order items grade correct against a, altAnswers & token multiset`, () => {
    let count = 0;
    let altCount = 0;
    for (const t of ALL_TOPIC_IDS) {
      for (const item of allPools[`${t}:order`] || []) {
        count += 1;
        const tokenBag = sortedWordMultiset(formatOrderTokens(item.tokens));
        assert.deepEqual(
          tokenBag,
          sortedWordMultiset(item.a),
          `order ${item.id} token multiset mismatch vs a="${item.a}"`
        );
        const r = gradeItem(item, item.a);
        assert.equal(r.correct, true, `order ${item.id} failed self-grade on a="${item.a}"`);
        for (const alt of item.altAnswers || []) {
          altCount += 1;
          assert.deepEqual(
            tokenBag,
            sortedWordMultiset(alt),
            `order ${item.id} token multiset mismatch vs altAnswer="${alt}"`
          );
          const ra = gradeItem(item, alt);
          assert.equal(ra.correct, true, `order ${item.id} failed altAnswer="${alt}"`);
        }
      }
    }
    assert.equal(count, expectedOrderTotal, `Expected exactly ${expectedOrderTotal} order items`);
    assert.ok(altCount > 0, 'Expected at least 1 order altAnswer');
    console.log(
      `         (verified ${count} order primary answers + ${altCount} altAnswers + ${count}/${count} token multisets)`
    );
  });

  await test(`ALL ${expectedFillTotal} real fill items grade correct against own a AND every altAnswers`, () => {
    let count = 0;
    let altCount = 0;
    for (const t of ALL_TOPIC_IDS) {
      for (const item of allPools[`${t}:fill`] || []) {
        count += 1;
        const r = gradeItem(item, item.a);
        assert.equal(r.correct, true, `fill ${item.id} failed self-grade on a="${item.a}"`);
        for (const alt of item.altAnswers || []) {
          altCount += 1;
          const ra = gradeItem(item, alt);
          assert.equal(ra.correct, true, `fill ${item.id} failed altAnswer="${alt}"`);
        }
      }
    }
    assert.equal(count, expectedFillTotal, `Expected exactly ${expectedFillTotal} fill items`);
    assert.ok(altCount > 0, 'Expected at least 1 fill altAnswer');
    console.log(`         (verified ${count} fill primary answers + ${altCount} altAnswers)`);
  });

  await test(`ALL ${expectedMcTotal} real mc + ${expectedErrorTotal} real error items grade correct on declared answer (and false on wrong indices)`, () => {
    let mcCount = 0;
    let errCount = 0;
    for (const t of ALL_TOPIC_IDS) {
      for (const item of allPools[`${t}:mc`] || []) {
        mcCount += 1;
        assert.equal(item.opts.length, 4, `mc ${item.id} must have 4 opts`);
        assert.equal(gradeItem(item, item.answerIndex).correct, true, `mc ${item.id} failed on answerIndex=${item.answerIndex}`);
        for (let i = 0; i < 4; i += 1) {
          if (i !== item.answerIndex) {
            assert.equal(gradeItem(item, i).correct, false, `mc ${item.id} unexpectedly passed wrong idx=${i}`);
          }
        }
      }
      for (const item of allPools[`${t}:error`] || []) {
        errCount += 1;
        assert.equal(item.opts.length, 4, `error ${item.id} must have 4 opts`);
        assert.equal(gradeItem(item, item.answerIndex).correct, true, `error ${item.id} failed on answerIndex=${item.answerIndex}`);
        for (let i = 0; i < 4; i += 1) {
          if (i !== item.answerIndex) {
            assert.equal(gradeItem(item, i).correct, false, `error ${item.id} unexpectedly passed wrong idx=${i}`);
          }
        }
      }
    }
    assert.equal(mcCount, expectedMcTotal, `Expected exactly ${expectedMcTotal} mc items`);
    assert.equal(errCount, expectedErrorTotal, `Expected exactly ${expectedErrorTotal} error items`);
    console.log(
      `         (verified ${mcCount} mc + ${errCount} error items = ${(mcCount + errCount).toLocaleString('en-US')} items)`
    );
  });

  await test('gradeQuiz with total === 0 returns percent: 0 (NOT NaN), plus breakdown checks', () => {
    const empty = gradeQuiz([], {});
    assert.equal(empty.total, 0);
    assert.equal(empty.score, 0);
    assert.equal(empty.correct, 0);
    assert.equal(empty.wrong, 0);
    assert.equal(empty.unanswered, 0);
    assert.equal(empty.percent, 0);
    assert.equal(Number.isNaN(empty.percent), false);

    // Mixed quiz with Map answers
    const items = [
      allPools['present_simple:mc'][0],
      allPools['present_simple:fill'][0],
      allPools['passive:order'][0],
      allPools['passive:error'][0],
    ];
    const map = new Map([
      [items[0].id, items[0].answerIndex], // correct
      [items[1].id, 'definitely_wrong_xyz'], // wrong
      [items[2].id, items[2].a], // correct
      // items[3] unanswered
    ]);
    const g = gradeQuiz(items, map);
    assert.equal(g.total, 4);
    assert.equal(g.correct, 2);
    assert.equal(g.wrong, 1);
    assert.equal(g.unanswered, 1);
    assert.equal(g.percent, 50);
    assert.equal(g.byTopic.present_simple.percent, 50);
    assert.equal(g.byTopic.passive.percent, 50);
    assert.equal(g.byMode.mc.percent, 100);
    assert.equal(g.byMode.fill.percent, 0);
    assert.equal(g.byMode.order.percent, 100);
    assert.equal(g.byMode.error.unanswered, 1);
  });
});

/* ==================== 4. STORAGE ==================== */
await suite('4. storage (settings, backup round-trip, malformed rejection, scoped resetSeen)', async () => {
  await test('saveSettings / loadSettings / clamping / resetSettings', () => {
    const adapter = createMemoryAdapter();
    const store = createStorage(adapter);

    const initial = store.loadSettings();
    assert.deepEqual(initial, cloneDefaultSettings());
    assert.equal(initial.useExpandedBank, true);

    // Partial update merges with current + clamps out-of-range numbers + drops invalid modes
    const saved = store.saveSettings({
      selectedTopics: ALL_TOPIC_IDS,
      enabledModes: ['mc', 'fill', 'bogus_mode'],
      countMode: 'total',
      totalCount: 9999, // clamps to 800
      perModeCounts: { mc: 0, error: 999 }, // clamps to 1 and 200
      timerMode: 'total',
      timerMinutes: 25,
      passScore: 5, // clamps to 10
      showSpeakingTip: false,
      useExpandedBank: false,
    });

    assert.equal(saved.selectedTopics.length, ALL_TOPIC_IDS.length);
    assert.deepEqual(saved.enabledModes, ['mc', 'fill']);
    assert.equal(saved.countMode, 'total');
    assert.equal(saved.totalCount, 800);
    assert.equal(saved.perModeCounts.mc, 1);
    assert.equal(saved.perModeCounts.error, 200);
    assert.equal(saved.perModeCounts.order, DEFAULT_SETTINGS.perModeCounts.order);
    assert.equal(saved.timerMinutes, 25);
    assert.equal(saved.passScore, 10);
    assert.equal(saved.showSpeakingTip, false);
    assert.equal(saved.useExpandedBank, false);

    // Reload from same adapter verifies persistence
    const reloaded = createStorage(adapter).loadSettings();
    assert.deepEqual(reloaded, saved);
    assert.ok(adapter.getItem(STORAGE_KEYS.settings) !== null);

    // resetSettings restores defaults
    const reset = store.resetSettings();
    assert.deepEqual(reset, cloneDefaultSettings());
  });

  await test('exportBackup / importBackup exact round-trip across separate storage instance', () => {
    const s1 = createStorage(createMemoryAdapter());
    s1.saveSettings({
      selectedTopics: ['present_simple', 'wish', 'word_type'],
      enabledModes: ['mc', 'order', 'fill', 'error'],
      viewMode: 'focus',
      feedbackMode: 'instant',
      selectedContexts: ['food_cafe', 'work_online'],
      passScore: 85,
    });
    s1.markSeen([
      { id: 'ps_mc_0001', tag: 'present_simple', type: 'mc' },
      { id: 'ps_mc_0002', tag: 'present_simple', type: 'mc' },
      { id: 'wt_fill_0001', tag: 'word_type', type: 'fill' },
    ]);
    s1.recordGradingResults([
      { id: 'ps_mc_0001', tag: 'present_simple', type: 'mc', correct: true, unanswered: false },
      { id: 'ps_mc_0002', tag: 'present_simple', type: 'mc', correct: false, unanswered: false },
    ]);
    s1.addHistory({
      id: 'hist_1',
      date: '2026-12-07T10:00:00.000Z',
      topics: ['present_simple', 'wish'],
      modes: ['mc', 'fill'],
      score: 17,
      total: 20,
      percent: 85,
      durationSec: 215,
      pass: true,
      passScore: 85,
    });

    const json = s1.exportBackup();
    const parsed = JSON.parse(json);
    assert.equal(parsed.version, BACKUP_VERSION);

    const s2 = createStorage(createMemoryAdapter());
    const imported = s2.importBackup(json);
    assert.deepEqual(imported.settings, s1.loadSettings());
    assert.deepEqual(imported.progress, s1.loadProgress());
    assert.deepEqual(imported.history, s1.loadHistory());
    assert.deepEqual(s2.loadSettings(), s1.loadSettings());
    assert.deepEqual(s2.loadProgress(), s1.loadProgress());
    assert.deepEqual(s2.loadHistory(), s1.loadHistory());
  });

  await test('importBackup rejects malformed JSON & invalid schemas without clobbering existing data', () => {
    const store = createStorage(createMemoryAdapter());
    store.saveSettings({ passScore: 90 });
    store.markSeen([{ id: 'ps_mc_0001', tag: 'present_simple', type: 'mc' }]);

    const badPayloads = [
      '',
      '   ',
      null,
      123,
      '{not valid json',
      '[]',
      JSON.stringify({ version: 1, settings: {}, progress: { seen: {}, wrong: {}, topicStats: {} }, history: [] }),
      JSON.stringify({ version: 2, progress: { seen: {}, wrong: {}, topicStats: {} }, history: [] }),
      JSON.stringify({ version: 2, settings: {}, progress: { seen: {} }, history: [] }),
      JSON.stringify({ version: 2, settings: {}, progress: { seen: {}, wrong: {}, topicStats: {} }, history: 'nope' }),
      JSON.stringify({
        version: 2,
        settings: {},
        progress: { seen: {}, wrong: {}, topicStats: {} },
        history: [{ score: 'bad', total: 10 }],
      }),
    ];

    for (const payload of badPayloads) {
      assert.throws(() => store.importBackup(payload));
    }

    // Existing data untouched
    assert.equal(store.loadSettings().passScore, 90);
    assert.deepEqual(store.loadProgress().seen['present_simple:mc'], ['ps_mc_0001']);
  });

  await test('resetSeen scoped by topic+mode, topic-only, mode-only, and full; clearWrong & history cap', () => {
    const store = createStorage(createMemoryAdapter());
    const seedItems = [
      { id: 'ps_mc_0001', tag: 'present_simple', type: 'mc' },
      { id: 'ps_fill_0001', tag: 'present_simple', type: 'fill' },
      { id: 'pa_mc_0001', tag: 'passive', type: 'mc' },
      { id: 'pa_error_0001', tag: 'passive', type: 'error' },
      { id: 'wi_order_0001', tag: 'wish', type: 'order' },
    ];
    store.markSeen(seedItems);

    // 1. Scope to topic + mode: only present_simple:mc removed
    store.resetSeen(['present_simple'], ['mc']);
    assert.deepEqual(Object.keys(store.loadProgress().seen).sort(), [
      'passive:error',
      'passive:mc',
      'present_simple:fill',
      'wish:order',
    ]);

    // 2. Scope to topic only: all passive:* removed
    store.resetSeen(['passive'], null);
    assert.deepEqual(Object.keys(store.loadProgress().seen).sort(), [
      'present_simple:fill',
      'wish:order',
    ]);

    // 3. Scope to mode only: all *:fill removed
    store.resetSeen(null, ['fill']);
    assert.deepEqual(Object.keys(store.loadProgress().seen).sort(), ['wish:order']);

    // 4. Unscoped reset clears everything
    store.resetSeen();
    assert.deepEqual(store.loadProgress().seen, {});

    // clearWrong scoped and full
    store.recordGradingResults([
      { id: 'w1', tag: 'passive', type: 'mc', correct: false, unanswered: false },
      { id: 'w2', tag: 'passive', type: 'mc', correct: false, unanswered: false },
      { id: 'w3', tag: 'wish', type: 'fill', correct: false, unanswered: false },
    ]);
    store.clearWrong(['w1']);
    assert.deepEqual(Object.keys(store.loadProgress().wrong).sort(), ['w2', 'w3']);
    store.clearWrong();
    assert.deepEqual(store.loadProgress().wrong, {});

    // History capped at MAX_HISTORY (50), newest first
    for (let i = 1; i <= MAX_HISTORY + 10; i += 1) {
      store.addHistory({ id: `h_${i}`, score: 5, total: 10 });
    }
    const hist = store.loadHistory();
    assert.equal(hist.length, MAX_HISTORY);
    assert.equal(hist[0].id, `h_${MAX_HISTORY + 10}`);

    // clearAll wipes everything
    store.clearAll();
    assert.deepEqual(store.loadHistory(), []);
    assert.deepEqual(store.loadProgress(), { seen: {}, wrong: {}, topicStats: {} });
  });
});

/* ---------- Summary ---------- */
const passed = results.filter((r) => r.ok).length;
const failed = results.filter((r) => !r.ok).length;
console.log(`\n========================================`);
console.log(`TOTAL: ${passed} passed, ${failed} failed (${results.length} tests)`);
console.log(`========================================`);

if (failed > 0) {
  process.exitCode = 1;
}
