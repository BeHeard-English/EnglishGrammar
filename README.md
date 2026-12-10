# Be Heard | Grammar Master (`v3.6.1`)

Ứng dụng web tĩnh độc lập giúp người học Việt Nam luyện tập và củng cố **ngữ pháp tiếng Anh** (chuẩn Anh–Mỹ giao tiếp, trình độ **A1–B1**). Dự án tự khép kín 100% (HTML5 + CSS3 + ES Modules thuần, kèm `.nojekyll` và `.gitignore`), tải lười (lazy-load) từng gói JSON theo chủ đề/dạng bài và triển khai trực tiếp lên **GitHub Pages** (`https://beheard-english.github.io/EnglishGrammar/`).

## Tính năng nổi bật (`v3.6.1`)

- **Ngân hàng 40.000 câu biên soạn thủ công (100% hoàn thiện):** **20 chủ đề** (đủ **12 thì tiếng Anh chuẩn** + 8 chủ đề ngữ pháp trọng tâm) × **4 dạng bài** × **500 câu** (`280 curated + 39.720 authored + 0 generated`, **`14.907` `altAnswers`**, ~`38M`).
- **4 dạng bài tập tương tác:**
  - **Trắc nghiệm (`mc`)** — chọn đáp án đúng A/B/C/D (có hội thoại ngắn `A:/B:` và gợi ý từ loại tách riêng `optHints` cho `word_type`).
  - **Sắp xếp câu (`order`)** — chạm từ tạo câu, hỗ trợ Hoàn tác / Xóa hết và `10.651` đáp án tương đương (`altAnswers`).
  - **Điền từ (`fill`)** — tự động chấp nhận dạng viết tắt (`doesn't` = `does not`, `won't` = `will not`, `can't` = `cannot`), biến thể chính tả Anh–Mỹ (`traveled`/`travelled`, `gotten`/`got`, `canceled`/`cancelled`...) cùng `4.256` `altAnswers`, đồng thời bảo vệ sở hữu cách (`Tom's`, `parents'`).
  - **Tìm lỗi sai (`error`)** — giữ cố định thứ tự `[A:] → [D:]` trong câu, chạm trực tiếp vào cụm gạch chân hoặc nút A/B/C/D bên dưới; hiện sửa lỗi chi tiết + câu hoàn chỉnh.
- **Thiết lập đề thông minh & gọn gàng (`v3.6.1`):**
  - **Header 2 nút tối giản:** `Thống kê` và nút đổi giao diện Sáng/Tối chỉ biểu tượng; bộ đếm câu sai (`#preset-mistake-count`) hiển thị trực tiếp trên chip **`Ôn câu từng sai`** (vẫn có nút **`Ôn ngay`** bên trong modal Thống kê kèm cảnh báo thoát nếu đang làm bài).
  - **5 preset thông minh với `userBase` snapshot:** `Luyện nhanh`, `Tiêu chuẩn`, `Tổng ôn`, `Thi thử`, `Ôn câu từng sai` — lưu lại cấu hình tay của bạn (`userBase`) và khôi phục trọn vẹn khi tắt preset, không làm rò rỉ chủ đề, dạng bài, bộ lọc hay trợ giúp giữa các preset.
  - **Bố cục lai tự động (`Từng bước` `<= 600px` / `Đầy đủ` `> 600px`):**
    - *Bước 1 (Chủ đề):* Chọn không giới hạn `1..20` chủ đề, thẻ tối giản `2` cột mobile / `3` cột desktop, lọc CEFR (`A1` / `A2` / `B1`).
    - *Bước 2 (Bài tập):* Lưới dạng bài `2×2`, 3 thẻ chọn **Độ khó CEFR (A1 / A2 / B1)** không checkbox (`.diff-card`, luôn giữ ít nhất 1 mức), bộ tăng/giảm số câu `[−][số][+]` (`±5`), chế độ hiển thị & chấm điểm.
    - *Bước 3 (Nâng cao):* Công tắc **`Kho câu hỏi mở rộng`** (mặc định bật dùng đủ `40.000` câu; tắt để chỉ dùng bộ câu hỏi nền tảng gốc `curated` + `manual` và tự động xám/khóa các chủ đề & thể loại chưa có câu hỏi), **Hình thức câu** (tất cả / câu đơn / hội thoại A–B), **10 ngữ cảnh giao tiếp**, chiến lược chọn câu, **Trật tự câu & đáp án** (gồm sắp xếp theo độ khó), đồng hồ & trợ giúp học tập.
  - **Tổng kết kết quả trực quan & thanh cuộn đồng bộ Sáng/Tối:** Bảng kết quả sau khi nộp bài gồm dải KPI 4 ô, cụm nút hành động cân đối (`Làm lại câu sai` / `Đề mới tương tự` / `Tùy chỉnh lại`) và thẻ phân tích chi tiết theo từng chủ đề/thể loại kèm vạch mốc chuẩn đạt.
  - **Nút `Đặt lại câu đã luyện` ẩn/hiện theo ngữ cảnh:** Tự động thu gọn mượt khi chưa có câu đã làm, chưa chọn chủ đề hoặc đang lọc riêng câu từng sai.
