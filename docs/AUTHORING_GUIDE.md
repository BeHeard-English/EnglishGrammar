# Be Heard Grammar Question Bank — Authoring Guide (`v3.4.0` · v2 Schema · 40,000-Item Bank)

> **Constitution for all 20 Topic Authors and QA Reviewers (`v3.4.0` — 40,000 items, 100% complete).**  
> Every item in `data/topics/<topic>/<mode>.json` must follow this guide before merging.

---

## 1. Mission, Role & Voice

You are a **native American English teacher** writing practical, communicative grammar practice for **Be Heard English** grammar learners in Vietnam (university students & working adults, **CEFR A1–B1**).

- **Natural Spoken American English**: Write sentences people actually say out loud today — at work on Zoom, at a coffee shop, at the airport, with roommates, or chatting with international friends.
- **Preferred American vocabulary & spelling**:
  - Words: `apartment`, `vacation`, `coworker`, `movie theater`, `grocery store`, `commute`, `soccer`, `gotten`, `favorite`, `cell phone`, `fall` (season), `check` (restaurant bill), `line`, `restroom`, `sneakers`, `pants`, `parking lot`, `elevator`, `gas`, `trash`, `fries`, `chips`.
  - Spelling: `color`, `favorite`, `neighbor`, `center`, `theater`, `organize`, `realize`, `traveling`, `traveled`, `canceled`, `program`, `check`.
- **Standard contractions are encouraged** in natural speech: `I'm`, `you're`, `he's`, `she's`, `it's`, `we're`, `they're`, `don't`, `doesn't`, `didn't`, `won't`, `can't`, `couldn't`, `wouldn't`, `shouldn't`, `haven't`, `hasn't`, `hadn't`, `I've`, `I'd`, `I'll`, `isn't`, `aren't`, `wasn't`, `weren't`.
- **NO slang spellings as tested answers or prompt text**:
  - **ERROR** if `gonna`, `wanna`, `gotta`, `ain't`, or `dunno` appears in `q`, `opts`, `a`, `tokens`, `correction`, or `correctedSentence`.
  - You *may* mention reduced spoken pronunciation inside the Vietnamese `tip` field (*Mẹo phát âm & sử dụng*, e.g., *"Khi nói nhanh, người Mỹ thường đọc 'going to' thành 'gonna', nhưng khi viết hãy dùng 'going to'."*).
- **Characters & UTF-8 encoding**:
  - Use **straight ASCII quotes** `'` and `"` in JSON data (never smart/curly quotes `’`, `‘`, `“`, `”` in English fields).
  - Save **direct UTF-8** without `\uXXXX` escape sequences.
  - Keep **zero Vietnamese diacritics** in English fields (`q`, `opts`, `a`, `tokens`, `altAnswers`, `hint`, `correction`, `correctedSentence`). Natural unaccented loanwords and names are encouraged (`pho`, `banh mi`, `ao dai`, `Hanoi`, `Da Nang`, `Hoi An`, `Saigon`, `Tet`, `Minh`, `Linh`).
  - Vietnamese fields (`exp`, `trans`, and `tip` when present) **MUST** use complete, accurate Vietnamese diacritics.

### Banned / Avoid Outdated or British Terms

Replace these whenever writing new items or polishing legacy curated items:

| Avoid (Outdated / UK) | Use Instead (US) | Notes |
| --- | --- | --- |
| `stewardess` | `flight attendant` | Outdated & gendered |
| `cinema` | `movie theater` | Use *"go to the movies"* or *"movie theater"* |
| `mobile phone` | `cell phone` / `phone` | In casual speech, just `phone` is best |
| `flat` (housing) | `apartment` | Avoid `flat` for housing (`flat tire` is fine) |
| `lift` (machine) | `elevator` | `give someone a ride` is clearer than `give a lift` |
| `lorry` | `truck` | UK only |
| `petrol` | `gas` | `gas station`, not `petrol station` |
| `rubbish` | `trash` / `garbage` | `take out the trash` |
| `crisps` | `chips` / `potato chips` | And `chips` (UK) → `fries` |
| `trousers` | `pants` | UK only |
| `trainers` (shoes) | `sneakers` | UK only |
| `waistcoat` | `vest` | UK only |
| `queue` (everyday) | `line` | `wait in line` |
| `autumn` | `fall` | Prefer `fall` in casual American speech |
| `fortnight` | `two weeks` | Rarely used in US English |
| `holiday` (a trip) | `vacation` | Keep `holiday` only for public/cultural holidays (Tet, Thanksgiving, Christmas) |
| `in the team` | `on the team` | Standard American preposition |
| `match` (soccer / team sports) | `game` | *watch the soccer game* (keep `match` for tennis/boxing) |
| `have got` / `has got` (perfect) | `gotten` (process/acquired) vs `got` | Distinguish US `gotten` from possession/UK `got` |
| `travelled` / `cancelled` / `colour` / `favourite` | `traveled` / `canceled` / `color` / `favorite` | Keep US spelling in data (the grader still accepts UK variants in `fill`) |

