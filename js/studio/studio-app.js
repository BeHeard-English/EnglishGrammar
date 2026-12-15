/**
 * studio-app.js — Main controller for Be Heard | Grammar Studio.
 * Pure ES module, zero external deps, XSS-safe DOM, Light/Dark sync,
 * teacher-friendly wording, mobile drawer + modal tabs, direct local folder I/O.
 */

import {
  AVAILABLE_TOPIC_ICONS,
  hydrateStaticIcons,
  icon,
  modeIcon,
  topicIcon,
} from '../icons.js';
import { gradeItem } from '../grader.js';
import { createThemeController } from '../theme.js';
import {
  buildErrorCorrectedSentence,
  createStarterItem,
  exportItemsToRows,
  extractErrorMarkers,
  getBulkColumns,
  getBulkTemplateRows,
  getBulkTemplateTsv,
  nextItemId,
  normalizeBlankMarkers,
  normalizeSubskill,
  parseBulkRows,
  parseBulkTsv,
  slugifyTopicId,
  suggestTopicPrefix,
  tokenizeOrderSentence,
} from './item-helpers.js';
import { buildXlsxBytes, parseXlsxBytes } from './xlsx-codec.js';
import {
  ANSWER_LETTERS,
  checkCrossModeOverlaps,
  validateItem,
  validateModeFile,
} from './validator.js';
import {
  openFallbackFileListWorkspace,
  openHttpPreviewWorkspace,
  openLocalDirectoryWorkspace,
  supportsDirectoryPicker,
} from './workspace-fs.js';

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];
const MODE_LABELS = {
  mc: 'Trắc nghiệm',
  order: 'Sắp xếp câu',
  fill: 'Điền từ',
  error: 'Tìm lỗi sai',
};
const DIFF_LABELS = { easy: 'Dễ (A1)', medium: 'Vừa (A2)', hard: 'Khó (B1)' };

const SOURCE_META = {
  manual: { label: 'Giáo viên soạn', cls: 'is-src-manual' },
  curated: { label: 'Giáo viên (bản cũ)', cls: 'is-src-curated' },
  authored: { label: 'Chuẩn hóa Anh–Mỹ', cls: 'is-src-authored' },
};

const HELP_TEXTS = {
  topic_status: {
    title: 'Trạng thái hiển thị chủ đề',
    body: 'Bản nháp chỉ hiển thị trong Studio và chế độ xem trước. Bấm "Bật hiển thị" khi chủ đề đã có ít nhất 1 câu hợp lệ ở tối thiểu 1 dạng bài (các dạng bài trống sẽ tự ẩn trên ứng dụng học viên để bạn bổ sung sau).',
  },
  source_badge: {
    title: 'Nguồn gốc câu hỏi',
    body: '• Giáo viên soạn: Câu do giáo viên thêm mới hoặc nhập từ Excel/Sheets.\n• Giáo viên (bản cũ): Câu gốc giáo viên biên soạn từ phiên bản trước và được giữ lại (vẫn sửa/xóa bình thường).\n• Chuẩn hóa Anh–Mỹ: Bộ câu hỏi biên soạn theo quy chuẩn Anh–Mỹ với quy trình kiểm tra nhiều lớp.',
  },
  difficulty: {
    title: 'Mức độ khó (CEFR)',
    body: 'Phân theo 3 bậc Dễ (A1), Vừa (A2), Khó (B1) để học viên tự chọn mức phù hợp khi luyện tập.',
  },
  context: {
    title: 'Ngữ cảnh giao tiếp',
    body: 'Tình huống thực tế của câu hỏi (Đời sống, Công việc, Sân bay...) giúp học viên ôn luyện theo chủ điểm quen thuộc.',
  },
  subskill: {
    title: 'Nhóm kiến thức nhỏ',
    body: 'Nhãn tùy chọn do bạn tự đặt (tiếng Việt hay tiếng Anh đều được) để phân loại các điểm ngữ pháp nhỏ bên trong chủ đề. Không bắt buộc và không làm thay đổi bài thi của học viên.',
  },
  mc_q: {
    title: 'Nội dung câu trắc nghiệm',
    body: 'Nhập câu tiếng Anh có đúng 1 chỗ trống ____. Có thể bật chế độ hội thoại A–B cho câu giao tiếp 2 lượt.',
  },
  order_a: {
    title: 'Câu sắp xếp hoàn chỉnh',
    body: 'Chỉ cần gõ câu hoàn chỉnh đúng chính tả. Hệ thống tự tách thành từng thẻ từ đơn và xáo trộn sẵn cho học viên.',
  },
  fill_q: {
    title: 'Nội dung câu điền từ',
    body: 'Nhập câu tiếng Anh có đúng 1 chỗ trống ____. Học viên sẽ dựa vào từ gợi ý để gõ đáp án.',
  },
  fill_hint: {
    title: 'Từ gợi ý cho học viên',
    body: 'Từ gốc (ví dụ động từ nguyên mẫu hoặc tính từ gốc) hiện trong ngoặc để học viên biết cần chia từ nào vào chỗ trống.',
  },
  error_q: {
    title: 'Cách đánh dấu 4 vị trí [A]–[D]',
    body: 'Gõ câu tiếng Anh chứa 1 lỗi sai, sau đó bôi đen lần lượt 4 cụm từ và bấm Gắn [A], [B], [C], [D]. Hệ thống tự trích xuất đáp án và ghép câu đúng sau khi sửa.',
  },
  alt_answers: {
    title: 'Đáp án đúng khác được chấp nhận',
    body: 'Nhập các biến thể đúng khác (mỗi dòng 1 câu/từ), ví dụ câu đảo mệnh đề If hoặc cách viết đầy đủ/rút gọn.',
  },
  tip: {
    title: 'Mẹo phát âm & sử dụng',
    body: 'Ghi chú ngắn gọn bằng tiếng Việt về cách nối âm, phát âm tiếng Anh Mỹ hoặc lỗi người Việt hay mắc.',
  },
  bulk_import: {
    title: 'Nhập hàng loạt từ Excel / Google Sheets',
    body: 'Bôi đen các dòng trong bảng tính Excel hoặc Google Sheets → Sao chép → Dán vào khung bên dưới để thêm cùng lúc nhiều câu hỏi.',
  },
  topic_advanced: {
    title: 'Tùy chọn nâng cao',
    body: 'Mã hệ thống và ký hiệu viết tắt được tự tạo theo tên tiếng Anh của chủ đề. Giáo viên không cần chỉnh sửa mục này.',
  },
};

const state = {
  workspace: null,
  registry: null,
  registryDirty: false,
  payloads: new Map(),
  dirtyPayloads: new Map(),
  selectedTopicId: null,
  activeMode: 'mc',
  subview: 'list', // 'list' | 'bulk' | 'qa'
  topicSearch: '',
  topicStatusFilter: 'all', // 'all' | 'published' | 'draft'
  itemSearch: '',
  itemDiffFilter: 'all',
  itemSourceFilter: 'all', // 'all' | 'manual' | 'curated' | 'authored'
  itemSort: 'newest', // 'newest' | 'oldest' | 'errors_first'
  selectMode: false,
  selectedIds: new Set(),
  page: 1,
  pageSize: 25,
  bulkRaw: '',
  bulkParsed: [],
  editor: null,
  topicModal: null,
  confirmDelete: null, // { ids: string[] }
  activeHelpEl: null,
  helpTimer: null,
};

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg, kind = 'info') {
  const region = document.getElementById('studio-toast-region');
  if (!region) return;
  const el = document.createElement('div');
  el.className = `studio-toast ${kind === 'err' ? 'is-err' : kind === 'ok' ? 'is-ok' : ''}`;
  el.textContent = msg;
  region.appendChild(el);
  window.setTimeout(() => el.remove(), 4200);
}

function getTopicById(id) {
  return state.registry?.topics?.find((t) => t.id === id) || null;
}

function hasDirtyChanges() {
  return state.registryDirty || state.dirtyPayloads.size > 0;
}

function syncThemeButton(theme) {
  const resolved = theme || document.documentElement.getAttribute('data-theme') || 'light';
  const btn = document.getElementById('studio-theme-btn');
  if (!btn) return;
  btn.innerHTML = icon(resolved === 'dark' ? 'sun' : 'moon', { size: 18 });
}

const themeController = createThemeController({
  getToggleBtn: () => document.getElementById('studio-theme-btn'),
  getThemeMeta: () => document.querySelector('meta[name="theme-color"]'),
  onApplied: (theme) => syncThemeButton(theme),
});

function openDrawer() {
  document.getElementById('studio-sidebar')?.classList.add('is-open');
  document.getElementById('drawer-backdrop')?.classList.add('is-open');
}

function closeDrawer() {
  document.getElementById('studio-sidebar')?.classList.remove('is-open');
  document.getElementById('drawer-backdrop')?.classList.remove('is-open');
}

function syncBodyScrollLock() {
  const qOpen = document.getElementById('question-modal')?.classList.contains('is-open');
  const tOpen = document.getElementById('topic-modal')?.classList.contains('is-open');
  const cOpen = document.getElementById('confirm-delete-modal')?.classList.contains('is-open');
  document.body.classList.toggle('is-modal-open', Boolean(qOpen || tOpen || cOpen));
}

function renderSourceBadge(source) {
  const meta = SOURCE_META[source] || SOURCE_META.authored;
  return `<span class="q-badge ${meta.cls} has-help-pill" data-help-key="source_badge">${escapeHtml(meta.label)}</span>`;
}

function closePophelper() {
  if (state.helpTimer) {
    window.clearTimeout(state.helpTimer);
    state.helpTimer = null;
  }
  const pop = document.getElementById('studio-pophelper');
  if (pop) {
    pop.hidden = true;
    pop.textContent = '';
  }
  state.activeHelpEl = null;
}

