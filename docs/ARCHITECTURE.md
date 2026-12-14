# Kiến Trúc & Hợp Đồng Kỹ Thuật — Grammar Master (`v3.6.1`)

Ứng dụng web tĩnh **Be Heard | Grammar Master** (Schema dữ liệu v2, phát hành **`v3.6.1`**, **40.000 câu — 100% hoàn thiện**) là dự án tự khép kín dùng HTML5 + CSS3 + ES Modules thuần, inline Lucide SVG, header độc lập 2 nút gọn, hệ thống preset thông minh `userBase`, chuyển động 60fps (`0` `transition: all`), Light/Dark mode lan tròn `startViewTransition()`, logo đầy đủ `./assets/logo.svg` tách biệt bộ favicon tab trình duyệt thuần vector `BH` monogram, lazy-load JSON và URL canonical `https://beheard-english.github.io/EnglishGrammar/`.

> Xem thêm quy chuẩn phát triển tổng thể tại [`DEVELOPMENT.md`](./DEVELOPMENT.md).

---

## 1. Sơ Đồ Kiến Trúc

```mermaid
flowchart TD
    HTML["index.html (Anti-Flash Theme & Layout + ES Module + file:// Banner)"] --> APP["js/app.js (Controller, userBase Presets, Theme, Wizard & Event Delegation)"]
    APP --> STORAGE["js/storage.js (localStorage v2 + Theme + Backup JSON)"]
    APP --> LOADER["js/db-loader.js (Lazy Fetch + Memory Cache)"]
    APP --> ENGINE["js/quiz-engine.js (Pure Selection & Display Prep)"]
    APP --> GRADER["js/grader.js (Pure Normalization & Grading)"]
    APP --> ICONS["js/icons.js (Inline Lucide SVG Registry)"]
    APP --> RENDERER["js/renderer.js (XSS-Safe DOM + DocumentFragment)"]

    ENGINE --> STORAGE
    ENGINE --> LOADER
    GRADER --> LOADER
    RENDERER --> ENGINE
    RENDERER --> ICONS

    LOADER -->|"fetch no-cache"| MANIFEST["data/manifest.json"]
    LOADER -->|"fetch ?v=version-updatedAt"| TOPICS["data/topics/{topic}/{mode}.json"]

    BUILD["scripts/build_manifest.py"] -.->|"generates"| MANIFEST
    VALID["scripts/validate_db.py (Inlined Schema v2 + Ratios)"] -.->|"validates (read-only)"| TOPICS
    TEST["scripts/test_engine.mjs"] -.->|"30 Node unit tests (no DOM)"| STORAGE
    TEST -.-> LOADER
    TEST -.-> ENGINE
    TEST -.-> GRADER
```

> **Tách biệt thuần túy:** 4 module `storage.js`, `db-loader.js`, `quiz-engine.js`, `grader.js` **không phụ thuộc DOM**, import và chạy trực tiếp trên Node.js qua `node scripts/test_engine.mjs`.

---

## 2. Cấu Trúc Thư Mục Đầy Đủ

```text
EnglishGrammar/
├── .nojekyll                   # Tắt Jekyll để deploy trực tiếp trên GitHub Pages
├── .gitignore                  # Bỏ qua cache, file tạm, IDE & offline-bundle cấm (đa nền tảng)
├── index.html                  # Giao diện 2 view (setup-view 3-step single-DOM, test-view), anti-flash theme + data-setup-layout + data-standalone, CLS skeletons, sticky bar, modal (#stats, #confirm, #install)
├── site.webmanifest            # PWA web manifest (đường dẫn tương đối ./, icon any + maskable 192/512)
├── sw.js                       # Service Worker App-Shell nhẹ (100% ./, network-first shell, KHÔNG pre-cache data/topics/**, cache tối đa 40 pool đã mở)
├── AGENTS.md                   # Router luật cục bộ (<= 60 dòng)
├── README.md                   # Hướng dẫn cho người học & biên tập viên
├── assets/                     # Tách logo in-app đầy đủ (logo.svg) khỏi favicon PA 3 thuần vector (favicon.{svg,ico}, favicon-16x16.png, favicon-32x32.png) + PNG PWA 180/192/512, maskable 192/512 & og-cover.png
├── studio.html                 # Công cụ biên soạn nội bộ (noindex, không liên kết từ index.html, 0 Python)
├── css/
│   ├── style.css               # Royal Navy (#031383) + Sunny Gold (#FFD700), Light/Dark, motion tokens (0 transition: all), 360px–desktop (chuẩn 390×844), safe-area-inset-*
│   └── studio.css              # Stylesheet cho Grammar Studio nội bộ (Light/Dark, responsive, 0 transition: all)
├── js/
│   ├── icons.js                # Self-contained inline Lucide SVG icon registry (không CDN) + AVAILABLE_TOPIC_ICONS
│   ├── storage.js              # Persistence layer, theme & sao lưu/khôi phục JSON v2
│   ├── db-loader.js            # Lazy-load manifest & topic pools + normalizeItem
│   ├── quiz-engine.js          # Quota, filter, Unseen-First LRU, anti-collision, shuffle
│   ├── grader.js               # Chuẩn hóa chuỗi, viết tắt, Anh–Mỹ & chấm 4 mode
│   ├── renderer.js             # Render DOM an toàn (escapeHtml, không inline on*=)
│   ├── app.js                  # Entry controller (DOM state, userBase preset, theme toggle, timer, event delegation)
│   └── studio/                 # Pure ES Modules cho Grammar Studio (manifest-builder, item-helpers, validator, workspace-fs, studio-app)
├── data/                       # THUẦN RUNTIME: chỉ gồm manifest.json + topics/
│   ├── manifest.json           # Chỉ mục tổng hợp (TỰ SINH — không sửa tay)
│   └── topics/<topic_id>/      # 92 file (20 chủ đề published × 500 + 3 chủ đề draft × 1 câu mẫu = 40.012 câu)
├── scripts/
│   ├── topics_registry.json    # Single Source of Truth cho danh mục chủ đề (id, icon, status: published|draft, legacy)
│   ├── validate_db.py          # Kiểm định Schema v2 (đọc động registry, hỗ trợ draft & --strict-drafts)
│   ├── build_manifest.py       # Sinh lại data/manifest.json từ topics_registry.json
│   ├── test_engine.mjs         # 32 Node.js unit & full-bank integrity tests
│   └── test_studio.mjs         # Unit tests cho Grammar Studio & kiểm tra khớp 100% manifest.json
├── .github/workflows/qa.yml    # CI tự động chạy validate_db, build_manifest, test_engine, test_studio, node --check
└── docs/
    ├── DEVELOPMENT.md          # Chuẩn phát triển, UI/UX, motion 60fps, bảo mật, Git & Pages
    ├── ARCHITECTURE.md         # File này
    ├── DATA_WORKFLOW.md        # Hiện trạng 40.000 câu (100%), bảo trì, thêm chủ đề & CLI scripts
    └── AUTHORING_GUIDE.md      # Hiến pháp biên soạn tiếng Anh Mỹ & QA 2 lớp
```

