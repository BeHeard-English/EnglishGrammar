# Quy Trình Quản Lý & Bảo Trì Dữ Liệu — Grammar Master (`v3.4.0`)

Tài liệu này ghi nhận hiện trạng **hoàn thiện 100% (40.000 câu)** của ngân hàng câu hỏi Grammar Master (`v3.4.0`), hướng dẫn sửa câu hỏi, mở rộng thêm nếu cần, bổ sung chủ đề thứ 21+, và tra cứu đầy đủ cờ CLI của các script.

> **Nhắc lại luật bất biến:** 100% câu hỏi phải **biên soạn thủ công** chuẩn tiếng Anh Mỹ theo [`AUTHORING_GUIDE.md`](./AUTHORING_GUIDE.md). **CẤM** viết script sinh/hoán vị câu; `source: "generated"` bị chặn trực tiếp ở cả `scripts/validate_db.py` (đã gộp sẵn toàn bộ rule Schema v2) và `scripts/build_manifest.py`.

---

## 1. Hiện Trạng Kho Dữ Liệu (`v3.4.0` — 20 Chủ Đề × 500/Mode — 100%)

Số liệu thực tế từ `data/manifest.json` (`schemaVersion: 2`, `version: "3.4.0"`, cập nhật `2026-12-08`):

- **Tổng số câu:** **`40.000`** câu (**`100%`** hoàn thiện — đủ **12 thì tiếng Anh chuẩn** + 8 chủ đề ngữ pháp trọng tâm).
- **Tệp dữ liệu & dung lượng:** **`80 / 80`** file (`20` chủ đề × `4` mode × `500` câu/file = `10.000` `mc` + `10.000` `order` + `10.000` `fill` + `10.000` `error`), dung lượng ~**`38M`** (`data/topics/` ~`38M` + `data/manifest.json` ~`128K`). Thư mục `data/` **thuần runtime** (chỉ giữ `manifest.json` và `topics/`).
- **Nguồn gốc (`sources`):** **`280` `curated`** (ID `0001..0010` của `mc` & `order` trên 14 chủ đề gốc `LEGACY_TOPICS`, được bảo tồn trực tiếp trong `data/topics/`) + **`39.720` `authored`** + **`0` `manual`** (**`0` `generated`**).
- **Phân bổ độ khó:** `easy: 18.000 (45.0%)` · `medium: 16.000 (40.0%)` · `hard: 6.000 (15.0%)` (đồng đều tuyệt đối `225E / 200M / 75H` trên cả `80/80` file).
- **Hội thoại ngắn A/B (`miniDialogues`):** **`6.000`** (`3.000` `mc` + `3.000` `fill` = **`30.0%`** trên `20.000` câu `mc` + `fill`; `0` ở `order` & `error`).
- **Mẹo phát âm & sử dụng (`tip`):** **`21.716`** (**`54.3%`** tổng số câu).
- **Đáp án thay thế (`altAnswers`):** **`14.907`** (`10.651` ở `order` + `4.256` ở `fill`, trên `10.422` câu).
- **Trạng thái kiểm định:** `0` error, `0` warning, `0/3` cross-mode overlaps (`validate_db.py --all --strict --min-count 500 --report`), `30/30` unit test (`test_engine.mjs`).

---

## 2. Quy Trình Sửa 1 Câu Hỏi Có Sẵn

1. Mở đúng file `data/topics/<topic_id>/<mode>.json`.
2. **Giữ nguyên `id`** của câu (để không làm hỏng lịch sử `seen`/`wrong` đã lưu trên thiết bị của người học).
3. Giữ `source` hợp lệ:
   - Câu `0001`–`0010` của `mc`/`order` thuộc 14 chủ đề gốc (`LEGACY_TOPICS`) **bắt buộc giữ `"curated"`** (validator kiểm tra `curated_n >= 10` khi `N >= 50`).
   - Các câu còn lại giữ `"authored"` hoặc đổi sang `"manual"` khi chỉnh sửa/bổ sung thủ công.
