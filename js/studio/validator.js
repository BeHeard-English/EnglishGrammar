/**
 * validator.js — Pure JS Schema v2 & Linguistic QA Validator for Grammar Studio.
 * Aligns with scripts/validate_db.py while returning friendly Vietnamese messages
 * for non-technical teachers. No DOM dependency.
 */

export const ALLOWED_CONTEXTS = new Set([
  'daily_life',
  'family_friends',
  'food_cafe',
  'work_online',
  'study_campus',
  'travel_airport',
  'shopping',
  'health_sports',
  'weather_weekend',
  'entertainment',
]);

export const DIFFICULTIES = ['easy', 'medium', 'hard'];
export const ALLOWED_SOURCES = new Set(['curated', 'authored', 'manual']);
export const ANSWER_LETTERS = ['A', 'B', 'C', 'D'];

const COMMON_REQUIRED = [
  'id',
  'type',
  'tag',
  'subskill',
  'context',
  'difficulty',
  'source',
  'exp',
  'trans',
];
const COMMON_OPTIONAL = ['tip', 'patternId', 'conceptId'];
const MODE_REQUIRED_KEYS = {
  mc: ['q', 'opts', 'a'],
  order: ['tokens', 'a'],
  fill: ['q', 'hint', 'a'],
  error: ['q', 'opts', 'a', 'correction', 'correctedSentence'],
};
const MODE_ALLOWED_KEYS = {
  mc: new Set([...COMMON_REQUIRED, ...COMMON_OPTIONAL, 'q', 'opts', 'a', 'optHints']),
  order: new Set([...COMMON_REQUIRED, ...COMMON_OPTIONAL, 'tokens', 'a', 'altAnswers']),
  fill: new Set([...COMMON_REQUIRED, ...COMMON_OPTIONAL, 'q', 'hint', 'posHint', 'a', 'altAnswers']),
  error: new Set([
    ...COMMON_REQUIRED,
    ...COMMON_OPTIONAL,
    'q',
    'opts',
    'a',
    'correction',
    'correctedSentence',
  ]),
};

const RE_SNAKE_CASE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const RE_LONG_BLANK = /_{5,}/;
const RE_ODD_BLANK = /(?<!_)___(?!_)/;
const RE_DIALOGUE_A = /^\s*A:\s*\S/m;
const RE_DIALOGUE_B = /^\s*B:\s*\S/m;
const RE_ERROR_MARKER = /\[([A-Z]):([^\]]*)\]/g;
const RE_LEAKED_POS =
  /\(\s*(?:n|v|adj|adv|noun|verb|adjective|adverb|prep|preposition|conj|conjunction|pron|pronoun|det|determiner)\.?\s*\)/i;
const RE_META_OPTION =
  /^(?:(?:all|none)\s+of\s+the\s+above|(?:all|none)\s+(?:are|is)\s+(?:correct|right|true|wrong)|(?:both|either|neither)\s+[A-Da-d]\s+(?:and|or|nor)\s+[A-Da-d](?:\s+(?:are|is)\s+correct)?|[A-D](?:\s*,\s*[A-D])*\s+(?:and|or|&|\/)\s+[A-D]|[A-D]\s*\/\s*[A-D]|no\s+error)\.?$/i;

const VI_DIACRITIC_CHARS =
  'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ' +
  'ÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ';
const RE_VI_DIACRITIC = new RegExp(`[${VI_DIACRITIC_CHARS}]`);

const ENGLISH_ACCENTED_LOANWORDS = new Set([
  'café', 'cafés', 'résumé', 'résumés', 'naïve', 'fiancé', 'fiancée',
  'cliché', 'clichés', 'entrée', 'entrées', 'sauté', 'sautéed', 'déjà',
  'protégé', 'touché', 'façade', 'jalapeño', 'jalapeños', 'piñata',
  'soiree', 'soirée', 'crème', 'brûlée', 'latte', 'château',
]);