function showPophelper(el, key) {
  const pop = document.getElementById('studio-pophelper');
  const entry = HELP_TEXTS[key];
  if (!pop || !el || !entry) return;

  if (state.helpTimer) {
    window.clearTimeout(state.helpTimer);
    state.helpTimer = null;
  }
  state.activeHelpEl = el;

  pop.innerHTML = `<strong>${escapeHtml(entry.title)}</strong><div>${escapeHtml(entry.body).replace(/\n/g, '<br>')}</div>`;
  pop.hidden = false;

  const rect = el.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pad = 12;

  let left = rect.left + rect.width / 2 - popRect.width / 2;
  left = Math.max(pad, Math.min(left, vw - popRect.width - pad));

  let top = rect.bottom + 8;
  if (top + popRect.height > vh - pad) {
    top = Math.max(pad, rect.top - popRect.height - 8);
  }

  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function schedulePophelper(el, key) {
  if (!el || !HELP_TEXTS[key]) return;
  const pop = document.getElementById('studio-pophelper');
  if (pop && !pop.hidden) {
    showPophelper(el, key);
    return;
  }
  if (state.helpTimer) {
    window.clearTimeout(state.helpTimer);
    state.helpTimer = null;
  }
  state.activeHelpEl = el;
  state.helpTimer = window.setTimeout(() => {
    state.helpTimer = null;
    if (el.isConnected && state.activeHelpEl === el) {
      showPophelper(el, key);
    }
  }, 140);
}

async function ensureModePayload(topicId, modeId) {
  const key = `${topicId}:${modeId}`;
  if (state.payloads.has(key)) return state.payloads.get(key);
  if (!state.workspace) return null;

  const loaded = await state.workspace.readModeFile(topicId, modeId);
  if (loaded && Array.isArray(loaded.items)) {
    state.payloads.set(key, loaded);
    return loaded;
  }
  const empty = { topic: topicId, mode: modeId, schemaVersion: 2, items: [] };
  state.payloads.set(key, empty);
  return empty;
}

async function preloadTopicModes(topicId) {
  const modeIds = (state.registry?.modes || []).map((m) => m.id);
  await Promise.all(modeIds.map((m) => ensureModePayload(topicId, m)));
}

function getModeItems(topicId, modeId) {
  const p = state.payloads.get(`${topicId}:${modeId}`);
  return Array.isArray(p?.items) ? p.items : [];
}

function getTopicTotalCount(topicId) {
  return (state.registry?.modes || []).reduce(
    (sum, m) => sum + getModeItems(topicId, m.id).length,
    0
  );
}

async function validateTopicForPublish(topic) {
  if (!topic) {
    return { ok: false, message: 'Không tìm thấy chủ đề cần kiểm tra.' };
  }
  await preloadTopicModes(topic.id);
  const modePairs = {};
  let totalCount = 0;
  for (const m of state.registry?.modes || []) {
    const mItems = getModeItems(topic.id, m.id);
    totalCount += mItems.length;
    const check = validateModeFile(mItems, {
      topicId: topic.id,
      prefix: topic.prefix,
      mode: m.id,
      isLegacy: Boolean(topic.legacy),
    });
    modePairs[m.id] = check.completedSentences;
    if (check.fileErrors.length > 0 || check.itemResults.some((r) => r.errors.length > 0)) {
      return {
        ok: false,
        message: `Dạng '${MODE_LABELS[m.id]}' còn lỗi cần sửa — hãy kiểm tra mục Kiểm tra & Thống kê trước khi hiển thị.`,
      };
    }
  }
  const overlap = checkCrossModeOverlaps(modePairs);
  if (overlap.errors.length > 0) {
    return {
      ok: false,
      message:
        'Chủ đề có câu trùng lặp giữa các dạng bài vượt giới hạn — hãy kiểm tra mục Kiểm tra & Thống kê trước khi hiển thị.',
    };
  }
  if (totalCount === 0) {
    return {
      ok: false,
      message:
        'Chủ đề cần có ít nhất 1 câu hỏi ở ít nhất một dạng bài trước khi hiển thị cho học viên.',
    };
  }
  return { ok: true, message: '' };
}

function markPayloadDirty(topicId, modeId, nextItems) {
  const key = `${topicId}:${modeId}`;
  const payload = {
    topic: topicId,
    mode: modeId,
    schemaVersion: 2,
    items: nextItems,
  };
  state.payloads.set(key, payload);
  state.dirtyPayloads.set(key, payload);
  updateSaveButtonState();
}

function updateSaveButtonState() {
  const btn = document.getElementById('save-workspace-btn');
  const label = document.getElementById('save-workspace-label');
  const pill = document.getElementById('ws-status-pill');
  const dirtyCount = (state.registryDirty ? 1 : 0) + state.dirtyPayloads.size;

  if (pill) {
    if (!state.workspace) {
      pill.className = 'ws-pill is-disconnected ws-only';
      pill.textContent = 'Chưa kết nối';
      pill.removeAttribute('title');
    } else if (state.workspace.writable) {
      pill.className = 'ws-pill is-connected ws-only';
      pill.textContent = state.workspace.label;
      pill.title = `Thư mục đang mở: ${state.workspace.label}`;
    } else {
      pill.className = 'ws-pill is-readonly ws-only';
      pill.textContent = `${state.workspace.label} · Tải gói`;
      pill.title = `Thư mục đang mở: ${state.workspace.label}`;
    }
  }

  if (btn && label) {
    if (!state.workspace) {
      btn.disabled = true;
      label.textContent = 'Lưu';
    } else if (state.workspace.writable) {
      btn.disabled = dirtyCount === 0;
      label.textContent = dirtyCount > 0 ? `Lưu (${dirtyCount})` : 'Đã lưu';
    } else {
      btn.disabled = dirtyCount === 0;
      label.textContent = dirtyCount > 0 ? `Tải gói (${dirtyCount})` : 'Đã lưu';
    }
  }
}

async function activateWorkspace(ws) {
  state.workspace = ws;
  state.registry = structuredClone(ws.registry);
  state.registryDirty = false;
  state.payloads.clear();
  state.dirtyPayloads.clear();

  const topics = state.registry.topics || [];
  const draftFirst = topics.find((t) => t.status === 'draft');
  state.selectedTopicId = (draftFirst || topics[0])?.id || null;
  state.activeMode = 'mc';
  state.subview = 'list';
  state.page = 1;

  document.getElementById('studio-shell')?.classList.add('is-workspace-ready');
  document.getElementById('studio-welcome')?.classList.add('hidden');
  document.getElementById('studio-workspace')?.classList.remove('hidden');

  if (state.selectedTopicId) {
    await preloadTopicModes(state.selectedTopicId);
  }
  updateSaveButtonState();
  renderAll();
}

/* ==================== RENDERING ==================== */

function renderAll() {
  renderSidebar();
  renderTopicHeader();
  renderModeTabs();
  renderActiveSubview();
}

function renderSidebar() {
  const container = document.getElementById('sidebar-topic-list');
  if (!container || !state.registry) return;

  const q = state.topicSearch.trim().toLowerCase();
  const statusFilter = state.topicStatusFilter;
  const categories = state.registry.categories || [];
  const topics = state.registry.topics || [];

  const parts = [];
  for (const cat of categories) {
    const matching = topics.filter((t) => {
      if (t.category !== cat.id) return false;
      if (statusFilter !== 'all' && (t.status || 'published') !== statusFilter) return false;
      if (
        q &&
        !t.name.toLowerCase().includes(q) &&
        !t.nameVi.toLowerCase().includes(q) &&
        !t.id.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
    if (matching.length === 0) continue;

    parts.push(`<div class="sb-cat-group">`);
    parts.push(`<div class="sb-cat-title">${escapeHtml(cat.nameVi)}</div>`);
    for (const t of matching) {
      const isActive = t.id === state.selectedTopicId;
      const isDraft = (t.status || 'published') === 'draft';
      const isDirty = Array.from(state.dirtyPayloads.keys()).some((k) =>
        k.startsWith(`${t.id}:`)
      );
      parts.push(`
        <button type="button" class="sb-topic-btn ${isActive ? 'is-active' : ''}" data-action="select-topic" data-topic="${escapeHtml(t.id)}">
          <span class="sb-topic-left">
            ${topicIcon(t.id, { size: 16, iconName: t.icon })}
            <span class="sb-topic-titles">
              <strong>${escapeHtml(t.nameVi)}</strong>
              <small>${escapeHtml(t.name)} · ${escapeHtml(t.level)}</small>
            </span>
          </span>
          <span class="sb-topic-right">
            ${isDirty ? '<span class="dirty-dot" title="Có thay đổi chưa lưu"></span>' : ''}
            <span class="status-tag ${isDraft ? 'is-draft' : 'is-published'}">${isDraft ? 'Nháp' : 'Hiển thị'}</span>
          </span>
        </button>
      `);
    }
    parts.push(`</div>`);
  }

  container.innerHTML =
    parts.join('') || '<p class="q-row-answer">Không tìm thấy chủ đề phù hợp.</p>';
}

function renderTopicHeader() {
  const el = document.getElementById('topic-header-card');
  const t = getTopicById(state.selectedTopicId);
  if (!el) return;
  if (!t) {
    el.innerHTML = '<p>Chọn một chủ đề bên trái để bắt đầu.</p>';
    return;
  }

  const isDraft = (t.status || 'published') === 'draft';
  const totalCount = getTopicTotalCount(t.id);

  el.innerHTML = `
    <div class="th-left">
      <button type="button" class="st-btn st-btn-outline st-btn-sm th-drawer-btn" data-action="open-drawer">
        ${icon('layout-list', { size: 16 })}
        <span>Chủ đề</span>
      </button>
      <div class="th-icon-box">${topicIcon(t.id, { size: 22, iconName: t.icon })}</div>
      <div>
        <h2 class="th-title">${escapeHtml(t.nameVi)} — ${escapeHtml(t.name)}</h2>
        <div class="th-meta">
          <span><strong>${escapeHtml(t.level)}</strong></span>
          <span>·</span>
          <span><strong>${totalCount}</strong> câu</span>
          <span class="status-tag ${isDraft ? 'is-draft' : 'is-published'} has-help-pill" data-help-key="topic_status">${isDraft ? 'Bản nháp' : 'Đang hiển thị'}</span>
        </div>
      </div>
    </div>
    <div class="th-actions">
      <button type="button" class="st-btn st-btn-outline st-btn-sm" data-action="toggle-topic-status" data-help-key="topic_status">
        <span>${isDraft ? 'Bật hiển thị' : 'Ẩn về nháp'}</span>
      </button>
      <button type="button" class="st-btn st-btn-ghost st-btn-sm" data-action="open-topic-modal" data-topic-mode="edit">
        <span>Sửa chủ đề</span>
      </button>
    </div>
  `;
}

function renderModeTabs() {
  const el = document.getElementById('mode-tabs-bar');
  const topic = getTopicById(state.selectedTopicId);
  if (!el || !state.registry || !topic) return;

  const modes = state.registry.modes || [];
  el.innerHTML = modes
    .map((m) => {
      const cnt = getModeItems(topic.id, m.id).length;
      const active = m.id === state.activeMode;
      return `
        <button type="button" role="tab" aria-selected="${active}" class="mode-tab-btn ${active ? 'is-active' : ''}" data-action="select-mode" data-mode="${escapeHtml(m.id)}">
          <span>${modeIcon(m.id, { size: 16 })} ${escapeHtml(MODE_LABELS[m.id] || m.nameVi)}</span>
          <span class="mode-count-pill">${cnt}</span>
        </button>
      `;
    })
    .join('');

  document.querySelectorAll('.subtab-btn').forEach((btn) => {
    const isAct = btn.dataset.subview === state.subview;
    btn.classList.toggle('is-active', isAct);
    btn.setAttribute('aria-selected', String(isAct));
  });

  // Update error badge in Kiểm tra & Thống kê tab
  const badge = document.getElementById('qa-error-badge');
  if (badge) {
    const items = getModeItems(topic.id, state.activeMode);
    const res = validateModeFile(items, {
      topicId: topic.id,
      prefix: topic.prefix,
      mode: state.activeMode,
      isLegacy: Boolean(topic.legacy),
    });
    const errCount =
      res.fileErrors.length +
      res.itemResults.filter((r) => r.errors.length > 0).length;
    badge.textContent = String(errCount);
    badge.classList.toggle('hidden', errCount === 0);
  }
}

function renderActiveSubview() {
  const listEl = document.getElementById('subview-list');
  const bulkEl = document.getElementById('subview-bulk');
  const qaEl = document.getElementById('subview-qa');
  listEl?.classList.toggle('hidden', state.subview !== 'list');
  bulkEl?.classList.toggle('hidden', state.subview !== 'bulk');
  qaEl?.classList.toggle('hidden', state.subview !== 'qa');

  if (state.subview === 'list') renderListSubview(listEl);
  else if (state.subview === 'bulk') renderBulkSubview(bulkEl);
  else renderQaSubview(qaEl);
}

function getPromptSummary(item, mode) {
  if (mode === 'order') return item.a || '';
  return item.q || '';
}

function getAnswerSummary(item, mode) {
  if (mode === 'mc') {
    const idx = ANSWER_LETTERS.indexOf(item.a);
    return `Đáp án ${item.a}: ${item.opts?.[idx] || ''}`;
  }
  if (mode === 'order') return `Thẻ từ (${item.tokens?.length || 0}): ${(item.tokens || []).join(' · ')}`;
  if (mode === 'fill') return `Gợi ý: ${item.hint || ''} → Đáp án: ${item.a || ''}`;
  return `Lỗi [${item.a}]: "${item.opts?.[ANSWER_LETTERS.indexOf(item.a)] || ''}" → Sửa: "${item.correction || ''}"`;
}

function getItemOrderKey(item, origIndex) {
  const m = /_(\d+)$/.exec(String(item?.id || ''));
  return m ? Number(m[1]) : origIndex;
}

function renderListSubview(container) {
  const topic = getTopicById(state.selectedTopicId);
  if (!container || !topic) return;

  const items = getModeItems(topic.id, state.activeMode);
  const validation = validateModeFile(items, {
    topicId: topic.id,
    prefix: topic.prefix,
    mode: state.activeMode,
    isLegacy: Boolean(topic.legacy),
  });
  const resByIdx = new Map(validation.itemResults.map((r) => [r.index, r]));

  const q = state.itemSearch.trim().toLowerCase();
  const filtered = [];
  items.forEach((it, idx) => {
    if (state.itemDiffFilter !== 'all' && it.difficulty !== state.itemDiffFilter) return;
    if (state.itemSourceFilter !== 'all' && it.source !== state.itemSourceFilter) return;
    if (q) {
      const hay = `${it.id} ${it.subskill} ${it.q || ''} ${it.a || ''} ${it.exp || ''}`.toLowerCase();
      if (!hay.includes(q)) return;
    }
    filtered.push({ item: it, origIndex: idx });
  });

  if (state.itemSort === 'oldest') {
    filtered.sort(
      (a, b) =>
        getItemOrderKey(a.item, a.origIndex) - getItemOrderKey(b.item, b.origIndex) ||
        a.origIndex - b.origIndex
    );
  } else if (state.itemSort === 'errors_first') {
    filtered.sort((a, b) => {
      const aErr = (resByIdx.get(a.origIndex)?.errors.length || 0) > 0 ? 1 : 0;
      const bErr = (resByIdx.get(b.origIndex)?.errors.length || 0) > 0 ? 1 : 0;
      if (aErr !== bErr) return bErr - aErr;
      return (
        getItemOrderKey(b.item, b.origIndex) - getItemOrderKey(a.item, a.origIndex) ||
        b.origIndex - a.origIndex
      );
    });
  } else {
    filtered.sort(
      (a, b) =>
        getItemOrderKey(b.item, b.origIndex) - getItemOrderKey(a.item, a.origIndex) ||
        b.origIndex - a.origIndex
    );
  }

  const pageSize = state.pageSize;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  if (state.page > totalPages) state.page = totalPages;
  const start = (state.page - 1) * pageSize;
  const pageSlice = filtered.slice(start, start + pageSize);
  const pagerSummary =
    filtered.length === 0
      ? '0 câu'
      : `Câu ${start + 1}–${start + pageSlice.length} / ${filtered.length} · Trang ${state.page}/${totalPages}`;
  const pageAllChecked =
    pageSlice.length > 0 && pageSlice.every(({ item }) => state.selectedIds.has(item.id));
  const selectedCount = state.selectedIds.size;

  const bulkBarHtml = state.selectMode
    ? `
      <div class="bulk-select-bar">
        <div class="bulk-select-left">
          <button type="button" class="st-btn st-btn-outline st-btn-sm" data-action="toggle-select-page">
            <span>${pageAllChecked ? 'Bỏ chọn trang' : 'Chọn trang này'}</span>
          </button>
          <span class="bulk-select-count">Đã chọn <strong>${selectedCount}</strong></span>
        </div>
        <div class="inline-tool-row">
          <button type="button" class="st-btn st-btn-danger st-btn-sm" data-action="delete-selected" ${selectedCount === 0 ? 'disabled' : ''}>
            ${icon('trash-2', { size: 15 })}
            <span>Xóa (${selectedCount})</span>
          </button>
          <button type="button" class="st-btn st-btn-ghost st-btn-sm" data-action="clear-selection">Hủy</button>
        </div>
      </div>
    `
    : '';

  const rowsHtml = pageSlice
    .map(({ item, origIndex }) => {
      const check = resByIdx.get(origIndex) || { errors: [], warnings: [] };
      const isChecked = state.selectMode && state.selectedIds.has(item.id);
      return `
        <div class="q-row-card ${check.errors.length ? 'has-error' : ''} ${isChecked ? 'is-checked' : ''}">
          ${
            state.selectMode
              ? `<label class="q-select-wrap" aria-label="Chọn câu hỏi"><input type="checkbox" class="q-select-cb" data-action="toggle-select-item" data-id="${escapeHtml(item.id)}" ${isChecked ? 'checked' : ''}></label>`
              : ''
          }
          <div class="q-row-main">
            <div class="q-row-badges">
              <span class="q-badge">${escapeHtml(DIFF_LABELS[item.difficulty] || item.difficulty)}</span>
              ${renderSourceBadge(item.source)}
              <span class="q-badge">${escapeHtml(item.subskill)}</span>
              ${check.errors.length ? `<span class="q-badge is-err">${check.errors.length} lỗi</span>` : ''}
            </div>
            <p class="q-row-prompt">${escapeHtml(getPromptSummary(item, state.activeMode))}</p>
            <div class="q-row-answer">${escapeHtml(getAnswerSummary(item, state.activeMode))}</div>
          </div>
          <div class="q-row-actions">
            <button type="button" class="st-btn st-btn-outline st-btn-sm" data-action="edit-question" data-index="${origIndex}">Sửa</button>
            <button type="button" class="st-btn st-btn-danger st-btn-sm" data-action="delete-question" data-index="${origIndex}">Xóa</button>
          </div>
        </div>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="list-toolbar">
      <div class="list-filters">
        <label for="item-search-input" class="sr-only">Tìm câu hỏi</label>
        <input type="search" id="item-search-input" name="item-search-input" class="st-input" placeholder="Tìm câu hỏi, giải thích..." value="${escapeHtml(state.itemSearch)}">
        <label for="item-diff-filter" class="sr-only">Lọc độ khó</label>
        <select id="item-diff-filter" name="item-diff-filter" class="st-select">
          <option value="all" ${state.itemDiffFilter === 'all' ? 'selected' : ''}>Mọi độ khó</option>
          <option value="easy" ${state.itemDiffFilter === 'easy' ? 'selected' : ''}>Dễ (A1)</option>
          <option value="medium" ${state.itemDiffFilter === 'medium' ? 'selected' : ''}>Vừa (A2)</option>
          <option value="hard" ${state.itemDiffFilter === 'hard' ? 'selected' : ''}>Khó (B1)</option>
        </select>
        <label for="item-source-filter" class="sr-only">Lọc theo nguồn</label>
        <select id="item-source-filter" name="item-source-filter" class="st-select" data-help-key="source_badge">
          <option value="all" ${state.itemSourceFilter === 'all' ? 'selected' : ''}>Mọi nguồn</option>
          <option value="manual" ${state.itemSourceFilter === 'manual' ? 'selected' : ''}>Giáo viên soạn</option>
          <option value="curated" ${state.itemSourceFilter === 'curated' ? 'selected' : ''}>Giáo viên (bản cũ)</option>
          <option value="authored" ${state.itemSourceFilter === 'authored' ? 'selected' : ''}>Chuẩn hóa Anh–Mỹ</option>
        </select>
        <label for="item-sort-filter" class="sr-only">Sắp xếp</label>
        <select id="item-sort-filter" name="item-sort-filter" class="st-select">
          <option value="newest" ${state.itemSort === 'newest' ? 'selected' : ''}>Mới nhất</option>
          <option value="oldest" ${state.itemSort === 'oldest' ? 'selected' : ''}>Cũ nhất</option>
          <option value="errors_first" ${state.itemSort === 'errors_first' ? 'selected' : ''}>Câu lỗi trước</option>
        </select>
      </div>
      <button type="button" class="st-btn ${state.selectMode ? 'st-btn-primary' : 'st-btn-outline'} st-btn-sm" data-action="toggle-select-mode" ${items.length === 0 ? 'disabled' : ''}>
        ${icon('check-circle-2', { size: 16 })}
        <span>${state.selectMode ? 'Xong' : 'Chọn nhiều'}</span>
      </button>
    </div>

    ${bulkBarHtml}

    <div class="question-list">
      ${
        rowsHtml ||
        `<p class="q-row-answer">${
          items.length === 0
            ? 'Dạng bài này chưa có câu hỏi nào. Bạn có thể bấm "Thêm câu", nhập từ Excel/Sheets, hoặc để trống để bổ sung sau.'
            : 'Chưa có câu hỏi nào khớp bộ lọc.'
        }</p>`
      }
    </div>

    <div class="pager-bar">
      <span class="q-row-answer">${pagerSummary}</span>
      <div class="pager-controls">
        <div class="pager-size-wrap">
          <label for="page-size-select" class="pager-size-label">Mỗi trang</label>
          <select id="page-size-select" name="page-size-select" class="st-select pager-size-select">
            ${PAGE_SIZE_OPTIONS.map((sz) => `<option value="${sz}" ${pageSize === sz ? 'selected' : ''}>${sz}</option>`).join('')}
          </select>
        </div>
        <div class="inline-tool-row">
          <button type="button" class="st-btn st-btn-ghost st-btn-sm" data-action="page-prev" ${state.page <= 1 ? 'disabled' : ''}>Trước</button>
          <button type="button" class="st-btn st-btn-ghost st-btn-sm" data-action="page-next" ${state.page >= totalPages ? 'disabled' : ''}>Sau</button>
        </div>
      </div>
    </div>
  `;
}

function renderBulkSubview(container) {
  const topic = getTopicById(state.selectedTopicId);
  if (!container || !topic) return;
  const cols = getBulkColumns(state.activeMode);
  const parsed = state.bulkParsed || [];
  const validRows = parsed.filter((r) => r.errors.length === 0);

  const previewTable = parsed.length
    ? `
      <div class="table-scroll">
        <table class="bulk-table">
          <thead>
            <tr><th>Dòng</th><th>Nội dung</th><th>Kết quả kiểm tra</th></tr>
          </thead>
          <tbody>
            ${parsed
              .map(
                (r) => `
              <tr class="${r.errors.length ? 'row-err' : 'row-ok'}">
                <td>#${r.rowNum}</td>
                <td>${escapeHtml(getPromptSummary(r.item, state.activeMode))}</td>
                <td>${r.errors.length ? escapeHtml(r.errors.join(' | ')) : 'Hợp lệ'}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `
    : '';

  container.innerHTML = `
    <div class="bulk-box">
      <div class="bulk-head-actions">
        <button type="button" class="st-btn st-btn-gold st-btn-sm" data-action="pick-bulk-xlsx">Nhập file Excel</button>
        <button type="button" class="st-btn st-btn-outline st-btn-sm" data-action="copy-bulk-template">Chép mẫu</button>
        <button type="button" class="st-btn st-btn-ghost st-btn-sm" data-action="download-bulk-template">Tải mẫu Excel</button>
        <button type="button" class="st-btn st-btn-ghost st-btn-sm" data-action="export-mode-tsv">Xuất Excel</button>
      </div>
      <div class="bulk-cols-hint">
        <strong>Thứ tự cột khi dán (${escapeHtml(MODE_LABELS[state.activeMode])}):</strong><br>
        ${cols.map((c, i) => `${i + 1}. ${escapeHtml(c)}`).join(' · ')}
      </div>
      <div class="field-group">
        <div class="field-label-row">
          <label for="bulk-paste-area" class="has-help" data-help-key="bulk_import">Dán từ Excel / Google Sheets (Ctrl+V)</label>
        </div>
        <textarea id="bulk-paste-area" name="bulk-paste-area" class="st-textarea" rows="7" placeholder="Bôi đen các dòng trên Google Sheets hoặc Excel → Ctrl+C → bấm vào đây và Ctrl+V...">${escapeHtml(state.bulkRaw)}</textarea>
      </div>
      <div class="inline-tool-row">
        <button type="button" class="st-btn st-btn-outline" data-action="parse-bulk">Kiểm tra dữ liệu</button>
        <button type="button" class="st-btn st-btn-gold" data-action="commit-bulk" ${validRows.length === 0 ? 'disabled' : ''}>Thêm ${validRows.length} câu hợp lệ</button>
      </div>
      ${previewTable}
    </div>
  `;
}

function renderQaSubview(container) {
  const topic = getTopicById(state.selectedTopicId);
  if (!container || !topic) return;

  const items = getModeItems(topic.id, state.activeMode);
  const res = validateModeFile(items, {
    topicId: topic.id,
    prefix: topic.prefix,
    mode: state.activeMode,
    isLegacy: Boolean(topic.legacy),
  });
  const s = res.stats;
  const modePairs = {};
  for (const m of state.registry?.modes || []) {
    const mItems = getModeItems(topic.id, m.id);
    const mRes = validateModeFile(mItems, {
      topicId: topic.id,
      prefix: topic.prefix,
      mode: m.id,
      isLegacy: Boolean(topic.legacy),
    });
    modePairs[m.id] = mRes.completedSentences;
  }
  const overlap = checkCrossModeOverlaps(modePairs);
  const itemIssues = res.itemResults.filter((r) => r.errors.length > 0);
  const allIssuesCount = itemIssues.length + res.fileErrors.length + overlap.errors.length;

  container.innerHTML = `
    <div class="qa-grid">
      <div class="qa-stat-card">
        <h4>Số lượng &amp; Độ khó</h4>
        <div>Tổng số câu: <strong>${s.count}</strong></div>
        <div>Dễ: ${s.difficulties.easy} · Vừa: ${s.difficulties.medium} · Khó: ${s.difficulties.hard}</div>
      </div>
      <div class="qa-stat-card">
        <h4>Độ phủ kiến thức &amp; Mẹo</h4>
        <div>Ngữ cảnh đã dùng: <strong>${Object.keys(s.contexts).length}/10</strong></div>
        <div>Nhóm kiến thức nhỏ: <strong>${Object.keys(s.subskills).length}</strong> · Mẹo: <strong>${s.tips}</strong></div>
      </div>
      <div class="qa-stat-card">
        <h4>Phân bổ đáp án / Hội thoại</h4>
        ${
          state.activeMode === 'mc' || state.activeMode === 'error'
            ? `<div>A:${s.answers.A} · B:${s.answers.B} · C:${s.answers.C} · D:${s.answers.D}</div>`
            : `<div>Hội thoại A–B: <strong>${s.miniDialogues}</strong></div>`
        }
        <div>Câu trùng giữa 4 dạng bài: <strong>${overlap.overlapCount}/3</strong></div>
      </div>
    </div>

    <h4>Kết quả kiểm tra (${allIssuesCount} vấn đề cần sửa)</h4>
    ${
      allIssuesCount === 0
        ? s.count === 0
          ? '<p class="lint-ok">Dạng bài này hiện chưa có câu hỏi (0 câu) — bạn có thể để trống và bổ sung sau. Học viên sẽ chỉ làm các dạng bài đã có câu hỏi.</p>'
          : '<p class="lint-ok">Tất cả câu hỏi trong dạng bài này đều hợp lệ và sẵn sàng xuất bản!</p>'
        : `<ul class="qa-issue-list">
            ${res.fileErrors.map((msg) => `<li>${escapeHtml(msg)}</li>`).join('')}
            ${overlap.errors.map((msg) => `<li>${escapeHtml(msg)}</li>`).join('')}
            ${itemIssues
              .map(
                (r) =>
                  `<li><button type="button" class="st-btn st-btn-outline st-btn-sm" data-action="edit-question" data-index="${r.index}">Sửa câu #${r.index + 1}</button> ${escapeHtml(r.errors.join(' | '))}</li>`
              )
              .join('')}
          </ul>`
    }
  `;
}

/* ==================== QUESTION MODAL & LIVE PREVIEW ==================== */

function openQuestionModal(index = null) {
  const topic = getTopicById(state.selectedTopicId);
  if (!topic) return;
  const items = getModeItems(topic.id, state.activeMode);
  const isNew = index === null;
  const item = isNew
    ? createStarterItem(topic, state.activeMode, items)
    : structuredClone(items[index]);
  if (isNew) {
    item.id = nextItemId(topic.prefix, state.activeMode, items);
  }

  state.editor = {
    isNew,
    origIndex: index,
    mode: state.activeMode,
    draft: item,
    previewAnswer: null,
    previewGrade: null,
  };

  setEditorMobilePane('form');
  renderQuestionModal();
  const backdrop = document.getElementById('question-modal');
  backdrop?.classList.add('is-open');
  backdrop?.removeAttribute('inert');
  syncBodyScrollLock();
}

function closeQuestionModal() {
  const backdrop = document.getElementById('question-modal');
  backdrop?.classList.remove('is-open');
  backdrop?.setAttribute('inert', '');
  state.editor = null;
  syncBodyScrollLock();
}

function setEditorMobilePane(pane) {
  const split = document.getElementById('q-editor-split');
  if (split) split.setAttribute('data-mobile-pane', pane);
  document.querySelectorAll('[data-action="switch-editor-pane"]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.pane === pane);
  });
}

function splitDialogueTurns(q) {
  const lines = String(q ?? '').split('\n');
  const aLine = lines.find((l) => /^\s*A:/.test(l)) || '';
  const bLine = lines.find((l) => /^\s*B:/.test(l)) || '';
  return {
    isDlg: /^\s*A:\s*\S/m.test(String(q ?? '')) && /^\s*B:\s*\S/m.test(String(q ?? '')),
    aText: aLine.replace(/^\s*A:\s*/, ''),
    bText: bLine.replace(/^\s*B:\s*/, ''),
  };
}

function collectTopicSubskills(topicId) {
  const set = new Set();
  for (const m of state.registry?.modes || []) {
    for (const it of getModeItems(topicId, m.id)) {
      if (it?.subskill) set.add(it.subskill);
    }
  }
  return Array.from(set).sort();
}

function syncErrorSelectOptions() {
  const ed = state.editor;
  const sel = document.getElementById('qf-a');
  if (!ed || !sel || ed.mode !== 'error') return;
  const d = ed.draft;
  sel.innerHTML = ANSWER_LETTERS.map(
    (L, i) =>
      `<option value="${L}" ${d.a === L ? 'selected' : ''}>[${L}] ${escapeHtml(d.opts?.[i] || '')}</option>`
  ).join('');
}

function renderQuestionModal() {
  const ed = state.editor;
  const topic = getTopicById(state.selectedTopicId);
  if (!ed || !topic) return;

  const d = ed.draft;
  const mode = ed.mode;
  const contexts = state.registry?.contexts || [];
  const subskills = collectTopicSubskills(topic.id);

  document.getElementById('q-modal-title').textContent = ed.isNew
    ? `Thêm câu (${MODE_LABELS[mode]})`
    : `Sửa câu (${MODE_LABELS[mode]})`;
  document.getElementById('q-modal-subtitle').textContent =
    `${topic.nameVi} — ${topic.name}`;

  const commonMetaHtml = `
    <div class="form-row-3">
      <div class="field-group">
        <div class="field-label-row">
          <label for="qf-diff" class="has-help" data-help-key="difficulty">Độ khó</label>
        </div>
        <select id="qf-diff" name="difficulty" class="st-select">
          <option value="easy" ${d.difficulty === 'easy' ? 'selected' : ''}>Dễ (A1)</option>
          <option value="medium" ${d.difficulty === 'medium' ? 'selected' : ''}>Vừa (A2)</option>
          <option value="hard" ${d.difficulty === 'hard' ? 'selected' : ''}>Khó (B1)</option>
        </select>
      </div>
      <div class="field-group">
        <div class="field-label-row">
          <label for="qf-ctx" class="has-help" data-help-key="context">Ngữ cảnh</label>
        </div>
        <select id="qf-ctx" name="context" class="st-select">
          ${contexts
            .map(
              (c) =>
                `<option value="${escapeHtml(c.id)}" ${d.context === c.id ? 'selected' : ''}>${escapeHtml(c.nameVi)}</option>`
            )
            .join('')}
        </select>
      </div>
      <div class="field-group">
        <div class="field-label-row">
          <label for="qf-subskill" class="has-help" data-help-key="subskill">Nhóm kiến thức</label>
        </div>
        <input id="qf-subskill" name="subskill" list="qf-subskill-list" class="st-input" value="${escapeHtml(d.subskill || '')}" placeholder="Tùy chọn (VD: dieu_kien_co_ban)">
        <datalist id="qf-subskill-list">
          ${subskills.map((s) => `<option value="${escapeHtml(s)}"></option>`).join('')}
        </datalist>
      </div>
    </div>
  `;

  let modeFieldsHtml = '';
  if (mode === 'mc') {
    const dlg = splitDialogueTurns(d.q);
    modeFieldsHtml = `
      <div class="field-group">
        <div class="field-label-row">
          <label for="qf-q" class="has-help" data-help-key="mc_q">Câu hỏi</label>
          <div class="inline-tool-row">
            <button type="button" class="st-btn st-btn-ghost st-btn-sm" data-action="insert-blank">Chèn ____</button>
            <button type="button" class="st-btn st-btn-ghost st-btn-sm" data-action="toggle-dialogue">${dlg.isDlg ? 'Câu đơn' : 'Hội thoại A–B'}</button>
          </div>
        </div>
        <textarea id="qf-q" name="q" class="st-textarea" rows="${dlg.isDlg ? 3 : 2}">${escapeHtml(d.q || '')}</textarea>
      </div>
      <div class="form-row-2">
        ${ANSWER_LETTERS.map(
          (L, i) => `
          <div class="field-group">
            <label for="qf-opt-${i}">Phương án ${L}</label>
            <input id="qf-opt-${i}" name="opt_${i}" class="st-input" value="${escapeHtml(d.opts?.[i] || '')}">
          </div>
        `
        ).join('')}
      </div>
      <div class="field-group">
        <label for="qf-a">Đáp án đúng</label>
        <select id="qf-a" name="a" class="st-select">
          ${ANSWER_LETTERS.map((L) => `<option value="${L}" ${d.a === L ? 'selected' : ''}>Đáp án ${L}</option>`).join('')}
        </select>
      </div>
      ${
        topic.id === 'word_type'
          ? `
        <div class="form-row-2">
          ${ANSWER_LETTERS.map(
            (L, i) => `
            <div class="field-group">
              <label for="qf-oh-${i}">Gợi ý từ loại ${L}</label>
              <input id="qf-oh-${i}" name="optHint_${i}" class="st-input" value="${escapeHtml(d.optHints?.[i] || '')}">
            </div>
          `
          ).join('')}
        </div>
      `
          : ''
      }
    `;
  } else if (mode === 'order') {
    modeFieldsHtml = `
      <div class="field-group">
        <div class="field-label-row">
          <label for="qf-order-a" class="has-help" data-help-key="order_a">Câu hoàn chỉnh</label>
        </div>
        <input id="qf-order-a" name="a" class="st-input" value="${escapeHtml(d.a || '')}">
      </div>
      <div class="field-group">
        <div class="field-label-row">
          <span>Thẻ từ (${(d.tokens || []).length} thẻ)</span>
          <button type="button" class="st-btn st-btn-ghost st-btn-sm" data-action="reshuffle-tokens">Xáo lại</button>
        </div>
        <div class="token-chip-preview" id="qf-token-chips">
          ${(d.tokens || []).map((tk) => `<span class="token-chip">${escapeHtml(tk)}</span>`).join('')}
        </div>
      </div>
      <div class="field-group">
        <div class="field-label-row">
          <label for="qf-alts" class="has-help" data-help-key="alt_answers">Đáp án thay thế (tùy chọn)</label>
        </div>
        <textarea id="qf-alts" name="altAnswers" class="st-textarea" rows="2">${escapeHtml((d.altAnswers || []).join('\n'))}</textarea>
      </div>
    `;
  } else if (mode === 'fill') {
    const dlg = splitDialogueTurns(d.q);
    modeFieldsHtml = `
      <div class="field-group">
        <div class="field-label-row">
          <label for="qf-q" class="has-help" data-help-key="fill_q">Câu hỏi</label>
          <div class="inline-tool-row">
            <button type="button" class="st-btn st-btn-ghost st-btn-sm" data-action="insert-blank">Chèn ____</button>
            <button type="button" class="st-btn st-btn-ghost st-btn-sm" data-action="toggle-dialogue">${dlg.isDlg ? 'Câu đơn' : 'Hội thoại A–B'}</button>
          </div>
        </div>
        <textarea id="qf-q" name="q" class="st-textarea" rows="${dlg.isDlg ? 3 : 2}">${escapeHtml(d.q || '')}</textarea>
      </div>
      <div class="form-row-2">
        <div class="field-group">
          <div class="field-label-row">
            <label for="qf-hint" class="has-help" data-help-key="fill_hint">Từ gợi ý</label>
          </div>
          <input id="qf-hint" name="hint" class="st-input" value="${escapeHtml(d.hint || '')}">
        </div>
        <div class="field-group">
          <label for="qf-fill-a">Đáp án đúng</label>
          <input id="qf-fill-a" name="a" class="st-input" value="${escapeHtml(d.a || '')}">
        </div>
      </div>
      <div class="field-group">
        <div class="field-label-row">
          <label for="qf-alts" class="has-help" data-help-key="alt_answers">Đáp án thay thế (tùy chọn)</label>
        </div>
        <textarea id="qf-alts" name="altAnswers" class="st-textarea" rows="2">${escapeHtml((d.altAnswers || []).join('\n'))}</textarea>
      </div>
    `;
  } else if (mode === 'error') {
    modeFieldsHtml = `
      <div class="field-group">
        <div class="field-label-row">
          <label for="qf-q" class="has-help" data-help-key="error_q">Câu tìm lỗi sai</label>
          <div class="inline-tool-row">
            ${ANSWER_LETTERS.map((L) => `<button type="button" class="st-btn st-btn-outline st-btn-sm" data-action="wrap-error-slot" data-letter="${L}">Gắn [${L}]</button>`).join('')}
          </div>
        </div>
        <textarea id="qf-q" name="q" class="st-textarea" rows="3">${escapeHtml(d.q || '')}</textarea>
      </div>
      <div class="form-row-2">
        <div class="field-group">
          <label for="qf-a">Vị trí sai</label>
          <select id="qf-a" name="a" class="st-select">
            ${ANSWER_LETTERS.map((L, i) => `<option value="${L}" ${d.a === L ? 'selected' : ''}>[${L}] ${escapeHtml(d.opts?.[i] || '')}</option>`).join('')}
          </select>
        </div>
        <div class="field-group">
          <label for="qf-correction">Từ sửa đúng</label>
          <input id="qf-correction" name="correction" class="st-input" value="${escapeHtml(d.correction || '')}">
        </div>
      </div>
      <div class="field-group">
        <label for="qf-corr-sent">Câu sau khi sửa</label>
        <input id="qf-corr-sent" name="correctedSentence" class="st-input" value="${escapeHtml(d.correctedSentence || '')}" readonly>
      </div>
    `;
  }

  const formEl = document.getElementById('q-editor-form');
  formEl.innerHTML = `
    <div class="q-row-badges">${renderSourceBadge(d.source)}</div>
    ${commonMetaHtml}
    ${modeFieldsHtml}
    <div class="field-group">
      <label for="qf-exp">Giải thích (tiếng Việt)</label>
      <textarea id="qf-exp" name="exp" class="st-textarea" rows="3">${escapeHtml(d.exp || '')}</textarea>
    </div>
    <div class="field-group">
      <label for="qf-trans">Dịch nghĩa</label>
      <input id="qf-trans" name="trans" class="st-input" value="${escapeHtml(d.trans || '')}">
    </div>
    <div class="field-group">
      <div class="field-label-row">
        <label for="qf-tip" class="has-help" data-help-key="tip">Mẹo phát âm &amp; sử dụng</label>
      </div>
      <textarea id="qf-tip" name="tip" class="st-textarea" rows="2">${escapeHtml(d.tip || '')}</textarea>
    </div>
  `;

  updateLivePreviewAndLint();
}

function updateLivePreviewAndLint() {
  const ed = state.editor;
  const topic = getTopicById(state.selectedTopicId);
  if (!ed || !topic) return;

  const d = ed.draft;
  const mode = ed.mode;
  const pv = document.getElementById('q-live-preview');
  const lintEl = document.getElementById('q-live-lint');

  if (pv) {
    let bodyHtml = '';
    if (mode === 'mc') {
      bodyHtml = `
        <p class="pv-q">${escapeHtml(d.q || '')}</p>
        <div class="pv-opts">
          ${(d.opts || [])
            .map(
              (o, i) => `
            <button type="button" class="pv-opt ${ANSWER_LETTERS[i] === d.a ? 'is-correct' : ''}" data-action="preview-grade" data-ans="${i}">
              <strong>${ANSWER_LETTERS[i]}.</strong> ${escapeHtml(o)}
            </button>
          `
            )
            .join('')}
        </div>
      `;
    } else if (mode === 'order') {
      bodyHtml = `
        <p class="pv-q">Sắp xếp các thẻ sau thành câu đúng:</p>
        <div class="token-chip-preview">${(d.tokens || []).map((tk) => `<span class="token-chip">${escapeHtml(tk)}</span>`).join('')}</div>
        <div class="pv-exp"><strong>Đáp án chuẩn:</strong> ${escapeHtml(d.a || '')}</div>
      `;
    } else if (mode === 'fill') {
      bodyHtml = `
        <p class="pv-q">${escapeHtml(d.q || '')} <span class="q-badge">(${escapeHtml(d.hint || '')})</span></p>
        <div class="inline-tool-row">
          <input type="text" id="pv-fill-test" name="pv-fill-test" class="st-input" placeholder="Gõ thử đáp án để chấm thử..." value="${escapeHtml(ed.previewAnswer || '')}">
          <button type="button" class="st-btn st-btn-outline st-btn-sm" data-action="preview-grade-fill">Chấm thử</button>
        </div>
      `;
    } else if (mode === 'error') {
      const formatted = escapeHtml(d.q || '').replace(
        /\[([A-D]):([^\]]*)\]/g,
        (_, l, t) => `<span class="pv-err-slot">[${l}] ${t}</span>`
      );
      bodyHtml = `
        <p class="pv-q">${formatted}</p>
        <div class="pv-exp"><strong>Sửa [${escapeHtml(d.a)}]:</strong> ${escapeHtml(d.correction || '')}<br><strong>Câu đúng:</strong> ${escapeHtml(d.correctedSentence || '')}</div>
      `;
    }

    const gradeNote = ed.previewGrade
      ? `<div class="pv-exp"><strong>Kết quả chấm thử:</strong> ${ed.previewGrade.correct ? 'ĐÚNG' : 'CHƯA ĐÚNG'}</div>`
      : '';

    pv.innerHTML = `
      ${bodyHtml}
      ${gradeNote}
      <div class="pv-exp"><strong>Giải thích:</strong> ${escapeHtml(d.exp || '')}<br><strong>Dịch:</strong> ${escapeHtml(d.trans || '')}</div>
      ${d.tip ? `<div class="pv-tip"><strong>Mẹo phát âm &amp; sử dụng:</strong> ${escapeHtml(d.tip)}</div>` : ''}
    `;
  }

  if (lintEl) {
    const check = validateItem(d, {
      topicId: topic.id,
      prefix: topic.prefix,
      mode,
    });
    if (check.errors.length === 0 && check.warnings.length === 0) {
      lintEl.innerHTML = '<div class="lint-ok">Câu hỏi hợp lệ, sẵn sàng lưu!</div>';
    } else {
      lintEl.innerHTML = `<ul class="lint-list">
        ${check.errors.map((e) => `<li class="is-err">${escapeHtml(e)}</li>`).join('')}
        ${check.warnings.map((w) => `<li class="is-warn">${escapeHtml(w)}</li>`).join('')}
      </ul>`;
    }
  }
}

function handleEditorInput(target) {
  const ed = state.editor;
  if (!ed) return;
  const d = ed.draft;
  const name = target.name;
  const val = target.value;

  if (name === 'difficulty' || name === 'context' || name === 'exp' || name === 'trans') {
    d[name] = val;
  } else if (name === 'subskill') {
    d.subskill = normalizeSubskill(val);
  } else if (name === 'tip') {
    if (val.trim()) d.tip = val;
    else delete d.tip;
  } else if (name === 'q') {
    d.q = ed.mode === 'mc' || ed.mode === 'fill' ? normalizeBlankMarkers(val) : val;
    if (ed.mode === 'error') {
      const ex = extractErrorMarkers(val);
      d.opts = ex.opts;
      d.correctedSentence = buildErrorCorrectedSentence(val, d.a, d.correction || '');
      syncErrorSelectOptions();
      const corrEl = document.getElementById('qf-corr-sent');
      if (corrEl) corrEl.value = d.correctedSentence;
    }
  } else if (name.startsWith('opt_')) {
    const idx = Number(name.split('_')[1]);
    if (!Array.isArray(d.opts)) d.opts = ['', '', '', ''];
    d.opts[idx] = val;
  } else if (name.startsWith('optHint_')) {
    const idx = Number(name.split('_')[1]);
    if (!Array.isArray(d.optHints)) d.optHints = ['', '', '', ''];
    d.optHints[idx] = val;
  } else if (name === 'a') {
    d.a = val;
    if (ed.mode === 'order') {
      d.tokens = tokenizeOrderSentence(val, { shuffle: true });
      const chipWrap = document.getElementById('qf-token-chips');
      if (chipWrap) {
        chipWrap.innerHTML = d.tokens.map((tk) => `<span class="token-chip">${escapeHtml(tk)}</span>`).join('');
      }
    } else if (ed.mode === 'error') {
      d.correctedSentence = buildErrorCorrectedSentence(d.q || '', val, d.correction || '');
      const corrEl = document.getElementById('qf-corr-sent');
      if (corrEl) corrEl.value = d.correctedSentence;
    }
  } else if (name === 'hint') {
    d.hint = val;
  } else if (name === 'correction') {
    d.correction = val;
    d.correctedSentence = buildErrorCorrectedSentence(d.q || '', d.a, val);
    const corrEl = document.getElementById('qf-corr-sent');
    if (corrEl) corrEl.value = d.correctedSentence;
  } else if (name === 'altAnswers') {
    const lines = val
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length > 0) d.altAnswers = lines;
    else delete d.altAnswers;
  }

  ed.previewGrade = null;
  updateLivePreviewAndLint();
}

function saveEditorQuestion() {
  const ed = state.editor;
  const topic = getTopicById(state.selectedTopicId);
  if (!ed || !topic) return;

  const cleanItem = structuredClone(ed.draft);
  cleanItem.subskill = normalizeSubskill(cleanItem.subskill);
  if (typeof cleanItem.q === 'string') {
    cleanItem.q =
      ed.mode === 'mc' || ed.mode === 'fill'
        ? normalizeBlankMarkers(cleanItem.q.trim())
        : cleanItem.q.trim();
  }
  if (typeof cleanItem.a === 'string') cleanItem.a = cleanItem.a.trim();
  if (typeof cleanItem.exp === 'string') cleanItem.exp = cleanItem.exp.trim();
  if (typeof cleanItem.trans === 'string') cleanItem.trans = cleanItem.trans.trim();
  if (typeof cleanItem.tip === 'string') {
    if (cleanItem.tip.trim()) cleanItem.tip = cleanItem.tip.trim();
    else delete cleanItem.tip;
  }
  if (Array.isArray(cleanItem.opts)) {
    cleanItem.opts = cleanItem.opts.map((o) => String(o).trim());
  }
  if (typeof cleanItem.correction === 'string') cleanItem.correction = cleanItem.correction.trim();
  if (typeof cleanItem.correctedSentence === 'string') {
    cleanItem.correctedSentence = cleanItem.correctedSentence.trim();
  }

  const check = validateItem(cleanItem, {
    topicId: topic.id,
    prefix: topic.prefix,
    mode: ed.mode,
  });
  if (check.errors.length > 0) {
    showToast(`Chưa thể lưu: ${check.errors[0]}`, 'err');
    return;
  }

  const items = [...getModeItems(topic.id, ed.mode)];
  if (ed.isNew) {
    items.push(cleanItem);
    if (state.itemSort !== 'oldest') state.page = 1;
  } else {
    items[ed.origIndex] = cleanItem;
  }

  markPayloadDirty(topic.id, ed.mode, items);
  closeQuestionModal();
  renderAll();
  showToast('Đã lưu câu hỏi.', 'ok');
}

/* ==================== TOPIC MODAL ==================== */

function openTopicModal(mode) {
  const existing = mode === 'edit' ? getTopicById(state.selectedTopicId) : null;
  const draft = existing
    ? structuredClone(existing)
    : {
        id: '',
        name: '',
        nameVi: '',
        category: 'clauses',
        level: 'A2',
        prefix: '',
        icon: 'book-open',
        status: 'draft',
        legacy: false,
      };
  state.topicModal = { mode, origId: existing?.id || null, draft };
  renderTopicModal();
  const backdrop = document.getElementById('topic-modal');
  backdrop?.classList.add('is-open');
  backdrop?.removeAttribute('inert');
  syncBodyScrollLock();
}

function closeTopicModal() {
  const backdrop = document.getElementById('topic-modal');
  backdrop?.classList.remove('is-open');
  backdrop?.setAttribute('inert', '');
  state.topicModal = null;
  syncBodyScrollLock();
}

function renderTopicModal() {
  const tm = state.topicModal;
  const form = document.getElementById('topic-form');
  if (!tm || !form || !state.registry) return;

  const d = tm.draft;
  const isCreate = tm.mode === 'create';
  document.getElementById('t-modal-title').textContent = isCreate
    ? 'Thêm chủ đề'
    : `Sửa: ${d.nameVi}`;

  form.innerHTML = `
    <div class="form-row-2">
      <div class="field-group">
        <label for="tf-nameVi">Tên tiếng Việt</label>
        <input id="tf-nameVi" name="nameVi" class="st-input" value="${escapeHtml(d.nameVi)}" placeholder="VD: Câu mệnh đề quan hệ">
      </div>
      <div class="field-group">
        <label for="tf-name">Tên tiếng Anh</label>
        <input id="tf-name" name="name" class="st-input" value="${escapeHtml(d.name)}" placeholder="VD: Relative Clauses">
      </div>
    </div>
    <div class="form-row-3">
      <div class="field-group">
        <label for="tf-category">Nhóm chủ đề</label>
        <select id="tf-category" name="category" class="st-select">
          ${(state.registry.categories || [])
            .map(
              (c) =>
                `<option value="${escapeHtml(c.id)}" ${d.category === c.id ? 'selected' : ''}>${escapeHtml(c.nameVi)}</option>`
            )
            .join('')}
        </select>
      </div>
      <div class="field-group">
        <label for="tf-level">Trình độ</label>
        <select id="tf-level" name="level" class="st-select">
          ${['A1', 'A1-A2', 'A2', 'A2-B1', 'B1']
            .map((lvl) => `<option value="${lvl}" ${d.level === lvl ? 'selected' : ''}>${lvl}</option>`)
            .join('')}
        </select>
      </div>
      <div class="field-group">
        <label for="tf-status">Trạng thái</label>
        <select id="tf-status" name="status" class="st-select">
          <option value="draft" ${d.status === 'draft' ? 'selected' : ''}>Bản nháp</option>
          <option value="published" ${d.status === 'published' ? 'selected' : ''}>Hiển thị cho học viên</option>
        </select>
      </div>
    </div>
    <div class="field-group">
      <span class="field-label-row">Chọn biểu tượng chủ đề</span>
      <div class="icon-picker-grid" id="tf-icon-grid">
        ${AVAILABLE_TOPIC_ICONS.map(
          (ic) => `
          <button type="button" class="icon-pick-btn ${d.icon === ic ? 'is-active' : ''}" data-action="pick-topic-icon" data-icon-name="${escapeHtml(ic)}" title="${escapeHtml(ic)}">
            ${icon(ic, { size: 18 })}
          </button>
        `
        ).join('')}
      </div>
    </div>
    <details class="adv-details">
      <summary class="has-help" data-help-key="topic_advanced">Tùy chọn nâng cao</summary>
      <div class="form-row-2">
        <div class="field-group">
          <label for="tf-id">Mã chủ đề</label>
          <input id="tf-id" name="id" class="st-input" value="${escapeHtml(d.id)}" ${isCreate ? '' : 'readonly'}>
        </div>
        <div class="field-group">
          <label for="tf-prefix">Ký hiệu (2–4 ký tự)</label>
          <input id="tf-prefix" name="prefix" class="st-input" value="${escapeHtml(d.prefix)}" ${isCreate ? '' : 'readonly'}>
        </div>
      </div>
    </details>
  `;
}

async function saveTopicModal() {
  const tm = state.topicModal;
  if (!tm || !state.registry) return;
  const d = tm.draft;
  d.name = String(d.name || '').trim();
  d.nameVi = String(d.nameVi || '').trim();
  d.id = String(d.id || slugifyTopicId(d.name)).trim().toLowerCase();
  const usedPrefixes = (state.registry?.topics || []).map((t) => t.prefix);
  d.prefix = String(d.prefix || suggestTopicPrefix(d.name, usedPrefixes))
    .trim()
    .toLowerCase();

  if (!d.name || !d.nameVi) {
    showToast('Vui lòng nhập đủ tên tiếng Việt và tiếng Anh.', 'err');
    return;
  }
  if (!/^[a-z][a-z0-9_]*$/.test(d.id)) {
    showToast('Mã hệ thống chỉ dùng chữ thường, số và dấu gạch dưới.', 'err');
    return;
  }
  if (!/^[a-z][a-z0-9]{1,5}$/.test(d.prefix)) {
    showToast('Ký hiệu viết tắt cần 2–6 ký tự chữ thường hoặc số.', 'err');
    return;
  }

  if (tm.mode === 'create') {
    if (state.registry.topics.some((t) => t.id === d.id)) {
      showToast(`Chủ đề '${d.name}' đã có mã trùng với chủ đề khác.`, 'err');
      return;
    }
    if (state.registry.topics.some((t) => t.prefix === d.prefix)) {
      showToast(`Ký hiệu '${d.prefix}' đã trùng với chủ đề khác.`, 'err');
      return;
    }
    const requestedPublished = d.status === 'published';
    if (requestedPublished) d.status = 'draft';
    state.registry.topics.push(d);
    state.registryDirty = true;

    for (const m of (state.registry.modes || []).map((x) => x.id)) {
      markPayloadDirty(d.id, m, []);
    }
    state.selectedTopicId = d.id;
    showToast(
      requestedPublished
        ? 'Đã tạo chủ đề ở trạng thái Bản nháp (4 dạng bài trống). Hãy thêm câu hỏi vào các dạng cần dùng rồi bật hiển thị cho học viên.'
        : `Đã tạo chủ đề '${d.nameVi}' (4 dạng bài trống) — bạn có thể bổ sung câu hỏi vào dạng cần dùng!`,
      requestedPublished ? 'info' : 'ok'
    );
  } else {
    const idx = state.registry.topics.findIndex((t) => t.id === tm.origId);
    if (idx !== -1) {
      const updated = { ...state.registry.topics[idx], ...d };
      if (updated.status === 'published') {
        const gate = await validateTopicForPublish(updated);
        if (!gate.ok) {
          showToast(gate.message, 'err');
          return;
        }
      }
      state.registry.topics[idx] = updated;
      state.registryDirty = true;
      showToast(`Đã cập nhật chủ đề '${d.nameVi}'.`, 'ok');
    }
  }

  closeTopicModal();
  updateSaveButtonState();
  renderAll();
}

/* ==================== SAVE / DOWNLOAD ==================== */

function triggerDownload(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadTextFile(filename, content) {
  triggerDownload(filename, new Blob([content], { type: 'text/plain;charset=utf-8' }));
}

function downloadBinaryFile(
  filename,
  bytes,
  mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
) {
  triggerDownload(filename, new Blob([bytes], { type: mimeType }));
}

async function handleSaveWorkspace() {
  if (!state.workspace) return;
  try {
    if (state.workspace.writable) {
      const res = await state.workspace.saveChanges({
        registry: state.registry,
        registryDirty: state.registryDirty,
        dirtyPayloads: state.dirtyPayloads,
        allLoadedPayloads: state.payloads,
      });
      state.registryDirty = false;
      state.dirtyPayloads.clear();
      updateSaveButtonState();
      renderAll();
      showToast(
        `Đã lưu ${res.writtenFiles.length} thay đổi vào thư mục trên máy! Hãy đồng bộ lên web khi sẵn sàng.`,
        'ok'
      );
    } else {
      const res = await state.workspace.collectOutputs({
        registry: state.registry,
        registryDirty: state.registryDirty,
        dirtyPayloads: state.dirtyPayloads,
        allLoadedPayloads: state.payloads,
      });
      for (const out of res.outputs) {
        downloadTextFile(out.downloadName, out.content);
      }
      showToast(
        `Đã tải ${res.outputs.length} tệp dữ liệu. Hãy chép vào đúng thư mục dự án rồi đồng bộ lên web.`,
        'ok'
      );
    }
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Không thể lưu thay đổi vào thư mục.', 'err');
  }
}

/* ==================== DELETE CONFIRMATION MODAL ==================== */

function openConfirmDelete(ids) {
  const topic = getTopicById(state.selectedTopicId);
  if (!topic) return;
  const items = getModeItems(topic.id, state.activeMode);
  const idSet = new Set(ids);
  const targets = items.filter((it) => idSet.has(it.id));
  if (targets.length === 0) return;

  state.confirmDelete = { ids: targets.map((t) => t.id) };
  const bodyEl = document.getElementById('confirm-del-body');
  if (bodyEl) {
    const previews = targets
      .slice(0, 3)
      .map((it) => `<li>${escapeHtml(getPromptSummary(it, state.activeMode))}</li>`)
      .join('');
    const more =
      targets.length > 3 ? `<li>... và ${targets.length - 3} câu khác</li>` : '';
    bodyEl.innerHTML = `
      <p>Bạn có chắc muốn xóa <strong>${targets.length}</strong> câu hỏi khỏi dạng <strong>${escapeHtml(MODE_LABELS[state.activeMode])}</strong> không?</p>
      <ul class="confirm-preview-list">${previews}${more}</ul>
    `;
  }

  closePophelper();
  const backdrop = document.getElementById('confirm-delete-modal');
  backdrop?.classList.add('is-open');
  backdrop?.removeAttribute('inert');
  syncBodyScrollLock();
}

function closeConfirmDelete() {
  const backdrop = document.getElementById('confirm-delete-modal');
  backdrop?.classList.remove('is-open');
  backdrop?.setAttribute('inert', '');
  state.confirmDelete = null;
  syncBodyScrollLock();
}

function executeConfirmDelete() {
  const topic = getTopicById(state.selectedTopicId);
  const pending = state.confirmDelete;
  if (!topic || !pending || pending.ids.length === 0) {
    closeConfirmDelete();
    return;
  }

  const items = getModeItems(topic.id, state.activeMode);
  const removeSet = new Set(pending.ids);
  const nextItems = items.filter((it) => !removeSet.has(it.id));

  const deletedCount = items.length - nextItems.length;
  for (const id of removeSet) state.selectedIds.delete(id);
  if (nextItems.length === 0) state.selectMode = false;

  markPayloadDirty(topic.id, state.activeMode, nextItems);

  let autoDrafted = false;
  if (topic.status === 'published' && getTopicTotalCount(topic.id) === 0) {
    topic.status = 'draft';
    state.registryDirty = true;
    autoDrafted = true;
    updateSaveButtonState();
  }

  closeConfirmDelete();
  renderAll();
  showToast(
    autoDrafted
      ? `Đã xóa ${deletedCount} câu hỏi. Chủ đề hiện chưa còn câu nào nên đã tự chuyển về Bản nháp.`
      : `Đã xóa ${deletedCount} câu hỏi.`,
    autoDrafted ? 'info' : 'ok'
  );
}

/* ==================== EVENT DELEGATION ==================== */

function bindEvents() {
  document.addEventListener('click', async (e) => {
    if (!(e.target instanceof Element)) return;
    closePophelper();
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;

    if (action === 'toggle-theme') {
      themeController.toggleTheme();
    } else if (action === 'open-folder-smart') {
      if (supportsDirectoryPicker()) {
        try {
          const ws = await openLocalDirectoryWorkspace();
          await activateWorkspace(ws);
          showToast('Đã mở thư mục bài tập thành công!', 'ok');
        } catch (err) {
          if (err?.name !== 'AbortError') showToast(err.message, 'err');
        }
      } else {
        document.getElementById('fallback-dir-input')?.click();
      }
    } else if (action === 'open-preview-demo') {
      try {
        const ws = await openHttpPreviewWorkspace();
        await activateWorkspace(ws);
        showToast('Đang mở chế độ Xem thử dữ liệu có sẵn.', 'info');
      } catch (err) {
        showToast(err.message, 'err');
      }
    } else if (action === 'save-workspace') {
      await handleSaveWorkspace();
    } else if (action === 'open-drawer') {
      openDrawer();
    } else if (action === 'close-drawer') {
      closeDrawer();
    } else if (action === 'filter-topic-status') {
      state.topicStatusFilter = actionEl.dataset.status || 'all';
      document
        .querySelectorAll('[data-action="filter-topic-status"]')
        .forEach((b) => b.classList.toggle('is-active', b === actionEl));
      renderSidebar();
    } else if (action === 'select-topic') {
      const tid = actionEl.dataset.topic;
      if (tid && tid !== state.selectedTopicId) {
        state.selectedTopicId = tid;
        state.page = 1;
        state.bulkRaw = '';
        state.bulkParsed = [];
        state.selectMode = false;
        state.selectedIds.clear();
        await preloadTopicModes(tid);
        renderAll();
      }
      closeDrawer();
    } else if (action === 'select-mode') {
      state.activeMode = actionEl.dataset.mode || 'mc';
      state.page = 1;
      state.bulkRaw = '';
      state.bulkParsed = [];
      state.selectMode = false;
      state.selectedIds.clear();
      renderModeTabs();
      renderActiveSubview();
    } else if (action === 'switch-subview') {
      state.subview = actionEl.dataset.subview || 'list';
      renderModeTabs();
      renderActiveSubview();
    } else if (action === 'toggle-select-mode') {
      state.selectMode = !state.selectMode;
      if (!state.selectMode) state.selectedIds.clear();
      renderActiveSubview();
    } else if (action === 'clear-selection') {
      state.selectMode = false;
      state.selectedIds.clear();
      renderActiveSubview();
    } else if (action === 'toggle-select-page') {
      const pageCbs = Array.from(document.querySelectorAll('.q-select-cb'));
      const allSelected =
        pageCbs.length > 0 && pageCbs.every((cb) => state.selectedIds.has(cb.dataset.id));
      for (const cb of pageCbs) {
        if (allSelected) state.selectedIds.delete(cb.dataset.id);
        else if (cb.dataset.id) state.selectedIds.add(cb.dataset.id);
      }
      renderActiveSubview();
    } else if (action === 'delete-selected') {
      if (state.selectedIds.size > 0) {
        openConfirmDelete(Array.from(state.selectedIds));
      }
    } else if (action === 'toggle-topic-status') {
      const t = getTopicById(state.selectedTopicId);
      if (!t) return;
      const nextStatus = t.status === 'draft' ? 'published' : 'draft';
      if (nextStatus === 'published') {
        const gate = await validateTopicForPublish(t);
        if (!gate.ok) {
          showToast(gate.message, 'err');
          return;
        }
      }
      t.status = nextStatus;
      state.registryDirty = true;
      updateSaveButtonState();
      renderAll();
      showToast(
        nextStatus === 'published'
          ? 'Đã chuyển chủ đề sang Hiển thị cho học viên.'
          : 'Đã chuyển chủ đề về Bản nháp.',
        'ok'
      );
    } else if (action === 'open-topic-modal') {
      closeDrawer();
      openTopicModal(actionEl.dataset.topicMode || 'create');
    } else if (action === 'close-topic-modal') {
      closeTopicModal();
    } else if (action === 'pick-topic-icon') {
      if (state.topicModal) {
        state.topicModal.draft.icon = actionEl.dataset.iconName || 'book-open';
        document
          .querySelectorAll('#tf-icon-grid .icon-pick-btn')
          .forEach((b) => b.classList.toggle('is-active', b === actionEl));
      }
    } else if (action === 'save-topic') {
      await saveTopicModal();
    } else if (action === 'new-question') {
      openQuestionModal(null);
    } else if (action === 'edit-question') {
      const idx = Number(actionEl.dataset.index);
      if (Number.isInteger(idx)) openQuestionModal(idx);
    } else if (action === 'delete-question') {
      const idx = Number(actionEl.dataset.index);
      const t = getTopicById(state.selectedTopicId);
      if (!t || !Number.isInteger(idx)) return;
      const items = getModeItems(t.id, state.activeMode);
      const target = items[idx];
      if (target) openConfirmDelete([target.id]);
    } else if (action === 'close-confirm-delete') {
      closeConfirmDelete();
    } else if (action === 'confirm-delete') {
      executeConfirmDelete();
    } else if (action === 'close-question-modal') {
      closeQuestionModal();
    } else if (action === 'switch-editor-pane') {
      setEditorMobilePane(actionEl.dataset.pane || 'form');
    } else if (action === 'save-question') {
      saveEditorQuestion();
    } else if (action === 'insert-blank') {
      const ta = document.getElementById('qf-q');
      if (ta && state.editor) {
        const s = ta.selectionStart ?? ta.value.length;
        const end = ta.selectionEnd ?? s;
        ta.value = `${ta.value.slice(0, s)}____${ta.value.slice(end)}`;
        handleEditorInput(ta);
      }
    } else if (action === 'toggle-dialogue') {
      const ta = document.getElementById('qf-q');
      if (ta && state.editor) {
        const dlg = splitDialogueTurns(ta.value);
        ta.value = dlg.isDlg
          ? `${dlg.aText} ${dlg.bText}`.trim()
          : `A: How is the plan going?\nB: ${ta.value.trim() || 'If ____ happens, we will adapt.'}`;
        handleEditorInput(ta);
      }
    } else if (action === 'reshuffle-tokens') {
      if (state.editor && state.editor.mode === 'order') {
        state.editor.draft.tokens = tokenizeOrderSentence(state.editor.draft.a, { shuffle: true });
        const chipWrap = document.getElementById('qf-token-chips');
        if (chipWrap) {
          chipWrap.innerHTML = state.editor.draft.tokens
            .map((tk) => `<span class="token-chip">${escapeHtml(tk)}</span>`)
            .join('');
        }
        updateLivePreviewAndLint();
      }
    } else if (action === 'wrap-error-slot') {
      const letter = actionEl.dataset.letter;
      const ta = document.getElementById('qf-q');
      if (ta && letter && state.editor) {
        const s = ta.selectionStart ?? 0;
        const end = ta.selectionEnd ?? 0;
        if (s === end) {
          showToast(`Hãy bôi đen cụm từ trong câu trước khi bấm Gắn [${letter}].`, 'info');
          return;
        }
        const selected = ta.value.slice(s, end).trim();
        ta.value = `${ta.value.slice(0, s)}[${letter}:${selected}]${ta.value.slice(end)}`;
        handleEditorInput(ta);
      }
    } else if (action === 'preview-grade') {
      if (state.editor) {
        const ansIdx = Number(actionEl.dataset.ans);
        state.editor.previewGrade = gradeItem(state.editor.draft, ansIdx);
        updateLivePreviewAndLint();
      }
    } else if (action === 'preview-grade-fill') {
      if (state.editor) {
        const inp = document.getElementById('pv-fill-test');
        state.editor.previewAnswer = inp?.value || '';
        state.editor.previewGrade = gradeItem(state.editor.draft, state.editor.previewAnswer);
        updateLivePreviewAndLint();
      }
    } else if (action === 'page-prev') {
      if (state.page > 1) {
        state.page -= 1;
        renderActiveSubview();
      }
    } else if (action === 'page-next') {
      state.page += 1;
      renderActiveSubview();
    } else if (action === 'copy-bulk-template') {
      const tpl = getBulkTemplateTsv(state.activeMode);
      try {
        await navigator.clipboard.writeText(tpl);
        showToast('Đã sao chép bảng mẫu! Bạn có thể dán thẳng vào Google Sheets hoặc Excel.', 'ok');
      } catch {
        showToast('Không thể sao chép tự động — hãy dùng nút Tải bảng mẫu Excel.', 'err');
      }
    } else if (action === 'pick-bulk-xlsx') {
      document.getElementById('bulk-xlsx-input')?.click();
    } else if (action === 'download-bulk-template') {
      const bytes = buildXlsxBytes(getBulkTemplateRows(state.activeMode), {
        sheetName: MODE_LABELS[state.activeMode],
      });
      downloadBinaryFile(`bang_mau_${state.activeMode}.xlsx`, bytes);
      showToast(`Đã tải tệp mẫu Excel (bang_mau_${state.activeMode}.xlsx).`, 'ok');
    } else if (action === 'export-mode-tsv') {
      const t = getTopicById(state.selectedTopicId);
      if (!t) return;
      const rows = exportItemsToRows(
        getModeItems(t.id, state.activeMode),
        state.activeMode,
        state.registry?.contexts || []
      );
      const bytes = buildXlsxBytes(rows, { sheetName: MODE_LABELS[state.activeMode] });
      downloadBinaryFile(`${t.id}_${state.activeMode}.xlsx`, bytes);
      showToast(`Đã xuất file Excel (${t.id}_${state.activeMode}.xlsx).`, 'ok');
    } else if (action === 'parse-bulk') {
      const t = getTopicById(state.selectedTopicId);
      const area = document.getElementById('bulk-paste-area');
      if (!t || !area) return;
      state.bulkRaw = area.value;
      state.bulkParsed = parseBulkTsv(state.bulkRaw, {
        topicId: t.id,
        prefix: t.prefix,
        mode: state.activeMode,
        existingItems: getModeItems(t.id, state.activeMode),
        contextsMeta: state.registry?.contexts || [],
      });
      renderActiveSubview();
    } else if (action === 'commit-bulk') {
      const t = getTopicById(state.selectedTopicId);
      if (!t) return;
      const validItems = (state.bulkParsed || [])
        .filter((r) => r.errors.length === 0)
        .map((r) => r.item);
      if (validItems.length === 0) return;
      const merged = [...getModeItems(t.id, state.activeMode), ...validItems];
      markPayloadDirty(t.id, state.activeMode, merged);
      state.bulkRaw = '';
      state.bulkParsed = [];
      state.page = 1;
      state.subview = 'list';
      renderAll();
      showToast(`Đã thêm ${validItems.length} câu vào dạng ${MODE_LABELS[state.activeMode]}.`, 'ok');
    }
  });

  document.addEventListener('input', (e) => {
    if (!(e.target instanceof Element)) return;
    if (e.target.id === 'topic-search-input') {
      state.topicSearch = e.target.value;
      renderSidebar();
    } else if (e.target.id === 'item-search-input') {
      state.itemSearch = e.target.value;
      state.page = 1;
      renderActiveSubview();
    } else if (e.target.closest('#q-editor-form')) {
      handleEditorInput(e.target);
    } else if (e.target.closest('#topic-form') && state.topicModal) {
      const tm = state.topicModal;
      const name = e.target.name;
      const val = e.target.value;
      tm.draft[name] = val;
      if (tm.mode === 'create' && name === 'name') {
        tm.draft.id = slugifyTopicId(val);
        const usedPrefixes = (state.registry?.topics || []).map((t) => t.prefix);
        tm.draft.prefix = suggestTopicPrefix(val, usedPrefixes);
        const idInp = document.getElementById('tf-id');
        const prefInp = document.getElementById('tf-prefix');
        if (idInp) idInp.value = tm.draft.id;
        if (prefInp) prefInp.value = tm.draft.prefix;
      }
    }
  });

  document.addEventListener('change', async (e) => {
    if (!(e.target instanceof Element)) return;
    if (e.target.id === 'item-diff-filter') {
      state.itemDiffFilter = e.target.value;
      state.page = 1;
      renderActiveSubview();
    } else if (e.target.id === 'item-source-filter') {
      state.itemSourceFilter = e.target.value;
      state.page = 1;
      renderActiveSubview();
    } else if (e.target.id === 'item-sort-filter') {
      state.itemSort = e.target.value;
      state.page = 1;
      renderActiveSubview();
    } else if (e.target.dataset?.action === 'toggle-select-item') {
      const qid = e.target.dataset.id;
      if (qid) {
        if (e.target.checked) state.selectedIds.add(qid);
        else state.selectedIds.delete(qid);
        renderActiveSubview();
      }
    } else if (e.target.id === 'fallback-dir-input') {
      try {
        const ws = await openFallbackFileListWorkspace(e.target.files);
        await activateWorkspace(ws);
        showToast('Đã mở thư mục bài tập (khi lưu sẽ tải gói tệp về máy).', 'ok');
      } catch (err) {
        showToast(err.message, 'err');
      }
      e.target.value = '';
    } else if (e.target.id === 'bulk-xlsx-input') {
      const file = e.target.files?.[0];
      const t = getTopicById(state.selectedTopicId);
      if (!file || !t) {
        e.target.value = '';
        return;
      }
      try {
        const opts = {
          topicId: t.id,
          prefix: t.prefix,
          mode: state.activeMode,
          existingItems: getModeItems(t.id, state.activeMode),
          contextsMeta: state.registry?.contexts || [],
        };
        const lowerName = file.name.toLowerCase();
        let parsedRows;
        if (lowerName.endsWith('.xlsx')) {
          const buf = await file.arrayBuffer();
          const rows = await parseXlsxBytes(buf);
          parsedRows = parseBulkRows(rows, opts);
        } else {
          const text = await file.text();
          state.bulkRaw = text;
          parsedRows = parseBulkTsv(text, opts);
        }
        state.bulkParsed = parsedRows;
        renderActiveSubview();
        const validCount = parsedRows.filter((r) => r.errors.length === 0).length;
        showToast(
          `Đã đọc ${parsedRows.length} dòng từ tệp "${file.name}" (${validCount} câu hợp lệ).`,
          validCount > 0 ? 'ok' : 'info'
        );
      } catch (err) {
        showToast(err?.message || 'Không thể đọc tệp Excel đã chọn.', 'err');
      } finally {
        e.target.value = '';
      }
    } else if (e.target.id === 'page-size-select') {
      const nextSize = Number(e.target.value);
      if (PAGE_SIZE_OPTIONS.includes(nextSize)) {
        const firstIdx = (state.page - 1) * state.pageSize;
        state.pageSize = nextSize;
        state.page = Math.floor(firstIdx / nextSize) + 1;
        renderActiveSubview();
      }
    }
  });

  document.addEventListener('mouseover', (e) => {
    if (!(e.target instanceof Element)) return;
    const target = e.target.closest('[data-help-key]');
    if (target && target !== state.activeHelpEl) {
      schedulePophelper(target, target.dataset.helpKey);
    }
  });

  document.addEventListener('mouseout', (e) => {
    if (!state.activeHelpEl && !state.helpTimer) return;
    const related =
      e.relatedTarget instanceof Element ? e.relatedTarget.closest('[data-help-key]') : null;
    if (related !== state.activeHelpEl) {
      closePophelper();
    }
  });

  document.addEventListener('focusin', (e) => {
    if (!(e.target instanceof Element)) return;
    const target = e.target.closest('[data-help-key]');
    if (target) {
      showPophelper(target, target.dataset.helpKey);
    }
  });

  document.addEventListener('focusout', () => {
    closePophelper();
  });

  document.addEventListener('mousedown', () => {
    closePophelper();
  });

  window.addEventListener('scroll', closePophelper, true);
  window.addEventListener('resize', closePophelper);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (state.activeHelpEl || state.helpTimer) closePophelper();
    else if (state.confirmDelete) closeConfirmDelete();
    else if (state.editor) closeQuestionModal();
    else if (state.topicModal) closeTopicModal();
    else closeDrawer();
  });

  window.addEventListener('beforeunload', (e) => {
    if (hasDirtyChanges()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}

function init() {
  hydrateStaticIcons(document);
  themeController.initTheme();
  const noteEl = document.getElementById('welcome-browser-note');
  if (noteEl && !supportsDirectoryPicker()) {
    noteEl.textContent =
      'Mẹo: Mở bằng trình duyệt Chrome hoặc Microsoft Edge để bấm 1 nút Lưu thẳng vào thư mục trên máy.';
  }
  bindEvents();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