---

## 2. STRICT PROHIBITION: Zero Script-Generated Questions

- **DO NOT** write or run any Python, JavaScript, or shell script to generate, permute, template-fill, or bulk-translate questions.
- **Why banned?**
  - *Slot-machine trap:* produces lifeless formulaic clones (`"Tom plays soccer on Monday"` / `"Anna plays tennis on Tuesday"`).
  - *Formulaic yet unnatural:* textbook-valid strings that no American speaker would say out loud, or logically broken situations.
  - *Loss of pragmatic nuance:* drops conversational cues and time anchors, causing multiple tenses or choices to become valid at once.
- **Every single question must be hand-authored directly as natural JSON** so each item feels like a unique, memorable micro-scene prepared by a real teacher.
- Scripts in `scripts/` may **ONLY** be used to validate (`scripts/validate_db.py`) and rebuild metadata (`scripts/build_manifest.py`).
- Allowed `source` values: `"curated"`, `"authored"`, `"manual"`. **`"generated"` is strictly banned** by both `scripts/validate_db.py` (inlined Schema v2) and `scripts/build_manifest.py`.

---

## 3. Preserving the 280 Legacy Curated Items

The 14 original topics (`LEGACY_TOPICS` in `scripts/validate_db.py`) include **280 preserved legacy items** (`10 mc + 10 order` per topic = `20` per topic), stored directly with `source: "curated"` inside `data/topics/` so `data/` remains strictly runtime-only (`manifest.json` and `topics/`).

- **Never delete or re-tag `0001`–`0010`** in `mc.json` or `order.json` for any of the 14 legacy topics — keep `source: "curated"` and their original IDs (`<prefix>_mc_0001`..`0010`, `<prefix>_order_0001`..`0010`). `scripts/validate_db.py` enforces `curated_n >= 10` on those files whenever `N >= 50`.
- **6 expanded tenses** (`past_cont`, `future_cont`, `future_perf`, `present_perf_cont`, `past_perf_cont`, `future_perf_cont`) have no legacy items (`curated_n == 0`, 100% `source: "authored"`).
- **Current bank scale (`v3.4.0`, 100% complete):** **40,000 items** (`20` topics × `4` modes × `500` items = `280 curated + 39,720 authored + 0 generated`, `14,907` `altAnswers`, ~`38M`):
  1. **`mc.json` (500 items)**: `0001`–`0010` `curated` (14 legacy topics) + `0011`–`0500` `authored` (or `0001`–`0500` `authored` on the 6 added tenses).
  2. **`order.json` (500 items)**: `0001`–`0010` `curated` (14 legacy topics) + `0011`–`0500` `authored` (or `0001`–`0500` `authored` on the 6 added tenses).
  3. **`fill.json` (500 items)**: `0001`–`0500` `authored`.
  4. **`error.json` (500 items)**: `0001`–`0500` `authored`.
- **Polishing legacy items:** You may fix outdated/British wording (`stewardess` → `flight attendant`, `cinema` → `movie theater`), articles, casing quirks (`tV` → `TV`), commas, `altAnswers`, or enrich `exp`/`trans`/`tip` while preserving the original `id` and `source: "curated"`.

### Expanding Beyond 500 Items per Mode
Never renumber existing IDs. Append new hand-authored items starting at `0501` (`ps_mc_0501`, zero-padded 4+ digits) with `source: "authored"` or `"manual"`. Re-check all file ratios on the full file with `scripts/validate_db.py`.

---

## 4. The 20 Grammar Topics & ID Prefixes (All 12 Tenses + 8 Core Topics)

Output location: `data/topics/<topic>/<mode>.json` where `<mode>` ∈ `{mc, order, fill, error}` (`80` files total).