*(Thư mục `data/` thuần runtime: mọi quy tắc Schema v2 được gộp trực tiếp vào `scripts/validate_db.py`, và toàn bộ `280` câu gốc được bảo tồn với `source: "curated"` tại ID `0001..0010` trong `data/topics/`.)*

---

## 3. Hợp Đồng 7 Module JavaScript (`js/`)

### 3.1. `js/storage.js` (Pure ES module)

- **`localStorage` keys (`STORAGE_KEYS`):**
  - `settings`: `'beheard_grammar_v2_settings'`
  - `progress`: `'beheard_grammar_v2_progress'` — cấu trúc `{ seen: { "<tag>:<type>": string[] }, wrong: { "<id>": { tag, type, count, lastAt } }, topicStats: { "<tag>": { correct, total } } }` (`seen` lưu theo thứ tự **LRU cũ nhất đứng đầu**).
  - `history`: `'beheard_grammar_v2_history'` — mảng tối đa `MAX_HISTORY = 50` bản ghi, mới nhất đứng đầu.
  - `theme`: `'beheard_grammar_v2_theme'` — `'light'` hoặc `'dark'` (khi chưa lưu, mặc định theo `prefers-color-scheme`).
  - Key thăm dò tạm: `'__beheard_storage_probe__'` (ghi rồi xóa ngay trong `resolveDefaultAdapter()`).
- **Named exports:**
  - Hằng số: `STORAGE_KEYS`, `BACKUP_VERSION` (`2`), `MAX_HISTORY` (`50`), `DEFAULT_SETTINGS` (mặc định **`setupLayout: 'auto'`** — giải quyết `'wizard'` tại `<= 600px` và `'full'` tại `> 600px` — **`viewMode: 'focus'`**, **`feedbackMode: 'instant'`** và **`useExpandedBank: true`**; giữ nguyên khóa lưu trữ **`showSpeakingTip`** để tương thích ngược, nhãn UI là **`"Mẹo phát âm & sử dụng"`**).
  - Helper / Factory: `cloneDefaultSettings()`, `createMemoryAdapter()`, `createStorage(adapter)`.
  - Hàm ủy quyền từ `defaultStorage`: `loadSettings`, `saveSettings`, `resetSettings`, `loadProgress`, `markSeen`, `recordGradingResults`, `resetSeen(topicIds, modeIds)`, `clearWrong(ids)`, `loadHistory`, `addHistory`, `loadTheme`, `saveTheme`, `clearTheme`, `clearAll`, `exportBackup`, `importBackup`.
  - *(Lưu ý: `saveProgress(progress)` nằm trên instance trả về bởi `createStorage()`, không re-export ở top-level.)*
- **Default export:** `defaultStorage`.
- **An toàn:** Tự fallback sang `createMemoryAdapter()` khi không có `localStorage` (Node.js / private mode / quota exceeded). `importBackup(rawJson)` kiểm tra chặt `version === 2`, `settings`, `progress.{seen,wrong,topicStats}`, `history` trước khi ghi đè.

### 3.2. `js/db-loader.js` (Pure ES module)

- **Named exports:**
  - `resolveAnswerIndex(answer)` — chuyển `'A'..'D'`, `0..3`, hoặc `'0'..'3'` thành chỉ số `0..3` (mặc định `0`).
  - `normalizeItem(raw, topicId, mode)` — chuẩn hóa item 4 mode (`mc`, `order`, `fill`, `error`), hỗ trợ cả legacy `order` dạng `q: "a / b / c"`.
  - `buildRelativeFileUrl(file, manifest)` — bỏ `./` hoặc `/` thừa ở đầu rồi trả về `./${cleanFile}?v=${version}-${updatedAt}`.
  - `createDbLoader(fetchImpl)` — trả về `{ loadManifest, loadPools, normalizeItem, clearCache, getCachedKeys }`.
  - Hàm ủy quyền từ `defaultLoader`: `loadManifest()`, `loadPools(manifest, topicIds, modeIds, onProgress, options)` (`options.useExpandedBank === false` bỏ qua fetch các mode/chủ đề có `core.count === 0`), `clearCache()`.