4. Nếu sửa câu `error`, cập nhật đồng bộ cả `q` (`[A:...]..[D:...]`), `opts`, `a`, `correction`, và `correctedSentence`.
5. Nếu sửa câu `order`, bảo đảm `tokens` là từ đơn không chứa khoảng trắng và khớp multiset với `a` + mọi `altAnswers`.
6. Chạy kiểm định & cập nhật manifest (từ thư mục gốc dự án):
   ```bash
   PYTHONDONTWRITEBYTECODE=1 python3 scripts/validate_db.py --topic <topic_id> --strict --min-count 500 --report
   PYTHONDONTWRITEBYTECODE=1 python3 scripts/build_manifest.py --require-all
   node scripts/test_engine.mjs
   ```

---

## 3. Quy Tắc Tỷ Lệ & Mở Rộng Vượt Mốc 500 Câu/Mode

Toàn bộ `80/80` file đã hoàn tất mốc **`500` câu/mode (`0001`–`0500`)**. Nếu sau này mở rộng thêm:

1. **Nối tiếp ID, không đánh số lại:** Thêm câu mới vào cuối mảng `"items"` bắt đầu từ `0501` (4+ chữ số có số 0 ở đầu, VD `ps_mc_0501`), đặt `"source": "authored"` hoặc `"manual"`.
2. **Triển khai theo từng đợt `+50` hoặc `+100` câu:**
   - Khuyến nghị **tách riêng người biên soạn và người rà soát QA Lớp 2 độc lập** (chấm theo đủ 10 cổng trong [`AUTHORING_GUIDE.md`](./AUTHORING_GUIDE.md) để bảo đảm tính khách quan).
   - Với `mc` & `error`, chủ động cân bằng 4 đáp án `A / B / C / D` ngay từ lúc lập dàn ý.
3. **Ngưỡng tỷ lệ trong `validate_db.py` tự động co giãn theo `N`:**

| Tiêu chí | Công thức chấp nhận (`validate_db.py`) | Khi `N = 50` | Khi `N = 100` | Khi `N = 250` | **Khi `N = 500` (hiện tại)** |
| --- | --- | :-: | :-: | :-: | :-: |
| `curated` (`mc`, `order`, 14 `LEGACY_TOPICS`) | `>= 10` (khi `N >= 50`) | `>= 10` | `>= 10` | `>= 10` | **`>= 10`** |
| `difficulty`: `easy` | `[0.38, 0.52] × N` | `19–26` | `38–52` | `95–130` | **`190–260`** (`225` chuẩn) |
| `difficulty`: `medium` | `[0.34, 0.46] × N` | `17–23` | `34–46` | `85–115` | **`170–230`** (`200` chuẩn) |
| `difficulty`: `hard` | `[0.10, 0.22] × N` | `5–11` | `10–22` | `25–55` | **`50–110`** (`75` chuẩn) |
| `miniDialogues` (`mc`, `fill`) | `[0.22, 0.40] × N` | `11–20` | `22–40` | `55–100` | **`110–200`** (`150` chuẩn) |
| `miniDialogues` (`order`, `error`) | `== 0` | `0` | `0` | `0` | **`0`** |
| Số `context` khác nhau / tối đa mỗi loại | `>= 7` / `<= 0.24 × N` | `>= 7` / `<= 12` | `>= 7` / `<= 24` | `>= 7` / `<= 60` | **`>= 7` / `<= 120`** |
| Số `subskill` khác nhau / tối đa mỗi loại | `>= 5` / `<= 0.30 × N` | `>= 5` / `<= 15` | `>= 5` / `<= 30` | `>= 5` / `<= 75` | **`>= 5` / `<= 150`** |
| Cân bằng `A/B/C/D` (`mc`, `error`) | `[round(0.20*N), round(0.30*N)]` | `10–15` | `20–30` | `50–75` | **`100–150`** |
| Độ phủ `tip` (*Mẹo phát âm & sử dụng*) | `>= 0.30 × N` | `>= 15` | `>= 30` | `>= 75` | **`>= 150`** |
| Trùng câu hoàn chỉnh chéo 4 mode | `<= 3` / chủ đề | `<= 3` | `<= 3` | `<= 3` | **`<= 3`** (hiện `0/3`) |

---