| # | Topic ID | Prefix | English Name | Vietnamese Name | Category | Level | Curated? |
| :-: | --- | :-: | --- | --- | --- | :-: | :-: |
| 1 | `present_simple` | `ps` | Present Simple | Hiện tại đơn | `tenses` | A1 | Legacy (`20`) |
| 2 | `past_simple` | `pas` | Past Simple | Quá khứ đơn | `tenses` | A1 | Legacy (`20`) |
| 3 | `future_simple` | `fs` | Future Simple | Tương lai đơn | `tenses` | A1–A2 | Legacy (`20`) |
| 4 | `present_cont` | `pc` | Present Continuous | Hiện tại tiếp diễn | `tenses` | A1 | Legacy (`20`) |
| 5 | `past_cont` | `pac` | Past Continuous | Quá khứ tiếp diễn | `tenses` | A2 | `0` (authored) |
| 6 | `future_cont` | `fc` | Future Continuous | Tương lai tiếp diễn | `tenses` | B1 | `0` (authored) |
| 7 | `present_perf` | `pp` | Present Perfect | Hiện tại hoàn thành | `tenses` | A2 | Legacy (`20`) |
| 8 | `past_perf` | `pap` | Past Perfect | Quá khứ hoàn thành | `tenses` | B1 | Legacy (`20`) |
| 9 | `future_perf` | `fp` | Future Perfect | Tương lai hoàn thành | `tenses` | B1 | `0` (authored) |
| 10 | `present_perf_cont` | `ppc` | Present Perfect Continuous | Hiện tại hoàn thành tiếp diễn | `tenses` | B1 | `0` (authored) |
| 11 | `past_perf_cont` | `papc` | Past Perfect Continuous | Quá khứ hoàn thành tiếp diễn | `tenses` | B1 | `0` (authored) |
| 12 | `future_perf_cont` | `fpc` | Future Perfect Continuous | Tương lai hoàn thành tiếp diễn | `tenses` | B1 | `0` (authored) |
| 13 | `cond_3` | `c3` | Conditional Type 3 | Câu điều kiện loại 3 | `clauses` | B1 | Legacy (`20`) |
| 14 | `wish` | `wsh` | Wish Sentences | Câu ước với Wish | `clauses` | A2–B1 | Legacy (`20`) |
| 15 | `passive` | `pasv` | Passive Voice | Câu bị động | `structures` | A2–B1 | Legacy (`20`) |
| 16 | `modal_verbs` | `mod` | Modal Verbs | Động từ khuyết thiếu | `structures` | A1–A2 | Legacy (`20`) |
| 17 | `comp_adj` | `cmp` | Comparative Adjectives | So sánh hơn | `modifiers` | A1–A2 | Legacy (`20`) |
| 18 | `sup_adj` | `sup` | Superlative Adjectives | So sánh nhất | `modifiers` | A1–A2 | Legacy (`20`) |
| 19 | `possessive` | `pos` | Possessive Case | Sở hữu cách & Đại từ sở hữu | `modifiers` | A1 | Legacy (`20`) |
| 20 | `word_type` | `wt` | Word Type | Từ loại (Danh – Động – Tính – Trạng) | `vocabulary` | A2–B1 | Legacy (`20`) |

---

## 5. The 10 Real-Life Context Codes & Format Split

Blend **everyday American life** with **natural Vietnam-relatable situations** when communicating with foreigners or international coworkers (e.g., `Hanoi`, `Da Nang`, `Hoi An`, `Saigon`, `pho`, `banh mi`, `ao dai`, iced coffee, Zoom calls, motorbike, street food, `Tet`, night market). Use diverse names and avoid repeating *John/Mary*.

For modes that support mini-dialogues (`mc` and `fill`), target **~70% single sentences + ~30% two-turn mini-dialogues (`A: ...\nB: ...`)**.

| Code | English Label | Vietnamese Label | Example Situations |
| --- | --- | --- | --- |
| `daily_life` | Daily Life & Routines | Đời sống hằng ngày | morning routine, commute, motorbike, apartment chores, neighbors |
| `family_friends` | Family & Friends | Gia đình & Bạn bè | roommates, parents, reunions, catching up, texting, Tet dinner |
| `food_cafe` | Food & Coffee Shops | Ẩm thực & Quán cà phê | ordering iced coffee, pho, banh mi, street food, split the check, cooking |
| `work_online` | Work & Online Meetings | Công việc & Họp online | Zoom calls, deadlines, coworkers, emails, remote work, slides |
| `study_campus` | Study & Campus | Học tập & Giảng đường | exams, group projects, library, English class, professors |
| `travel_airport` | Travel & Airports | Du lịch & Sân bay | boarding gate, flight attendant, hotel check-in, Da Nang / Hoi An trip, delayed flight |
| `shopping` | Shopping & Errands | Mua sắm & Giao dịch | grocery store, receipts, returning sneakers, online delivery, sales |
| `health_sports` | Health & Sports | Sức khỏe & Thể thao | gym, jogging, soccer, doctor visit, sleep, sore throat |
| `weather_weekend` | Weather & Weekends | Thời tiết & Cuối tuần | sudden rain, fall breeze, weekend getaway, picnic, traffic |
| `entertainment` | Entertainment & Media | Giải trí & Truyền thông | movie theater, podcasts, shows, concerts, gaming, music |

---

## 6. Exact Quotas per File (`N = 500` Complete Standard & Scaling Rules)

All percentages scale linearly with file size `N`. All 80 files are currently complete at **`N = 500`** (`225E / 200M / 75H`, `150` mini-dialogues per `mc`/`fill` file, `0/3` cross-mode overlaps).