- **Default export:** `defaultLoader`.
- **Chiến lược cache:** `loadManifest()` luôn fetch `'./data/manifest.json'` với `{ cache: 'no-cache' }`. `loadPools()` lưu cache `Map` theo key `"${topicId}:${mode}"` và trả về bản sao nông (`[...arr]`).

### 3.3. `js/quiz-engine.js` (Pure ES module)

- **Named exports:**
  - `MODE_ORDER` — `Object.freeze(['mc', 'order', 'fill', 'error'])`.
  - `shuffleArray(arr, rng = Math.random)` — Fisher–Yates không mutate mảng gốc.
  - `isMiniDialogue(item)` — phát hiện hội thoại 2 lượt `A: ...\nB: ...`.
  - `isCoreSource(source)` — trả về `true` nếu `source` là `'curated'` hoặc `'manual'`.
  - `computeModeQuotas(config)` — chia số câu theo `countMode`: `'per_mode'` (clamp `0..200`) hoặc `'total'` (chia đều + dồn phần dư).
  - `allocateTopicQuotas({ topicIds, availableByTopic, quota, strategy, topicStats, rng })` — hỗ trợ 3 chiến lược `'balanced'`, `'random'`, `'weak_first'`.
  - `buildQuiz({ pools, config, progress, rng })` — trả về `{ items, warnings, cycledKeys, requestedTotal, actualTotal, modeQuotas }` (khi `config.useExpandedBank === false`, chỉ chọn item đạt `isCoreSource(item.source)`).
- **Tính năng cốt lõi:** Chọn không giới hạn số chủ đề (`1..20+`), lọc `difficulties`, `selectedContexts`, `dialogueFilter` (`'all' | 'single' | 'dialogue'`), ưu tiên `poolStrategy` (`'unseen_first' | 'mistakes_only' | 'all'`), chống trùng `patternId`/`conceptId` 3 tầng, xoay vòng cũ nhất trước (`cycledKeys`), hỗ trợ `layoutMode` (`'grouped' | 'mixed'`), `sortByDifficulty`, `capitalizeOrderHint` (chỉ viết hoa **1** chip khớp từ đầu tiên của `a`).

### 3.4. `js/grader.js` (Pure ES module)

- **Named exports:**
  - `normalizeText(str, { keepApostrophe = false })` — chuẩn hóa nháy cong `’‘ʼ\`` → `'`, ngoặc kép cong, dấu gạch ngang, lowercase, bỏ dấu câu (giữ `'` cuối từ khi `keepApostrophe: true`).
  - `expandContractions(str)` — mở rộng viết tắt rõ nghĩa (`won't`, `shan't`, `can't`, `can not`, `*n't`, `*'ll`, `*'re`, `*'ve`, `i'm`).
  - `normalizeUkUs(str)` — ánh xạ các cặp Anh–Anh / Anh–Mỹ (`gotten↔got`, `travelled↔traveled`, `cancelled↔canceled`, `colour↔color`, `favourite↔favorite`, `further↔farther`, `cheque↔check`...).
  - `formatOrderTokens(tokens)` — ghép chip thành câu hiển thị sạch (không chèn dấu cách trước `?!.,;:`).
  - `gradeItem(item, userAnswer)` — chấm 1 câu theo `item.type`.
  - `gradeQuiz(items, answersMap)` — nhận plain object hoặc `Map`; trả về `{ score, correct, wrong, unanswered, total, percent, byTopic, byMode, results }`.

### 3.5. `js/icons.js` (Self-contained Inline Lucide SVG Registry)

- Cung cấp toàn bộ biểu tượng Lucide SVG nội tuyến (`24×24` stroke) mà **không phụ thuộc CDN icon ngoài**, thay thế emoji trên giao diện người học.
- **Named exports:**
  - Bản đồ ánh xạ: `MODE_ICON_MAP` (4 dạng bài), `TOPIC_ICON_MAP` (20 icon phân biệt cho 20 chủ đề), `CATEGORY_ICON_MAP` (5 nhóm chủ đề).
  - Hàm render: `icon(name, options)`, `modeIcon(modeId, options)`, `topicIcon(topicId, options)`, `categoryIcon(categoryId, options)`.
  - DOM hydrator: `hydrateStaticIcons(root = document)` — điền SVG vào các placeholder `[data-icon]` trong `index.html`.

### 3.6. `js/renderer.js` (Browser DOM module)

- **Named exports:**
  - Hằng số: `MODE_META_VI`, `DIFF_META_VI`.
  - Tiện ích: `escapeHtml(value)`, `formatDuration(seconds)`, `formatNumber(n)`, `getModeSourceCount(modeMeta, useExpandedBank)`, `getTopicSourceCount(topic, useExpandedBank)`, `isTopicAvailableForSettings(topic, settings)`, `isModeAvailableForSettings(mode, manifest, settings)`, `estimateTopicModePool(modeMeta, settings, progress, topicId, mode, totalContexts = 10)`, `computeTopicCoverage(topic, progress)`, `renderSplitPreviewHtml(enabledModes, modeQuotas)`, `topicMatchesLevel(topicLevel, levelFilter)`.
  - Setup renderers: `renderTopicsByCategory` (thẻ chủ đề tối giản `2` cột mobile / `3` cột desktop với checkbox `.topic-checkbox.sr-only` & badge CEFR góc phải trên, accordion nhóm mobile `.cat-accordion-btn`, lọc trình độ `all`/`a1`/`a2`/`b1`), `renderModeCards` (checkbox `.mode-checkbox.sr-only`, lưới `2×2` xuống tới `360px`), `renderCountControls` (bộ tăng/giảm thống nhất `[−][input][+]` bước **`±5`** `.count-stepper` / `data-action="count-step"`), `renderContextPills`, `renderSummaryBar`.
  - Quiz / Review / Modal renderers: `buildQuestionCardElement` (hiển thị nhãn `"Mẹo phát âm & sử dụng"` từ `settings.showSpeakingTip`), `renderQuizContent`, `renderFocusNavigator`, `renderScorePanel` (`v3.6.0`: dải KPI 4 ô `.score-kpi-strip`, cụm nút phân cấp `1 + 2` `.score-actions` với `.has-retry`/`.is-perfect` và thẻ phân tích kết quả theo chủ đề/thể loại `.breakdown-card` kèm thanh mục tiêu chuẩn), `renderStatsModalBody` (modal bottom-sheet 3 tab `topics` / `history` / `backup`, nút `confirm-reset-seen-all` chỉ hiện khi `totalSeen > 0`, nút **`Ôn ngay`** dùng `data-action="practice-mistakes-now"`).