const RE_BRACES = /\{[^{}]*\}/;
const RE_CODE_ARTIFACT = /\b(?:undefined|null|NaN|TODO|FIXME|TBD)\b/;
const RE_MID_NONE = /(?<=[a-z,;])\s+None\b|^None$/;
const RE_DOUBLE_SPACE = / {2,}/;
const RE_SPACE_BEFORE_PUNCT = /[ \t]+[.,?!]/;
const RE_DOUBLE_WORD = /\b([A-Za-z]+(?:'[A-Za-z]+)?)[ \t]+\1\b/gi;
const DOUBLE_WORD_WHITELIST = new Set(['had|had', 'bye|bye']);
const RE_SLANG = /\b(?:gonna|wanna|gotta|ain't|dunno)\b/i;
const RE_OUTDATED_UK =
  /\b(?:stewardess(?:es)?|lorry|lorries|petrol|rubbish|crisps|trainers|trousers|waistcoat(?:s)?|fortnight(?:s)?|cinema(?:s)?|mobile\s+phone(?:s)?)\b/gi;

const RE_ARTICLE_PAIR = /(?<![A-Za-z'"])(\b[Aa]n?)[ \t]+([A-Za-z][A-Za-z0-9'.-]*)/g;
const ARTICLE_PRECEDE_SKIP = new Set([
  'a', 'an', 'the', 'grade', 'plan', 'option', 'choice', 'vitamin', 'type',
  'group', 'part', 'section', 'room', 'gate', 'building', 'terminal', 'exit',
  'column', 'row', 'line', 'track', 'platform', 'size', 'class', 'level',
  'team', 'band', 'unit', 'lot', 'zone', 'block', 'tier', 'phase', 'appendix',
  'figure', 'table', 'model', 'series', 'version', 'letter', 'answer', 'slot',
  'speaker', 'person', 'student',
]);
const ARTICLE_NEXT_SKIP = new Set([
  'or', 'and', 'to', 'is', 'was', 'in', 'on', 'of', 'for', 'at', 'with', 'vs',
]);
const AN_EXCEPTIONS_LOWER = new Set([
  'hour', 'hours', 'hourly', 'hourglass', 'honest', 'honestly', 'honesty',
  'honor', 'honors', 'honorable', 'honorary', 'honored', 'honour', 'honours',
  'honourable', 'honourary', 'honoured', 'heir', 'heirs', 'heiress',
  'heirloom', 'heirlooms', 'x-ray', 'x-rays', 'xray', 'xrays',
]);
const AN_ACRONYMS_UPPER = new Set([
  'MBA', 'MP3', 'MP4', 'MRI', 'NGO', 'FBI', 'SOS', 'X-RAY', 'HR', 'IT',
  'HTML', 'HTTP', 'HTTPS', 'SUV', 'ATM', 'RSVP', 'NBA', 'NFL', 'MIT', 'LLC',
  'SMS', 'LED', 'LCD', 'MC', 'MD', 'MA', 'MS', 'HBO', 'ESPN', 'FDA', 'IRS',
  'ISP', 'IMF', 'LA', 'NYC', 'SF', 'SAT', 'ACT', 'ICU', 'ER', 'HD', 'SSD',
  'HDD', 'NFC', 'LAPD', 'NYPD', 'NPR', 'RPM', 'SPF', 'STD', 'MB', 'M.B.A',
  'F.B.I', 'R.S.V.P', 'S.O.S',
]);
const A_EXCEPTIONS_LOWER = new Set([
  'university', 'universities', 'uniform', 'uniforms', 'uniformed', 'uniformly',
  'unit', 'units', 'united', 'union', 'unions', 'unique', 'uniquely',
  'user', 'users', 'useful', 'usefully', 'usefulness', 'useless', 'uselessly',
  'usual', 'usually', 'utensil', 'utensils', 'utility', 'utilities',
  'use', 'used', 'usage', 'usable', 'unanimous', 'unanimously', 'unicorn',
  'unicorns', 'unicycle', 'universe', 'universal', 'universally', 'uranium',
  'utopia', 'utopian', 'european', 'europeans', 'euro', 'euros', 'eulogy',
  'euphemism', 'eucalyptus', 'euphoric', 'one', 'once', 'one-way', 'one-time',
  'one-hour', 'one-day', 'one-week', 'one-month', 'one-year', 'one-bedroom',
  'one-on-one', 'one-off', 'one-page', 'ukulele', 'ukuleles', 'utah', 'ukraine',
  'ukrainian', 'uruguay', 'uganda', 'ugandan', 'uzbekistan', 'youtube',
  'youtuber', 'yelp', 'yoga', 'yogurt', 'youth', 'year', 'yellow', 'yard',
]);
const A_ACRONYMS_UPPER = new Set([
  'UFO', 'UK', 'US', 'USA', 'USB', 'URL', 'UV', 'UN', 'UNESCO', 'UNICEF',
  'UPS', 'UCLA', 'UI', 'UX', 'UAE', 'U.S', 'U.K', 'U.N', 'U.F.O', 'U.S.A',
]);
const BOTH_ARTICLE_OK = new Set([
  'herb', 'herbs', 'herbal', 'historic', 'historical', 'hotel', 'humble',
  'homage', 'faq', 'sql', 'gif',
]);
const VOWEL_SOUND_LETTERS = new Set('AEFHILMNORSX'.split(''));

export const ORDER_ABBREVIATIONS = new Set([
  'mr.', 'mrs.', 'ms.', 'dr.', 'prof.', 'st.', 'jr.', 'sr.',
  'a.m.', 'p.m.', 'u.s.', 'u.k.', 'u.s.a.', 'mt.',
]);
export const ALWAYS_CAP_PRONOUNS = new Set(['I', "I'm", "I'd", "I've", "I'll"]);
export const KNOWN_MIXED_CASE = new Set([
  'iPhone', 'iPhones', 'iPad', 'iPads', 'iMac', 'MacBook', 'AirPods',
  'YouTube', 'YouTuber', 'LinkedIn', 'TikTok', 'Wi-Fi', 'PowerPoint',
  'ChatGPT', 'WhatsApp', 'GitHub', 'PlayStation', 'eBay', 'FedEx',
  "McDonald's", 'PhD', 'COVID-19', 'iOS', 'macOS', 'JavaScript', 'TypeScript',
]);
export const KNOWN_INTERJECTIONS = new Set([
  'Shh!', 'Hey!', 'Wow!', 'Look!', 'Listen!', 'Wait!', 'Oops!', 'Oh!',
  'Whoa!', 'Hurry!', 'Quick!', 'Stop!', 'Careful!', 'Quiet!', 'Please!',
  'Watch!', 'Awesome!', 'Great!', 'Hello!', 'Hi!', 'Bye!', 'Ouch!',
  'Yay!', 'Nice!', 'Sorry!', 'Thanks!', 'Cheers!', 'Welcome!', 'Bravo!',
]);
export const KNOWN_PROPER_NOUNS = new Set([
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays',
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December',
  'Christmas', 'Thanksgiving', 'Halloween', 'Easter', 'Tet', "Valentine's",
  'Independence', 'Memorial', 'Labor',
  'Mr.', 'Mrs.', 'Ms.', 'Dr.', 'Prof.', 'Mom', 'Dad', 'Grandma', 'Grandpa',
  'Uncle', 'Aunt', 'Coach', 'Professor', 'President',
  'English', 'Vietnamese', 'French', 'Spanish', 'Japanese', 'Korean', 'Chinese',
  'German', 'Italian', 'Thai', 'Portuguese', 'Arabic', 'Russian', 'American',
  'British', 'Canadian', 'Australian', 'Mexican', 'Indian', 'European', 'Asian',
  'America', 'Vietnam', 'Japan', 'Korea', 'China', 'France', 'Spain', 'Germany',
  'Italy', 'Thailand', 'Singapore', 'Canada', 'Australia', 'Mexico', 'Brazil',
  'Russia', 'India', 'England', 'London', 'Paris', 'Tokyo', 'Seoul', 'Bangkok',
  'Sydney', 'Toronto', 'Hanoi', 'Saigon', 'Hue', 'Dalat', 'Chicago', 'Seattle',
  'Boston', 'Austin', 'Miami', 'Denver', 'Portland', 'Atlanta', 'Dallas',
  'Houston', 'Phoenix', 'Orlando', 'Hawaii', 'California', 'Texas', 'Florida',
  'Manhattan', 'Brooklyn', 'Hollywood', 'Asia', 'Europe', 'Africa', 'Antarctica',
  'Earth', 'Mars', 'Venus', 'Mercury', 'Jupiter', 'Saturn', 'Everest', 'Amazon',
  'Nile', 'Pacific', 'Atlantic', 'Sahara', 'Math', 'History', 'Biology',
  'Zoom', 'Google', 'Netflix', 'Spotify', 'Apple', 'Samsung', 'Starbucks',
  'Uber', 'Lyft', 'Grab', 'Shopee', 'Zalo', 'Facebook', 'Instagram', 'Slack',
  'Teams', 'Excel', 'Word', 'Notion', 'Honda', 'Toyota', 'Tesla', 'Ford',
  'Nike', 'Adidas', 'IKEA', 'Costco', 'Target', 'Walmart', 'Trader',
  'Shakespeare', 'Mozart', 'Einstein', 'Edison', 'Picasso',
  'Tom', 'Ben', 'Sam', 'Max', 'Leo', 'Dan', 'Bob', 'Tim', 'Joe', 'Jim', 'Ken',
  'Alex', 'Adam', 'Jake', 'Jack', 'John', 'Mark', 'Mike', 'Matt', 'Nick', 'Paul',
  'Ryan', 'Luke', 'Liam', 'Noah', 'Owen', 'Eric', 'Evan', 'Sean', 'Kyle', 'Cole',
  'David', 'Kevin', 'Brian', 'Jason', 'Chris', 'Peter', 'James', 'Henry', 'Lucas',
  'Daniel', 'Andrew', 'Robert', 'Thomas', 'Michael', 'William', 'Ethan', 'Mason',
  'Logan', 'Jacob', 'Tyler', 'Dylan', 'Carlos', 'Diego', 'Marco', 'Mateo',
  'Anna', 'Emma', 'Ella', 'Lily', 'Lucy', 'Maya', 'Nora', 'Sara', 'Sarah', 'Kate',
  'Lisa', 'Amy', 'Mia', 'Zoe', 'Chloe', 'Emily', 'Grace', 'Hannah', 'Rachel',
  'Megan', 'Laura', 'Julia', 'Olivia', 'Sophia', 'Claire', 'Ashley', 'Lauren',
  'Taylor', 'Jordan', 'Morgan', 'Jessica', 'Jennifer', 'Amanda', 'Nicole',
  'Maria', 'Sofia', 'Elena', 'Nina', 'Rosa', 'Jane', 'Mary', 'Kelly', 'Jenny',
  'Katie', 'Molly', 'Alice', 'Ruby', 'Eva', 'Leah', 'Kim', 'Lee', 'Park', 'Chen',
  'Smith', 'Brown', 'Jones', 'Davis', 'Clark', 'Green', 'Nguyen', 'Tran',
  'Minh', 'Linh', 'Lan', 'Mai', 'Nam', 'Anh', 'Hoa', 'Huy', 'Khoa', 'Long',
  'Trang', 'Thao', 'Tuan', 'Duc', 'Dung', 'Quang', 'Phong', 'Nga', 'Vy', 'Nhi',
  'Phuc', 'Hung', 'Binh', 'Khanh', 'Hanh', 'Ngoc', 'Chi', 'Ha', 'My', 'Tam',
  'Kien', 'Son', 'Trung', 'Hieu', 'Yen', 'Huong', 'Thu', 'Quynh',
  'New', 'York', 'San', 'Francisco', 'Los', 'Angeles', 'Las', 'Vegas',
  'Ho', 'Chi', 'Da', 'Nang', 'Nha', 'Phu', 'Quoc', 'Hoi', 'An',
  'Mount', 'Lake', 'River', 'Central', 'Grand', 'Golden', 'Statue', 'South', 'North',
  'West', 'East', 'United', 'States', 'Kingdom',
]);

export function normalizeApostrophes(text) {
  return String(text ?? '')
    .replace(/\u2019/g, "'")
    .replace(/\u2018/g, "'")
    .replace(/`/g, "'");
}

export function normalizeSentence(text) {
  return normalizeApostrophes(text)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,?!;:])/g, '$1');
}

export function normalizePunctSpaces(text) {
  return String(text ?? '')
    .replace(/[ \t]+([.,?!;:])/g, '$1')
    .replace(/ {2,}/g, ' ')
    .trim();
}

export function isMiniDialogue(q) {
  return (
    typeof q === 'string' &&
    q.includes('\n') &&
    RE_DIALOGUE_A.test(q) &&
    RE_DIALOGUE_B.test(q)
  );
}

function hasVietnameseDiacritics(text) {
  return RE_VI_DIACRITIC.test(String(text || ''));
}

function hasDisallowedViDiacritics(text) {
  const cleaned = String(text || '').replace(/[^\W\d_]+/gu, (w) =>
    ENGLISH_ACCENTED_LOANWORDS.has(w.toLowerCase()) ? '' : w
  );
  const found = new Set();
  for (const ch of cleaned) {
    if (RE_VI_DIACRITIC.test(ch)) found.add(ch);
  }
  return Array.from(found).sort();
}

function stripOuterChars(str, chars) {
  let start = 0;
  let end = str.length;
  while (start < end && chars.includes(str[start])) start += 1;
  while (end > start && chars.includes(str[end - 1])) end -= 1;
  return str.slice(start, end);
}

export function tokenizeForMultiset(parts) {
  const out = [];
  const outer = '.,;:"\u201c\u201d()[]';
  for (const raw of parts) {
    let w = normalizeApostrophes(String(raw ?? '').trim());
    if (!w) continue;
    if (w === '?' || w === '!') {
      out.push(w);
      continue;
    }
    w = stripOuterChars(w, outer);
    const trailingMarks = [];
    while (w && (w.endsWith('?') || w.endsWith('!'))) {
      trailingMarks.push(w[w.length - 1]);
      w = stripOuterChars(w.slice(0, -1), outer);
    }
    if (w.length >= 2 && w.startsWith("'") && w.endsWith("'")) {
      w = w.slice(1, -1);
    }
    if (w) out.push(w.toLowerCase());
    for (let i = trailingMarks.length - 1; i >= 0; i -= 1) {
      out.push(trailingMarks[i]);
    }
  }
  return out.sort();
}

function expectedArticle(nextRaw) {
  const token = stripOuterChars(
    normalizeApostrophes(nextRaw),
    ".,;:'\"()[]?!"
  );
  if (!token || !/[A-Za-z]/.test(token[0])) return null;
  const low = token.toLowerCase();
  if (ARTICLE_NEXT_SKIP.has(low) || BOTH_ARTICLE_OK.has(low)) return null;

  const baseLow = low.endsWith("'s") && low.length > 2 ? low.slice(0, -2) : low;
  const baseRaw =
    token.toLowerCase().endsWith("'s") && token.length > 2
      ? token.slice(0, -2)
      : token;
  const baseNoDotUpper = baseRaw.replace(/\.+$/, '').toUpperCase();

  if (BOTH_ARTICLE_OK.has(baseLow)) return null;

  const isAcronymLike =
    baseRaw === baseRaw.toUpperCase() && /[A-Z]/.test(baseRaw)
      ? true
      : (baseRaw.includes('.') &&
          baseRaw.replace(/\./g, '') === baseRaw.replace(/\./g, '').toUpperCase() &&
          /[A-Z]/.test(baseRaw)) ||
        (/^[A-Z]{2}/.test(baseRaw) && /[\d-]/.test(baseRaw));

  if (isAcronymLike) {
    if (AN_ACRONYMS_UPPER.has(baseNoDotUpper)) return 'an';
    if (A_ACRONYMS_UPPER.has(baseNoDotUpper)) return 'a';
    if (baseNoDotUpper.length === 1 && /^[A-Z]$/.test(baseNoDotUpper)) {
      return VOWEL_SOUND_LETTERS.has(baseNoDotUpper) ? 'an' : 'a';
    }
  }

  if (AN_EXCEPTIONS_LOWER.has(baseLow)) return 'an';
  if (A_EXCEPTIONS_LOWER.has(baseLow)) return 'a';
  if (baseLow.startsWith('one-')) return 'a';

  if (baseRaw.includes('-')) {
    const headRaw = baseRaw.split('-', 1)[0];
    const headLow = headRaw.toLowerCase();
    if (BOTH_ARTICLE_OK.has(headLow)) return null;
    if (headRaw === headRaw.toUpperCase() && headRaw.length === 1 && /[A-Z]/.test(headRaw)) {
      return VOWEL_SOUND_LETTERS.has(headRaw) ? 'an' : 'a';
    }
    if (headRaw === headRaw.toUpperCase() && AN_ACRONYMS_UPPER.has(headRaw)) return 'an';
    if (headRaw === headRaw.toUpperCase() && A_ACRONYMS_UPPER.has(headRaw)) return 'a';
    if (AN_EXCEPTIONS_LOWER.has(headLow)) return 'an';
    if (A_EXCEPTIONS_LOWER.has(headLow)) return 'a';
    if (['e', 'i', 'o', 'a', 'u'].includes(headLow)) {
      return headLow === 'u' ? 'a' : 'an';
    }
    if (headLow.length === 1 && /^[a-z]$/.test(headLow)) {
      return VOWEL_SOUND_LETTERS.has(headLow.toUpperCase()) ? 'an' : 'a';
    }
  }

  if (
    baseRaw.endsWith('s') &&
    baseRaw.length >= 3 &&
    baseRaw.slice(0, -1) === baseRaw.slice(0, -1).toUpperCase() &&
    /[A-Z]/.test(baseRaw.slice(0, -1))
  ) {
    const stem = baseRaw.slice(0, -1);
    if (AN_ACRONYMS_UPPER.has(stem)) return 'an';
    if (A_ACRONYMS_UPPER.has(stem)) return 'a';
  }

  if (isAcronymLike && baseNoDotUpper.length >= 2) return null;

  return 'aeiou'.includes(baseLow[0]) ? 'an' : 'a';
}

export function checkAAn(text) {
  const issues = [];
  for (const line of String(text || '').split('\n')) {
    RE_ARTICLE_PAIR.lastIndex = 0;
    let m;
    while ((m = RE_ARTICLE_PAIR.exec(line)) !== null) {
      const art = m[1];
      const nxt = m[2];
      const before = line.slice(0, m.index).trimEnd();
      if (art === 'An' && before) {
        const beforeUnquoted = before.replace(/["'”’)\]]+$/, '');
        if (
          !(
            before.endsWith(':') ||
            before.endsWith('(') ||
            before.endsWith('\u2014') ||
            before.endsWith('\u2013') ||
            beforeUnquoted.endsWith('.') ||
            beforeUnquoted.endsWith('?') ||
            beforeUnquoted.endsWith('!')
          )
        ) {
          continue;
        }
      }
      if (before) {
        const prevM = /([A-Za-z]+)$/.exec(before);
        if (prevM && ARTICLE_PRECEDE_SKIP.has(prevM[1].toLowerCase()) && art === 'A') {
          continue;
        }
        if (before.endsWith("'") || before.endsWith('"')) continue;
      }
      const expArt = expectedArticle(nxt);
      if (expArt !== null && art.toLowerCase() !== expArt) {
        issues.push(`'${art} ${nxt}' nên sửa thành '${expArt} ${nxt}'`);
      }
    }
  }
  return issues;
}

function checkEnglishLint(label, text, opts, errors, warnings) {
  const { checkArticles = false, checkDoubleWords = false, checkSpacePunct = true } = opts || {};
  const str = String(text ?? '');
  const viChars = hasDisallowedViDiacritics(str);
  if (viChars.length > 0) {
    errors.push(`${label}: chứa ký tự có dấu tiếng Việt (${viChars.join('')})`);
  }
  if (RE_BRACES.test(str)) {
    errors.push(`${label}: còn sót dấu ngoặc mẫu '{...}'`);
  }
  const codeM = RE_CODE_ARTIFACT.exec(str);
  if (codeM) {
    errors.push(`${label}: còn sót từ khóa lập trình '${codeM[0]}'`);
  }
  if (RE_MID_NONE.test(str.trim())) {
    errors.push(`${label}: còn sót chữ 'None' bất thường`);
  }
  for (const line of str.split('\n')) {
    if (RE_DOUBLE_SPACE.test(line)) {
      errors.push(`${label}: có 2 dấu cách liền nhau`);
    }
    if (checkSpacePunct && RE_SPACE_BEFORE_PUNCT.test(line)) {
      errors.push(`${label}: có khoảng trắng thừa trước dấu câu (. , ? !)`);
    }
    if (checkDoubleWords) {
      RE_DOUBLE_WORD.lastIndex = 0;
      let dm;
      while ((dm = RE_DOUBLE_WORD.exec(line)) !== null) {
        const key = `${dm[1].toLowerCase()}|${dm[1].toLowerCase()}`;
        if (!DOUBLE_WORD_WHITELIST.has(key)) {
          errors.push(`${label}: lặp từ '${dm[0]}'`);
        }
      }
    }
  }
  const slangM = RE_SLANG.exec(str);
  if (slangM) {
    errors.push(
      `${label}: không dùng tiếng lóng '${slangM[0]}' trong đề/đáp án (chỉ nhắc trong Mẹo nếu cần)`
    );
  }
  RE_OUTDATED_UK.lastIndex = 0;
  let ukM;
  while ((ukM = RE_OUTDATED_UK.exec(str)) !== null) {
    warnings.push(`${label}: từ '${ukM[0]}' thiên về Anh-Anh (nên ưu tiên từ Anh-Mỹ)`);
  }
  if (checkArticles) {
    for (const issue of checkAAn(str)) {
      errors.push(`${label}: lỗi mạo từ a/an (${issue})`);
    }
  }
}

function checkVietnameseField(label, text, minLen, errors) {
  const stripped = String(text ?? '').trim();
  if (stripped.length < minLen) {
    errors.push(`${label}: quá ngắn (${stripped.length} ký tự, cần ít nhất ${minLen})`);
  }
  if (!hasVietnameseDiacritics(stripped)) {
    errors.push(`${label}: cần viết tiếng Việt có dấu đầy đủ`);
  }
  if (RE_BRACES.test(stripped)) {
    errors.push(`${label}: còn sót dấu ngoặc mẫu '{...}'`);
  }
  const codeM = RE_CODE_ARTIFACT.exec(stripped);
  if (codeM) {
    errors.push(`${label}: còn sót từ khóa lập trình '${codeM[0]}'`);
  }
  for (const line of stripped.split('\n')) {
    if (RE_DOUBLE_SPACE.test(line)) {
      errors.push(`${label}: có 2 dấu cách liền nhau`);
    }
  }
}

export function buildErrorSubstitution(q, answerLetter, correction) {
  const replaced = String(q ?? '').replace(
    /\[([A-Z]):([^\]]*)\]/g,
    (_, letter, inner) => (letter === answerLetter ? correction : inner)
  );
  return normalizePunctSpaces(replaced);
}

export function isAllowedCapitalizedOrderToken(tok, answer) {
  if (
    ALWAYS_CAP_PRONOUNS.has(tok) ||
    KNOWN_MIXED_CASE.has(tok) ||
    KNOWN_INTERJECTIONS.has(tok)
  ) {
    return true;
  }
  const alphaOnly = tok.replace(/[^A-Za-z]/g, '');
  if (alphaOnly.length >= 2 && alphaOnly === alphaOnly.toUpperCase()) {
    return true;
  }
  const clean = stripOuterChars(normalizeApostrophes(tok), ".,;:'\"()[]?!");
  let base = clean.endsWith("'s") && clean.length > 2 ? clean.slice(0, -2) : clean;
  base = base.replace(/'+$/, '');
  if (
    KNOWN_PROPER_NOUNS.has(tok) ||
    KNOWN_PROPER_NOUNS.has(clean) ||
    KNOWN_PROPER_NOUNS.has(base)
  ) {
    return true;
  }
  const words = String(answer ?? '').trim().split(/\s+/);
  for (let idx = 1; idx < words.length; idx += 1) {
    const prev = words[idx - 1].replace(/["'”’)\]]+$/, '');
    if (prev.endsWith('.') || prev.endsWith('!') || prev.endsWith('?')) continue;
    const awClean = stripOuterChars(normalizeApostrophes(words[idx]), ".,;:'\"()[]?!");
    if (awClean === clean && /[A-Z]/.test(awClean)) {
      return true;
    }
  }
  return false;
}

/**
 * Validates a single question item in Vietnamese.
 */
export function validateItem(item, { topicId = '', prefix = '', mode = '' } = {}) {
  const errors = [];
  const warnings = [];
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return { errors: ['Dữ liệu câu hỏi không phải đối tượng hợp lệ.'], warnings };
  }

  const allowed = MODE_ALLOWED_KEYS[mode] || new Set();
  for (const k of Object.keys(item)) {
    if (!allowed.has(k)) {
      errors.push(`Mục '${k}' không phù hợp với dạng bài này.`);
    }
  }
  for (const rk of COMMON_REQUIRED) {
    if (!(rk in item)) errors.push(`Thiếu thông tin bắt buộc (${rk}).`);
  }
  for (const rk of MODE_REQUIRED_KEYS[mode] || []) {
    if (!(rk in item)) errors.push(`Thiếu nội dung bắt buộc cho dạng bài này (${rk}).`);
  }

  if (typeof item.id !== 'string' || !item.id.trim()) {
    errors.push('Thiếu mã câu hỏi.');
  } else if (prefix && mode) {
    const reId = new RegExp(`^${prefix}_${mode}_[0-9]{4,}$`);
    if (!reId.test(item.id)) {
      errors.push(`Mã câu '${item.id}' chưa đúng mẫu '${prefix}_${mode}_0001'.`);
    }
  }

  if ('type' in item && item.type !== mode) {
    errors.push(`Loại câu '${item.type}' không khớp dạng bài hiện tại.`);
  }
  if ('tag' in item && topicId && item.tag !== topicId) {
    errors.push(`Chủ đề gắn trên câu không khớp chủ đề đang chọn.`);
  }
  if ('subskill' in item) {
    if (typeof item.subskill !== 'string' || !RE_SNAKE_CASE.test(item.subskill)) {
      errors.push('Nhóm kiến thức nhỏ cần dùng chữ thường nối dấu gạch dưới (ví dụ: cau_dieu_kien).');
    }
  }
  if ('context' in item && !ALLOWED_CONTEXTS.has(item.context)) {
    errors.push('Ngữ cảnh được chọn chưa hợp lệ.');
  }
  if ('difficulty' in item && !DIFFICULTIES.includes(item.difficulty)) {
    errors.push('Độ khó phải là Dễ, Vừa hoặc Khó.');
  }
  if ('source' in item) {
    if (item.source === 'generated') {
      errors.push('Mọi câu hỏi phải do giáo viên tự biên soạn.');
    } else if (!ALLOWED_SOURCES.has(item.source)) {
      errors.push('Nguồn gốc câu hỏi chưa hợp lệ.');
    }
  }
  if ('exp' in item) {
    checkVietnameseField('Giải thích', item.exp, 10, errors);
  }
  if ('trans' in item) {
    checkVietnameseField('Dịch nghĩa', item.trans, 3, errors);
  }
  if ('tip' in item) {
    if (typeof item.tip !== 'string' || !item.tip.trim()) {
      errors.push('Mẹo phát âm & sử dụng nếu nhập thì không được để trống.');
    } else {
      checkVietnameseField('Mẹo phát âm & sử dụng', item.tip, 5, errors);
    }
  }

  let completedSentence = null;

  if (mode === 'mc') {
    const q = item.q;
    const opts = item.opts;
    const ans = item.a;
    if (typeof q !== 'string' || q.trim().length < 5) {
      errors.push('Nội dung câu hỏi cần ít nhất 5 ký tự.');
    } else {
      const blanks = (q.match(/____/g) || []).length;
      if (blanks !== 1) {
        errors.push(`Câu trắc nghiệm phải có đúng 1 chỗ trống (hiện thấy ${blanks}).`);
      }
      if (RE_LONG_BLANK.test(q) || RE_ODD_BLANK.test(q)) {
        errors.push("Chỗ trống cần viết đúng 4 dấu gạch dưới liền nhau '____'.");
      }
      checkEnglishLint('Câu hỏi', q, {}, errors, warnings);
    }

    if (!Array.isArray(opts) || opts.length !== 4) {
      errors.push('Phải có đủ 4 phương án A, B, C, D.');
    } else {
      const seenNorm = new Set();
      opts.forEach((opt, i) => {
        if (typeof opt !== 'string' || !opt.trim()) {
          errors.push(`Phương án ${ANSWER_LETTERS[i]} không được để trống.`);
          return;
        }
        if (opt.trim() !== opt) {
          errors.push(`Phương án ${ANSWER_LETTERS[i]} có khoảng trắng thừa ở đầu hoặc cuối.`);
        }
        if (RE_LEAKED_POS.test(opt)) {
          errors.push(`Phương án ${ANSWER_LETTERS[i]} không được ghi nhãn từ loại như (n), (v), (adj).`);
        }
        if (RE_META_OPTION.test(opt.trim())) {
          errors.push(`Phương án ${ANSWER_LETTERS[i]} không dùng lựa chọn kiểu '${opt}'.`);
        }
        const norm = normalizeSentence(opt);
        if (seenNorm.has(norm)) {
          errors.push(`Phương án ${ANSWER_LETTERS[i]} bị trùng lặp nội dung với phương án khác.`);
        }
        seenNorm.add(norm);
        checkEnglishLint(`Phương án ${ANSWER_LETTERS[i]}`, opt, {}, errors, warnings);
      });
    }

    if (!ANSWER_LETTERS.includes(ans)) {
      errors.push('Đáp án đúng phải là A, B, C hoặc D.');
    }

    if (topicId === 'word_type') {
      if (!Array.isArray(item.optHints) || item.optHints.length !== 4) {
        errors.push('Chủ đề Từ loại bắt buộc có đủ 4 gợi ý từ loại cho A, B, C, D.');
      } else {
        item.optHints.forEach((oh, i) => {
          if (typeof oh !== 'string' || !oh.trim()) {
            errors.push(`Gợi ý từ loại ${ANSWER_LETTERS[i]} không được để trống.`);
          }
        });
      }
    }

    if (
      typeof q === 'string' &&
      (q.match(/____/g) || []).length === 1 &&
      Array.isArray(opts) &&
      opts.length === 4 &&
      ANSWER_LETTERS.includes(ans)
    ) {
      const chosen = opts[ANSWER_LETTERS.indexOf(ans)];
      if (typeof chosen === 'string' && chosen.trim()) {
        completedSentence = q.replace('____', chosen.trim());
        checkEnglishLint(
          'Câu hoàn chỉnh',
          completedSentence,
          { checkArticles: true, checkDoubleWords: true },
          errors,
          warnings
        );
      }
    }
  } else if (mode === 'order') {
    const tokens = item.tokens;
    const ans = item.a;
    let tokMulti = null;
    if (!Array.isArray(tokens) || tokens.length < 4 || tokens.length > 13) {
      errors.push('Danh sách thẻ từ xáo trộn phải gồm từ 4 đến 13 từ đơn.');
    } else {
      let ok = true;
      tokens.forEach((tok, ti) => {
        if (typeof tok !== 'string' || !tok) {
          errors.push(`Thẻ từ thứ ${ti + 1} không được để trống.`);
          ok = false;
          return;
        }
        if (/\s/.test(tok)) {
          errors.push(`Thẻ từ '${tok}' chứa khoảng trắng (mỗi thẻ chỉ chứa 1 từ đơn).`);
          ok = false;
        }
        if (['.', ',', ';', ':'].includes(tok)) {
          errors.push(`Không tách dấu '${tok}' thành một thẻ từ riêng.`);
        } else if (tok.endsWith('.') && !ORDER_ABBREVIATIONS.has(tok.toLowerCase())) {
          errors.push(`Thẻ từ '${tok}' không được dính dấu chấm ở cuối.`);
        } else if (tok.endsWith(',')) {
          errors.push(`Thẻ từ '${tok}' không được dính dấu phẩy ở cuối.`);
        }
        checkEnglishLint(`Thẻ từ '${tok}'`, tok, { checkSpacePunct: false }, errors, warnings);
      });
      if (ok) tokMulti = tokenizeForMultiset(tokens);
    }

    if (typeof ans !== 'string' || ans.trim().length < 5) {
      errors.push('Câu đáp án hoàn chỉnh cần ít nhất 5 ký tự.');
    } else {
      if (ans.includes('\n') || isMiniDialogue(ans)) {
        errors.push('Dạng Sắp xếp câu không dùng hội thoại A/B nhiều dòng.');
      }
      const ansS = ans.trim();
      if (ansS !== ans) errors.push('Câu đáp án có khoảng trắng thừa ở đầu hoặc cuối.');
      const ansTail = ansS.replace(/["'”’)]+$/, '');
      if (!ansTail.endsWith('.') && !ansTail.endsWith('?') && !ansTail.endsWith('!')) {
        errors.push('Câu đáp án phải kết thúc bằng dấu ".", "?" hoặc "!".');
      }
      checkEnglishLint(
        'Câu đáp án',
        ansS,
        { checkArticles: true, checkDoubleWords: true },
        errors,
        warnings
      );
      completedSentence = ansS;

      if (tokMulti) {
        if (ansTail.endsWith('?') && tokens[tokens.length - 1] !== '?') {
          errors.push("Câu kết thúc bằng '?' nên thẻ cuối cùng phải là '?'.");
        } else if (ansTail.endsWith('!') && tokens[tokens.length - 1] !== '!') {
          errors.push("Câu kết thúc bằng '!' nên thẻ cuối cùng phải là '!'.");
        } else if (
          !ansTail.endsWith('?') &&
          !ansTail.endsWith('!') &&
          (tokens[tokens.length - 1] === '?' || tokens[tokens.length - 1] === '!')
        ) {
          errors.push(`Thẻ cuối '${tokens[tokens.length - 1]}' không khớp dấu kết thúc của câu đáp án.`);
        }

        const ansMulti = tokenizeForMultiset(ansS.split(/\s+/));
        if (JSON.stringify(tokMulti) !== JSON.stringify(ansMulti)) {
          errors.push('Các thẻ từ xáo trộn chưa khớp hoàn toàn với các từ trong câu đáp án.');
        }

        const joinedNorm = normalizeSentence(tokens.join(' ')).replace(/[.,;:]/g, '');
        const ansNormNoPunct = normalizeSentence(ansS).replace(/[.,;:]/g, '');
        if (joinedNorm === ansNormNoPunct) {
          warnings.push('Các thẻ từ đang xếp đúng thứ tự đáp án — nên xáo trộn trước khi lưu.');
        }

        tokens.forEach((tok) => {
          if (
            tok &&
            /[A-Z]/.test(tok[0]) &&
            !isAllowedCapitalizedOrderToken(tok, ansS)
          ) {
            warnings.push(
              `Từ '${tok}' đang viết hoa (nên viết thường từ đầu câu nếu không phải tên riêng hoặc I/I'm...).`
            );
          }
        });
      }
    }

    if ('altAnswers' in item) {
      if (!Array.isArray(item.altAnswers)) {
        errors.push('Danh sách đáp án thay thế không hợp lệ.');
      } else {
        const seenAlts = new Set(typeof ans === 'string' ? [normalizeSentence(ans)] : []);
        item.altAnswers.forEach((alt, ai) => {
          if (typeof alt !== 'string' || alt.trim().length < 5) {
            errors.push(`Đáp án thay thế #${ai + 1} quá ngắn.`);
            return;
          }
          const altS = alt.trim();
          const altTail = altS.replace(/["'”’)]+$/, '');
          if (!altTail.endsWith('.') && !altTail.endsWith('?') && !altTail.endsWith('!')) {
            errors.push(`Đáp án thay thế #${ai + 1} phải kết thúc bằng '.', '?' hoặc '!'.`);
          }
          const na = normalizeSentence(altS);
          if (seenAlts.has(na)) {
            errors.push(`Đáp án thay thế #${ai + 1} bị trùng lặp.`);
          }
          seenAlts.add(na);
          if (tokMulti) {
            const altMulti = tokenizeForMultiset(altS.split(/\s+/));
            if (JSON.stringify(altMulti) !== JSON.stringify(tokMulti)) {
              errors.push(`Đáp án thay thế #${ai + 1} không khớp tập thẻ từ của câu.`);
            }
          }
          checkEnglishLint(
            `Đáp án thay thế #${ai + 1}`,
            altS,
            { checkArticles: true, checkDoubleWords: true },
            errors,
            warnings
          );
        });
      }
    }
  } else if (mode === 'fill') {
    const q = item.q;
    const hint = item.hint;
    const ans = item.a;
    if (typeof q !== 'string' || q.trim().length < 5) {
      errors.push('Nội dung câu hỏi cần ít nhất 5 ký tự.');
    } else {
      const blanks = (q.match(/____/g) || []).length;
      if (blanks !== 1) {
        errors.push(`Câu điền từ phải có đúng 1 chỗ trống (hiện thấy ${blanks}).`);
      }
      if (RE_LONG_BLANK.test(q) || RE_ODD_BLANK.test(q)) {
        errors.push("Chỗ trống cần viết đúng 4 dấu gạch dưới liền nhau '____'.");
      }
      checkEnglishLint('Câu hỏi', q, {}, errors, warnings);
    }
    if (typeof hint !== 'string' || !hint.trim()) {
      errors.push('Từ gợi ý không được để trống.');
    } else {
      checkEnglishLint('Từ gợi ý', hint, {}, errors, warnings);
    }
    if (typeof ans !== 'string' || !ans.trim()) {
      errors.push('Đáp án đúng không được để trống.');
    } else {
      if (ans.trim() !== ans) errors.push('Đáp án có khoảng trắng thừa ở đầu hoặc cuối.');
      checkEnglishLint('Đáp án', ans, {}, errors, warnings);
    }
    if (
      typeof q === 'string' &&
      (q.match(/____/g) || []).length === 1 &&
      typeof ans === 'string' &&
      ans.trim()
    ) {
      completedSentence = q.replace('____', ans.trim());
      checkEnglishLint(
        'Câu hoàn chỉnh',
        completedSentence,
        { checkArticles: true, checkDoubleWords: true },
        errors,
        warnings
      );
    }
    if ('altAnswers' in item) {
      if (!Array.isArray(item.altAnswers)) {
        errors.push('Danh sách đáp án thay thế không hợp lệ.');
      } else {
        const seenAlts = new Set(typeof ans === 'string' ? [normalizeSentence(ans)] : []);
        item.altAnswers.forEach((alt, ai) => {
          if (typeof alt !== 'string' || !alt.trim()) {
            errors.push(`Đáp án thay thế #${ai + 1} không được để trống.`);
            return;
          }
          const na = normalizeSentence(alt);
          if (seenAlts.has(na)) {
            errors.push(`Đáp án thay thế '${alt}' bị trùng với đáp án chính hoặc đáp án khác.`);
          }
          seenAlts.add(na);
          checkEnglishLint(`Đáp án thay thế #${ai + 1}`, alt, {}, errors, warnings);
        });
      }
    }
  } else if (mode === 'error') {
    const q = item.q;
    const opts = item.opts;
    const ans = item.a;
    const correction = item.correction;
    const corrSent = item.correctedSentence;
    let markerTexts = null;

    if (typeof q !== 'string' || q.trim().length < 10) {
      errors.push('Câu tìm lỗi sai cần ít nhất 10 ký tự.');
    } else {
      if (q.includes('\n') || isMiniDialogue(q)) {
        errors.push('Dạng Tìm lỗi sai không dùng hội thoại A/B nhiều dòng.');
      }
      const matches = [];
      const re = new RegExp(RE_ERROR_MARKER.source, 'g');
      let m;
      while ((m = re.exec(q)) !== null) {
        matches.push([m[1], m[2]]);
      }
      const letters = matches.map((p) => p[0]);
      if (letters.join(',') !== 'A,B,C,D') {
        errors.push('Câu phải chứa đủ 4 cụm đánh dấu [A:...], [B:...], [C:...], [D:...] đúng thứ tự.');
      } else {
        const unwrapped = q.replace(/\[([A-Z]):([^\]]*)\]/g, '$2');
        if (unwrapped.includes('[') || unwrapped.includes(']')) {
          errors.push("Câu chứa dấu '[' hoặc ']' bị thừa hoặc sai định dạng.");
        }
        markerTexts = matches.map((p) => p[1]);
        markerTexts.forEach((mt, mi) => {
          if (!mt.trim()) {
            errors.push(`Cụm [${ANSWER_LETTERS[mi]}:...] không được để trống.`);
          } else if (mt !== mt.trim()) {
            errors.push(`Cụm [${ANSWER_LETTERS[mi]}:${mt}] có khoảng trắng thừa ở đầu hoặc cuối.`);
          }
        });
      }
      checkEnglishLint('Câu tìm lỗi sai', q, {}, errors, warnings);
    }

    if (!Array.isArray(opts) || opts.length !== 4) {
      errors.push('Cần đánh dấu đủ 4 cụm A, B, C, D trong câu.');
    } else {
      opts.forEach((opt, oi) => {
        if (typeof opt !== 'string' || !opt.trim()) {
          errors.push(`Cụm [${ANSWER_LETTERS[oi]}] không được để trống.`);
        } else if (markerTexts && opt !== markerTexts[oi]) {
          errors.push(
            `Cụm [${ANSWER_LETTERS[oi]}] chưa khớp nội dung trong câu.`
          );
        }
      });
    }

    if (!ANSWER_LETTERS.includes(ans)) {
      errors.push('Vị trí lỗi sai phải là A, B, C hoặc D.');
    }

    if (typeof correction !== 'string' || !correction.trim()) {
      errors.push('Từ/cụm từ sửa đúng không được để trống.');
    } else {
      if (correction.trim() !== correction) {
        errors.push('Từ/cụm từ sửa đúng có khoảng trắng thừa ở đầu hoặc cuối.');
      }
      checkEnglishLint('Từ sửa đúng', correction, {}, errors, warnings);
      if (
        Array.isArray(opts) &&
        opts.length === 4 &&
        ANSWER_LETTERS.includes(ans) &&
        correction.trim().toLowerCase() === String(opts[ANSWER_LETTERS.indexOf(ans)] || '').trim().toLowerCase()
      ) {
        errors.push('Từ sửa đúng phải khác với cụm từ đang bị đánh dấu là sai.');
      }
    }

    if (typeof corrSent !== 'string' || corrSent.trim().length < 5) {
      errors.push('Câu hoàn chỉnh sau khi sửa không được để trống.');
    } else {
      checkEnglishLint(
        'Câu sau khi sửa',
        corrSent,
        { checkArticles: true, checkDoubleWords: true },
        errors,
        warnings
      );
      completedSentence = corrSent;
      if (
        typeof q === 'string' &&
        markerTexts &&
        ANSWER_LETTERS.includes(ans) &&
        typeof correction === 'string' &&
        correction.trim()
      ) {
        const expectedCs = buildErrorSubstitution(q, ans, correction);
        if (expectedCs !== normalizePunctSpaces(corrSent)) {
          errors.push('Câu sau khi sửa chưa khớp khi thay cụm lỗi bằng từ sửa đúng.');
        }
      }
    }
  }

  return { errors, warnings, completedSentence };
}