| Metric | Target (`N = 500`) | Accepted Range (`N = 500`) | Baseline (`N = 50`) | Scaling Rule |
| --- | --- | --- | --- | --- |
| Total items | `500` | `>= 500` (`--min-count 500`) | `>= 50` | Exact `500` per file |
| Curated items (`mc` & `order`, 14 `LEGACY_TOPICS`) | `10` | `>= 10` when `N >= 50` | `>= 10` | IDs `0001`–`0010` (`0` for 6 added tenses) |
| Difficulty: `easy` (A1 — familiar scene, concise, clear cue) | `225` (45%) | `190–260` | `19–26` | `[0.38, 0.52]` |
| Difficulty: `medium` (A2 — richer context, subordinate clause, VN trap) | `200` (40%) | `170–230` | `17–23` | `[0.34, 0.46]` |
| Difficulty: `hard` (B1 — subtle nuance, complex clause, real exceptions) | `75` (15%) | `50–110` | `5–11` | `[0.10, 0.22]` |
| Mini-dialogues (`A: ...\nB: ...`) in `mc` & `fill` | `150` (30%) | `110–200` | `11–20` | `[0.22, 0.40]` |
| Mini-dialogues in `order` & `error` | `0` | `== 0` | `== 0` | Always `0` |
| Distinct `context` codes | `10` | `>= 7` of 10 | `>= 7` | `>= 7` |
| Max items per single `context` | `<= 60` | `<= 120` | `<= 12` | `<= 0.24 * N` |
| Distinct `subskill` values | `8–15+` | `>= 5` | `>= 5` | `>= 5` (`snake_case`) |
| Max items per single `subskill` | `<= 100` | `<= 150` | `<= 15` | `<= 0.30 * N` |
| Answer balance `A / B / C / D` (`mc` AND `error`) | `125` each (25%) | `100–150` each | `10–15` each | `[round(0.20*N), round(0.30*N)]` |
| `tip` (*Mẹo phát âm & sử dụng*) coverage | `200–275` (40–55%) | `>= 150` | `>= 15` | `>= 0.30 * N` |
| Cross-mode exact completed-sentence overlaps | `0` | `<= 3` per topic | `<= 3` | Across all 4 files of a topic |

### How to Balance `A / B / C / D` in `error` Mode (Stop Dumping Errors in B!)

A common mistake is putting almost every error in slot **B** (main verb). Intentionally plan equal counts per slot (25% each) before writing:

- **Slot A (sentence opening — ~25%)**:
  - Wrong auxiliary in questions (`[A:Does]` your coworkers... → `Do`)
  - Wrong determiner/article/possessive (`[A:Mines]` apartment... → `My`; `[A:An]` university... → `A`)
  - Wrong leading conjunction/if-clause verb (`If I [A:would know]...` → `had known`; `[A:Despite]` it rained... → `Although`)
  - Wrong subject form or opening adverb (`[A:Yesterday]`, I will...; `[A:Quick]` she ran... → `Quickly`)
- **Slot B (main verb / auxiliary / subject-verb — ~25%)**:
  - Missing `-s/-es`, double past (`didn't [B:went]`), wrong participle, missing `be` in passive/continuous, wrong modal verb form (`must [B:to go]`).
- **Slot C (middle clause / preposition / comparative / noun phrase — ~25%)**:
  - Wrong preposition (`good [C:in]` → `at`, `interested [C:for]` → `in`, `since [C:three years]` → `for`)
  - Wrong comparative/superlative marker (`more [C:easier]` → `easier`, `taller [C:as]` → `than`)
  - Wrong word type inside middle phrase (`a very [C:comfortably]` → `comfortable` chair)
  - Wrong second-clause auxiliary after comma (`If he had left early, he [C:will]` → `would` have caught the bus).
- **Slot D (sentence tail — ~25%)**:
  - Wrong adverb/adjective at end (`speaks English very [D:good]` → `well`)
  - Wrong possessive pronoun (`a friend of [D:me]` → `mine`; `that phone is [D:her]` → `hers`)
  - Wrong time expression (`seen him [D:yesterday]` → `recently` / `since yesterday`)
  - Wrong trailing verb/infinitive/gerund/participle (`decided [D:going]` → `to go`; `would have [D:win]` → `won`).

---

## 7. Single Unambiguous Answer Rules (Zero Ambiguity)

Every item must admit **one clear primary answer** (plus exhaustive `altAnswers` where applicable in `order` and `fill`):

- **`modal_verbs` (`should`/`ought to`, `must`/`have to`):** Never place `should` together with `ought to`, or `must` together with `have to`, in `mc` `opts` when both fit the meaning naturally.
- **`will` vs `be going to` (`future_simple`):** Supply unambiguous pragmatic signals — spontaneous decision, promise, or offer at the moment of speaking → `will`; prior plan or visible evidence → `be going to`.
- **American `present_perf` with `just` / `already` / `yet`:** In spoken American English, native speakers commonly use Past Simple with `just`/`already`/`yet` (*"Did you eat yet?"*, *"I already sent it."*). Never build an ambiguous Present Perfect vs Past Simple trap around those adverbs alone unless an exclusive time cue (`since`, `for`, `so far`, `ever`, `never ... before`) clearly locks in Present Perfect.
- **`wish` (`was` vs `were`):** Never pit `was` directly against `were` in `mc` `opts` (casual spoken American English uses both *"I wish I were"* and *"I wish I was"*). Use clearly incorrect distractors (`am`, `will be`, `have been`, `would be`) and explain the standard `were` vs casual spoken `was` nuance inside `tip`.
- **Dual comparatives & superlatives (`comp_adj` / `sup_adj`):** Never put both accepted forms of two-syllable adjectives (`quieter`/`more quiet`, `cleverer`/`more clever`, `simpler`/`more simple`, `friendlier`/`more friendly`) in the same `mc` `opts`. In `fill`, include the twin form in `altAnswers`.
- **`word_type`:** Never leak POS tags inside `opts` (separate them into `optHints`); avoid blanks where both a compound-noun modifier (noun adjunct) and an adjective are equally grammatical.
- **`error` (single error & no co-bracketing):**
  - Every sentence must contain **strictly one error** — the other 3 bracketed slots **and** all unbracketed words must be completely grammatical and natural.
  - **No co-bracketing** overlapping/split corrections and **no empty-string deletions**. When an extra word must be removed, wrap it with its adjacent word inside a single slot (e.g., `[C:more faster]` → `correction: "faster"`).
