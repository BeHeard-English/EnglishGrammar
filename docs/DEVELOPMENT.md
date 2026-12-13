# Quy Chuẩn Phát Triển Ứng Dụng — Grammar Master (`v3.4.0`)

Tài liệu này là tiêu chuẩn kỹ thuật, giao diện, chuyển động, bảo mật và quy trình phát hành **độc lập, đa nền tảng (OS-agnostic)** cho **Be Heard | Grammar Master (`v3.4.0`)**.

- Tham chiếu kiến trúc & hợp đồng module: [`ARCHITECTURE.md`](./ARCHITECTURE.md)
- Tham chiếu quy trình dữ liệu & CLI: [`DATA_WORKFLOW.md`](./DATA_WORKFLOW.md)
- Tham chiếu chuẩn biên soạn Anh–Mỹ: [`AUTHORING_GUIDE.md`](./AUTHORING_GUIDE.md)

---

## 1. Kiến Trúc Static Web Thuần Túy

- **Không backend, không build step bắt buộc:** Ứng dụng chạy trực tiếp bằng HTML5, CSS3 và ES Modules thuần (`<script type="module" src="./js/app.js">`), không dùng bundler (Webpack/Vite).
- **Cấm `offline-bundle.js`:** Tuyệt đối không tạo bundle gộp toàn bộ ngân hàng JSON vào HTML/JS.
- **Đường dẫn tương đối `./` 100%:** Mọi tài nguyên nội bộ (`./css/style.css`, `./js/app.js`, `./data/manifest.json`, `./assets/...`, `./site.webmanifest`) phải dùng đường dẫn tương đối bắt đầu bằng `./`. **Cấm tuyệt đối** đường dẫn leading slash (`/data/...`, `/css/...`, `/js/...`, `url(/...)`) để ứng dụng hoạt động ổn định ở cả domain gốc lẫn subpath GitHub Pages.
- **Thư mục `data/` thuần runtime:** Chỉ chứa các tệp JSON trình duyệt thực sự `fetch()` khi chạy (`data/manifest.json` và `data/topics/<topic>/<mode>.json`). Toàn bộ quy tắc kiểm định Schema v2 được gộp sẵn trong `scripts/validate_db.py`.
- **Tách bạch logic thuần khỏi DOM:** Các module `js/storage.js`, `js/db-loader.js`, `js/quiz-engine.js`, `js/grader.js` không phụ thuộc DOM; inject dependency (`fetchImpl`, `adapter`, `rng = Math.random`) qua factory function để chạy unit test xác định trên Node.js (`node scripts/test_engine.mjs`).

---

## 2. HTML5 Semantic & Accessibility (A11y)

- **Cấu trúc ngữ nghĩa chuẩn:** Sử dụng đúng `<header>`, **duy nhất 1 `<main>`**, `<section>`, `<nav>`, `<button type="button">`, `<label>`, `role="alert"`, `role="status"`, `aria-live`.
- **Cấm ARIA sai ngữ nghĩa:** Không gắn `aria-label` hoặc `aria-labelledby` lên phần tử generic (`<span>`, `<div>`) khi không có `role` ngữ nghĩa phù hợp.
- **Form controls hợp lệ:** Mọi `<input>`, `<select>`, `<textarea>` phải có cặp `id` và `name` duy nhất, đi kèm `<label for="...">` hoặc tên truy cập rõ ràng.
- **Hỗ trợ bàn phím & Focus trap:**
  - Modal, bottom-sheet và lớp phủ tạm dừng (`pause-overlay`) phải giữ **focus trap** bên trong khi mở, hỗ trợ đóng bằng `Escape` và trả focus về phần tử kích hoạt khi đóng.
  - Nhóm tab (`role="tablist"` / `role="tab"`) hỗ trợ điều hướng bằng phím mũi tên (`ArrowLeft` / `ArrowRight` / `Home` / `End`) và đồng bộ `aria-selected`.
  - Mọi thành phần ẩn hoặc đang thu gọn phải gắn `inert` (hoặc `hidden`) để loại khỏi thứ tự `Tab` và screen reader.

---

## 3. CSS Responsive Mobile-First (`360px` → Desktop)