- **Ưu tiên câu mới chưa làm (`unseen_first`):** Tự xoay vòng các câu cũ nhất (LRU) khi đã phủ hết ngân hàng, không trùng lặp trong cùng chu kỳ.
- **Trải nghiệm mượt mà 60fps:**
  - **Light / Dark mode** theo `prefers-color-scheme`, anti-flash `<script>` trong `<head>`, hiệu ứng lan tròn `startViewTransition()`, lưu tại `beheard_grammar_v2_theme`.
  - Biểu tượng **inline Lucide SVG** tự khép kín (`js/icons.js`, không CDN ngoài), **`0` `transition: all`**, tách biệt logo đầy đủ `./assets/logo.svg` khỏi favicon `BH` monogram thuần vector (`#031383 → #162aa6` + dải vàng `#FFD700`).
  - Chế độ **Chấm ngay (`instant`)** & **Chấm khi nộp bài (`exam`)**, hiển thị **Từng câu (`focus`)** & **Cuộn (`scroll`)**, đồng hồ bấm giờ (có **Tạm dừng** che đề), **`Mẹo phát âm & sử dụng`**, thống kê độ phủ & sao lưu/khôi phục tệp JSON v2.
  - **Cài đặt nhanh trên điện thoại & ôn tập ổn định:** Nút cài đặt nhanh một chạm ngay trên header di động (mở popup hướng dẫn tự nhận diện Android/iOS) kết hợp `site.webmanifest` (icon thích ứng `maskable` 192/512) và `sw.js` app-shell nhẹ giúp mở toàn màn hình và giữ nhanh các chủ đề đã mở mà không tải sẵn toàn bộ kho câu hỏi.
  - Thuần nhẹ, **không âm thanh / TTS**, không cần build step hay backend.

---

## Cấu trúc thư mục

```text
EnglishGrammar/
├── .nojekyll                   # Tắt xử lý Jekyll khi deploy trực tiếp lên GitHub Pages
├── .gitignore                  # Quy tắc bỏ qua cache, file tạm & bundle cấm (đa nền tảng)
├── index.html                  # Giao diện chính (anti-flash theme & layout, ES module entry, ./)
├── site.webmanifest            # PWA web manifest (đường dẫn tương đối ./, icon any + maskable 192/512)
├── sw.js                       # Service Worker app-shell nhẹ (network-first, cache cơ hội chủ đề đã mở)
├── AGENTS.md                   # Router luật cục bộ cho AI agents (<= 60 dòng)
├── README.md                   # Tài liệu hướng dẫn này
├── assets/                     # Logo đầy đủ (logo.svg), favicon PA 3 (favicon.{svg,ico}, 16/32), PWA 180/192/512, maskable 192/512 & og-cover.png
├── css/
│   └── style.css               # Responsive 360px–desktop (chuẩn 390×844) + Light / Dark mode Be Heard
├── js/
│   ├── icons.js                # Inline Lucide SVG icon registry tự khép kín (không CDN)
│   ├── storage.js              # Lưu cài đặt, tiến độ, lịch sử, theme & sao lưu/khôi phục JSON v2
│   ├── db-loader.js            # Lazy-load ./data/manifest.json & các tệp JSON với cache bộ nhớ
│   ├── quiz-engine.js          # Phân bổ quota, lọc độ khó/ngữ cảnh/hội thoại, chống trùng lặp
│   ├── grader.js               # Chuẩn hóa văn bản, viết tắt, Anh–Mỹ & chấm điểm 4 dạng bài
│   ├── renderer.js             # Render DOM an toàn (escapeHtml, DocumentFragment, không inline on*=)
│   └── app.js                  # Điều phối UI, userBase preset, theme toggle, đồng hồ & modal
├── data/                       # Thuần runtime (~38M) — chỉ chứa JSON trình duyệt fetch()
│   ├── manifest.json           # Chỉ mục tổng hợp (tự sinh bằng scripts/build_manifest.py)
│   └── topics/
│       └── <topic_id>/         # 20 chủ đề × 4 tệp = 80 tệp JSON (500 câu/tệp)
│           ├── mc.json         # Trắc nghiệm (500 câu)
│           ├── order.json      # Sắp xếp câu (500 câu)
│           ├── fill.json       # Điền từ (500 câu)
│           └── error.json      # Tìm lỗi sai (500 câu)
├── scripts/
│   ├── validate_db.py          # Kiểm định kỹ thuật & Schema v2 (thuần Python, read-only)
│   ├── build_manifest.py       # Tạo lại data/manifest.json sau khi thêm/sửa câu hỏi
│   └── test_engine.mjs         # 32 Node.js unit & full-bank integrity tests
└── docs/
    ├── DEVELOPMENT.md          # Chuẩn phát triển, UI/UX, chuyển động 60fps, bảo mật, Git & Pages
    ├── ARCHITECTURE.md         # Kiến trúc & hợp đồng 7 module JS
    ├── DATA_WORKFLOW.md        # Hiện trạng 40.000 câu, bảo trì, thêm chủ đề & CLI scripts
    └── AUTHORING_GUIDE.md      # Quy chuẩn biên soạn 100% thủ công chuẩn Anh–Mỹ & QA 2 lớp
```