- **`order` & `fill`:** List all valid permutations (`If`-clause swap, `X and Y`, movable time adverbs) and standard contraction/full-form twins (`doesn't go` ↔ `does not go`, `would've called` ↔ `would have called`) in `altAnswers`.

---

## 8. Schema v2 Field Contract (Enforced Directly by `scripts/validate_db.py`)

All Schema v2 rules are enforced in pure Python inside `scripts/validate_db.py` (`additionalProperties: false` on root wrapper and `unevaluatedProperties: false` per mode — no extra/cross-mode keys allowed).

File wrapper (`data/topics/<topic>/<mode>.json`, `schemaVersion` must be integer `2`, `items` non-empty):
```json
{
  "topic": "present_simple",
  "mode": "mc",
  "schemaVersion": 2,
  "items": [ ... ]
}
```

### Common Fields (Every Item)
- `id` *(required)*: `<prefix>_<mode>_0001` (lowercase `a-z0-9_`, exact `\A...\Z`, globally unique across all 80 files).
- `type` *(required)*: `"mc" | "order" | "fill" | "error"` (must match wrapper `mode`).
- `tag` *(required)*: One of the 20 topic IDs (must match wrapper `topic`).
- `subskill` *(required)*: Non-empty `snake_case` string (`\A[a-z][a-z0-9]*(?:_[a-z0-9]+)*\Z`, e.g., `third_person_es`, `yn_question`, `adv_of_manner`).
- `context` *(required)*: One of the 10 context codes.
- `difficulty` *(required)*: `"easy" | "medium" | "hard"`.
- `source` *(required)*: `"curated" | "authored" | "manual"` (NEVER `"generated"`).
- `exp` *(required, min 10 non-whitespace chars)*: **2–3 lines in Vietnamese** explaining: (1) real-life context / core grammar rule, (2) why the correct answer fits (and briefly why tempting distractors fail), (3) common Vietnamese learner pitfall (e.g., adding `to` after modals, dropping `-s/-es`, translating *"từ 3 năm"* into `since three years`).
- `trans` *(required, min 3 non-whitespace chars)*: Natural Vietnamese translation that sounds like real speech (never robotic word-for-word translation). For mini-dialogues, preserve `A: ...\nB: ...`.
- `tip` *(optional, UI label `"Mẹo phát âm & sử dụng"`, min 5 non-whitespace chars — omit key when unused, never `""`)*: Genuinely useful American English pronunciation, linking, stress, contraction, or pragmatic usage advice in Vietnamese (cover `>= 30%`, aim `40–55%`). **Verify IPA transcription accuracy** using standard American English notation (rhotic `/r/`, alveolar flap `/ɾ/`, schwa `/ə/`). No filler like *"Hãy nhớ kỹ quy tắc này!"*.
- `patternId`, `conceptId` *(optional, non-empty string)*: Editorial anti-collision tracking tags if useful.

*(Note: minimum lengths for English fields — `mc.q` ≥ 5, `fill.q` ≥ 5, `error.q` ≥ 10, `order.a` ≥ 5, `order.altAnswers[*]` ≥ 5, `error.correctedSentence` ≥ 5.)*

### Mode-Specific Rules

1. **`mc` (Multiple Choice)**:
   - `q`: Contains `____` **exactly once**. Mini-dialogues use `"A: ...\nB: ..."` (newline `\n`).
   - `opts`: Array of **4 distinct** (case-insensitive) non-empty strings.
     - **NO POS tags inside `opts`** (never `"beauty (noun)"` — put `"noun"` in `optHints`!).
     - **NO meta-options** (never `"B or C"`, `"Both A and B"`, `"All of the above"`, `"None of the above"`).
   - `a`: `"A" | "B" | "C" | "D"`.
   - `optHints` *(optional; **REQUIRED for `word_type`**)*: Array of 4 short strings (e.g., `["noun", "adjective", "adverb", "verb"]`) shown after the learner answers (or when hints are enabled).

