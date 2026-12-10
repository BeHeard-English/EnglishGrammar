/**
 * grader.js — Text normalization, contraction expansion, UK/US equivalences, and quiz grading.
 * Pure ES module: safe to import in Node.js without a browser DOM.
 */

import { resolveAnswerIndex } from './db-loader.js';

const LETTERS = ['A', 'B', 'C', 'D'];

const UK_US_MAP = Object.freeze({
  gotten: 'got',
  travelled: 'traveled',
  travelling: 'traveling',
  traveller: 'traveler',
  travellers: 'travelers',
  cancelled: 'canceled',
  cancelling: 'canceling',
  learnt: 'learned',
  burnt: 'burned',
  dreamt: 'dreamed',
  spelt: 'spelled',
  colour: 'color',
  colours: 'colors',
  coloured: 'colored',
  colourful: 'colorful',
  favourite: 'favorite',
  favourites: 'favorites',
  neighbour: 'neighbor',
  neighbours: 'neighbors',
  neighbourhood: 'neighborhood',
  further: 'farther',
  furthest: 'farthest',
  practise: 'practice',
  practised: 'practiced',
  practising: 'practicing',
  organise: 'organize',
  organised: 'organized',
  organising: 'organizing',
  realise: 'realize',
  realised: 'realized',
  recognise: 'recognize',
  recognised: 'recognized',
  theatre: 'theater',
  centre: 'center',
  metre: 'meter',
  kilometre: 'kilometer',
  honour: 'honor',
  flavour: 'flavor',
  humour: 'humor',
  behaviour: 'behavior',
  grey: 'gray',
  programme: 'program',
  catalogue: 'catalog',
  cheque: 'check',
});

const UK_US_REGEX = new RegExp(
  `\\b(${Object.keys(UK_US_MAP).join('|')})\\b`,
  'gi'
);

/**
 * Normalizes quotes/apostrophes, lowercases, strips punctuation (optionally keeping straight '),
 * collapses whitespace, and trims.
 * Preserves trailing apostrophes on plural possessives (e.g., "parents'", "teachers'") when keepApostrophe is true.
 */