- **Vệ sinh DOM & UI/UX:** Mọi văn bản từ JSON đi qua `escapeHtml()`; thẻ `[A:...]..[D:...]` ở `error` parse bằng regex thành `<button type="button" class="err-slot">` thoát chuỗi an toàn; xóa container bằng `container.textContent = ''` và gom chèn bằng `DocumentFragment`; sử dụng SVG từ `icons.js` và câu chữ thân thiện người học.

### 3.7. `js/app.js` (Browser Entry Controller)

- **Không export** — tự gọi `init()` khi `DOMContentLoaded` (hoặc ngay lập tức nếu DOM đã sẵn sàng).
- Điều phối:
  - Single-page state (`view: 'setup' | 'test'`), `answers` (`Map`), `itemResults` (`Map`), `recordedIds` (`Set`), `seenIds` (`Set` — **`markSeen` lười (lazy)**: chỉ đánh dấu đã gặp cho các câu thực sự được trả lời hoặc chấm điểm).
  - **Quick Preset `userBase` snapshot (`v3.4.0`):** Lưu **`state.userBase`** và **`state.activePreset`** để áp dụng preset (`quick`, `standard`, `comprehensive`, `mock_exam`, `mistakes`) như một lớp phủ sạch trên cấu hình gốc của người học. Khi bấm lại preset đang bật (toggle-off), hệ thống khôi phục nguyên vẹn `state.userBase`; chuyển qua lại giữa 5 preset **không gây rò rỉ** chủ đề, dạng bài, bộ lọc hay trợ giúp học tập (`studyAid`). Riêng `mock_exam` giữ `userBase.selectedTopics` + bật đủ `4` dạng bài; `mistakes` tự đặt `feedbackMode: 'instant'`.
  - **Ẩn/hiện thông minh nút `Đặt lại câu đã luyện` (`v3.4.0`):** Nút `reset-seen-selected` thu gọn mượt bằng CSS Grid `0fr → 1fr` + `inert` khi `seen === 0`, chưa chọn chủ đề nào, hoặc `poolStrategy === 'mistakes_only'`. Trong modal Thống kê, nút `confirm-reset-seen-all` chỉ hiển thị khi `totalSeen > 0`.
  - **Light / Dark mode & theme reveal:** đọc/ghi `beheard_grammar_v2_theme`, gắn `data-theme="light" | "dark"` lên `<html>`, đồng bộ `<meta name="theme-color">`, `aria-label` & `aria-pressed` trên nút chỉ biểu tượng `#theme-toggle-btn`, phối hợp anti-flash inline `<script>` trong `index.html <head>`. Các nút header tĩnh (`.hdr-btn`, `.hdr-btn-install`, `.hdr-btn-theme`) dùng **bề mặt kính mờ tiền kết hợp (pre-composited gradient + specular rim, `0` `backdrop-filter`)** để chống tụt blur khi chụp snapshot WebKit và bỏ shader blur mỗi khung hình trên Android. Khi đổi theme, bật `html.is-vt-theme` (đóng băng `CSSTransition` DOM về `0` và tạm tắt `backdrop-filter` **chỉ trên các lớp phủ cuộn/toàn màn hình** `.sticky-launch-bar`, `.sticky-hud`, `.focus-pager`, `.modal-backdrop`, `.pause-overlay` kèm `--hud-bg`/`--pause-bg` `0.985` đục mượt, tự dọn ở `vt.finished` + timeout an toàn), chạy lan tròn `document.startViewTransition()` (`clipPath: circle(...)`, thời lượng thích ứng `320–440ms`, `cubic-bezier(0.37, 0, 0.63, 1)`, `fill: 'backwards'`, từ tâm `#theme-toggle-btn` trên `::view-transition-new(root)` có `will-change: clip-path`, đo 1 lần trên `::view-transition-new(root)` fallback `::view-transition` & `visualViewport` cộng overshoot `Math.ceil(cornerR * 1.06) + 28`, dọn tường minh `anim.cancel()` và quét `::view-transition-new(root)` trước khi animate, tại `vt.finished` và timeout an toàn để tránh chồng animation làm mất GPU compositing khi bấm lặp lại), trì hoãn đồng bộ `<meta name="theme-color">` sau `vt.finished` (tức thì ở `initTheme()`, `prefersReducedMotion()` và fallback `.theme-fade-veil`) cùng `saveTheme()` khỏi callback chụp (kèm `seq` guard & flush trên `pagehide`), fallback thuần GPU `.theme-fade-veil` (`opacity` `200ms`) cho trình duyệt chưa hỗ trợ hoặc thiết bị tiết kiệm năng lượng (`saveData`, RAM `<= 2 GB`, CPU `<= 2`), và bỏ qua animation khi `prefersReducedMotion()` bật.
  - **Cài đặt ứng dụng di động & Service Worker (`sw.js`):** đăng ký `./sw.js` (`scope: './'`) sau sự kiện `load` trên HTTPS/localhost (bắt lỗi im lặng); giữ lazy-load thuần túy (không pre-cache `data/topics/**`, chỉ cache cơ hội các pool `?v=...` đã mở, giới hạn LRU `40` tệp). Điều phối nút cài nhanh **`#install-app-btn`** (chỉ hiện ở setup mobile `<= 699px`, ẩn trên desktop `>= 700px`, trong `.is-in-quiz`, khi `data-standalone="true"` hoặc sau `appinstalled`) và bottom-sheet **`#install-modal`** (tự động nhận diện `beforeinstallprompt` 1 chạm, iOS Safari, iOS Chrome/Firefox/Edge, trình duyệt trong ứng dụng, hoặc hướng dẫn menu Android; dùng chung `openModal`/`closeModal` race-safe).
  - **Tính giờ trừ thời gian tạm dừng:** đồng hồ (`none` / `total` / `per_question`) kèm lớp phủ `pause-overlay` che đề; `durationSec` chỉ cộng dồn mili-giây hoạt động khi **không** tạm dừng.
  - **Bảo vệ thoát bài (exit guards):** xác nhận trước khi rời bài đang làm dở tại `exit-quiz` (`requestExitQuiz()`), `practice-mistakes-now` (`startMistakesPracticeNow()` gọi từ nút `Ôn ngay` trong modal Thống kê) và sự kiện `beforeunload`.
  - **Điều phối UX mobile, wizard lai, in-place patching & chuyển động:** chế độ thiết lập lai `setupLayout: 'auto'` (`wizard` `<= 600px` / `full` `> 600px`) trên **single-DOM 3 bước** (`#setup-stepper`, `data-wizard-step`, `data-setup-step="1..3"`, `data-step-dir="next|prev"`, tự mở `#advanced-panel` ở Bước 3) phối hợp inline anti-flash `data-setup-layout` trong `<head>`; **in-place DOM patching** (`syncTopicSelectionInPlace`, `syncModeSelectionInPlace`, `syncModeAvailInPlace`, `syncTopicFilterUi`, `patchExamOptionSelectionInPlace`); đóng/mở CSS Grid `0fr → 1fr` + `inert` cho accordion nhóm, `#advanced-panel` và `reset-seen-selected`; Compact Quiz Header qua `.is-in-quiz`; **race-safe open/close** cho modal/bottom-sheet/pause-overlay (`openModal`/`closeModal` hủy rAF/timer/listener qua `cancelModalPending`, `is-open`/`is-closing` + `inert`, giải phóng `modal-open` ngay khi bắt đầu đóng) và `#sticky-launch-bar` (`is-visible`/`is-hidden` + `inert`, theo dõi `#start-quiz-btn` bằng `IntersectionObserver` ở chế độ `full`); focus trap + phím mũi tên cho 3 tab modal thống kê (`topics` / `history` / `backup`).
  - Toàn bộ tương tác qua event delegation `data-action` có kiểm tra `e.target instanceof Element`; chuyển đổi `focus` ↔ `scroll`, `instant` ↔ `exam` (`"Chấm khi nộp bài"`), lọc bài sau khi chấm (`all` / `wrong` / `correct` / `unanswered`), làm lại câu sai & tạo đề mới **không gọi `location.reload()`**.