---

## Chạy trên máy tính (Local)

> **Lưu ý:** Không mở trực tiếp `index.html` bằng giao thức `file://` vì trình duyệt sẽ chặn `fetch()` JSON và ES Modules. Hãy chạy một HTTP server cục bộ tại thư mục gốc dự án.

### Cách 1: Python 3 (có sẵn trên hầu hết hệ thống)

```bash
python3 -m http.server 8080 --bind 127.0.0.1
```

Mở trình duyệt tại **`http://localhost:8080/`**.

### Cách 2: Node.js (`npx serve`)

```bash
npx serve . -l 8080
```

Mở trình duyệt tại **`http://localhost:8080/`**.

### Cách 3: VS Code Live Server

Mở thư mục gốc dự án trong VS Code, cài extension **Live Server**, rồi nhấn **Go Live**.

---

## Triển khai lên GitHub Pages

Dự án đã có sẵn tệp rỗng `.nojekyll` ở thư mục gốc và dùng 100% đường dẫn tương đối (`./`):

1. Đẩy mã nguồn lên repository GitHub (nhánh `main`).
2. Vào **Settings → Pages** → chọn **Deploy from a branch** → nhánh **`main`** và thư mục **`/ (root)`**.
3. Truy cập URL chính thức: **`https://beheard-english.github.io/EnglishGrammar/`** (hoặc URL GitHub Pages tương ứng với repository của bạn).

---

## Hướng dẫn bảo trì & biên soạn câu hỏi

> Đọc kỹ [docs/AUTHORING_GUIDE.md](./docs/AUTHORING_GUIDE.md), [docs/DATA_WORKFLOW.md](./docs/DATA_WORKFLOW.md) và [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) trước khi chỉnh sửa. Mọi câu hỏi phải **biên soạn thủ công** (không dùng script sinh hàng loạt), dùng tiếng Anh Mỹ tự nhiên, và vượt qua toàn bộ rule Schema v2 tích hợp trong [scripts/validate_db.py](./scripts/validate_db.py).

### Bước 1: Chỉnh sửa hoặc bổ sung JSON

Mở tệp `data/topics/<topic_id>/<mode>.json` (ví dụ `data/topics/present_simple/mc.json`):

- **Giữ nguyên `id`** của các câu đã có để không ảnh hưởng lịch sử học của người học; khi bổ sung vượt mốc 500 câu, nối tiếp từ `<prefix>_<mode>_0501`.
- Giữ `"source": "curated"` cho 10 câu gốc `0001..0010` của `mc`/`order` thuộc 14 chủ đề gốc; các câu mới đặt `"authored"` hoặc `"manual"` (**cấm** `"generated"`).
- Dùng 1 trong 10 `"context"` hợp lệ (`daily_life`, `family_friends`, `food_cafe`, `work_online`, `study_campus`, `travel_airport`, `shopping`, `health_sports`, `weather_weekend`, `entertainment`) và `"difficulty"`: `"easy"` (A1), `"medium"` (A2), `"hard"` (B1).
- Hội thoại ngắn (`mc` & `fill`) dùng `"A: ...\nB: ..."`; `order` & `error` luôn là câu đơn.
- Dạng `error` chứa đủ 4 thẻ `[A:...]`, `[B:...]`, `[C:...]`, `[D:...]` đúng thứ tự trái → phải, kèm `"correction"` và `"correctedSentence"`.
- Chủ đề `word_type` dạng `mc` bắt buộc có `"optHints"` gồm 4 nhãn từ loại khớp với `"opts"`.

### Bước 2: Kiểm tra chuẩn dữ liệu, cập nhật manifest & chạy unit test

Chạy tại thư mục gốc dự án:

```bash
# 1. Kiểm định 20 chủ đề / 80 tệp / 40.000 câu ở chế độ nghiêm ngặt
PYTHONDONTWRITEBYTECODE=1 python3 scripts/validate_db.py --all --strict --min-count 500 --report

# 2. Sinh lại data/manifest.json (cập nhật version, tổng số câu & updatedAt cho cache-busting ?v=...)
PYTHONDONTWRITEBYTECODE=1 python3 scripts/build_manifest.py --require-all

# 3. Chạy 32 bài test Node.js + tự chấm 100% kho câu hỏi & toàn bộ altAnswers
node scripts/test_engine.mjs
```

Giao diện web tự động đọc số câu mới từ `data/manifest.json` mà **không cần sửa bất kỳ dòng JS/HTML nào**. Nếu có chỉnh sửa code JS, chạy thêm `node --check js/*.js`.