## 4. 6 Thì Mở Rộng (Đã Hoàn Tất 12/12 Thì) & Cách Thêm Chủ Đề Mới

Cả 6 thì bổ sung (`category: "tenses"`, `100% authored`, `curated_n == 0`) đã hoàn thiện đủ **`500` câu/mode** (tổng `12.000` câu riêng cho 6 thì mới):

| # | `topic.id` | Prefix | Tên tiếng Anh | Tên tiếng Việt | Level | Quy mô |
| :-: | --- | :-: | --- | --- | :-: | :-: |
| 1 | `past_cont` | `pac` | Past Continuous | Quá khứ tiếp diễn | A2 | `2.000` (`500×4`) |
| 2 | `future_cont` | `fc` | Future Continuous | Tương lai tiếp diễn | B1 | `2.000` (`500×4`) |
| 3 | `future_perf` | `fp` | Future Perfect | Tương lai hoàn thành | B1 | `2.000` (`500×4`) |
| 4 | `present_perf_cont` | `ppc` | Present Perfect Continuous | Hiện tại hoàn thành tiếp diễn | B1 | `2.000` (`500×4`) |
| 5 | `past_perf_cont` | `papc` | Past Perfect Continuous | Quá khứ hoàn thành tiếp diễn | B1 | `2.000` (`500×4`) |
| 6 | `future_perf_cont` | `fpc` | Future Perfect Continuous | Tương lai hoàn thành tiếp diễn | B1 | `2.000` (`500×4`) |

### Khi thêm một chủ đề ngữ pháp mới (chủ đề thứ 21+) — dùng Grammar Studio hoặc 2 bước tập trung

> **Dành cho giáo viên non-tech (khuyến nghị):** Mở trang nội bộ `studio.html` (qua link GitHub Pages hoặc HTTP server cục bộ), chọn thư mục dự án đã clone → bấm **Thêm chủ đề mới** → soạn câu hỏi hoặc dán hàng loạt từ Excel/Google Sheets (`Ctrl+C / Ctrl+V`) → bấm **Lưu vào thư mục** (tự đồng bộ `scripts/topics_registry.json`, `data/topics/...`, và `data/manifest.json`) → Commit & Push bằng GitHub Desktop/VS Code.

1. **`scripts/topics_registry.json`:** Nơi duy nhất khai báo metadata chủ đề (`id`, `name`, `nameVi`, `category`, `level`, `prefix`, `icon`, `status: "published" | "draft"`, `legacy: false`). Cả `scripts/build_manifest.py` lẫn `scripts/validate_db.py` đều tự đọc động từ file này (không cần sửa code Python hay `js/icons.js`).
2. **`data/topics/<new_topic>/`:** Tạo 4 file `mc.json`, `order.json`, `fill.json`, `error.json` biên soạn thủ công, không ép giới hạn số lượng tối thiểu (`--min-count` mặc định `0` — cho phép một số dạng bài tạm thời để trống `items: []` để bổ sung sau). Khi mode có `0` câu, `build_manifest.py` tự đặt `available: false` để ứng dụng học viên tự ẩn/vô hiệu hóa dạng bài đó; chủ đề ở trạng thái `"published"` cần có ít nhất 1 câu hợp lệ ở tối thiểu 1 dạng bài. Chủ đề ở trạng thái `"draft"` (như `cond_1`, `cond_2`, `cond_mixed`) ẩn khỏi học viên thường, và xem trước được qua `?preview=draft`.

*(Toàn bộ thẻ chủ đề, icon, bộ lọc, quota, thống kê, toast preset & lịch sử đều render động từ `data/manifest.json` sau khi chạy lại `scripts/build_manifest.py --require-all` hoặc lưu từ Grammar Studio.)*

---

## 5. Tham Chiếu Lệnh CLI Thực Tế

Chạy tất cả lệnh bên dưới **tại thư mục gốc dự án** (luôn kèm `PYTHONDONTWRITEBYTECODE=1` để không sinh `__pycache__/`).

### `scripts/validate_db.py` (Read-only Technical QA — Pure Python, Inlined Schema v2)