2. **`order` (Sentence Reordering)**:
   - `tokens`: **4–13 single-word** non-empty strings with **NO spaces inside any token**.
     - Length targets: `easy` **4–8** tokens, `medium` **6–10** tokens, `hard` **8–13** tokens.
     - Shuffle tokens so they are NOT already in canonical order.
     - Lowercase an ordinary sentence-initial word so it doesn't give away the answer (`"Usually"` → `"usually"`).
     - **Keep capitalization** for `I`, `I'm`, `I'd`, `I've`, `I'll`, proper nouns (`Tom`, `Japan`, `Hanoi`, `Monday`, `English`, `Zoom`), and acronyms (`TV`, `AM`, `PM`, `USB`, `AI`).
     - If `a` ends with `?` or `!`, put `"?"` or `"!"` as a **separate final token** (`tokens[-1]`). Do **not** include `.` or `,` as tokens.
     - Mid-sentence interjections like `"Shh!"` or `"Hey!"` are allowed when `a` ends with `.` (e.g., `["sleeping", "baby", "the", "is", "Shh!"]` → `"Shh! The baby is sleeping."`).
   - `a`: Canonical punctuated American English sentence (starts capitalized, ends with `.`, `?`, or `!`, includes proper commas such as after a leading `If`-clause).
   - `altAnswers` *(optional)*: Array of all other grammatically valid sentences made from the **exact same token multiset**:
     - Coordinated pairs: `"I like coffee and tea."` / `"I like tea and coffee."`
     - Movable time adverbs: `"Tomorrow I will call him."` / `"I will call him tomorrow."`
     - Swapped `If`-clauses: `"If it hadn't rained, we would have walked."` / `"We would have walked if it hadn't rained."`
     - **`comp_adj` warning**: Avoid reversible comparison pairs like `Tom is taller than Ben` (unless both are in `altAnswers` — far better to use clearly asymmetric real-world comparisons like `"The subway is faster than the bus."` or `"A laptop is heavier than a tablet."`!).

3. **`fill` (Fill in the Blank)**:
   - `q`: Contains `____` **exactly once**. Mini-dialogues use `"A: ...\nB: ..."`.
   - `hint`: Clear, unambiguous cue shown to the learner (e.g., `"not / go"`, `"write"`, `"beauty"`, `"be / late"`). For `passive`, specify verb and clearly signal passive via context (e.g., `"build"`).
   - `posHint` *(optional — recommended for `word_type`)*: Part of speech cue (e.g., `"adverb"`, `"noun"`).
   - `a`: Primary natural American English answer.
   - `altAnswers` *(optional — strongly recommended whenever contractions apply)*: Array of distinct accepted variants — **always pair contractions and full forms** (e.g., `a: "doesn't go"`, `altAnswers: ["does not go"]`; `a: "would've called"`, `altAnswers: ["would have called"]`; `a: "canceled"`, `altAnswers: ["cancelled"]`).

4. **`error` (Error Identification)**:
   - `q`: Single sentence (NO mini-dialogues) containing `[A:...]`, `[B:...]`, `[C:...]`, `[D:...]` **exactly once each in ascending order A → B → C → D**.
   - `opts`: Array of 4 strings matching the **exact text** inside `[A:...]`, `[B:...]`, `[C:...]`, `[D:...]`.
   - `a`: `"A" | "B" | "C" | "D"`.
   - `correction`: Distinct replacement string for slot `a` (`correction.lower() != opts[idx].lower()`). Write a real replacement (avoid deleting a word to empty string; include the neighboring word inside the bracket, e.g., `[C:more faster]` → `correction: "faster"`).
   - `correctedSentence`: **Exact sentence** produced by replacing the erroneous `[X:...]` with `correction` and unwrapping the other three markers (leaving punctuation and spacing clean).

---

## 9. Concrete PASS vs FAIL Examples

### Mode 1: `mc`

**FAIL — Two valid answers + British word + weak explanation (`modal_verbs`):**
```json
{
  "q": "You ____ book cinema tickets early on weekends.",
  "opts": ["should", "ought to", "must", "can"],
  "a": "A",
  "exp": "Dùng should để khuyên."
}
```
*Why it fails:* Both `should` and `ought to` are correct advice! Uses UK `cinema` instead of `movie theater`. `exp` is 1 bare line with no context or learner pitfall.

**FAIL — `wish` ambiguity (`was` vs `were`):**
```json
{
  "q": "I wish I ____ closer to my office.",
  "opts": ["am", "was", "were", "will be"],
  "a": "C"
}
```
*Why it fails:* In real spoken American English, native speakers say both *"I wish I were"* (standard/tested) and *"I wish I was"* (informal speech). Never pit `was` directly against `were` in `mc` — instead use `["am", "were", "would be", "have been"]` and explain the spoken `was` nuance in `tip`!

**FAIL — POS tag leaked inside `opts` (`word_type`):**
```json
{
  "opts": ["confidence (noun)", "confident (adj)", "confidently (adv)", "confide (verb)"]
}
```
*Why it fails:* Leaks the answer! Keep `opts` bare (`["confidence", "confident", "confidently", "confide"]`) and move labels into `optHints`.

