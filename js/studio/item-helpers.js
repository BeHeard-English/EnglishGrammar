/**
 * item-helpers.js — Smart authoring helpers & Excel/Sheets TSV bulk import/export
 * for Be Heard Grammar Studio. Pure ES module (no DOM dependency).
 */

import {
  ANSWER_LETTERS,
  ORDER_ABBREVIATIONS,
  buildErrorSubstitution,
  isAllowedCapitalizedOrderToken,
  normalizeApostrophes,
  normalizeSentence,
  validateItem,
} from './validator.js';

export function normalizeBlankMarkers(text) {
  return String(text ?? '').replace(/_{3,}/g, '____');
}

export function normalizeSubskill(val) {
  return slugifyTopicId(val) || 'core_usage';
}

export function slugifyTopicId(str) {
  const cleaned = String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');
  if (!cleaned) return '';
  return /^[0-9]/.test(cleaned) ? `t_${cleaned}` : cleaned;
}

export function suggestTopicPrefix(nameEn, existingPrefixes = []) {
  const taken = new Set(Array.from(existingPrefixes, (p) => String(p).toLowerCase()));
  const words = String(nameEn ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const candidates = [];
  if (words.length >= 2) {
    candidates.push(words.map((w) => w[0]).join('').slice(0, 4));
    candidates.push((words[0].slice(0, 2) + words[1][0]).slice(0, 4));
    candidates.push((words[0][0] + words[1].slice(0, 2)).slice(0, 4));
  }
  if (words.length >= 1) {
    candidates.push(words[0].slice(0, 3));
    candidates.push(words[0].slice(0, 4));
    candidates.push(words[0].slice(0, 2));
  }

  for (const cand of candidates) {
    const clean = cand.replace(/[^a-z0-9]/g, '');
    if (clean.length >= 2 && !taken.has(clean)) return clean;
  }

  const base = (candidates[0] || 'tp').replace(/[^a-z0-9]/g, '').slice(0, 3) || 'tp';
  for (let i = 1; i <= 99; i += 1) {
    const alt = `${base}${i}`;
    if (!taken.has(alt)) return alt;
  }
  return `${base}x`;
}

export function nextItemId(prefix, mode, items = []) {
  const re = new RegExp(`^${prefix}_${mode}_([0-9]+)$`);
  let maxNum = 0;
  for (const it of items) {
    const id = typeof it?.id === 'string' ? it.id : '';
    const m = re.exec(id);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}_${mode}_${String(maxNum + 1).padStart(4, '0')}`;
}

function shuffleDistinct(arr, rng = Math.random) {
  const copy = [...arr];
  if (copy.length < 2) return copy;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    const unchanged = copy.every((val, idx) => val === arr[idx]);
    if (!unchanged) return copy;
  }
  // Deterministic fallback swap if random tries matched
  [copy[0], copy[copy.length - 1]] = [copy[copy.length - 1], copy[0]];
  return copy;
}

/**
 * Splits a natural English sentence into single-word tokens compliant with validate_db.py.
 */
export function tokenizeOrderSentence(sentence, { shuffle = false, rng = Math.random } = {}) {
  const cleaned = normalizeApostrophes(String(sentence ?? '').trim());
  if (!cleaned) return [];

  const rawWords = cleaned.split(/\s+/);
  const tokens = [];

  for (let idx = 0; idx < rawWords.length; idx += 1) {
    let w = rawWords[idx].replace(/^["'\u201c\u2018([]+/, '').replace(/["'\u201d)\]]+$/, '');
    if (!w) continue;

    // Preserve standalone ? or !
    if (w === '?' || w === '!') {
      tokens.push(w);
      continue;
    }

    // Separate trailing ? or ! from last word
    const trailingMarks = [];
    while (w.length > 1 && (w.endsWith('?') || w.endsWith('!'))) {
      trailingMarks.push(w[w.length - 1]);
      w = w.slice(0, -1);
    }

    // Strip comma/semicolon/colon; strip period unless known abbreviation
    w = w.replace(/[,;:]+$/, '');
    if (w.endsWith('.') && !ORDER_ABBREVIATIONS.has(w.toLowerCase())) {
      w = w.slice(0, -1);
    }

    if (w) {
      if (
        idx === 0 &&
        /^[A-Z]/.test(w) &&
        !isAllowedCapitalizedOrderToken(w, cleaned)
      ) {
        w = w[0].toLowerCase() + w.slice(1);
      }
      tokens.push(w);
    }

    for (let i = trailingMarks.length - 1; i >= 0; i -= 1) {
      tokens.push(trailingMarks[i]);
    }
  }

  return shuffle ? shuffleDistinct(tokens, rng) : tokens;
}

export function extractErrorMarkers(q) {
  const str = String(q ?? '');
  const re = /\[([A-Z]):([^\]]*)\]/g;
  const matches = [];
  let m;
  while ((m = re.exec(str)) !== null) {
    matches.push({ letter: m[1], text: m[2] });
  }
  const letters = matches.map((x) => x.letter);
  if (letters.join(',') !== 'A,B,C,D') {
    return {
      ok: false,
      markers: {},
      opts: ['', '', '', ''],
      error: 'Câu cần có đủ 4 cụm [A:...], [B:...], [C:...], [D:...] đúng thứ tự.',
    };
  }
  const markers = {};
  for (const item of matches) markers[item.letter] = item.text;
  return {
    ok: true,
    markers,
    opts: matches.map((x) => x.text),
    error: null,
  };
}

export function buildErrorCorrectedSentence(q, answerLetter, correction) {
  return buildErrorSubstitution(q, answerLetter, correction);
}

export function createStarterItem(topic, mode, existingItems = []) {
  const prefix = topic?.prefix || 'tp';
  const tag = topic?.id || 'topic';
  const nameVi = topic?.nameVi || tag;
  const id = nextItemId(prefix, mode, existingItems);
  const base = {
    id,
    type: mode,
    tag,
    subskill: 'core_usage',
    context: 'daily_life',
    difficulty: 'easy',
    source: 'manual',
  };

  if (mode === 'mc') {
    return {
      ...base,
      q: 'Sample sentence for ____ practice.',
      opts: ['option A', 'option B', 'option C', 'option D'],
      a: 'A',
      exp: `Giải thích mẫu cho chủ đề ${nameVi} — hãy thay bằng câu hỏi và giải thích thật.`,
      trans: 'Câu dịch nghĩa tiếng Việt mẫu.',
    };
  }
  if (mode === 'order') {
    const a = 'Sample sentence for word order.';
    return {
      ...base,
      tokens: tokenizeOrderSentence(a, { shuffle: true }),
      a,
      exp: `Giải thích mẫu cho chủ đề ${nameVi} — hãy thay bằng câu sắp xếp thật.`,
      trans: 'Câu dịch nghĩa tiếng Việt mẫu.',
    };
  }
  if (mode === 'fill') {
    return {
      ...base,
      q: 'They ____ English every morning.',
      hint: 'study',
      a: 'study',
      exp: `Giải thích mẫu cho chủ đề ${nameVi} — hãy thay bằng câu điền từ thật.`,
      trans: 'Câu dịch nghĩa tiếng Việt mẫu.',
    };
  }
  const errQ = 'She [A:go] to [B:the library] [C:every] [D:afternoon].';
  return {
    ...base,
    q: errQ,
    opts: ['go', 'the library', 'every', 'afternoon'],
    a: 'A',
    correction: 'goes',
    correctedSentence: buildErrorCorrectedSentence(errQ, 'A', 'goes'),
    exp: `Giải thích mẫu cho chủ đề ${nameVi} — hãy thay bằng câu tìm lỗi sai thật.`,
    trans: 'Câu dịch nghĩa tiếng Việt mẫu.',
  };
}

const DIFF_ALIAS_MAP = new Map([
  ['easy', 'easy'],
  ['dễ', 'easy'],
  ['de', 'easy'],
  ['a1', 'easy'],
  ['medium', 'medium'],
  ['vừa', 'medium'],
  ['vua', 'medium'],
  ['trung bình', 'medium'],
  ['a2', 'medium'],
  ['hard', 'hard'],
  ['khó', 'hard'],
  ['kho', 'hard'],
  ['b1', 'hard'],
]);

function resolveDifficultyAlias(val) {
  const key = String(val ?? '').trim().toLowerCase();
  return DIFF_ALIAS_MAP.get(key) || key;
}

function buildContextAliasMap(contextsMeta = []) {
  const map = new Map();
  for (const c of contextsMeta) {
    if (!c || !c.id) continue;
    map.set(c.id.toLowerCase(), c.id);
    if (c.nameVi) map.set(c.nameVi.trim().toLowerCase(), c.id);
    if (c.name) map.set(c.name.trim().toLowerCase(), c.id);
  }
  return map;
}

/**
 * Parses clipboard TSV (Excel / Google Sheets) supporting quoted multiline cells.
 */
export function parseTsvRows(rawText) {
  const text = String(rawText ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === '\t') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

const BULK_COLUMNS = {
  mc: [
    'Độ khó',
    'Ngữ cảnh',
    'Nhóm kiến thức nhỏ',
    'Câu hỏi (chứa ____)',
    'Đáp án A',
    'Đáp án B',
    'Đáp án C',
    'Đáp án D',
    'Đáp án đúng (A-D)',
    'Giải thích (TV)',
    'Dịch nghĩa (TV)',
    'Mẹo phát âm & sử dụng (tùy chọn)',
  ],
  order: [
    'Độ khó',
    'Ngữ cảnh',
    'Nhóm kiến thức nhỏ',
    'Câu đáp án hoàn chỉnh',
    'Đáp án thay thế (cách nhau |)',
    'Giải thích (TV)',
    'Dịch nghĩa (TV)',
    'Mẹo phát âm & sử dụng (tùy chọn)',
  ],
  fill: [
    'Độ khó',
    'Ngữ cảnh',
    'Nhóm kiến thức nhỏ',
    'Câu hỏi (chứa ____)',
    'Từ gợi ý',
    'Đáp án đúng',
    'Đáp án thay thế (cách nhau |)',
    'Giải thích (TV)',
    'Dịch nghĩa (TV)',
    'Mẹo phát âm & sử dụng (tùy chọn)',
  ],
  error: [
    'Độ khó',
    'Ngữ cảnh',
    'Nhóm kiến thức nhỏ',
    'Câu có [A:...] [B:...] [C:...] [D:...]',
    'Vị trí sai (A-D)',
    'Sửa thành',
    'Giải thích (TV)',
    'Dịch nghĩa (TV)',
    'Mẹo phát âm & sử dụng (tùy chọn)',
  ],
};

export function getBulkColumns(mode) {
  return BULK_COLUMNS[mode] || [];
}

export function getBulkTemplateRows(mode) {
  const cols = getBulkColumns(mode);
  const sampleByMode = {
    mc: [
      'Dễ',
      'Đời sống hằng ngày',
      'if_present_simple',
      'If it ____ tomorrow, we will stay home.',
      'rains',
      'will rain',
      'rained',
      'raining',
      'A',
      'Câu điều kiện loại 1 dùng Hiện tại đơn trong mệnh đề If.',
      'Nếu ngày mai trời mưa, chúng tôi sẽ ở nhà.',
      "Trong tiếng Mỹ, 'we will' thường rút gọn thành 'we'll'.",
    ],
    order: [
      'Dễ',
      'Du lịch & Sân bay',
      'if_first_pos',
      'If you leave now, you will catch the train.',
      'You will catch the train if you leave now.',
      'Câu điều kiện loại 1: If + Hiện tại đơn, S + will + V.',
      'Nếu bạn đi ngay bây giờ, bạn sẽ bắt kịp chuyến tàu.',
      '',
    ],
    fill: [
      'Vừa',
      'Học tập & Giảng đường',
      'if_present_simple',
      'If Maya ____ early, she will review the slides.',
      'arrive',
      'arrives',
      '',
      'Chủ ngữ số ít Maya chia Hiện tại đơn thành arrives.',
      'Nếu Maya đến sớm, cô ấy sẽ xem lại bài chiếu.',
      '',
    ],
    error: [
      'Dễ',
      'Đời sống hằng ngày',
      'if_present_simple',
      'If [A:the train] [B:will arrive] late, we [C:will take] [D:a taxi].',
      'B',
      'arrives',
      'Không dùng will trong mệnh đề If của câu điều kiện loại 1.',
      'Nếu tàu đến trễ, tụi mình sẽ bắt taxi.',
      '',
    ],
  };
  const rows = [cols];
  if (sampleByMode[mode]) rows.push(sampleByMode[mode]);
  return rows;
}

export function getBulkTemplateTsv(mode) {
  return getBulkTemplateRows(mode)
    .map((r) => r.join('\t'))
    .join('\n');
}

function isHeaderRow(cells, mode) {
  const first = String(cells[0] ?? '').trim().toLowerCase();
  return (
    first === 'độ khó' ||
    first === 'difficulty' ||
    first === 'do kho' ||
    String(cells[3] ?? '').trim().toLowerCase().startsWith('câu ')
  );
}

/**
 * Converts parsed 2D table rows (from Excel .xlsx or TSV paste) into validated Studio items.
 */
export function parseBulkRows(
  rows,
  { topicId, prefix, mode, existingItems = [], contextsMeta = [], rng = Math.random }
) {
  if (!Array.isArray(rows) || rows.length === 0) return [];

  const ctxMap = buildContextAliasMap(contextsMeta);
  const startOffset = isHeaderRow(rows[0], mode) ? 1 : 0;
  const virtualList = [...existingItems];
  const seenPrimary = new Set(
    existingItems.map((it) =>
      normalizeSentence(mode === 'order' ? it.a : mode === 'error' ? it.correctedSentence : it.q)
    )
  );

  const results = [];
  for (let r = startOffset; r < rows.length; r += 1) {
    const rawCells = Array.isArray(rows[r]) ? rows[r] : [];
    const cells = rawCells.map((c) => String(c ?? '').trim());
    if (cells.every((c) => c === '')) continue;

    const id = nextItemId(prefix, mode, virtualList);
    const diff = resolveDifficultyAlias(cells[0] || 'easy');
    const ctxRaw = (cells[1] || 'daily_life').toLowerCase();
    const context = ctxMap.get(ctxRaw) || cells[1] || 'daily_life';
    const subskill = normalizeSubskill(cells[2] || 'core_usage');

    let item = {
      id,
      type: mode,
      tag: topicId,
      subskill,
      context,
      difficulty: diff,
      source: 'manual',
    };

    if (mode === 'mc') {
      item.q = normalizeBlankMarkers(cells[3] || '');
      item.opts = [cells[4] || '', cells[5] || '', cells[6] || '', cells[7] || ''];
      item.a = (cells[8] || 'A').toUpperCase();
      item.exp = cells[9] || '';
      item.trans = cells[10] || '';
      if (cells[11]) item.tip = cells[11];
    } else if (mode === 'order') {
      const ans = cells[3] || '';
      item.tokens = tokenizeOrderSentence(ans, { shuffle: true, rng });
      item.a = ans;
      const alts = (cells[4] || '')
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (alts.length > 0) item.altAnswers = alts;
      item.exp = cells[5] || '';
      item.trans = cells[6] || '';
      if (cells[7]) item.tip = cells[7];
    } else if (mode === 'fill') {
      item.q = normalizeBlankMarkers(cells[3] || '');
      item.hint = cells[4] || '';
      item.a = cells[5] || '';
      const alts = (cells[6] || '')
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (alts.length > 0) item.altAnswers = alts;
      item.exp = cells[7] || '';
      item.trans = cells[8] || '';
      if (cells[9]) item.tip = cells[9];
    } else if (mode === 'error') {
      const q = cells[3] || '';
      const ansLetter = (cells[4] || 'A').toUpperCase();
      const correction = cells[5] || '';
      const extracted = extractErrorMarkers(q);
      item.q = q;
      item.opts = extracted.opts;
      item.a = ansLetter;
      item.correction = correction;
      item.correctedSentence = buildErrorCorrectedSentence(q, ansLetter, correction);
      item.exp = cells[6] || '';
      item.trans = cells[7] || '';
      if (cells[8]) item.tip = cells[8];
    }

    const check = validateItem(item, { topicId, prefix, mode });
    const errs = [...check.errors];
    const primaryKey = normalizeSentence(
      mode === 'order' ? item.a : mode === 'error' ? item.correctedSentence : item.q
    );
    if (primaryKey && seenPrimary.has(primaryKey)) {
      errs.push('Câu này bị trùng với câu đã có trong kho hoặc trong danh sách đang dán.');
    } else if (primaryKey) {
      seenPrimary.add(primaryKey);
    }

    if (errs.length === 0) {
      virtualList.push(item);
    }

    results.push({
      rowNum: r + 1,
      item,
      errors: errs,
      warnings: check.warnings,
    });
  }

  return results;
}

/**
 * Converts pasted Excel/Google Sheets TSV rows into validated Studio items.
 */
export function parseBulkTsv(rawText, options) {
  const rows = parseTsvRows(rawText);
  return parseBulkRows(rows, options);
}

function escapeTsvCell(val) {
  const s = String(val ?? '');
  if (/[\t\n"]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const DIFF_VI_EXPORT = { easy: 'Dễ', medium: 'Vừa', hard: 'Khó' };

export function exportItemsToRows(items, mode, contextsMeta = []) {
  const ctxNameById = new Map(contextsMeta.map((c) => [c.id, c.nameVi || c.id]));
  const rows = [getBulkColumns(mode)];

  for (const it of items || []) {
    const diff = DIFF_VI_EXPORT[it.difficulty] || it.difficulty || '';
    const ctx = ctxNameById.get(it.context) || it.context || '';
    const sub = it.subskill || '';

    if (mode === 'mc') {
      rows.push([
        diff,
        ctx,
        sub,
        it.q || '',
        it.opts?.[0] || '',
        it.opts?.[1] || '',
        it.opts?.[2] || '',
        it.opts?.[3] || '',
        it.a || '',
        it.exp || '',
        it.trans || '',
        it.tip || '',
      ]);
    } else if (mode === 'order') {
      rows.push([
        diff,
        ctx,
        sub,
        it.a || '',
        Array.isArray(it.altAnswers) ? it.altAnswers.join(' | ') : '',
        it.exp || '',
        it.trans || '',
        it.tip || '',
      ]);
    } else if (mode === 'fill') {
      rows.push([
        diff,
        ctx,
        sub,
        it.q || '',
        it.hint || '',
        it.a || '',
        Array.isArray(it.altAnswers) ? it.altAnswers.join(' | ') : '',
        it.exp || '',
        it.trans || '',
        it.tip || '',
      ]);
    } else if (mode === 'error') {
      rows.push([
        diff,
        ctx,
        sub,
        it.q || '',
        it.a || '',
        it.correction || '',
        it.exp || '',
        it.trans || '',
        it.tip || '',
      ]);
    }
  }

  return rows;
}

export function exportItemsToTsv(items, mode, contextsMeta = []) {
  return exportItemsToRows(items, mode, contextsMeta)
    .map((r) => r.map(escapeTsvCell).join('\t'))
    .join('\n');
}