---

## 4. Chuẩn UI/UX Đã Áp Dụng (`v3.4.0`)

- **Header độc lập 2 nút gọn (`v3.4.0`):** Không chứa liên kết thoát ra ngoài ứng dụng hay badge thống kê thừa trên header:
  - *Trái (`.brand-block`):* biểu tượng **không click** `./assets/logo.svg` (`68×68` trong `.brand-emblem`) + 3 dòng chữ (`BE HEARD ENGLISH`, `Grammar Master`, `Luyện tập ngữ pháp tiếng Anh`).
  - *Phải (`.header-actions`):* đúng **2 nút gọn** — **`Thống kê`** (`.hdr-btn-stats`) và nút đổi giao diện **chỉ biểu tượng (icon-only)** **`#theme-toggle-btn`** (`moon`/`sun`). Pill đếm câu sai **`#preset-mistake-count`** được chuyển thẳng lên chip preset **`Ôn câu từng sai`** ở khu vực chọn nhanh; action **`practice-mistakes-now`** vẫn được giữ cho nút **`Ôn ngay`** bên trong modal Thống kê (có hộp thoại xác nhận khi đang làm dở bài).
  - *Mobile & Compact Quiz:* xếp dọc 2 vùng có đường kẻ mảnh trên mobile portrait (`<= 699px`), bổ sung nút cài đặt nhanh icon-only **`#install-app-btn`** (`44×44px`) ở mép phải hàng thương hiệu thẳng hàng dọc với `#theme-toggle-btn` (chỉ hiện ở màn hình thiết lập khi chưa cài); khi vào bài thi (`.is-in-quiz`), thu gọn thành 1 hàng mảnh cao **`54–56px`** và ẩn `#install-app-btn`.