- **Khung chuẩn kiểm thử:** Mượt từ **`360px`**, lấy **`390×844` (mobile portrait)** làm mốc chuẩn đến desktop rộng, bảo đảm **`0px` tràn ngang** (`document.documentElement.scrollWidth <= window.innerWidth`) trên mọi màn hình và modal.
- **Safe-area cho thiết bị tai thỏ:** Khai báo `viewport-fit=cover` trong `<meta name="viewport">` và đệm vùng an toàn bằng `env(safe-area-inset-top|right|bottom|left)`.
- **Vùng chạm (Touch target):** Mọi nút, chip, tab, thẻ chọn và điều khiển tương tác đạt tối thiểu **`44px × 44px`** trên mobile.
- **Chống tự phóng to trên iOS Safari:** Mọi `<input>`, `<select>`, `<textarea>` dùng **`font-size >= 16px`**.
- **Chống tràn bố cục an toàn cho `sticky`:**
  - Dùng **`overflow-x: clip`** (không dùng `overflow-x: hidden` trên ancestor làm hỏng `position: sticky`).
  - Dùng lưới **`minmax(0, 1fr)`**, đặt `min-width: 0` cho flex/grid child, và bọc bảng rộng trong container `.table-scroll` (`overflow-x: auto`).
- **Quy tắc chọn văn bản (`user-select`):**
  - Đặt **`user-select: none`** cho các thành phần điều khiển kích hoạt được (nút bấm, chip preset, pill lọc, thẻ chủ đề/dạng bài, nút stepper, tab) để tránh bôi đen nhầm khi chạm/click nhanh.
  - **Giữ nguyên khả năng chọn văn bản** (`user-select: text`) cho ô nhập liệu (`input`, `textarea`) và nội dung học tập (đề bài, hội thoại, giải thích `exp`, dịch nghĩa `trans`, mẹo `tip`).

---

## 4. Hệ Token Màu Sắc & Typography Be Heard

Mọi cặp màu chữ/nền phải đạt chuẩn tương phản **WCAG AA** (`>= 4.5:1` cho văn bản thường, `>= 3:1` cho văn bản lớn và viền/icon tương tác) ở **cả Light và Dark mode** (không đặt chữ trắng trên nền vàng `#FFD700`).

| Token CSS | Light Mode (`:root`) | Dark Mode (`:root[data-theme="dark"]`) | Vai trò |
| --- | --- | --- | --- |
| `--primary` | `#031383` | `#7aa2ff` | Màu chủ đạo (Deep Royal Navy / sáng trên nền tối), tiêu đề, viền nhấn |
| `--primary-light` | `#1a2a9e` | `#93b4ff` | Navy sáng — gradient header, trạng thái hover |
| `--primary-soft` | `#eef2ff` | `rgba(99, 132, 255, 0.14)` | Nền badge / vùng chọn nhẹ |
| `--accent` | `#FFD700` | `#FFD700` | Sunny Gold — nút CTA chính (3D bouncy) |
| `--accent-hover` | `#ffc400` | `#ffe033` | Trạng thái hover nút CTA |
| `--accent-shadow` | `#b28900` | `#9a7400` | Đổ bóng cứng 3D dưới đáy nút CTA |
| `--accent-ink` | `#031383` | `#0b1236` | Màu chữ đậm tương phản cao trên nền `#FFD700` |
| `--bg` | `#f0f7ff` | `#070c1f` | Nền trang tổng thể (kèm họa tiết chấm tinh tế `--bg-dot`) |
| `--card` | `#ffffff` | `#0f1733` | Nền thẻ nội dung chính (`--surface` tối: `#162147`) |
| `--text-body` | `#1e293b` | `#dce4f9` | Chữ nội dung chính tương phản cao |
| `--text-light` | `#435374` | `#b6c4e6` | Chữ phụ cấp 1 |
| `--text-muted` | `#4b5d78` | `#a3b4de` | Chữ phụ cấp 2 / metadata (đạt WCAG AA trên cả hai theme) |
| `--success` | `#16a34a` | `#22c55e` | Phản hồi đúng |
| `--error` | `#b91c1c` | `#f87171` | Phản hồi sai |
| `--warn` | `#d97706` | `#fbbf24` | Cảnh báo |
| `--tip-border` / `--tip-bg` | `#0284c7` / `#f0f9ff` | `#f59e0b` / `rgba(245, 158, 11, 0.13)` | Khung *Mẹo phát âm & sử dụng* |

- **Typography & CLS ổn định:** Dùng font **`Quicksand`** (`500`, `600`, `700`) với `display=swap` và chuỗi fallback cân xứng (`system-ui, -apple-system, sans-serif`). Kết hợp placeholder **CLS skeleton** tĩnh khi đang tải `data/manifest.json` và giữ kích thước chiều cao ổn định khi font hoán đổi để chỉ số CLS tiệm cận `0`.