**PASS (`modal_verbs`, mini-dialogue, natural US English):**
```json
{
  "id": "mod_mc_0014",
  "type": "mc",
  "tag": "modal_verbs",
  "subskill": "advice_should",
  "context": "entertainment",
  "difficulty": "easy",
  "source": "authored",
  "q": "A: Do you think we can just buy tickets at the movie theater tonight?\nB: It's opening night, so we ____ reserve seats online first.",
  "opts": ["should", "could have", "must to", "are"],
  "a": "A",
  "exp": "Dùng 'should + V nguyên mẫu' để đưa ra lời khuyên hợp lý cho tình huống hiện tại/tương lai (phim mới ra rạp nên đặt vé trước). Người Việt hay nhầm thêm 'to' sau động từ khuyết thiếu ('must to' là sai ngữ pháp), còn 'could have' chỉ dùng cho quá khứ.",
  "trans": "A: Bạn nghĩ tối nay tụi mình cứ ra rạp mua vé luôn được không?\nB: Tối nay chiếu mở màn đó, nên tụi mình nên đặt chỗ trước trên mạng.",
  "tip": "Trong tiếng Mỹ, 'should' khi nói nhanh thường được rút nhẹ âm nguyên âm, nghe như /ʃəd/ (we should reserve → /wi ʃəd rɪˈzɜːrv/), và chữ 'l' hoàn toàn câm."
}
```

---

### Mode 2: `order`

**FAIL — Multi-word token + leaked capitalization + missing `?` token + reversible comparison:**
```json
{
  "tokens": ["Usually", "does", "Ben", "taller than", "Tom"],
  "a": "Tom is taller than Ben."
}
```
*Why it fails:* `"taller than"` contains a space (violates single-word rule), `"Usually"` is capitalized and not even in `a`, and `"Tom is taller than Ben"` is reversible without `altAnswers`.

**PASS (`cond_3`, clean tokens + `altAnswers` + comma in `a`):**
```json
{
  "id": "c3_order_0012",
  "type": "order",
  "tag": "cond_3",
  "subskill": "if_clause_negative",
  "context": "work_online",
  "difficulty": "medium",
  "source": "authored",
  "tokens": ["alarm", "set", "had", "my", "if", "I", "wouldn't", "have", "overslept", "I"],
  "a": "If I had set my alarm, I wouldn't have overslept.",
  "altAnswers": [
    "I wouldn't have overslept if I had set my alarm."
  ],
  "exp": "Câu điều kiện loại 3 diễn tả sự tiếc nuối về việc đã không xảy ra trong quá khứ: If + S + had + V3, S + wouldn't have + V3. Lưu ý khi mệnh đề 'If' đứng đầu câu cần có dấu phẩy ngăn cách; 'set' có V1–V2–V3 giống nhau (set–set–set), đừng thêm '-ed' thành 'setted'.",
  "trans": "Nếu tôi đặt báo thức thì tôi đã không ngủ quên rồi.",
  "tip": "Khi nói chuyện tự nhiên ở Mỹ, 'wouldn't have' thường được nối âm thành 'wouldn't've' (/ˈwʊdntəv/) để câu trôi chảy hơn."
}
```

---

### Mode 3: `fill`

**FAIL — Ambiguous hint + missing contraction alternative + robotic sentence:**
```json
{
  "q": "She ____ to school.",
  "hint": "go",
  "a": "does not go"
}
```
*Why it fails:* `hint: "go"` doesn't tell the learner it's negative! Missing `altAnswers: ["doesn't go"]`. No time context so `went`, `is going`, `goes` all fit!

**PASS (`present_simple`, clear context + contraction & full form):**
```json
{
  "id": "ps_fill_0008",
  "type": "fill",
  "tag": "present_simple",
  "subskill": "negative_third_person",
  "context": "food_cafe",
  "difficulty": "easy",
  "source": "authored",
  "q": "A: Should I grab an iced latte for Linh?\nB: No, thanks. She ____ coffee after 2 PM because it keeps her awake.",
  "hint": "not / drink",
  "a": "doesn't drink",
  "altAnswers": ["does not drink"],
  "exp": "Câu nói về thói quen hằng ngày với chủ ngữ ngôi thứ ba số ít 'She' nên dùng phủ định 'doesn't + V nguyên mẫu'. Lỗi rất phổ biến của người Việt là giữ lại '-s' thành 'doesn't drinks' hoặc dùng nhầm 'don't drink'.",
  "trans": "A: Mình mua thêm một ly latte đá cho Linh nhé?\nB: Thôi cảm ơn. Cô ấy không uống cà phê sau 2 giờ chiều vì nó làm cô ấy khó ngủ.",
  "tip": "Khi muốn nói 'mua nhanh một ly đồ uống/đồ ăn', người Mỹ rất hay dùng động từ 'grab' (grab a coffee, grab lunch) thay vì lúc nào cũng dùng 'buy'."
}
```

---

### Mode 4: `error`