Không cần cài đặt thư viện ngoài; kiểm tra trọn bộ ràng buộc Schema v2 (wrapper keys, `additionalProperties`/`unevaluatedProperties: false`, kiểu số nguyên `schemaVersion === 2`, regex `\A...\Z`, `minLength`, enum, `uniqueItems`, điều kiện `word_type` → `optHints`, `order.altAnswers` độc lập, linter tiếng Anh Mỹ, dấu tiếng Việt, `a/an`, multiset, tỷ lệ phân bổ & trùng chéo mode).

| Cờ CLI | Ý nghĩa |
| --- | --- |
| `--topic ID` | Kiểm tra 1 chủ đề (có thể lặp lại nhiều lần) |
| `--all` | Kiểm tra toàn bộ 20 chủ đề |
| `--strict` | Nâng thiếu file và thiếu `min-count` thành **error** (exit code khác `0`) |
| `--check-ratios` | Kiểm tra thêm các tỷ lệ phân bổ tùy chọn (độ khó, ngữ cảnh, subskill, A/B/C/D, tip) |
| `--strict-drafts` | Ép kiểm tra luôn ngưỡng `min-count` và tỷ lệ lên các chủ đề đang ở `status: "draft"` |
| `--report` | In bảng thống kê chi tiết độ khó, ngữ cảnh, hội thoại, `tip`, cân bằng A/B/C/D |
| `--progress` | In bảng tổng quan số câu tất cả chủ đề × 4 mode và trạng thái `published`/`draft` |
| `--min-count N` | Số câu tối thiểu mỗi file mode (mặc định: `0`, cho phép mode trống) |
| `--sample N` | In ngẫu nhiên `N` câu để đọc duyệt QA Lớp 2 |
| `--seed SEED` | Seed cố định cho `--sample` |
| `--data-dir PATH` | Trỏ tới thư mục `data` tùy chỉnh (mặc định tự nhận diện) |

```bash
PYTHONDONTWRITEBYTECODE=1 python3 scripts/validate_db.py --all --strict --report
PYTHONDONTWRITEBYTECODE=1 python3 scripts/validate_db.py --topic present_simple --topic past_simple --strict --check-ratios
PYTHONDONTWRITEBYTECODE=1 python3 scripts/validate_db.py --progress
PYTHONDONTWRITEBYTECODE=1 python3 scripts/validate_db.py --topic word_type --sample 12 --seed 42
```

### `scripts/build_manifest.py` (Manifest Builder)

| Cờ CLI | Ý nghĩa |
| --- | --- |
| `--require-all` | Thoát khác `0` nếu thiếu bất kỳ file nào trong 80 file `<topic>/<mode>.json` |
| `--data-dir PATH` | Trỏ tới thư mục `data` tùy chỉnh (mặc định tự nhận diện) |
| `--output PATH` | Ghi đè đường dẫn file output (mặc định `<data-dir>/manifest.json`) |
| `--quiet` | Tắt log thông tin |

```bash
PYTHONDONTWRITEBYTECODE=1 python3 scripts/build_manifest.py --require-all
```

### `scripts/test_engine.mjs` (Node.js Unit & Full-Bank Tests)

Không dùng cờ CLI — chạy trực tiếp **`32`** bài test (`db-loader`, `quiz-engine`, `grader`, `storage`) kèm tự chấm 100% kho câu hỏi thật:

```bash
node scripts/test_engine.mjs
```

### `scripts/test_studio.mjs` (Node.js Grammar Studio & Manifest Parity Tests)

Kiểm tra `js/studio/manifest-builder.js` khớp từng byte với `data/manifest.json` do `build_manifest.py` sinh ra, kiểm tra trợ lý soạn câu (`item-helpers.js`), nhập/xuất TSV, và validator tiếng Việt (`validator.js`):

```bash
node scripts/test_studio.mjs
```

### Tự Động Hóa QA Trên GitHub (`.github/workflows/qa.yml`)

Mỗi lần đẩy code hoặc tạo Pull Request lên `main`, GitHub Actions tự động chạy toàn bộ 4 bước (`validate_db.py --all --strict --min-count 500 --report`, `build_manifest.py --require-all`, `test_engine.mjs`, `test_studio.mjs`, và `node --check`).