---

## 5. Biểu Tượng: Inline Lucide SVG Tự Khép Kín

- Toàn bộ icon giao diện nằm trong **`js/icons.js`** (Lucide SVG `24×24`, nét `stroke`), hydrate vào các thẻ `[data-icon]` khi khởi chạy.
- **Không dùng CDN icon ngoài** (không nạp FontAwesome hay script Lucide từ bên thứ ba).
- **Hạn chế lạm dụng emoji** trên nút, thẻ chủ đề, tab, badge, tiêu đề và cảnh báo.
- Gắn `aria-hidden="true"` cho icon trang trí đi kèm chữ; gắn `role="img" aria-label="..."` khi icon mang nghĩa độc lập.

---

## 6. Chế Độ Sáng / Tối (Light / Dark Mode)

- **Key lưu trữ:** `beheard_grammar_v2_theme` (`'light'` hoặc `'dark'`). Khi người học chưa chọn thủ công, tự nhận theo `window.matchMedia('(prefers-color-scheme: dark)')`.
- **Chống chớp sáng (Anti-flash):** Đặt inline `<script>` đồng bộ ngay trong `<head>` của `index.html` để gán `data-theme="light" | "dark"` lên `<html>` (cùng `data-setup-layout` cho bố cục thiết lập) và cập nhật `<meta name="theme-color">` **trước khi trình duyệt paint CSS**.
- **Nút chuyển đổi:** Dạng **chỉ biểu tượng (icon-only)** `#theme-toggle-btn` (`moon` / `sun`), luôn cập nhật `aria-label` và `aria-pressed`.
- **Hiệu ứng chuyển theme:**
  - Ưu tiên **`document.startViewTransition()`** lan tròn (`clip-path: circle(...)` từ tâm `#theme-toggle-btn` trên `::view-transition-new(root)`).
  - Dùng **bề mặt kính mờ tiền kết hợp (`0` `backdrop-filter`)** cho các nút header tĩnh (chống tụt blur khi WebKit chụp snapshot & bỏ shader blur trên Android), đồng thời qua **`html.is-vt-theme`** đóng băng chuyển tiếp DOM về `0` và chỉ tạm tắt `backdrop-filter` trên lớp phủ cuộn/toàn màn hình (`.sticky-launch-bar`, `.sticky-hud`, `.focus-pager`, `.modal-backdrop`, `.pause-overlay`) kèm `--hud-bg` `0.985` đục mượt (tự dọn ở `vt.finished` + timeout an toàn), thời lượng thích ứng `320–440ms`, trì hoãn `saveTheme()` khỏi callback chụp (flush trên `pagehide`), và fallback thuần GPU **`.theme-fade-veil`** (`opacity` `200ms`) trên trình duyệt chưa hỗ trợ View Transitions API hoặc thiết bị cấu hình thấp (`saveData`, RAM `<= 2 GB`, CPU `<= 2`).
  - Bỏ qua toàn bộ hiệu ứng khi bật **`prefers-reduced-motion: reduce`** (kiểm tra ở cả CSS media query lẫn hàm `prefersReducedMotion()` trong JS).

---

## 7. Quy Tắc Chuyển Động 60fps