- **Tinh chỉnh chuyển động 60fps & chọn văn bản (`v3.4.0`):**
  - Token chuyển động tại `:root` (`--ease-standard`, `--ease-out-expo`, `--ease-spring`, `--dur-fast: 140ms`, `--dur-med: 220ms`, `--dur-slow: 280ms`); **`0` `transition: all`**.
  - **Halo CTA trên `::after`:** Các hiệu ứng `ctaHalo` và `ctaNudge` chạy trên pseudo-element **`::after`** (GPU `transform`/`opacity`), **bảo toàn `box-shadow` nghỉ** của cả 3 biến thể CTA: nút phẳng `Chạy ngay`, nút sticky đáy `4px` và nút 3D đáy trang `7px`.
  - **Không giật subpixel khi chọn thẻ:** Giữ hằng **`border-width` & `padding`** kết hợp dải chỉ báo **`::before`** dạng pill thụt nguyên pixel **`4px`** trên `.topic-card` và `.mode-card`.
  - **`user-select: none` có chọn lọc:** Áp dụng cho các thành phần điều khiển kích hoạt được (nút, thẻ, pill, chip preset, tab, stepper) nhưng **giữ nguyên khả năng bôi đen/sao chép** cho ô nhập liệu (`input`, `textarea`) và văn bản học tập (đề bài, hội thoại, `exp`, `trans`, `tip`).
  - Đổi theme lan tròn `document.startViewTransition()` (`320–440ms`, nút header tĩnh dùng kính mờ tiền kết hợp `0` `backdrop-filter`, `html.is-vt-theme` đóng băng `CSSTransition` DOM & chỉ tạm tắt `backdrop-filter` trên lớp phủ cuộn/toàn màn hình kèm `--hud-bg` `0.985`, trì hoãn `saveTheme`) + fallback GPU `.theme-fade-veil` (`opacity` `200ms` khi thiếu API hoặc `saveData`/RAM `<= 2 GB`/CPU `<= 2`); in-place DOM patching; CSS Grid `0fr → 1fr` + `inert` cho accordion, `#advanced-panel` và nút `reset-seen-selected`; trượt có hướng cho Wizard (`data-step-dir="next|prev"`) & Focus (`.is-slide-next` / `.is-slide-prev`), `triggerPopAnimation` (`is-pop`, `is-bumped`, `is-row-enter`, `is-chip-new`); race-safe modal open/close; tôn trọng `prefers-reduced-motion: reduce`.
- **Quick Preset với `userBase` snapshot (`v3.4.0`):**
  - 5 preset (`quick`, `standard`, `comprehensive`, `mock_exam`, `mistakes`) đọc từ bản chụp `state.userBase` và lưu tên preset hiện tại trong `state.activePreset`.
  - Bấm tắt preset đang active sẽ khôi phục `state.userBase`; chuyển đổi liên tiếp giữa các preset không làm lưu vết chủ đề, dạng bài, bộ lọc hay tùy chọn trợ giúp (`studyAid`) của preset trước.
  - `mock_exam` dùng `userBase.selectedTopics` + bật đủ `4` dạng bài; `mistakes` tự thiết lập `feedbackMode: 'instant'`.
- **Tách biệt favicon tab trình duyệt PA 3 & logo in-app đầy đủ:**
  - Toàn bộ icon giao diện dùng inline Lucide SVG từ `js/icons.js` (không CDN ngoài).
  - Bảo toàn **`assets/logo.svg`** đầy đủ nhận diện `Be Heard` cho hiển thị trong app (`.brand-emblem-img`).
  - Tách riêng bộ **favicon tab trình duyệt thuần vector `BH` monogram** tối giản (`assets/favicon.svg`, `assets/favicon.ico`, `assets/favicon-16x16.png`, `assets/favicon-32x32.png` — chữ `BH` trắng thuần `<path>` không dùng `<text>` trên nền gradient `#031383 → #162aa6`, viền sáng mảnh `#5b7ef0` tách tab tối và dải vàng đáy `#FFD700`).
  - Bộ PWA/OG: `assets/apple-touch-icon.png`, `assets/icon-192.png`, `assets/icon-512.png` (`purpose: "any"`), `assets/icon-maskable-192.png`, `assets/icon-maskable-512.png` (`purpose: "maskable"`, vùng an toàn tròn `80%`), `assets/og-cover.png`, `site.webmanifest` và `sw.js` (đường dẫn `./`; riêng `og:url`/`og:image`/`twitter:image` trỏ canonical HTTPS `https://beheard-english.github.io/EnglishGrammar/`).