**FAIL — TWO errors in one sentence + empty-string deletion + `correctedSentence` mismatch:**
```json
{
  "q": "She [A:work] at [B:a] university and [C:go] home [D:by the bus].",
  "opts": ["work", "a", "go", "by the bus"],
  "a": "A",
  "correction": "works",
  "correctedSentence": "She works at a university and goes home by bus."
}
```
*Why it fails:* THREE errors (`work`→`works`, `go`→`goes`, `by the bus`→`by bus`)! Only slot `A` was marked wrong, so substituting `A` doesn't even match `correctedSentence`.

**PASS (`present_perf`, error placed in slot D for A/B/C/D balance, exactly 1 error):**
```json
{
  "id": "pp_error_0019",
  "type": "error",
  "tag": "present_perf",
  "subskill": "since_vs_for",
  "context": "daily_life",
  "difficulty": "medium",
  "source": "authored",
  "q": "My [A:older sister] [B:has lived] in that [C:downtown apartment] [D:since three years].",
  "opts": ["older sister", "has lived", "downtown apartment", "since three years"],
  "a": "D",
  "correction": "for three years",
  "correctedSentence": "My older sister has lived in that downtown apartment for three years.",
  "exp": "'Three years' là một khoảng thời gian (duration), nên trong thì hiện tại hoàn thành phải dùng 'for', không dùng 'since' (chỉ mốc thời gian như 'since 2023'). Người Việt hay dịch 'từ 3 năm nay' nên dễ nhầm sang 'since'.",
  "trans": "Chị gái tôi đã sống ở căn hộ khu trung tâm đó được ba năm rồi.",
  "tip": "Trong tiếng Mỹ, 'downtown' dùng trực tiếp như tính từ trước danh từ ('downtown apartment', 'downtown office') mà không cần giới từ."
}
```

---

## 10. Two-Layer QA Rubric

Every new or edited batch must pass **both** layers before rebuilding the manifest or merging. Keep the author and the Layer-2 reviewer independent whenever possible.

### Layer 1: Automated Technical Validation (`scripts/validate_db.py`)
Run from the project root before updating `data/manifest.json`:
```bash
PYTHONDONTWRITEBYTECODE=1 python3 scripts/validate_db.py --topic <topic_id> --strict --min-count 500 --report
PYTHONDONTWRITEBYTECODE=1 python3 scripts/validate_db.py --all --strict --min-count 500 --report
```
- **Must exit with code `0` (zero errors).**
- Review every `WARNING` too (British/outdated terms, unexpected capitalization in `order` tokens, etc.) and fix unless intentionally justified.
- Check overall progress across all 20 topics:
  ```bash
  PYTHONDONTWRITEBYTECODE=1 python3 scripts/validate_db.py --progress --min-count 500 --target-count 500
  ```
- Pull a random audit sample for human review:
  ```bash
  PYTHONDONTWRITEBYTECODE=1 python3 scripts/validate_db.py --topic <topic_id> --sample 12 --seed 42
  ```

### Layer 2: Native American ESL Reviewer Checklist (PASS / FAIL)

An independent reviewer inspects new/modified items (at least 20% for spot checks, 100% for new waves, plus all `hard` items and any flagged warnings) against these 10 gates:

| # | Gate | FAIL Trigger |
| :-: | --- | --- |
| 1 | **Spoken Naturalness** | Stiff textbook English no native American speaker would say out loud. |
| 2 | **Single Unambiguous Answer** | Two `opts` could reasonably be accepted in `mc` (`should`/`ought to`, `must`/`have to`, `was`/`were`, dual comparatives, unclear `will`/`going to`, ambiguous US `just/already/yet`), or `fill` allows an unlisted tense. |
| 3 | **Plausible Distractors** | Joke options, impossible gibberish, or leaked POS/meta labels inside `opts`. |
| 4 | **Single Error Only (`error`)** | A second unflagged grammar/article/preposition mistake exists outside the answer slot, co-bracketing occurs, or an empty deletion is required. |
| 5 | **American English Fidelity** | Outdated or UK terms (`stewardess`, `cinema`, `petrol`, `mobile phone`, `lorry`, `autumn`, `fortnight`, `in the team`) or slang spellings (`gonna`, `wanna`) in tested fields. |
| 6 | **Authentic Contexts** | Repetitive subjects (`John`/`Mary`), childish scenarios, or missing Vietnam-relatable/adult scenes. |
| 7 | **Zero Template Smell** | Pairs of items that look copy-pasted with only one noun/name swapped. |
| 8 | **`altAnswers` Completeness** | `order` omits obvious valid swaps (`If`-clause order, `X and Y`); `fill` omits standard contraction/full-form or dual-comparative twin. |
| 9 | **Vietnamese `exp` & `trans`** | Robotic translation, factually wrong grammar explanation, fewer than 2 meaningful points, or missing diacritics. |
| 10 | **High-Value `tip` & IPA** | Generic filler instead of real US pronunciation, linking, stress, or pragmatic advice, or inaccurate American IPA (`/r/`, `/ɾ/`, `/ə/`). |

**Verdict:** `PASS` only when **all 10 gates pass** and Layer 1 exits `0`. Any FAIL returns exact item IDs + suggested fixes to the topic author.