/**
 * Validates all items in one topic/mode file (no arbitrary 50/500 count limits).
 */
export function validateModeFile(
  items,
  {
    topicId = '',
    prefix = '',
    mode = '',
    isLegacy = false,
  } = {}
) {
  const itemResults = [];
  const fileErrors = [];
  const fileWarnings = [];

  if (!Array.isArray(items)) {
    fileErrors.push('Dữ liệu danh sách câu hỏi không hợp lệ.');
    return {
      itemResults,
      fileErrors,
      fileWarnings,
      stats: {
        count: 0,
        difficulties: { easy: 0, medium: 0, hard: 0 },
        contexts: {},
        subskills: {},
        answers: { A: 0, B: 0, C: 0, D: 0 },
        sources: { curated: 0, authored: 0, manual: 0 },
        miniDialogues: 0,
        tips: 0,
      },
      completedSentences: [],
    };
  }

  if (items.length === 0) {
    return {
      itemResults,
      fileErrors,
      fileWarnings,
      stats: {
        count: 0,
        difficulties: { easy: 0, medium: 0, hard: 0 },
        contexts: {},
        subskills: {},
        answers: { A: 0, B: 0, C: 0, D: 0 },
        sources: { curated: 0, authored: 0, manual: 0 },
        miniDialogues: 0,
        tips: 0,
      },
      completedSentences: [],
    };
  }

  const seenIds = new Map();
  const seenPrimary = new Map();
  const seenCompleted = new Map();
  const completedSentences = [];

  const stats = {
    count: items.length,
    difficulties: { easy: 0, medium: 0, hard: 0 },
    contexts: {},
    subskills: {},
    answers: { A: 0, B: 0, C: 0, D: 0 },
    sources: { curated: 0, authored: 0, manual: 0 },
    miniDialogues: 0,
    tips: 0,
  };

  items.forEach((item, idx) => {
    const res = validateItem(item, { topicId, prefix, mode });
    const errs = [...res.errors];
    const warns = [...res.warnings];

    if (item && typeof item.id === 'string' && item.id) {
      if (seenIds.has(item.id)) {
        errs.push(`Trùng mã câu hỏi '${item.id}' với dòng #${seenIds.get(item.id) + 1}.`);
      } else {
        seenIds.set(item.id, idx);
      }
    }

    if (DIFFICULTIES.includes(item?.difficulty)) {
      stats.difficulties[item.difficulty] += 1;
    }
    if (ALLOWED_CONTEXTS.has(item?.context)) {
      stats.contexts[item.context] = (stats.contexts[item.context] || 0) + 1;
    }
    if (typeof item?.subskill === 'string' && item.subskill) {
      stats.subskills[item.subskill] = (stats.subskills[item.subskill] || 0) + 1;
    }
    if (ALLOWED_SOURCES.has(item?.source)) {
      stats.sources[item.source] += 1;
    }
    if (typeof item?.tip === 'string' && item.tip.trim() && hasVietnameseDiacritics(item.tip)) {
      stats.tips += 1;
    }
    if ((mode === 'mc' || mode === 'fill') && isMiniDialogue(item?.q)) {
      stats.miniDialogues += 1;
    }
    if ((mode === 'mc' || mode === 'error') && ANSWER_LETTERS.includes(item?.a)) {
      stats.answers[item.a] += 1;
    }

    const primaryRaw =
      mode === 'order' ? item?.a : mode === 'error' ? item?.correctedSentence : item?.q;
    if (typeof primaryRaw === 'string' && primaryRaw.trim()) {
      const normP = normalizeSentence(primaryRaw);
      if (seenPrimary.has(normP)) {
        errs.push(`Câu bị trùng nội dung với câu '${seenPrimary.get(normP)}'.`);
      } else {
        seenPrimary.set(normP, item?.id || `#${idx + 1}`);
      }
    }

    if (res.completedSentence) {
      const normComp = normalizeSentence(res.completedSentence);
      completedSentences.push([item?.id || `#${idx + 1}`, normComp]);
      if (mode === 'mc' || mode === 'fill') {
        if (seenCompleted.has(normComp)) {
          warns.push(`Câu hoàn chỉnh trùng với câu '${seenCompleted.get(normComp)}'.`);
        } else {
          seenCompleted.set(normComp, item?.id || `#${idx + 1}`);
        }
      }
    }

    itemResults.push({
      index: idx,
      id: item?.id || `#${idx + 1}`,
      errors: errs,
      warnings: warns,
    });
  });

  return {
    itemResults,
    fileErrors,
    fileWarnings,
    stats,
    completedSentences,
  };
}

export function checkCrossModeOverlaps(modeCompletedMap) {
  const sentToModes = new Map();
  for (const [mode, pairs] of Object.entries(modeCompletedMap || {})) {
    for (const [id, normS] of pairs || []) {
      if (!sentToModes.has(normS)) sentToModes.set(normS, new Map());
      const byMode = sentToModes.get(normS);
      if (!byMode.has(mode)) byMode.set(mode, []);
      byMode.get(mode).push(id);
    }
  }

  let overlapCount = 0;
  const details = [];
  for (const [normS, byMode] of sentToModes.entries()) {
    if (byMode.size >= 2) {
      overlapCount += byMode.size - 1;
      const refs = Array.from(byMode.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([m, ids]) => `${m}:${ids[0]}`)
        .join(', ');
      const preview = normS.length <= 75 ? normS : `${normS.slice(0, 72)}...`;
      details.push(`(${refs}) → "${preview}"`);
    }
  }

  const errors = [];
  if (overlapCount > 3) {
    errors.push(
      `Có ${overlapCount} câu hoàn chỉnh bị trùng chéo giữa các dạng bài (tối đa cho phép 3): ${details.slice(0, 5).join('; ')}`
    );
  }
  return { overlapCount, errors, details };
}
