#!/usr/bin/env node
/**
 * test_studio.mjs — Automated Node.js unit & manifest-parity tests
 * for Be Heard Grammar Studio (manifest-builder, item-helpers, validator).
 *
 * Run:
 *   node scripts/test_studio.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

import {
  buildManifestFromData,
  serializeJson,
} from '../js/studio/manifest-builder.js';
import {
  buildErrorCorrectedSentence,
  createStarterItem,
  exportItemsToRows,
  exportItemsToTsv,
  extractErrorMarkers,
  getBulkTemplateRows,
  nextItemId,
  normalizeBlankMarkers,
  normalizeSubskill,
  parseBulkRows,
  parseBulkTsv,
  slugifyTopicId,
  suggestTopicPrefix,
  tokenizeOrderSentence,
} from '../js/studio/item-helpers.js';
import {
  buildXlsxBytes,
  parseXlsxBytes,
} from '../js/studio/xlsx-codec.js';
import {
  checkCrossModeOverlaps,
  validateItem,
  validateModeFile,
} from '../js/studio/validator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err.message}`);
  }
}

console.log('\n=== 1. Manifest Builder Parity (JS vs build_manifest.py) ===');

const registry = JSON.parse(
  await fs.readFile(path.join(APP_ROOT, 'scripts', 'topics_registry.json'), 'utf8')
);
const diskManifestText = await fs.readFile(
  path.join(APP_ROOT, 'data', 'manifest.json'),
  'utf8'
);
const diskManifest = JSON.parse(diskManifestText);

const payloads = new Map();
for (const topic of registry.topics) {
  for (const mode of registry.modes) {
    const p = path.join(APP_ROOT, 'data', 'topics', topic.id, `${mode.id}.json`);
    const raw = await fs.readFile(p, 'utf8');
    payloads.set(`${topic.id}:${mode.id}`, JSON.parse(raw));
  }
}

await test('buildManifestFromData produces byte-for-byte identical manifest.json without phase1/targetCount fields', () => {
  const jsManifest = buildManifestFromData(registry, payloads, {
    updatedAt: diskManifest.updatedAt,
  });
  assert.deepEqual(jsManifest, diskManifest);
  const normalizedDisk = `${diskManifestText.replace(/\r\n/g, '\n').trimEnd()}\n`;
  assert.equal(serializeJson(jsManifest), normalizedDisk);

  assert.equal('phase1Target' in diskManifest, false);
  assert.equal('targetPerMode' in diskManifest, false);
  for (const t of diskManifest.topics) {
    assert.equal('phase1Target' in t, false);
    assert.equal('targetCount' in t, false);
    for (const m of Object.values(t.modes)) {
      assert.equal('phase1Target' in m, false);
      assert.equal('targetCount' in m, false);
    }
  }
});

console.log('\n=== 2. Item Helpers & TSV Bulk Import/Export ===');

await test('slugifyTopicId, suggestTopicPrefix, nextItemId, normalizeBlankMarkers, normalizeSubskill', () => {
  assert.equal(slugifyTopicId('Relative Clauses (Type 1)'), 'relative_clauses_type_1');
  assert.equal(slugifyTopicId('Câu bị động'), 'cau_bi_dong');
  assert.equal(suggestTopicPrefix('Relative Clauses', ['rc']), 'rec');
  assert.equal(nextItemId('c1', 'mc', [{ id: 'c1_mc_0001' }, { id: 'c1_mc_0009' }]), 'c1_mc_0010');
  assert.equal(nextItemId('c1', 'fill', []), 'c1_fill_0001');
  assert.equal(normalizeBlankMarkers('If it ___ tomorrow, ___ stays.'), 'If it ____ tomorrow, ____ stays.');
  assert.equal(normalizeBlankMarkers('If it ______ tomorrow.'), 'If it ____ tomorrow.');
  assert.equal(normalizeSubskill('Điều kiện cơ bản'), 'dieu_kien_co_ban');
  assert.equal(normalizeSubskill('   '), 'core_usage');
});

await test('tokenizeOrderSentence lowercases ordinary first word, preserves I & proper nouns, detaches ?', () => {
  const t1 = tokenizeOrderSentence('If you leave now, you will catch the train.');
  assert.deepEqual(t1, ['if', 'you', 'leave', 'now', 'you', 'will', 'catch', 'the', 'train']);

  const t2 = tokenizeOrderSentence('Are Maya and I going to Seattle?');
  assert.deepEqual(t2, ['are', 'Maya', 'and', 'I', 'going', 'to', 'Seattle', '?']);

  const t3 = tokenizeOrderSentence("I'm ready to leave now.");
  assert.deepEqual(t3, ["I'm", 'ready', 'to', 'leave', 'now']);
});

await test('extractErrorMarkers and buildErrorCorrectedSentence match schema contract', () => {
  const q = 'If [A:the bus] [B:will arrive] late, we [C:will take] [D:a taxi].';
  const ex = extractErrorMarkers(q);
  assert.equal(ex.ok, true);
  assert.deepEqual(ex.opts, ['the bus', 'will arrive', 'will take', 'a taxi']);
  assert.equal(
    buildErrorCorrectedSentence(q, 'B', 'arrives'),
    'If the bus arrives late, we will take a taxi.'
  );
});

await test('parseBulkTsv & exportItemsToTsv round-trip across all 4 modes + multiline dialogue', () => {
  const ctxs = registry.contexts;

  // MC with Vietnamese aliases and multiline dialogue
  const mcTsv =
    'Độ khó\tNgữ cảnh\tKỹ năng con\tCâu hỏi\tA\tB\tC\tD\tĐáp án\tGiải thích\tDịch\tMẹo\n' +
    'Dễ\tĐời sống hằng ngày\tif_present_simple\t"A: Are you coming?\nB: If it ____ sunny, I will join."\tis\twill be\twas\tbe\tA\tMệnh đề If dùng hiện tại đơn.\tNếu trời nắng, tôi sẽ tham gia.\tNhớ nối âm mượt.';
  const mcRes = parseBulkTsv(mcTsv, {
    topicId: 'cond_1',
    prefix: 'c1',
    mode: 'mc',
    existingItems: [],
    contextsMeta: ctxs,
  });
  assert.equal(mcRes.length, 1);
  assert.deepEqual(mcRes[0].errors, []);
  assert.equal(mcRes[0].item.source, 'manual');
  assert.equal(mcRes[0].item.context, 'daily_life');
  assert.equal(mcRes[0].item.difficulty, 'easy');
  assert.ok(mcRes[0].item.q.includes('\n'));

  // Order export -> re-parse
  const ordItem = createStarterItem({ id: 'cond_1', prefix: 'c1', nameVi: 'Loại 1' }, 'order');
  assert.equal(ordItem.source, 'manual');
  const ordTsv = exportItemsToTsv([ordItem], 'order', ctxs);
  const ordRes = parseBulkTsv(ordTsv, {
    topicId: 'cond_1',
    prefix: 'c1',
    mode: 'order',
    existingItems: [],
    contextsMeta: ctxs,
  });
  assert.equal(ordRes.length, 1);
  assert.deepEqual(ordRes[0].errors, []);

  // Fill
  const fillItem = createStarterItem({ id: 'cond_1', prefix: 'c1', nameVi: 'Loại 1' }, 'fill');
  assert.equal(fillItem.source, 'manual');
  const fillTsv = exportItemsToTsv([fillItem], 'fill', ctxs);
  const fillRes = parseBulkTsv(fillTsv, {
    topicId: 'cond_1',
    prefix: 'c1',
    mode: 'fill',
    existingItems: [],
    contextsMeta: ctxs,
  });
  assert.equal(fillRes.length, 1);
  assert.deepEqual(fillRes[0].errors, []);

  // Error
  const errItem = createStarterItem({ id: 'cond_1', prefix: 'c1', nameVi: 'Loại 1' }, 'error');
  assert.equal(errItem.source, 'manual');
  const errTsv = exportItemsToTsv([errItem], 'error', ctxs);
  const errRes = parseBulkTsv(errTsv, {
    topicId: 'cond_1',
    prefix: 'c1',
    mode: 'error',
    existingItems: [],
    contextsMeta: ctxs,
  });
  assert.equal(errRes.length, 1);
  assert.deepEqual(errRes[0].errors, []);
});

await test('buildXlsxBytes & parseXlsxBytes round-trip all 4 modes + multiline dialogue + DEFLATE sharedStrings', async () => {
  const ctxs = registry.contexts;
  for (const mode of ['mc', 'order', 'fill', 'error']) {
    const sample = createStarterItem({ id: 'cond_1', prefix: 'c1', nameVi: 'Loại 1' }, mode);
    if (mode === 'mc') {
      sample.q = 'A: Are you free tonight?\nB: If it ____ raining, I will walk over.';
      sample.opts = ['stops', 'will stop', 'stopped', 'stop'];
      sample.a = 'A';
      sample.exp = 'Mệnh đề If của điều kiện loại 1 dùng Hiện tại đơn.';
      sample.trans = 'Nếu trời tạnh mưa, tôi sẽ đi bộ sang.';
      sample.tip = "Người Mỹ hay nối 'walk over' mượt.";
    }
    const rows = exportItemsToRows([sample], mode, ctxs);
    const xlsxBytes = buildXlsxBytes(rows, { sheetName: `Dạng bài: ${mode}` });
    assert.ok(xlsxBytes instanceof Uint8Array && xlsxBytes.length > 500);
    // Must start with ZIP local file header magic PK\x03\x04
    assert.equal(xlsxBytes[0], 0x50);
    assert.equal(xlsxBytes[1], 0x4b);

    const parsedRows = await parseXlsxBytes(xlsxBytes);
    assert.equal(parsedRows.length, 2, `${mode}: header + 1 item row`);
    assert.deepEqual(parsedRows[0], rows[0]);

    const itemsParsed = parseBulkRows(parsedRows, {
      topicId: 'cond_1',
      prefix: 'c1',
      mode,
      existingItems: [],
      contextsMeta: ctxs,
    });
    assert.equal(itemsParsed.length, 1);
    assert.deepEqual(itemsParsed[0].errors, [], `${mode} xlsx parse errors`);
    assert.equal(itemsParsed[0].item.source, 'manual');
    if (mode === 'mc') {
      assert.ok(itemsParsed[0].item.q.includes('\n'), 'Preserves multiline dialogue in xlsx');
    }

    // Template rows also produce valid 2-row xlsx
    const tplBytes = buildXlsxBytes(getBulkTemplateRows(mode), { sheetName: mode });
    const tplParsed = await parseXlsxBytes(tplBytes);
    assert.equal(tplParsed.length, 2);
  }

  // Also test DEFLATE-compressed (method 8) ZIP + xl/sharedStrings.xml + rich-text <r><t>
  const enc = new TextEncoder();
  const makeDeflateZip = (files) => {
    const lfhParts = [];
    const cdParts = [];
    let offset = 0;
    for (const { name, text } of files) {
      const nameB = enc.encode(name);
      const rawB = enc.encode(text);
      const compB = new Uint8Array(zlib.deflateRawSync(rawB));
      const crcVal = zlib.crc32(rawB) >>> 0;

      const lfh = new Uint8Array(30 + nameB.length);
      const lv = new DataView(lfh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 8, true); // DEFLATE
      lv.setUint32(14, crcVal, true);
      lv.setUint32(18, compB.length, true);
      lv.setUint32(22, rawB.length, true);
      lv.setUint16(26, nameB.length, true);
      lfh.set(nameB, 30);
      lfhParts.push(lfh, compB);

      const cdh = new Uint8Array(46 + nameB.length);
      const cv = new DataView(cdh.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 8, true); // DEFLATE
      cv.setUint32(16, crcVal, true);
      cv.setUint32(20, compB.length, true);
      cv.setUint32(24, rawB.length, true);
      cv.setUint16(28, nameB.length, true);
      cv.setUint32(42, offset, true);
      cdh.set(nameB, 46);
      cdParts.push(cdh);
      offset += lfh.length + compB.length;
    }
    const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    const total = offset + cdSize + 22;
    const res = new Uint8Array(total);
    let pos = 0;
    for (const p of [...lfhParts, ...cdParts, eocd]) {
      res.set(p, pos);
      pos += p.length;
    }
    return res;
  };

  const deflateXlsx = makeDeflateZip([
    {
      name: 'xl/workbook.xml',
      text: '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      text: '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    },
    {
      name: 'xl/sharedStrings.xml',
      text: '<sst><si><t>Dễ</t></si><si><r><t>Đời sống </t></r><r><t>hằng ngày</t></r></si></sst>',
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      text: '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="inlineStr"><is><t>If it ____ today, we wait.</t></is></c></row></sheetData></worksheet>',
    },
  ]);

  const deflateRows = await parseXlsxBytes(deflateXlsx);
  assert.deepEqual(deflateRows, [['Dễ', 'Đời sống hằng ngày', '', 'If it ____ today, we wait.']]);
});

console.log('\n=== 3. Validator Rules ===');

await test('All conditional topic files (empty or populated) pass validateModeFile with 0 errors and 0 count/ratio warnings', () => {
  for (const tid of ['cond_1', 'cond_2', 'cond_mixed']) {
    const tmeta = registry.topics.find((t) => t.id === tid);
    const modePairs = {};
    for (const m of ['mc', 'order', 'fill', 'error']) {
      const p = payloads.get(`${tid}:${m}`);
      const res = validateModeFile(p.items, {
        topicId: tid,
        prefix: tmeta.prefix,
        mode: m,
        isLegacy: false,
      });
      assert.deepEqual(res.fileErrors, [], `${tid}:${m} should have 0 fileErrors`);
      assert.deepEqual(res.fileWarnings, [], `${tid}:${m} should have 0 50/500 warnings`);
      for (const r of res.itemResults) {
        assert.deepEqual(r.errors, [], `${tid}:${m}#${r.index + 1} item should have 0 errors`);
      }
      modePairs[m] = res.completedSentences;
    }
    const ov = checkCrossModeOverlaps(modePairs);
    assert.equal(ov.overlapCount, 0);
  }
});

await test('validateItem catches schema, linguistic, multiset, substitution, and word_type optHints errors', () => {
  const badMc = {
    id: 'c1_mc_0001',
    type: 'mc',
    tag: 'cond_1',
    subskill: 'badSubskill',
    context: 'daily_life',
    difficulty: 'easy',
    source: 'generated',
    q: 'If it ___ rain, we gonna go.',
    opts: ['a', 'a', 'c', 'All of the above'],
    a: 'A',
    exp: 'no diacritics here',
    trans: 'ok',
  };
  const r1 = validateItem(badMc, { topicId: 'cond_1', prefix: 'c1', mode: 'mc' });
  assert.ok(r1.errors.length >= 5);

  const badOrder = {
    id: 'c1_order_0001',
    type: 'order',
    tag: 'cond_1',
    subskill: 'core_usage',
    context: 'daily_life',
    difficulty: 'easy',
    source: 'authored',
    tokens: ['if', 'you', 'go', 'now'],
    a: 'If you leave now, I will wait.',
    exp: 'Câu giải thích tiếng Việt có dấu.',
    trans: 'Dịch nghĩa tiếng Việt.',
  };
  const r2 = validateItem(badOrder, { topicId: 'cond_1', prefix: 'c1', mode: 'order' });
  assert.ok(r2.errors.some((e) => e.includes('thẻ từ')));

  const badErr = {
    id: 'c1_error_0001',
    type: 'error',
    tag: 'cond_1',
    subskill: 'core_usage',
    context: 'daily_life',
    difficulty: 'easy',
    source: 'authored',
    q: 'If [A:he] [B:will come] [C:today], [D:tell me].',
    opts: ['he', 'will come', 'today', 'tell me'],
    a: 'B',
    correction: 'comes',
    correctedSentence: 'If he will come today, tell me.',
    exp: 'Giải thích tiếng Việt đầy đủ.',
    trans: 'Dịch tiếng Việt.',
  };
  const r3 = validateItem(badErr, { topicId: 'cond_1', prefix: 'c1', mode: 'error' });
  assert.ok(r3.errors.some((e) => e.includes('chưa khớp')));

  const wtSample = payloads.get('word_type:mc').items[0];
  const wtOk = validateItem(wtSample, { topicId: 'word_type', prefix: 'wt', mode: 'mc' });
  assert.deepEqual(wtOk.errors, []);

  const wtMissingHints = { ...wtSample };
  delete wtMissingHints.optHints;
  const wtBad = validateItem(wtMissingHints, { topicId: 'word_type', prefix: 'wt', mode: 'mc' });
  assert.ok(wtBad.errors.some((e) => e.includes('gợi ý từ loại')));

  // Legacy topic with 0 curated items is still allowed (curated items can be deleted)
  const legacyNoCurated = validateModeFile(
    [createStarterItem({ id: 'present_simple', prefix: 'ps', nameVi: 'Hiện tại đơn' }, 'mc')],
    { topicId: 'present_simple', prefix: 'ps', mode: 'mc', isLegacy: true }
  );
  assert.deepEqual(legacyNoCurated.fileErrors, []);
});

await test('0-item empty modes pass validateModeFile cleanly and emit available:false in manifest', () => {
  const emptyRes = validateModeFile([], {
    topicId: 'cond_1',
    prefix: 'c1',
    mode: 'fill',
    isLegacy: false,
  });
  assert.deepEqual(emptyRes.fileErrors, []);
  assert.deepEqual(emptyRes.fileWarnings, []);
  assert.equal(emptyRes.stats.count, 0);

  const partialPayloads = new Map(payloads);
  partialPayloads.set('cond_1:mc', {
    topic: 'cond_1',
    mode: 'mc',
    schemaVersion: 2,
    items: [createStarterItem({ id: 'cond_1', prefix: 'c1', nameVi: 'Câu điều kiện loại 1' }, 'mc')],
  });
  partialPayloads.set('cond_1:fill', { topic: 'cond_1', mode: 'fill', schemaVersion: 2, items: [] });
  const partialManifest = buildManifestFromData(registry, partialPayloads, {
    updatedAt: diskManifest.updatedAt,
  });
  const c1Topic = partialManifest.topics.find((t) => t.id === 'cond_1');
  assert.equal(c1Topic.modes.mc.available, true);
  assert.equal(c1Topic.modes.mc.count, 1);
  assert.equal(c1Topic.modes.fill.available, false);
  assert.equal(c1Topic.modes.fill.count, 0);
});

console.log('\n========================================');
console.log(`STUDIO TESTS: ${passed} passed, ${failed} failed`);
console.log('========================================');
if (failed > 0) process.exitCode = 1;