- **Light / Dark Mode & Anti-Flash Layout:** Lưu tại `beheard_grammar_v2_theme`, mặc định theo `prefers-color-scheme`; inline `<script>` trong `<head>` gán đồng thời `data-theme` và `data-setup-layout` (`wizard` `<= 600px` / `full` `> 600px`) chống chớp sáng và nhảy bố cục.
- **Thiết lập 3 bước gọn cho mobile (`360px–390×844`) (`v3.4.0`):**
  - **Mặc định học tập:** `setupLayout: 'auto'`, `viewMode: 'focus'`, `feedbackMode: 'instant'`.
  - **Setup View (`single-DOM` 3 bước + chế độ `Đầy đủ`):**
    - *Bước 1 (Chủ đề):* Thẻ chủ đề tối giản **`2` cột mobile** (`3` cột desktop) với checkbox `.sr-only` và badge CEFR góc phải trên, accordion nhóm (`.cat-accordion-btn`), bộ lọc CEFR (`all`/`a1`/`a2`/`b1`).
    - *Bước 2 (Bài tập):* Thẻ dạng bài checkbox `.sr-only` lưới **`2×2` xuống tới `360px`**; **3 pill `Mức độ khó (CEFR)`** (`easy` / `medium` / `hard` — **không** tính vào `#adv-active-badge`, luôn giữ **ít nhất 1 pill active**); bộ tăng/giảm số câu thống nhất **`[−][input][+]` (`±5`)**; duy nhất 1 cặp `viewMode` / `feedbackMode` (nhãn `"Chấm khi nộp bài"` cho `exam`).
    - *Bước 3 (Nâng cao):* Tự động bung `#advanced-panel` ở chế độ `wizard`; **Nhóm A là `Nguồn câu hỏi & Hình thức câu`** (`#set-useExpandedBank` / `useExpandedBank` mặc định `true` mở toàn bộ 40.000 câu; tắt để chỉ dùng `curated`/`manual` và tự khóa xám `.is-disabled` các chủ đề/dạng bài chưa có câu hỏi, cùng `dialogueFilter`: tất cả / câu đơn / hội thoại A–B); **`sortByDifficulty`** đặt trong **Nhóm D (`Trật tự câu & đáp án`)**; nút **`Đặt lại câu đã luyện`** (`reset-seen-selected`) ẩn/hiện mượt bằng `0fr → 1fr` + `inert` theo ngữ cảnh; nhãn `"Mẹo phát âm & sử dụng"` giữ nguyên khóa lưu trữ `showSpeakingTip`.
    - Placeholder **CLS skeleton** tĩnh khi đang fetch `manifest.json` và **Sticky Bottom Bar** (`#sticky-launch-bar`) thích ứng theo từng bước wizard.
  - **Test View & Modal:** Compact Quiz Header (`.is-in-quiz`), modal thống kê **bottom-sheet 3 tab** (`topics` / `history` / `backup`, nút `confirm-reset-seen-all` chỉ hiện khi `totalSeen > 0`) có **focus trap** & phím mũi tên, touch target `>= 44px`, `input`/`select` `font-size >= 16px`, `viewport-fit=cover` + `safe-area-inset-*`.
- **Câu chữ thân thiện người học:** Không lộ mục tiêu/phase biên soạn nội bộ hay thuật ngữ lập trình trên UI học viên; banner `file://` viết dễ hiểu cho người học.
- **Hệ token thiết kế & tinh chỉnh thị giác (`v3.5.0`):** Chuẩn hóa `:root` (`--fs-2xs..--fs-xl`, `--r-xs..--r-pill`, `--bw-hairline: 1px` / `--bw-control: 1.5px`, `--ctrl-sm..--ctrl-lg`), khung mobile full-bleed `<= 699px`, nút `.score-actions` cao bằng nhau 1 dòng, căn thẳng cột bảng `.breakdown-table`/`.history-table`, tự ẩn thông minh `#focus-bar-bottom` khi xem `#score-panel` qua `IntersectionObserver` trên `.quiz-stage` (`<= 699px`), và cố định chiều cao chống nhảy cho `#stats-modal`.

---

## 5. Cấu Trúc `data/manifest.json`

Sinh tự động bởi `scripts/build_manifest.py` (**không sửa tay**).

- **Khóa cấp cao nhất** (giữ nguyên toàn bộ key runtime cho `test_engine.mjs` và ứng dụng): `schemaVersion` (`2`), `version` (`"3.4.0"`), `updatedAt`, `totalQuestions` (`40012`), `coreQuestions` (`280` câu `curated + manual`), `modes` (4), `categories` (5), `contexts` (10), `topics` (23 — mỗi topic có `icon`, `status: "published" | "draft"`, `coreCount` và từng `modes.<mode>.core` chứa thống kê riêng cho `curated + manual`). Đã loại bỏ các trường mục tiêu nội bộ (`phase1Target`, `targetPerMode`, `targetCount`) để không áp đặt hạn mức số câu cho giáo viên.
- **Cảnh báo quan trọng về đường dẫn `file`:**
  ```json
  "modes": {
    "mc": {
      "file": "data/topics/present_simple/mc.json",
      "available": true,
      "count": 500,
      "phase1Target": 50,
      "targetCount": 500
    }
  }
  ```
  Trường `modes.<mode>.file` **ĐÃ bắt đầu bằng `"data/topics/..."`**. Khi dựng URL fetch, **CHỈ** thêm `./` (dùng `buildRelativeFileUrl()`), **KHÔNG** ghép thêm `./data/` (tránh lỗi `./data/data/topics/...` → 404).

---

## 6. Bất Biến Kỹ Thuật & Lưu Ý Đã Biết

### Bất biến bắt buộc giữ
- **`error` không bao giờ shuffle `opts`:** `prepareDisplayItem()` (`js/quiz-engine.js`) sao chép nguyên thứ tự `baseOpts` để nút A–D bên dưới luôn khớp vị trí `[A:]..[D:]` trong câu.
- **Bảo toàn `'s`, `'d` và sở hữu số nhiều `s'` trong `grader.js`:**
  - `expandContractions()` cố ý **không** mở rộng `'s` (tránh biến `Tom's` thành `Tom is`) và **không** mở rộng `'d` (mơ hồ giữa `had` và `would`).
  - `normalizeText(..., { keepApostrophe: true })` giữ dấu `'` cuối từ (`parents'`, `teachers'`) — bỏ dấu `'` sẽ bị chấm sai.
