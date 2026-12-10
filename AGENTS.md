# AGENTS.md — Be Heard | Grammar Master (`v3.6.1`)

> **Phạm vi:** Ứng dụng web tĩnh độc lập **Grammar Master (`v3.6.1`)** — luyện ngữ pháp tiếng Anh Mỹ giao tiếp (`A1–B1`), **20 chủ đề (đủ 12 thì chuẩn + 8 trọng tâm) × 4 dạng bài** (`mc`, `order`, `fill`, `error`) × **500 câu** = **40.000 câu (100%)** (`280 curated + 39.720 authored`, `14.907 altAnswers`, ~`38M`).
> **Nguyên tắc:** Đây là trung tâm định tuyến gọn — luôn mở đúng tài liệu bên dưới trước khi sửa code hoặc dữ liệu.

## Bảng Định Tuyến Đọc Tài Liệu

| Khi bạn cần... | Đọc đúng file này |
| --- | --- |
| Chuẩn code app, UI/UX, Light/Dark, chuyển động 60fps, bảo mật DOM, Git & Pages | [`docs/DEVELOPMENT.md`](./docs/DEVELOPMENT.md) |
| Kiến trúc, hợp đồng 7 module JS (`icons.js`), header 2 nút, preset `userBase` | [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) |
| Hiện trạng `40.000` câu, bảo trì câu hỏi, thêm chủ đề mới & cờ CLI scripts | [`docs/DATA_WORKFLOW.md`](./docs/DATA_WORKFLOW.md) |
| Hiến pháp biên soạn Anh–Mỹ (20 chủ đề), quy tắc chống mơ hồ & QA 2 lớp | [`docs/AUTHORING_GUIDE.md`](./docs/AUTHORING_GUIDE.md) |
| Quy chuẩn Schema v2 & kiểm định kỹ thuật (thuần Python, inlined, read-only) | [`scripts/validate_db.py`](./scripts/validate_db.py) |
| Hướng dẫn người học, chạy HTTP server cục bộ & triển khai GitHub Pages | [`README.md`](./README.md) |

## Quy Tắc Bất Biến (DO NOT BREAK)

### Mã nguồn & Giao diện
1. **Thuần static web & đường dẫn `./`:** Không backend, không build step, không tạo `offline-bundle.js`, cấm leading `/`. Trường `modes.<mode>.file` trong `manifest.json` đã có prefix `data/topics/...` — không nhân đôi `./data/data/...`.
2. **An toàn DOM, A11y & Responsive `390×844`:** `0px` tràn ngang, touch target `>= 44px`, `input`/`select`/`textarea` `>= 16px`, duy nhất 1 `<main>`, cấm ARIA sai trên `<span>`/`<div>`, cấm inline `on*=`, luôn dùng `escapeHtml`/`textContent`, kiểm tra `e.target instanceof Element` ở document listener, không `location.reload()`, chặn chia cho `0`.
3. **Chuyển động 60fps & nhận diện Be Heard:** `0` `transition: all`, giữ hằng `border-width`/`padding` khi toggle, inline Lucide SVG (`js/icons.js`), Light/Dark mode (`beheard_grammar_v2_theme` + anti-flash `<script>`), câu chữ thân thiện người học (nhãn chuẩn `"Mẹo phát âm & sử dụng"`, không lộ phase/thuật ngữ dev), **không thêm TTS / audio**.
4. **Cô lập `localStorage`:** Chỉ dùng prefix `beheard_grammar_v2_*` kèm `try/catch`, memory fallback và kiểm tra chặt backup schema v2.

### Dữ liệu & Biên soạn
5. **Cấm sinh câu bằng script/template:** 100% câu hỏi viết tay chuẩn tiếng Anh Mỹ tự nhiên; `source` chỉ nhận `curated` / `authored` / `manual` (`source != "generated"`).
6. **Không sửa tay `data/manifest.json`:** Luôn sinh lại bằng `scripts/build_manifest.py --require-all`. Giữ `data/` thuần runtime (`manifest.json` + `topics/`).
7. **Không xáo trộn `opts` ở dạng `error`:** Giữ cố định thứ tự trái → phải khớp `[A:]..[D:]`. Ở `word_type` (`mc`), tách `optHints` (4 phần tử) khỏi `opts` và đồng bộ khi shuffle.
8. **Bảo toàn 280 câu `curated` & ID:** 14 `LEGACY_TOPICS` giữ nguyên `0001..0010` của `mc` & `order` với `source: "curated"` (`curated_n >= 10`); không đánh số lại ID cũ.

## 3 Lệnh Kiểm Tra Bắt Buộc

Chạy tại thư mục gốc dự án (luôn thêm `PYTHONDONTWRITEBYTECODE=1` khi chạy Python):

```bash
PYTHONDONTWRITEBYTECODE=1 python3 scripts/validate_db.py --all --strict --min-count 500 --report
PYTHONDONTWRITEBYTECODE=1 python3 scripts/build_manifest.py --require-all
node scripts/test_engine.mjs
```

*(Nếu sửa JS/CSS/HTML: chạy thêm `node --check js/*.js`, kiểm tra tĩnh theo `docs/DEVELOPMENT.md`, mở qua HTTP server cục bộ `python3 -m http.server 8080 --bind 127.0.0.1` — tránh `file://` — và rà Light/Dark mode + mobile `390×844`.)*