export function normalizeText(str, { keepApostrophe = false } = {}) {
  if (str === null || str === undefined) return '';
  let text = String(str)
    .replace(/[’‘ʼ`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .toLowerCase();

  if (keepApostrophe) {
    // Strip wrapping single quotes only if they start a word (e.g. 'stewardess'), keeping trailing plural possessive s'
    text = text.replace(/(^|[\s(\["])'(?=[\p{L}\p{N}])/gu, '$1');
    // Keep letters, numbers, straight apostrophe, hyphen, and spaces
    text = text.replace(/[^\p{L}\p{N}'\- ]+/gu, ' ');
    // Remove standalone apostrophes surrounded by spaces
    text = text.replace(/(^|\s)'+(?=\s|$)/g, '$1');
  } else {
    text = text.replace(/[^\p{L}\p{N}\- ]+/gu, ' ');
  }

  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Safely expands unambiguous English contractions.
 * Intentionally does NOT expand `'s` (protects possessives like "Tom's", "James's", "boss's")
 * and does NOT expand `'d` (ambiguous between "had" and "would").
 */
export function expandContractions(str) {
  if (str === null || str === undefined) return '';
  let text = String(str).replace(/[’‘ʼ`]/g, "'").toLowerCase();

  text = text
    .replace(/\bwon't\b/g, 'will not')
    .replace(/\bshan't\b/g, 'shall not')
    .replace(/\bcan't\b/g, 'cannot')
    .replace(/\bcan\s+not\b/g, 'cannot')
    .replace(/\b([a-z]+)n't\b/g, '$1 not')
    .replace(/\b([a-z]+)'ll\b/g, '$1 will')
    .replace(/\b([a-z]+)'re\b/g, '$1 are')
    .replace(/\b([a-z]+)'ve\b/g, '$1 have')
    .replace(/\bi'm\b/g, 'i am');

  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Normalizes common UK/US spelling & participle variants to a single canonical form.
 */
export function normalizeUkUs(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(UK_US_REGEX, (match) => {
      const mapped = UK_US_MAP[match.toLowerCase()];
      return mapped || match.toLowerCase();
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalFill(str) {
  return normalizeUkUs(
    expandContractions(normalizeText(str, { keepApostrophe: true }))
  );
}

function canonicalOrder(str) {
  return normalizeText(str, { keepApostrophe: true });
}

export function formatOrderTokens(tokens) {
  if (!Array.isArray(tokens)) return String(tokens || '').trim();
  let out = '';
  for (const raw of tokens) {
    const t = String(raw || '').trim();
    if (!t) continue;
    if (!out) {
      out = t;
    } else if (/^[?!.,;:]$/.test(t)) {
      out += t;
    } else {
      out += ` ${t}`;
    }
  }
  return out;
}

export function gradeItem(item, userAnswer) {
  if (!item || typeof item !== 'object') {
    throw new Error('Không thể chấm điểm câu hỏi không hợp lệ.');
  }

  const base = {
    id: item.id,
    tag: item.tag,
    type: item.type,
    item,
  };

  if (item.type === 'mc' || item.type === 'error') {
    const expectedIndex =
      typeof item.correctIndex === 'number'
        ? item.correctIndex
        : resolveAnswerIndex(
            typeof item.answerIndex === 'number' ? item.answerIndex : item.a
          );
    const expectedLetter = item.correctLetter || LETTERS[expectedIndex] || 'A';
    const opts = Array.isArray(item.displayOpts) ? item.displayOpts : item.opts || [];
    const expectedText = opts[expectedIndex] ?? '';

    const isAnswered =
      typeof userAnswer === 'number' &&
      Number.isInteger(userAnswer) &&
      userAnswer >= 0 &&
      userAnswer < opts.length;

    if (!isAnswered) {
      return {
        ...base,
        correct: false,
        answered: false,
        unanswered: true,
        userAnswer: null,
        userText: '',
        expectedIndex,
        expectedLetter,
        expectedAnswer: expectedLetter,
        expectedText,
      };
    }

    return {
      ...base,
      correct: userAnswer === expectedIndex,
      answered: true,
      unanswered: false,
      userAnswer,
      userText: opts[userAnswer] ?? '',
      expectedIndex,
      expectedLetter,
      expectedAnswer: expectedLetter,
      expectedText,
    };
  }

  if (item.type === 'order') {
    const isArray = Array.isArray(userAnswer);
    const rawStr = isArray
      ? userAnswer.map((t) => String(t ?? '').trim()).filter(Boolean).join(' ')
      : typeof userAnswer === 'string'
      ? userAnswer
      : '';

    if (!rawStr.trim()) {
      return {
        ...base,
        correct: false,
        answered: false,
        unanswered: true,
        userAnswer: isArray ? [] : '',
        userText: '',
        expectedAnswer: item.a,
      };
    }

    const userNorm = canonicalOrder(rawStr);
    const candidates = [item.a, ...(Array.isArray(item.altAnswers) ? item.altAnswers : [])];
    const correct = candidates.some((cand) => canonicalOrder(cand) === userNorm);

    return {
      ...base,
      correct,
      answered: true,
      unanswered: false,
      userAnswer: isArray ? [...userAnswer] : rawStr,
      userText: isArray ? formatOrderTokens(userAnswer) : rawStr.trim(),
      expectedAnswer: item.a,
    };
  }

  if (item.type === 'fill') {
    const rawStr = typeof userAnswer === 'string' ? userAnswer : '';
    if (!rawStr.trim()) {
      return {
        ...base,
        correct: false,
        answered: false,
        unanswered: true,
        userAnswer: '',
        userText: '',
        expectedAnswer: item.a,
      };
    }

    const userNorm = canonicalFill(rawStr);
    const candidates = [item.a, ...(Array.isArray(item.altAnswers) ? item.altAnswers : [])];
    const correct = candidates.some((cand) => {
      if (canonicalFill(cand) === userNorm) return true;
      // Exact normalized fallback without expansion (extra safety for unusual apostrophes)
      return (
        normalizeText(cand, { keepApostrophe: true }) ===
        normalizeText(rawStr, { keepApostrophe: true })
      );
    });

    return {
      ...base,
      correct,
      answered: true,
      unanswered: false,
      userAnswer: rawStr,
      userText: rawStr.trim(),
      expectedAnswer: item.a,
    };
  }

  return {
    ...base,
    correct: false,
    answered: false,
    unanswered: true,
    userAnswer: null,
    userText: '',
    expectedAnswer: item.a ?? '',
  };
}

export function gradeQuiz(items = [], answersMap = {}) {
  const list = Array.isArray(items) ? items : [];
  const isMap = answersMap instanceof Map;

  let correct = 0;
  let wrong = 0;
  let unanswered = 0;
  const byTopic = {};
  const byMode = {};
  const results = [];

  for (const item of list) {
    const ans = isMap
      ? answersMap.get(item.id)
      : answersMap && Object.prototype.hasOwnProperty.call(answersMap, item.id)
      ? answersMap[item.id]
      : undefined;

    const r = gradeItem(item, ans);
    results.push(r);

    if (!byTopic[item.tag]) {
      byTopic[item.tag] = { correct: 0, wrong: 0, unanswered: 0, total: 0, percent: 0 };
    }
    if (!byMode[item.type]) {
      byMode[item.type] = { correct: 0, wrong: 0, unanswered: 0, total: 0, percent: 0 };
    }

    byTopic[item.tag].total += 1;
    byMode[item.type].total += 1;

    if (r.unanswered) {
      unanswered += 1;
      byTopic[item.tag].unanswered += 1;
      byMode[item.type].unanswered += 1;
    } else if (r.correct) {
      correct += 1;
      byTopic[item.tag].correct += 1;
      byMode[item.type].correct += 1;
    } else {
      wrong += 1;
      byTopic[item.tag].wrong += 1;
      byMode[item.type].wrong += 1;
    }
  }

  for (const bucket of [...Object.values(byTopic), ...Object.values(byMode)]) {
    bucket.percent =
      bucket.total === 0 ? 0 : Math.round((bucket.correct / bucket.total) * 100);
  }

  const total = list.length;
  const percent = total === 0 ? 0 : Math.round((correct / total) * 100);

  return {
    score: correct,
    correct,
    wrong,
    unanswered,
    total,
    percent,
    byTopic,
    byMode,
    results,
  };
}