- **`0` lần dùng `transition: all`:** Mọi transition phải khai báo tường minh thuộc tính cần chuyển động (`transform`, `opacity`, `background-color`, `border-color`, `color`, `box-shadow`, `grid-template-rows`) dựa trên token `:root` (`--ease-standard`, `--ease-out-expo`, `--ease-spring`, `--dur-fast: 140ms`, `--dur-med: 220ms`, `--dur-slow: 280ms`).
- **Giữ hằng `border-width` & `padding` khi toggle active:** Không thay đổi độ dày viền hay padding giữa trạng thái thường và trạng thái được chọn (tránh giật bố cục subpixel `0.5–1px`); dùng đổi `border-color`, nền, `box-shadow` hoặc pseudo-element `::before` inset nguyên pixel (VD `4px`).
- **Hiệu ứng halo GPU qua `::after`:** Các hiệu ứng pulse/halo trên nút CTA phải render trên **`::after`** (animate `transform` + `opacity` trên GPU) để **bảo toàn `box-shadow` gốc** của từng biến thể nút (nút phẳng, sticky bar, CTA 3D đáy trang).
- **In-place DOM patching:** Khi thay đổi trạng thái chọn (chủ đề, dạng bài, bộ lọc, đáp án `exam`), cập nhật trực tiếp class/thuộc tính trên node DOM hiện có thay vì xóa-vẽ lại toàn bộ container để CSS transition chạy liền mạch.
- **Đóng/mở mượt bằng CSS Grid:** Dùng **`grid-template-rows: 0fr → 1fr`** kết hợp **`inert`** cho accordion nhóm chủ đề, bảng nâng cao và các nút ẩn/hiện theo ngữ cảnh.
- **Race-safe modal open + close:** Mọi modal, bottom-sheet và lớp phủ phải hủy `requestAnimationFrame` / timer / listener đang chờ trước khi chuyển trạng thái (`is-open` / `is-closing` + `inert`), giải phóng scroll lock ngay khi bắt đầu đóng để không kẹt cuộn khi người dùng bấm mở/đóng liên tục.
- Tôn trọng tuyệt đối **`prefers-reduced-motion: reduce`**.

---

## 8. Câu Chữ Tiếng Việt Thân Thiện Người Học

- **Không lộ thuật ngữ kỹ thuật** trên giao diện học viên: tránh `Unseen-First`, `localStorage`, `Export/Import JSON`, `schema`, `manifest`, lệnh terminal hay tên file code. Thay bằng cách diễn đạt tự nhiên (*"Ưu tiên câu mới chưa làm"*, *"Sao lưu / Khôi phục tiến độ"*, *"Lưu tự động trên thiết bị này"*).
- **Không lộ chỉ số phase / mục tiêu biên soạn nội bộ:** Các trường `phase1Target`, `targetPerMode`, `targetCount` trong `data/manifest.json` chỉ dùng nội bộ, không hiển thị trên UI học viên.
- **Nhãn chuẩn cho trường `tip`:** Luôn dùng thống nhất **`"Mẹo phát âm & sử dụng"`** trên UI (giữ nguyên key lưu trữ `showSpeakingTip` trong cài đặt để tương thích ngược).

---

## 9. Bộ Asset Tự Khép Kín & Tách Biệt Logo / Favicon

Toàn bộ asset nằm trong `./assets/` và `./site.webmanifest` (không dùng link chéo ra ngoài hay `data:` URI chắp vá):

- **Logo in-app đầy đủ:** `./assets/logo.svg` — giữ trọn nhận diện thương hiệu Be Heard cho header trong ứng dụng.
- **Favicon tab trình duyệt thuần vector (`BH` monogram):**
  - `./assets/favicon.svg`, `./assets/favicon.ico`, `./assets/favicon-16x16.png`, `./assets/favicon-32x32.png`
  - Thiết kế chữ `BH` trắng thuần `<path>` (không dùng `<text>` / font ngoài) trên nền bo góc gradient `#031383 → #162aa6`, viền trong mảnh `#5b7ef0` tách tab tối và dải vàng đáy `#FFD700`, sắc nét ở `16×16` và `32×32`.
- **PWA & Open Graph:** `./assets/apple-touch-icon.png` (`180×180`), `./assets/icon-192.png`, `./assets/icon-512.png` (`purpose: "any"`), `./assets/icon-maskable-192.png`, `./assets/icon-maskable-512.png` (`purpose: "maskable"`, nền đục `#031383` và toàn bộ khung biểu tượng nằm gọn trong vùng an toàn tròn `80%`, `r = 204.8px` trên `512×512`), `./assets/og-cover.png` (`1200×630`), `./site.webmanifest` và `./sw.js`.
- **Quy tắc URL:** Mọi đường dẫn trong `index.html` và `site.webmanifest` dùng `./`. **Ngoại lệ duy nhất:** các thẻ chia sẻ mạng xã hội `og:url`, `og:image`, `twitter:image` dùng URL **HTTPS canonical tuyệt đối** (`https://beheard-english.github.io/EnglishGrammar/...`).

---

## 10. Lazy-Load JSON, Cache-Busting & Xử Lý `file://`