- **Chặn chia cho 0 (`total === 0 → 0%`):** Giữ đúng ở `grader.js`, `storage.js`, `renderer.js` để không bao giờ hiện `NaN%`.
- **Ẩn nhãn tránh lộ đáp án:** `DEFAULT_SETTINGS.showTopicTag` và `DEFAULT_SETTINGS.showContextTag` mặc định là `'after_grade'` (chỉ hiện sau khi chấm); `showWordTypeHints` mặc định `false` (`optHints` tự hiện sau khi chấm hoặc khi người học chủ động bật).
- **Header độc lập gọn:** Giữ `Thống kê` (`.hdr-btn-stats`) và `#theme-toggle-btn` ở `.header-actions` (thêm `#install-app-btn` chỉ hiện trên mobile setup `<= 699px` khi chưa cài ứng dụng); không thêm liên kết thoát ra ngoài ứng dụng hay badge thừa trên header.
- **Đồng bộ `optHints` khi shuffle `mc`:** Khi xáo trộn `opts`, `quiz-engine.js` áp dụng cùng hoán vị `perm` lên `optHints` thành `displayOptHints`.
- **Lọc hội thoại cho `order`/`error`:** Hai mode này luôn có `0` hội thoại A/B; khi `dialogueFilter === 'dialogue'`, `buildQuiz()` trả về `0` câu kèm cảnh báo rõ ràng.
- **`data/` thuần runtime & bảo toàn `curated`:** `data/` chỉ chứa `manifest.json` và `topics/`; 280 câu `source: "curated"` (`0001..0010` ở `mc`/`order` của 14 `LEGACY_TOPICS`) được bảo vệ bởi `validate_db.py`.

### Lưu ý kỹ thuật nhỏ đã biết (non-blocking)
- **Leading apostrophe (`js/grader.js:77`):** Regex `/(^|[\s(\["])'(?=[\p{L}\p{N}])/gu` cắt dấu `'` mở đầu từ nhằm loại bỏ dấu nháy đơn bọc kiểu `'stewardess'`. Hệ quả phụ: với `altAnswers` hiếm bắt đầu bằng `'` (VD `'ll pick up`), người dùng gõ thiếu `'` đầu vẫn được chấp nhận. Nếu sửa regex này, cần test kỹ cặp nháy đơn bọc lẫn `'s`/`s'` bằng `test_engine.mjs`.
- *(Số lượng chủ đề trong toast preset `comprehensive` của `js/app.js` và bảng lịch sử của `js/renderer.js` đọc động từ `manifest.topics`.)*

---

## 7. Bảng 20 Chủ Đề & Tiền Tố ID (Đủ 12 Thì Chuẩn + 8 Trọng Tâm)

| # | `topic.id` | Prefix | Tên tiếng Anh | Tên tiếng Việt | Category | Level | Nguồn gốc |
| :-: | --- | :-: | --- | --- | --- | :-: | :-: |
| 1 | `present_simple` | `ps` | Present Simple | Hiện tại đơn | `tenses` | A1 | Legacy (`20 curated`) |
| 2 | `past_simple` | `pas` | Past Simple | Quá khứ đơn | `tenses` | A1 | Legacy (`20 curated`) |
| 3 | `future_simple` | `fs` | Future Simple | Tương lai đơn | `tenses` | A1-A2 | Legacy (`20 curated`) |
| 4 | `present_cont` | `pc` | Present Continuous | Hiện tại tiếp diễn | `tenses` | A1 | Legacy (`20 curated`) |
| 5 | `past_cont` | `pac` | Past Continuous | Quá khứ tiếp diễn | `tenses` | A2 | 100% authored |
| 6 | `future_cont` | `fc` | Future Continuous | Tương lai tiếp diễn | `tenses` | B1 | 100% authored |
| 7 | `present_perf` | `pp` | Present Perfect | Hiện tại hoàn thành | `tenses` | A2 | Legacy (`20 curated`) |
| 8 | `past_perf` | `pap` | Past Perfect | Quá khứ hoàn thành | `tenses` | B1 | Legacy (`20 curated`) |
| 9 | `future_perf` | `fp` | Future Perfect | Tương lai hoàn thành | `tenses` | B1 | 100% authored |
| 10 | `present_perf_cont` | `ppc` | Present Perfect Continuous | Hiện tại hoàn thành tiếp diễn | `tenses` | B1 | 100% authored |
| 11 | `past_perf_cont` | `papc` | Past Perfect Continuous | Quá khứ hoàn thành tiếp diễn | `tenses` | B1 | 100% authored |
| 12 | `future_perf_cont` | `fpc` | Future Perfect Continuous | Tương lai hoàn thành tiếp diễn | `tenses` | B1 | 100% authored |
| 13 | `cond_3` | `c3` | Conditional Type 3 | Câu điều kiện loại 3 | `clauses` | B1 | Legacy (`20 curated`) |
| 14 | `wish` | `wsh` | Wish Sentences | Câu ước với Wish | `clauses` | A2-B1 | Legacy (`20 curated`) |
| 15 | `passive` | `pasv` | Passive Voice | Câu bị động | `structures` | A2-B1 | Legacy (`20 curated`) |
| 16 | `modal_verbs` | `mod` | Modal Verbs | Động từ khuyết thiếu | `structures` | A1-A2 | Legacy (`20 curated`) |
| 17 | `comp_adj` | `cmp` | Comparative Adjectives | So sánh hơn | `modifiers` | A1-A2 | Legacy (`20 curated`) |
| 18 | `sup_adj` | `sup` | Superlative Adjectives | So sánh nhất | `modifiers` | A1-A2 | Legacy (`20 curated`) |
| 19 | `possessive` | `pos` | Possessive Case | Sở hữu cách & Đại từ sở hữu | `modifiers` | A1 | Legacy (`20 curated`) |
| 20 | `word_type` | `wt` | Word Type | Từ loại | `vocabulary` | A2-B1 | Legacy (`20 curated`) |

*(Mỗi chủ đề gồm đúng `4` file `mc.json`, `order.json`, `fill.json`, `error.json` × `500` câu = `2.000` câu; tổng toàn ngân hàng `20 × 2.000 = 40.000` câu.)*