- **Khởi động nhẹ:** Khi mở trang, **chỉ fetch `./data/manifest.json`** với `{ cache: 'no-cache' }`.
- **Tải lười theo yêu cầu:** Chỉ `fetch()` các tệp `data/topics/<topic>/<mode>.json` cho chủ đề và dạng bài người học chọn, kèm query cache-busting **`?v=<version>-<updatedAt>`** (qua `buildRelativeFileUrl()`, lưu ý `file` trong manifest đã có prefix `data/topics/...` nên không nhân đôi `./data/data/...`).
- **Cache bộ nhớ an toàn:** Lưu trong `Map` theo key `"<topicId>:<mode>"` và luôn **trả về bản sao nông (`[...arr]`)** để code gọi không làm biến đổi cache.
- **Service Worker App-Shell (`./sw.js`):** Dùng đường dẫn `./` 100%, chiến lược **Network-First** cho shell (`.html`, `.css`, `.js`, `.webmanifest`, `data/manifest.json`), **Stale-While-Revalidate** cho `assets/*`, và **Cache-First** theo đúng URL `?v=...` cho tối đa `40` tệp `data/topics/**` đã mở. **Tuyệt đối không pre-cache `data/topics/**`** lúc `install` để giữ nguyên cơ chế lazy-load nhẹ.
- **Banner `file://` thân thiện:** Đặt một classic `<script>` nhỏ trong `index.html` kiểm tra `window.location.protocol === 'file:'` (chạy được cả khi trình duyệt chặn ES Modules) để hiện thông báo dễ hiểu cho người học thay vì màn hình trắng. Hướng dẫn chạy HTTP server cục bộ để trong `README.md`.

---

## 11. Bảo Mật DOM & Vệ Sinh XSS

1. **Thoát chuỗi 100%:** Mọi dữ liệu đọc từ JSON hoặc do người dùng nhập phải qua `escapeHtml()` (`&`, `<`, `>`, `"`, `'`) hoặc gán bằng `textContent`. Không nội suy chuỗi thô vào `innerHTML`.
2. **Zero inline `on*=`:** Cấm `onclick=`, `onchange=`, `onsubmit=`, `oninput=` trong HTML.
3. **Event delegation tập trung:** Gắn listener theo thuộc tính `data-action="..."` kèm `data-*` đã thoát chuỗi.
4. **Kiểm tra `e.target instanceof Element`:** Mọi document/container listener dùng `.closest(...)` phải kiểm tra **`e.target instanceof Element`** trước để tránh lỗi khi sự kiện phát từ text node hoặc `document`.
5. **Dọn & batch DOM:** Xóa container bằng `container.textContent = ''`; gom node mới bằng **`DocumentFragment`** trước khi append.
6. **Không gọi `location.reload()`:** Mọi luồng chuyển view, làm lại câu sai, tạo đề mới cập nhật qua state trong bộ nhớ.
7. **Chống chia cho 0 (`NaN%`):** Mọi phép tính phần trăm phải chặn mẫu số 0 (`total === 0 ? 0 : Math.round((correct / total) * 100)`).

---

## 12. Quy Ước `localStorage` & Sao Lưu Dữ Liệu

- **Namespace cố định:** Prefix `beheard_grammar_v2_`:
  - `beheard_grammar_v2_settings`
  - `beheard_grammar_v2_progress`
  - `beheard_grammar_v2_history`
  - `beheard_grammar_v2_theme`
- **Phòng thủ lỗi & fallback:** Bọc mọi `getItem` / `setItem` / `removeItem` / `JSON.parse` trong `try/catch`; tự fallback sang `createMemoryAdapter()` khi chạy trên Node.js, chế độ ẩn danh bị chặn storage hoặc tràn quota.
- **Sanitize & clamp:** Làm sạch kiểu dữ liệu, clamp giá trị số vào khoảng hợp lệ khi đọc ra, và giới hạn tối đa **`MAX_HISTORY = 50`** bản ghi lịch sử.
- **Sao lưu / khôi phục v2 chặt chẽ:** Tệp xuất mang `version: 2` + `exportedAt`. Khi nhập (`importBackup`), kiểm tra nghiêm ngặt schema v2 (`version === 2`, `settings`, `progress.{seen,wrong,topicStats}`, `history`) **trước khi ghi đè** — từ chối tệp hỏng mà không làm mất dữ liệu hiện tại.

---

## 13. Quy Tắc Không Âm Thanh / TTS

- Ứng dụng giữ trọng tâm gọn nhẹ cho luyện đọc–viết ngữ pháp: **không dùng** Web Speech API (`speechSynthesis`), `new Audio()`, hay tệp âm thanh/media.

---

## 14. Quy Trình Git & Triển Khai GitHub Pages

### Quy chuẩn commit (Conventional Commits)

Định dạng: `<type>(<scope>): <mô tả ngắn gọn, rõ tác động>`

| Type | Khi nào dùng | Ví dụ |
| --- | --- | --- |
| `feat` | Tính năng mới | `feat(setup): move difficulty pills to step 2` |
| `fix` | Sửa lỗi logic, UI hoặc responsive | `fix(modal): release scroll lock immediately on close` |
| `data` | Thêm/sửa/QA câu hỏi & rebuild manifest | `data(tenses): refine altAnswers in past_simple` |
| `docs` | Cập nhật `AGENTS.md`, `README.md`, `docs/` | `docs(dev): document standalone development standards` |
| `test` | Thêm/sửa unit test hoặc validator | `test(grader): cover plural possessive apostrophe` |
| `chore` | Cấu hình repo (`.gitignore`, `.nojekyll`) | `chore(repo): add standalone github pages config` |

### Tệp tuyệt đối KHÔNG commit

Đã khai báo trong `.gitignore` — luôn rà `git status` trước khi `git add`:

- Cache & môi trường: `__pycache__/`, `*.py[cod]`, `.pytest_cache/`, `.venv/`, `venv/`, `node_modules/`
- Tệp tạm / sao lưu / hệ điều hành: `*.bak`, `*.tmp`, `*.log`, `*.swp`, `.DS_Store`, `Thumbs.db`
- Cấu hình IDE cá nhân: `.vscode/`, `.idea/`
- Bundle cấm: `offline-bundle*.js`, `*offline-bundle*.js`
- Bí mật cục bộ: `.env`, `.env.*`, API key, token cá nhân
- Ảnh chụp màn hình / báo cáo tạm khi test E2E và **bất kỳ script sinh câu hỏi tự động nào**

### Checklist kiểm tra trước khi push

Chạy từ thư mục gốc dự án (luôn thêm `PYTHONDONTWRITEBYTECODE=1` khi chạy Python để không tạo `__pycache__/`):

```bash
# 1. Kiểm tra cú pháp ES Modules & Service Worker
node --check js/*.js sw.js

# 2. Kiểm định toàn bộ 20 chủ đề / 80 tệp / 40.000 câu
PYTHONDONTWRITEBYTECODE=1 python3 scripts/validate_db.py --all --strict --min-count 500 --report

# 3. Sinh lại data/manifest.json khi có thay đổi dữ liệu (cập nhật version/updatedAt)
PYTHONDONTWRITEBYTECODE=1 python3 scripts/build_manifest.py --require-all
python3 -m json.tool data/manifest.json > /dev/null

# 4. Chạy 30 bài unit & full-bank integrity test
node scripts/test_engine.mjs
```

- **Kiểm tra tĩnh:** `0` đường dẫn leading `/`, `0` inline `on*=`, `0` `transition: all`, `0` `location.reload()`, `0` `speechSynthesis` / `new Audio`, `0` file rác/bí mật, `0` thuật ngữ dev trên UI.
- **Kiểm tra trình duyệt qua HTTP server cục bộ** (`python3 -m http.server 8080 --bind 127.0.0.1` → `http://localhost:8080/`):
  - `0` lỗi console, `0` uncaught error, `0` HTTP 404/500 (gồm đầy đủ `./assets/*` và `./site.webmanifest`).
  - Lazy-load: lúc mở trang chỉ tải `data/manifest.json`.
  - Light & Dark mode trên desktop và mobile **`390×844`**: `0px` tràn ngang trên mọi view/modal, touch target `>= 44px`, `input`/`select` `font-size >= 16px`, không có ARIA bị cấm, `id` + `name` duy nhất.
  - Chạy Lighthouse audit (Performance / Accessibility / Best Practices / SEO, CLS gần `0`) và tắt server tạm sau khi kiểm thử.

### Triển khai GitHub Pages

1. Đảm bảo tệp rỗng **`.nojekyll`** có mặt ở thư mục gốc repository (tắt xử lý Jekyll).
2. Đẩy mã nguồn lên nhánh **`main`**.
3. Trong **Settings → Pages** của repository, chọn **Deploy from a branch** → nhánh **`main`**, thư mục **`/ (root)`**.
4. Chờ 1–2 phút để GitHub Pages build & publish; nếu trình duyệt còn cache cũ, nhấn hard-reload (`Ctrl+Shift+R` / `Cmd+Shift+R`).
