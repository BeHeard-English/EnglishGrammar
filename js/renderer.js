/**
 * renderer.js — Safe, XSS-proof DOM rendering for Be Heard | Grammar Master.
 * Strict escapeHtml() everywhere, zero inline event handlers, DocumentFragment batching,
 * self-contained inline Lucide SVG icons via icons.js.
 */

import { isMiniDialogue, MODE_ORDER } from './quiz-engine.js';
import { icon, modeIcon, topicIcon, categoryIcon } from './icons.js';

const LETTERS = ['A', 'B', 'C', 'D'];

export const MODE_META_VI = Object.freeze({
  mc: {
    icon: 'list-checks',
    label: 'Trắc nghiệm',
    en: 'Multiple Choice',
    desc: 'Chọn 1 đáp án đúng nhất cho chỗ trống',
  },
  order: {
    icon: 'arrow-left-right',
    label: 'Sắp xếp câu',
    en: 'Sentence Order',
    desc: 'Chạm từng từ theo đúng trật tự câu',
  },
  fill: {
    icon: 'pen-line',
    label: 'Điền từ',
    en: 'Fill in the Blank',
    desc: 'Tự gõ dạng từ đúng theo gợi ý',
  },
  error: {
    icon: 'search-check',
    label: 'Tìm lỗi sai',
    en: 'Error Identification',
    desc: 'Chọn vị trí sai [A]–[D] trong câu',
  },
});

export const DIFF_META_VI = Object.freeze({
  easy: { label: 'Dễ', cefr: 'A1', cls: 'diff-easy' },
  medium: { label: 'Vừa', cefr: 'A2', cls: 'diff-medium' },
  hard: { label: 'Khó', cefr: 'B1', cls: 'diff-hard' },
});

const POS_VI = Object.freeze({
  noun: 'noun (danh từ)',
  verb: 'verb (động từ)',
  adjective: 'adj (tính từ)',
  adverb: 'adv (trạng từ)',
});

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatDuration(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function formatNumber(n) {
  return Number(n || 0).toLocaleString('vi-VN');
}

function formatDateTimeVi(isoStr) {
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function toLocalDayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function computeStudyStreakDays(history) {
  if (!Array.isArray(history) || history.length === 0) return 0;
  const days = new Set();
  for (const h of history) {
    if (!h || !h.date) continue;
    const d = new Date(h.date);
    if (!Number.isNaN(d.getTime())) days.add(toLocalDayKey(d));
  }
  if (days.size === 0) return 0;

  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  if (!days.has(toLocalDayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!days.has(toLocalDayKey(cursor))) return 0;
  }

  let streak = 0;
  while (days.has(toLocalDayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function getModeSourceCount(modeMeta, useExpandedBank = true) {
  if (!modeMeta || modeMeta.available === false) return 0;
  if (useExpandedBank !== false) {
    return Number(modeMeta.count) || 0;
  }
  if (typeof modeMeta.core?.count === 'number') {
    return Math.max(0, modeMeta.core.count);
  }
  return (Number(modeMeta.sources?.curated) || 0) + (Number(modeMeta.sources?.manual) || 0);
}

export function getTopicSourceCount(topic, useExpandedBank = true) {
  if (!topic) return 0;
  if (useExpandedBank === false && typeof topic.coreCount === 'number') {
    return Math.max(0, topic.coreCount);
  }
  let sum = 0;
  for (const m of MODE_ORDER) {
    sum += getModeSourceCount(topic.modes?.[m], useExpandedBank);
  }
  return sum;
}

export function isTopicAvailableForSettings(topic, settings) {
  return getTopicSourceCount(topic, settings?.useExpandedBank !== false) > 0;
}

export function isModeAvailableForSettings(mode, manifest, settings) {
  const useExpanded = settings?.useExpandedBank !== false;
  const topics = Array.isArray(manifest?.topics) ? manifest.topics : [];
  const selectedSet = new Set(settings?.selectedTopics || []);
  const availTopics = topics.filter((t) => getTopicSourceCount(t, useExpanded) > 0);
  const activeSelected = availTopics.filter((t) => selectedSet.has(t.id));
  const scope = activeSelected.length > 0 ? activeSelected : availTopics;
  return scope.some((t) => getModeSourceCount(t.modes?.[mode], useExpanded) > 0);
}

export function estimateTopicModePool(modeMeta, settings, progress, topicId, mode, totalContexts = 10) {
  const useExpanded = settings?.useExpandedBank !== false;
  const total = getModeSourceCount(modeMeta, useExpanded);
  if (total === 0) {
    return { count: 0, isApprox: false };
  }

  if (settings.poolStrategy === 'mistakes_only') {
    const wrongMap = (progress && progress.wrong) || {};
    let count = 0;
    for (const info of Object.values(wrongMap)) {
      if (info && info.tag === topicId && info.type === mode) count += 1;
    }
    return {
      count: !useExpanded ? Math.min(count, total) : count,
      isApprox: !useExpanded && count > 0,
    };
  }

  const fullTotal = Number(modeMeta.count) || 0;
  const hasCoreStats = !useExpanded && Boolean(modeMeta.core);
  const statsSource = hasCoreStats ? modeMeta.core : modeMeta;
  const statsTotal = hasCoreStats ? total : fullTotal || total;
  const scaleRatio = !useExpanded && !modeMeta.core && fullTotal > 0 ? total / fullTotal : 1;

  const activeDiffs =
    Array.isArray(settings.difficulties) && settings.difficulties.length > 0
      ? settings.difficulties
      : ['easy', 'medium', 'hard'];
  const hasDiffFilter = activeDiffs.length < 3;
  const diffCount = hasDiffFilter
    ? activeDiffs.reduce((sum, d) => sum + Number(statsSource.difficulties?.[d] || 0), 0)
    : statsTotal;

  const selectedCtx = Array.isArray(settings.selectedContexts) ? settings.selectedContexts : [];
  const hasCtxFilter = selectedCtx.length > 0 && selectedCtx.length < totalContexts;
  const ctxCount = hasCtxFilter
    ? selectedCtx.reduce((sum, c) => sum + Number(statsSource.contexts?.[c] || 0), 0)
    : statsTotal;

  const dlg = settings.dialogueFilter || 'all';
  let hasDlgFilter = false;
  let dlgCount = statsTotal;
  if (dlg === 'dialogue') {
    if (mode === 'order' || mode === 'error') {
      return { count: 0, isApprox: false };
    }
    hasDlgFilter = true;
    dlgCount = Number(statsSource.miniDialogues || 0);
  } else if (dlg === 'single') {
    if (mode === 'mc' || mode === 'fill') {
      hasDlgFilter = true;
      dlgCount = Math.max(0, statsTotal - Number(statsSource.miniDialogues || 0));
    }
  }

  const activeFilterCount =
    (hasDiffFilter ? 1 : 0) + (hasCtxFilter ? 1 : 0) + (hasDlgFilter ? 1 : 0);

  if (activeFilterCount === 0) return { count: total, isApprox: false };
  if (activeFilterCount === 1) {
    if (hasDiffFilter) {
      return { count: Math.round(diffCount * scaleRatio), isApprox: scaleRatio !== 1 };
    }
    if (hasCtxFilter) {
      return { count: Math.round(ctxCount * scaleRatio), isApprox: scaleRatio !== 1 };
    }
    return { count: Math.round(dlgCount * scaleRatio), isApprox: scaleRatio !== 1 };
  }

  const minBound = Math.min(diffCount, ctxCount, dlgCount);
  if (minBound === 0 || statsTotal === 0) return { count: 0, isApprox: false };
  const est = Math.round(
    statsTotal * (diffCount / statsTotal) * (ctxCount / statsTotal) * (dlgCount / statsTotal) * scaleRatio
  );
  return { count: Math.max(0, Math.min(total, Math.round(minBound * scaleRatio), est)), isApprox: true };
}

export function computeTopicCoverage(topic, progress) {
  const seenMap = (progress && progress.seen) || {};
  let seen = 0;
  let total = 0;
  for (const m of MODE_ORDER) {
    const meta = topic.modes?.[m];
    if (!meta || meta.available === false) continue;
    const modeTotal = Number(meta.count) || 0;
    total += modeTotal;
    const modeSeen = Array.isArray(seenMap[`${topic.id}:${m}`])
      ? seenMap[`${topic.id}:${m}`].length
      : 0;
    seen += Math.min(modeSeen, modeTotal);
  }
  const pct = total === 0 ? 0 : Math.round((seen / total) * 100);
  return { seen, total, pct };
}

function buildSplitChipHtml(mode, count, extraClass = '') {
  const label = MODE_META_VI[mode]?.label || mode;
  const cls = extraClass ? `split-item split-chip ${extraClass}` : 'split-item split-chip';
  return `<span class="${cls}" data-mode="${escapeHtml(mode)}">${modeIcon(mode, { size: 13 })}<span>${escapeHtml(label)}: <strong class="split-chip-count">${Number(count) || 0}</strong></span></span>`;
}

export function renderSplitPreviewHtml(enabledModes, modeQuotas) {
  const chips = (enabledModes || [])
    .map((m) => buildSplitChipHtml(m, modeQuotas?.[m]))
    .join('');
  return `<span class="split-label">Phân bổ dự kiến:</span>${chips}`;
}

function prefersReducedMotion() {
  try {
    return Boolean(
      typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

function setFieldCollapseState(el, open) {
  if (!el) return;
  const isOpen = Boolean(open);
  el.classList.toggle('is-open', isOpen);
  el.toggleAttribute('inert', !isOpen);
  el.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
}

const slotExitState = new WeakMap();
const slotFlipState = new WeakMap();
const ghostExitState = new WeakMap();
const gridHeightState = new WeakMap();
const chipExitState = new WeakMap();
const panelEnterState = new WeakMap();

function cancelSlotExit(slot) {
  const entry = slotExitState.get(slot);
  if (!entry) return;
  if (entry.timerId !== null) window.clearTimeout(entry.timerId);
  if (entry.onEnd) slot.removeEventListener('transitionend', entry.onEnd);
  slotExitState.delete(slot);
}

function cancelSlotFlip(slot) {
  const entry = slotFlipState.get(slot);
  if (!entry) return;
  if (entry.timerId !== null) window.clearTimeout(entry.timerId);
  if (entry.onEnd) slot.removeEventListener('transitionend', entry.onEnd);
  slotFlipState.delete(slot);
}

function removeGhostNow(ghost) {
  if (!ghost) return;
  const entry = ghostExitState.get(ghost);
  if (entry) {
    if (entry.timerId !== null) window.clearTimeout(entry.timerId);
    if (entry.onEnd) ghost.removeEventListener('transitionend', entry.onEnd);
    ghostExitState.delete(ghost);
  }
  ghost.remove();
}

function cancelGridHeightAnim(grid) {
  const entry = gridHeightState.get(grid);
  if (!entry) return;
  if (entry.timerId !== null) window.clearTimeout(entry.timerId);
  if (entry.onEnd) grid.removeEventListener('transitionend', entry.onEnd);
  gridHeightState.delete(grid);
}

function cancelChipExit(chip) {
  const entry = chipExitState.get(chip);
  if (!entry) return;
  if (entry.timerId !== null) window.clearTimeout(entry.timerId);
  if (entry.onEnd) chip.removeEventListener('transitionend', entry.onEnd);
  chipExitState.delete(chip);
}

function triggerCountPanelEnter(panelEl) {
  if (!panelEl || prefersReducedMotion()) return;
  const prev = panelEnterState.get(panelEl);
  if (prev) {
    if (prev.timerId !== null) window.clearTimeout(prev.timerId);
    if (prev.onEnd) panelEl.removeEventListener('animationend', prev.onEnd);
    panelEnterState.delete(panelEl);
  }
  panelEl.classList.remove('is-panel-enter');
  void panelEl.offsetWidth;
  panelEl.classList.add('is-panel-enter');
  const finish = () => {
    const cur = panelEnterState.get(panelEl);
    if (cur) {
      if (cur.timerId !== null) window.clearTimeout(cur.timerId);
      if (cur.onEnd) panelEl.removeEventListener('animationend', cur.onEnd);
      panelEnterState.delete(panelEl);
    }
    panelEl.classList.remove('is-panel-enter');
  };
  const onEnd = (ev) => {
    if (ev.target === panelEl && ev.animationName === 'countPanelEnter') {
      finish();
    }
  };
  panelEl.addEventListener('animationend', onEnd);
  const timerId = window.setTimeout(finish, 230);
  panelEnterState.set(panelEl, { timerId, onEnd });
}

function isSingleColumnPerModeGrid(grid) {
  if (!grid || typeof window === 'undefined') return false;
  try {
    if (typeof window.getComputedStyle === 'function') {
      const cols = window.getComputedStyle(grid).gridTemplateColumns;
      if (cols && cols !== 'none') {
        return cols.trim().split(/\s+/).length <= 1;
      }
    }
    return Boolean(window.matchMedia && window.matchMedia('(max-width: 699px)').matches);
  } catch {
    return false;
  }
}

function syncSlotControls(slot, rawVal) {
  if (!slot) return;
  const val = Math.max(1, Math.min(200, Math.round(Number(rawVal) || 10)));
  const input = slot.querySelector('[data-action="per-mode-input"]');
  if (input && document.activeElement !== input) {
    input.value = String(val);
  }
  const decBtn = slot.querySelector('.stepper-dec');
  const incBtn = slot.querySelector('.stepper-inc');
  if (decBtn) decBtn.disabled = val <= 1;
  if (incBtn) incBtn.disabled = val >= 200;
}

function insertNodeByModeOrder(parent, node, mode, itemSelector) {
  const targetIdx = MODE_ORDER.indexOf(mode);
  const siblings = [...parent.querySelectorAll(itemSelector)];
  const nextSibling = siblings.find((el) => {
    const m = el.getAttribute('data-mode');
    return MODE_ORDER.indexOf(m) > targetIdx;
  });
  parent.insertBefore(node, nextSibling || null);
}

function createFloatingGhost(slot, mode, rect, gridRect) {
  const ghost = document.createElement('div');
  ghost.className = 'count-row-ghost';
  ghost.setAttribute('data-ghost-mode', mode);
  ghost.setAttribute('aria-hidden', 'true');
  ghost.setAttribute('inert', '');

  const rowEl = slot.querySelector('.count-row');
  const clone = (rowEl || slot).cloneNode(true);
  const stripAttrs = (el) => {
    if (!(el instanceof Element)) return;
    el.removeAttribute('id');
    el.removeAttribute('name');
    el.removeAttribute('for');
    el.removeAttribute('data-mode');
    el.removeAttribute('data-action');
    el.removeAttribute('data-count-scope');
    if (el.tagName === 'INPUT' || el.tagName === 'BUTTON') {
      el.setAttribute('tabindex', '-1');
      el.disabled = true;
    }
  };
  stripAttrs(clone);
  clone.querySelectorAll('*').forEach(stripAttrs);
  ghost.appendChild(clone);

  ghost.style.left = `${rect.left - gridRect.left}px`;
  ghost.style.top = `${rect.top - gridRect.top}px`;
  ghost.style.width = `${rect.width}px`;
  ghost.style.height = `${rect.height}px`;
  return ghost;
}

export function syncSplitPreview(previewEl, enabledModes, modeQuotas, { animate = true } = {}) {
  if (!previewEl) return;
  const orderedModes = MODE_ORDER.filter((m) => (enabledModes || []).includes(m));
  const enabledSet = new Set(orderedModes);
  const canAnimate = Boolean(
    animate &&
      !prefersReducedMotion() &&
      previewEl.isConnected &&
      previewEl.getBoundingClientRect().width > 0
  );

  if (!previewEl.querySelector('.split-label')) {
    previewEl.textContent = '';
    previewEl.appendChild(htmlToElement('<span class="split-label">Phân bổ dự kiến:</span>'));
  }

  const existingByMode = new Map();
  previewEl.querySelectorAll(':scope > .split-chip[data-mode]').forEach((chip) => {
    const m = chip.getAttribute('data-mode');
    if (m && !existingByMode.has(m)) {
      existingByMode.set(m, chip);
    } else {
      cancelChipExit(chip);
      chip.remove();
    }
  });

  if (!canAnimate) {
    existingByMode.forEach((chip, mode) => {
      cancelChipExit(chip);
      if (!enabledSet.has(mode)) {
        chip.remove();
      } else {
        chip.classList.remove('is-entering', 'is-exiting');
        chip.removeAttribute('aria-hidden');
        const countEl = chip.querySelector('.split-chip-count');
        if (countEl) countEl.textContent = String(Number(modeQuotas?.[mode]) || 0);
      }
    });
    for (const mode of orderedModes) {
      if (!existingByMode.has(mode)) {
        const chip = htmlToElement(buildSplitChipHtml(mode, modeQuotas?.[mode]));
        insertNodeByModeOrder(previewEl, chip, mode, ':scope > .split-chip[data-mode]');
      }
    }
    return;
  }

  // Exit removed chips smoothly
  existingByMode.forEach((chip, mode) => {
    if (enabledSet.has(mode)) return;
    if (chip.classList.contains('is-exiting')) return;
    cancelChipExit(chip);
    chip.classList.remove('is-entering');
    chip.classList.add('is-exiting');
    chip.setAttribute('aria-hidden', 'true');

    const finishExit = () => {
      cancelChipExit(chip);
      if (chip.isConnected && chip.classList.contains('is-exiting')) {
        chip.remove();
      }
    };
    const onEnd = (ev) => {
      if (ev.target === chip && (ev.propertyName === 'opacity' || ev.propertyName === 'transform')) {
        finishExit();
      }
    };
    chip.addEventListener('transitionend', onEnd);
    const timerId = window.setTimeout(finishExit, 220);
    chipExitState.set(chip, { timerId, onEnd });
  });

  // Update surviving / re-entering chips and create entering chips
  const enteringChips = [];
  for (const mode of orderedModes) {
    const count = Number(modeQuotas?.[mode]) || 0;
    const existing = existingByMode.get(mode);
    if (existing) {
      cancelChipExit(existing);
      existing.classList.remove('is-exiting', 'is-entering');
      existing.removeAttribute('aria-hidden');
      const countEl = existing.querySelector('.split-chip-count');
      if (countEl) countEl.textContent = String(count);
    } else {
      const chip = htmlToElement(buildSplitChipHtml(mode, count, 'is-entering'));
      insertNodeByModeOrder(previewEl, chip, mode, ':scope > .split-chip[data-mode]');
      enteringChips.push(chip);
    }
  }

  if (enteringChips.length > 0) {
    void previewEl.offsetWidth;
    enteringChips.forEach((chip) => chip.classList.remove('is-entering'));
  }
}

function htmlToElement(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html.trim();
  return tpl.content.firstElementChild;
}

/* ==================== SETUP VIEW RENDERERS ==================== */

export function topicMatchesLevel(topicLevel, levelFilter) {
  const filter = String(levelFilter || 'all').trim().toLowerCase();
  if (!filter || filter === 'all') return true;
  const parts = String(topicLevel || '')
    .toLowerCase()
    .split(/[\s/–-]+/)
    .filter(Boolean);
  return parts.includes(filter);
}

export function renderTopicsByCategory(
  container,
  { manifest, settings, progress, searchQuery, levelFilter = 'all', expandedCategories = null }
) {
  container.textContent = '';
  if (!manifest || !Array.isArray(manifest.topics)) {
    return { visibleCount: 0, totalCount: 0 };
  }

  const query = String(searchQuery || '').trim().toLowerCase();
  const lvl = String(levelFilter || 'all').trim().toLowerCase();
  const isFiltering = Boolean(query) || lvl !== 'all';
  const selectedSet = new Set(settings.selectedTopics || []);

  const frag = document.createDocumentFragment();
  let visibleCount = 0;

  const categories = Array.isArray(manifest.categories) ? manifest.categories : [];
  for (const cat of categories) {
    const catTopics = manifest.topics.filter((t) => t.category === cat.id);
    const filteredTopics = catTopics.filter((t) => {
      if (!topicMatchesLevel(t.level, lvl)) return false;
      if (!query) return true;
      const hay = `${t.name} ${t.nameVi} ${t.level} ${t.id}`.toLowerCase();
      return hay.includes(query);
    });

    if (filteredTopics.length === 0) continue;
    visibleCount += filteredTopics.length;

    const availCatTopics = catTopics.filter((t) => isTopicAvailableForSettings(t, settings));
    const selectedInCat = availCatTopics.filter((t) => selectedSet.has(t.id)).length;
    const allSelectedInCat = selectedInCat === availCatTopics.length && availCatTopics.length > 0;
    const isOpen = isFiltering
      ? true
      : expandedCategories instanceof Set
      ? expandedCategories.has(cat.id)
      : true;
    const gridId = `cat-grid-${cat.id}`;

    const section = document.createElement('div');
    section.className = `topic-category ${isOpen ? 'is-open' : 'is-collapsed'}${selectedInCat > 0 ? ' has-selected' : ''}`;
    section.setAttribute('data-category', cat.id);
    section.innerHTML = `
      <div class="topic-cat-header ${isOpen ? 'is-open' : 'is-collapsed'}">
        <button
          type="button"
          class="cat-accordion-btn"
          data-action="toggle-cat-accordion"
          data-category="${escapeHtml(cat.id)}"
          aria-expanded="${isOpen ? 'true' : 'false'}"
          aria-controls="${escapeHtml(gridId)}"
        >
          <span class="cat-chevron" aria-hidden="true"><span class="cat-chevron-glyph">${icon('chevron-down', { size: 14 })}</span></span>
          <span class="cat-icon" aria-hidden="true">${categoryIcon(cat.id, { size: 15 })}</span>
          <span class="cat-name-vi">${escapeHtml(cat.nameVi)}</span>
          <span class="cat-name-en">${escapeHtml(cat.name)}</span>
          <span class="cat-count-pill ${selectedInCat > 0 ? 'has-selected' : ''}">${selectedInCat}/${availCatTopics.length}</span>
        </button>
        <button
          type="button"
          class="btn-link-sm ${allSelectedInCat ? 'is-all-selected' : ''}"
          data-action="toggle-category"
          data-category="${escapeHtml(cat.id)}"
          ${availCatTopics.length === 0 ? 'disabled' : ''}
        >
          <span class="cat-select-chip">
            <span class="cat-select-label-full">${allSelectedInCat ? 'Bỏ cả nhóm' : 'Chọn cả nhóm'}</span>
            <span class="cat-select-label-short">${allSelectedInCat ? 'Bỏ hết' : 'Chọn hết'}</span>
          </span>
          <span class="sr-only"> ${escapeHtml(cat.nameVi)}</span>
        </button>
      </div>
      <div id="${escapeHtml(gridId)}" class="topic-grid-collapse ${isOpen ? 'is-open' : ''}" ${isOpen ? '' : 'inert'}>
        <div class="topic-grid-inner">
          <div class="topic-grid"></div>
        </div>
      </div>
    `;

    const grid = section.querySelector('.topic-grid');
    for (const topic of filteredTopics) {
      const isAvail = isTopicAvailableForSettings(topic, settings);
      const isSelected = isAvail && selectedSet.has(topic.id);
      const cov = computeTopicCoverage(topic, progress);
      const st = progress?.topicStats?.[topic.id];
      const hasAcc = st && st.total > 0;
      const accPct = hasAcc ? Math.round((st.correct / st.total) * 100) : null;

      const topicTooltip = isAvail
        ? `${topic.nameVi} (${topic.name}) — Đã luyện ${formatNumber(cov.seen)}/${formatNumber(cov.total)} câu`
        : `${topic.nameVi} (${topic.name}) — Chưa có câu hỏi trong bộ câu hỏi nền tảng gốc`;
      const isWeak = isAvail && accPct !== null && accPct < 60;
      const levelSlug = String(topic.level || 'A1')
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-');
      const cbId = `topic-cb-${topic.id}`;

      const barPct = isAvail ? cov.pct : 0;
      const metaHtml = !isAvail
        ? `<span class="topic-bank-hint topic-unavail-hint">Chưa có câu hỏi</span>`
        : cov.seen === 0
        ? `<span class="topic-bank-hint">Mới</span>`
        : `<span class="topic-seen-text">Đã làm ${formatNumber(cov.seen)}</span>${
            accPct !== null
              ? `<span class="topic-acc-pill ${accPct < 60 ? 'is-low' : accPct >= 80 ? 'is-high' : ''}">${accPct}% đúng</span>`
              : `<span class="topic-bank-hint">${cov.pct}%</span>`
          }`;

      const draftPillHtml =
        topic.status === 'draft'
          ? '<span class="draft-pill">Bản nháp</span>'
          : '';

      const card = htmlToElement(`
        <label class="topic-card ${isSelected ? 'is-selected' : ''} ${isWeak ? 'is-weak-topic' : ''} ${!isAvail ? 'is-disabled' : ''}" data-topic="${escapeHtml(topic.id)}" for="${escapeHtml(cbId)}" title="${escapeHtml(topicTooltip)}" ${!isAvail ? 'aria-disabled="true"' : ''}>
          <input
            type="checkbox"
            id="${escapeHtml(cbId)}"
            name="${escapeHtml(cbId)}"
            class="topic-checkbox sr-only"
            data-action="toggle-topic"
            data-topic="${escapeHtml(topic.id)}"
            ${isSelected ? 'checked' : ''}
            ${!isAvail ? 'disabled' : ''}
          >
          <div class="topic-card-body">
            <div class="topic-card-top">
              <div class="topic-name-en">${escapeHtml(topic.name)}</div>
              <div class="topic-card-pills">
                ${draftPillHtml}
                <span class="level-pill level-${escapeHtml(levelSlug)}">${escapeHtml(topic.level)}</span>
              </div>
            </div>
            <div class="topic-name-vi">${escapeHtml(topic.nameVi)}</div>
            <div class="topic-card-footer">
              <div class="mini-bar" aria-hidden="true">
                <div class="mini-bar-fill" style="width: ${barPct}%"></div>
              </div>
              <div class="topic-meta-row">
                ${metaHtml}
              </div>
            </div>
          </div>
        </label>
      `);
      grid.appendChild(card);
    }

    frag.appendChild(section);
  }

  if (visibleCount === 0) {
    const descParts = [];
    if (query) descParts.push(`từ khóa "<strong>${escapeHtml(searchQuery)}</strong>"`);
    if (lvl !== 'all') descParts.push(`trình độ <strong>${escapeHtml(lvl.toUpperCase())}</strong>`);
    const descHtml =
      descParts.length > 0
        ? `Không tìm thấy chủ đề phù hợp với ${descParts.join(' và ')}.`
        : 'Không tìm thấy chủ đề nào phù hợp.';
    frag.appendChild(
      htmlToElement(`
        <div class="empty-inline empty-inline-stack">
          <div class="empty-inline-msg">
            ${icon('search', { size: 16, className: 'empty-inline-icon' })}
            <span>${descHtml}</span>
          </div>
          <button type="button" class="btn-sec btn-sec-sm" data-action="clear-topic-filters">
            ${icon('x', { size: 14 })}
            <span>Xóa bộ lọc</span>
          </button>
        </div>
      `)
    );
  }

  container.appendChild(frag);
  return { visibleCount, totalCount: manifest.topics.length };
}

export function renderModeCards(container, { settings, manifest, progress }) {
  container.textContent = '';
  const enabledSet = new Set(settings.enabledModes || []);
  const selectedTopics = settings.selectedTopics || [];
  const topicMap = new Map((manifest?.topics || []).map((t) => [t.id, t]));
  const totalContexts = Array.isArray(manifest?.contexts) ? manifest.contexts.length : 10;

  const frag = document.createDocumentFragment();
  for (const mode of MODE_ORDER) {
    const info = MODE_META_VI[mode];
    const isAvail = isModeAvailableForSettings(mode, manifest, settings);
    const isEnabled = isAvail && enabledSet.has(mode);

    let modeAvail = 0;
    let approx = false;
    if (isAvail) {
      for (const tid of selectedTopics) {
        const t = topicMap.get(tid);
        if (!t) continue;
        const est = estimateTopicModePool(t.modes?.[mode], settings, progress, tid, mode, totalContexts);
        modeAvail += est.count;
        if (est.isApprox) approx = true;
      }
    }

    const badgeCls = !isAvail
      ? 'is-unavail'
      : modeAvail === 0 && selectedTopics.length > 0
      ? 'is-zero'
      : '';
    const badgeText = !isAvail
      ? 'Chưa có câu hỏi'
      : selectedTopics.length === 0
      ? 'Chọn chủ đề'
      : `${approx ? '~' : ''}${formatNumber(modeAvail)} câu sẵn sàng`;

    const cbId = `mode-cb-${mode}`;
    const card = htmlToElement(`
      <label class="mode-card ${isEnabled ? 'is-selected' : ''} ${!isAvail ? 'is-disabled' : ''}" data-mode="${escapeHtml(mode)}" for="${escapeHtml(cbId)}" ${!isAvail ? 'aria-disabled="true"' : ''}>
        <input
          type="checkbox"
          id="${escapeHtml(cbId)}"
          name="${escapeHtml(cbId)}"
          class="mode-checkbox sr-only"
          data-action="toggle-mode"
          data-mode="${escapeHtml(mode)}"
          ${isEnabled ? 'checked' : ''}
          ${!isAvail ? 'disabled' : ''}
        >
        <div class="mode-card-icon" aria-hidden="true">${modeIcon(mode, { size: 22 })}</div>
        <div class="mode-card-content">
          <div class="mode-card-title">${escapeHtml(info.label)}</div>
          <div class="mode-card-en">${escapeHtml(info.en)}</div>
          <div class="mode-card-desc">${escapeHtml(info.desc)}</div>
          <span class="mode-avail-badge ${badgeCls}">
            ${badgeText}
          </span>
        </div>
      </label>
    `);
    frag.appendChild(card);
  }

  container.appendChild(frag);
}

export function buildCountRowSlotElement(mode, rawVal = 10) {
  const info = MODE_META_VI[mode];
  if (!info) return null;
  const val = Math.max(1, Math.min(200, Math.round(Number(rawVal) || 10)));
  const numId = `per-mode-num-${mode}`;

  return htmlToElement(`
    <div class="count-row-slot" data-mode="${escapeHtml(mode)}">
      <div class="count-row-clip">
        <div class="count-row" data-mode="${escapeHtml(mode)}">
          <label class="count-mode-name" for="${escapeHtml(numId)}">
            <span class="count-mode-icon" aria-hidden="true">${modeIcon(mode, { size: 16 })}</span>
            <strong>${escapeHtml(info.label)}</strong>
          </label>
          <div class="count-stepper" role="group" aria-label="Điều chỉnh số câu ${escapeHtml(info.label)}">
            <button
              type="button"
              class="stepper-btn stepper-dec"
              data-action="count-step"
              data-count-scope="per_mode"
              data-mode="${escapeHtml(mode)}"
              data-delta="-5"
              aria-label="Giảm 5 câu ${escapeHtml(info.label)}"
              ${val <= 1 ? 'disabled' : ''}
            >${icon('minus', { size: 16, strokeWidth: 2.3 })}</button>
            <input
              type="number"
              inputmode="numeric"
              id="${escapeHtml(numId)}"
              name="${escapeHtml(numId)}"
              class="num-input stepper-input"
              min="1"
              max="200"
              step="1"
              value="${val}"
              aria-label="Số câu ${escapeHtml(info.label)}"
              data-action="per-mode-input"
              data-mode="${escapeHtml(mode)}"
            >
            <button
              type="button"
              class="stepper-btn stepper-inc"
              data-action="count-step"
              data-count-scope="per_mode"
              data-mode="${escapeHtml(mode)}"
              data-delta="5"
              aria-label="Tăng 5 câu ${escapeHtml(info.label)}"
              ${val >= 200 ? 'disabled' : ''}
            >${icon('plus', { size: 16, strokeWidth: 2.3 })}</button>
          </div>
        </div>
      </div>
    </div>
  `);
}

export function renderCountControls(container, { settings, modeQuotas }) {
  if (!container) return;
  container.textContent = '';
  const enabledModes = MODE_ORDER.filter((m) => (settings.enabledModes || []).includes(m));
  const isEmpty = enabledModes.length === 0;
  const frag = document.createDocumentFragment();

  if (settings.countMode === 'per_mode') {
    const view = document.createElement('div');
    view.className = 'count-panel-view count-panel-per-mode';
    view.setAttribute('data-count-view', 'per_mode');

    const list = document.createElement('div');
    list.className = 'per-mode-grid';
    for (const mode of enabledModes) {
      const slot = buildCountRowSlotElement(mode, settings.perModeCounts?.[mode]);
      if (slot) list.appendChild(slot);
    }
    view.appendChild(list);

    const emptyCollapse = htmlToElement(`
      <div class="field-collapse count-empty-collapse ${isEmpty ? 'is-open' : ''}" ${isEmpty ? 'aria-hidden="false"' : 'aria-hidden="true" inert'}>
        <div class="field-collapse-inner">
          <div class="empty-inline">Hãy bật ít nhất 1 thể loại bài tập để chỉnh số câu.</div>
        </div>
      </div>
    `);
    view.appendChild(emptyCollapse);

    const hintCollapse = htmlToElement(`
      <div class="field-collapse count-hint-collapse ${isEmpty ? '' : 'is-open'}" ${isEmpty ? 'aria-hidden="true" inert' : 'aria-hidden="false"'}>
        <div class="field-collapse-inner">
          <p class="count-stepper-hint">Nhấn − / + để tăng giảm 5 câu, hoặc chạm vào số để nhập trực tiếp.</p>
        </div>
      </div>
    `);
    view.appendChild(hintCollapse);
    frag.appendChild(view);
  } else {
    const val = Math.max(1, Math.min(800, Math.round(Number(settings.totalCount) || 20)));
    const subCount = enabledModes.length > 0 ? enabledModes.length : 1;

    frag.appendChild(
      htmlToElement(`
        <div class="count-panel-view count-panel-total" data-count-view="total">
          <div class="field-collapse count-total-collapse ${isEmpty ? '' : 'is-open'}" ${isEmpty ? 'aria-hidden="true" inert' : 'aria-hidden="false"'}>
            <div class="field-collapse-inner">
              <div class="total-count-box">
                <div class="count-row count-row-total">
                  <label class="count-mode-name count-total-label" for="total-count-num">
                    <strong>Tổng số câu tối đa</strong>
                    <small class="count-total-sub">Chia đều cho ${subCount} dạng</small>
                  </label>
                  <div class="count-stepper" role="group" aria-label="Điều chỉnh tổng số câu tối đa">
                    <button
                      type="button"
                      class="stepper-btn stepper-dec"
                      data-action="count-step"
                      data-count-scope="total"
                      data-delta="-5"
                      aria-label="Giảm 5 câu tổng số"
                      ${val <= 1 ? 'disabled' : ''}
                    >${icon('minus', { size: 16, strokeWidth: 2.3 })}</button>
                    <input
                      type="number"
                      inputmode="numeric"
                      id="total-count-num"
                      name="total-count-num"
                      class="num-input stepper-input"
                      min="1"
                      max="800"
                      step="1"
                      value="${val}"
                      aria-label="Tổng số câu tối đa"
                      data-action="total-count-input"
                    >
                    <button
                      type="button"
                      class="stepper-btn stepper-inc"
                      data-action="count-step"
                      data-count-scope="total"
                      data-delta="5"
                      aria-label="Tăng 5 câu tổng số"
                      ${val >= 800 ? 'disabled' : ''}
                    >${icon('plus', { size: 16, strokeWidth: 2.3 })}</button>
                  </div>
                </div>
                <div class="split-preview">${renderSplitPreviewHtml(enabledModes, modeQuotas)}</div>
              </div>
              <p class="count-stepper-hint">Nhấn − / + để tăng giảm 5 câu, hoặc chạm vào số để nhập trực tiếp.</p>
            </div>
          </div>
          <div class="field-collapse count-empty-collapse ${isEmpty ? 'is-open' : ''}" ${isEmpty ? 'aria-hidden="false"' : 'aria-hidden="true" inert'}>
            <div class="field-collapse-inner">
              <div class="empty-inline">Hãy bật ít nhất 1 thể loại bài tập để chỉnh số câu.</div>
            </div>
          </div>
        </div>
      `)
    );
  }

  container.appendChild(frag);
}

export function syncPerModeCountControls(container, { settings, animate = true }) {
  if (!container) return false;
  const view = container.querySelector('.count-panel-per-mode');
  const grid = view?.querySelector('.per-mode-grid');
  if (!view || !grid) return false;

  const enabledModes = MODE_ORDER.filter((m) => (settings.enabledModes || []).includes(m));
  const enabledSet = new Set(enabledModes);
  const isEmpty = enabledModes.length === 0;

  const emptyCollapse = view.querySelector('.count-empty-collapse');
  const hintCollapse = view.querySelector('.count-hint-collapse');
  setFieldCollapseState(emptyCollapse, isEmpty);
  setFieldCollapseState(hintCollapse, !isEmpty);

  const canAnimate = Boolean(
    animate &&
      !prefersReducedMotion() &&
      grid.isConnected &&
      grid.getBoundingClientRect().width > 0
  );

  // Deduplicate existing slots cleanly
  const existingByMode = new Map();
  grid.querySelectorAll(':scope > .count-row-slot[data-mode]').forEach((slot) => {
    const mode = slot.getAttribute('data-mode');
    if (mode && !existingByMode.has(mode)) {
      existingByMode.set(mode, slot);
    } else {
      cancelSlotExit(slot);
      cancelSlotFlip(slot);
      slot.remove();
    }
  });

  if (!canAnimate) {
    cancelGridHeightAnim(grid);
    grid.style.height = '';
    grid.style.transition = '';
    grid.querySelectorAll(':scope > .count-row-ghost').forEach(removeGhostNow);

    existingByMode.forEach((slot, mode) => {
      cancelSlotExit(slot);
      cancelSlotFlip(slot);
      slot.style.transition = '';
      slot.style.transform = '';
      if (!enabledSet.has(mode)) {
        slot.remove();
      } else {
        slot.classList.remove('is-entering', 'is-exiting', 'is-grid-enter');
        slot.removeAttribute('inert');
        slot.removeAttribute('aria-hidden');
        syncSlotControls(slot, settings.perModeCounts?.[mode]);
      }
    });

    for (const mode of enabledModes) {
      if (!existingByMode.has(mode)) {
        const slot = buildCountRowSlotElement(mode, settings.perModeCounts?.[mode]);
        if (slot) insertNodeByModeOrder(grid, slot, mode, ':scope > .count-row-slot[data-mode]');
      }
    }
    return true;
  }

  const singleCol = isSingleColumnPerModeGrid(grid);

  if (singleCol) {
    // Clear any leftover desktop height/ghost state cleanly
    cancelGridHeightAnim(grid);
    grid.style.height = '';
    grid.style.transition = '';
    grid.querySelectorAll(':scope > .count-row-ghost').forEach(removeGhostNow);

    // 1. Mark removed slots as exiting (0fr + opacity 0 + margin-bottom 0)
    existingByMode.forEach((slot, mode) => {
      if (enabledSet.has(mode)) return;
      cancelSlotFlip(slot);
      slot.style.transition = '';
      slot.style.transform = '';
      if (slot.classList.contains('is-exiting')) return;

      cancelSlotExit(slot);
      slot.classList.remove('is-entering', 'is-grid-enter');
      slot.classList.add('is-exiting');
      slot.setAttribute('aria-hidden', 'true');
      slot.setAttribute('inert', '');

      const finishExit = () => {
        cancelSlotExit(slot);
        if (slot.isConnected && slot.classList.contains('is-exiting')) {
          slot.remove();
        }
      };
      const onEnd = (ev) => {
        if (ev.target === slot && ev.propertyName === 'grid-template-rows') {
          finishExit();
        }
      };
      slot.addEventListener('transitionend', onEnd);
      const timerId = window.setTimeout(finishExit, 270);
      slotExitState.set(slot, { timerId, onEnd });
    });

    // 2. Re-open mid-exit or update surviving slots; insert newly added slots collapsed
    const enteringSlots = [];
    for (const mode of enabledModes) {
      const existing = existingByMode.get(mode);
      if (existing) {
        cancelSlotExit(existing);
        cancelSlotFlip(existing);
        existing.style.transition = '';
        existing.style.transform = '';
        existing.classList.remove('is-exiting', 'is-entering', 'is-grid-enter');
        existing.removeAttribute('inert');
        existing.removeAttribute('aria-hidden');
        syncSlotControls(existing, settings.perModeCounts?.[mode]);
      } else {
        const slot = buildCountRowSlotElement(mode, settings.perModeCounts?.[mode]);
        if (slot) {
          slot.classList.add('is-entering');
          insertNodeByModeOrder(grid, slot, mode, ':scope > .count-row-slot[data-mode]');
          enteringSlots.push(slot);
        }
      }
    }

    if (enteringSlots.length > 0) {
      void grid.offsetHeight;
      enteringSlots.forEach((slot) => slot.classList.remove('is-entering'));
    }
    return true;
  }

  /* ---- Desktop Multi-Column (2-col): Floating Ghosts + FLIP Siblings + Smooth Height ---- */
  cancelGridHeightAnim(grid);
  const prevH = grid.getBoundingClientRect().height;
  const gridRect = grid.getBoundingClientRect();

  // Snapshot live rendered rects BEFORE clearing any in-flight FLIP transforms
  const firstRects = new Map();
  existingByMode.forEach((slot, mode) => {
    cancelSlotExit(slot);
    cancelSlotFlip(slot);
    if (!slot.classList.contains('is-exiting')) {
      firstRects.set(mode, slot.getBoundingClientRect());
    }
    slot.style.transition = 'none';
    slot.style.transform = '';
  });

  // Spawn floating ghosts for exiting modes and remove real slots immediately from grid flow
  const newGhosts = [];
  existingByMode.forEach((slot, mode) => {
    if (enabledSet.has(mode)) return;
    const rect = firstRects.get(mode);
    slot.remove();
    if (rect && rect.width > 0 && rect.height > 0) {
      const ghost = createFloatingGhost(slot, mode, rect, gridRect);
      grid.appendChild(ghost);
      newGhosts.push(ghost);
    }
  });

  // Update surviving slots and insert newly entering slots in MODE_ORDER
  const survivingSlots = [];
  const enteringSlots = [];
  for (const mode of enabledModes) {
    // Remove any stale floating ghost for a mode being re-added
    grid
      .querySelectorAll(`:scope > .count-row-ghost[data-ghost-mode="${CSS.escape(mode)}"]`)
      .forEach(removeGhostNow);

    const existing = existingByMode.get(mode);
    if (existing) {
      existing.classList.remove('is-exiting', 'is-entering', 'is-grid-enter');
      existing.removeAttribute('inert');
      existing.removeAttribute('aria-hidden');
      syncSlotControls(existing, settings.perModeCounts?.[mode]);
      survivingSlots.push({ mode, slot: existing });
    } else {
      const slot = buildCountRowSlotElement(mode, settings.perModeCounts?.[mode]);
      if (slot) {
        slot.classList.add('is-grid-enter');
        insertNodeByModeOrder(grid, slot, mode, ':scope > .count-row-slot[data-mode]');
        enteringSlots.push(slot);
      }
    }
  }

  // Ensure exact MODE_ORDER for real slots without disturbing focused elements unnecessarily
  const orderedSlots = enabledModes
    .map((m) => grid.querySelector(`:scope > .count-row-slot[data-mode="${CSS.escape(m)}"]`))
    .filter(Boolean);
  for (let i = 0; i < orderedSlots.length; i += 1) {
    const desired = orderedSlots[i];
    const currentSlots = [...grid.querySelectorAll(':scope > .count-row-slot[data-mode]')];
    if (currentSlots[i] !== desired) {
      grid.insertBefore(desired, currentSlots[i] || null);
    }
  }

  // Measure natural target height & last rects of surviving slots
  grid.style.transition = 'none';
  grid.style.height = 'auto';
  const nextH = grid.getBoundingClientRect().height;
  const heightChanged = Math.abs(prevH - nextH) > 1;

  const flipTargets = [];
  for (const { mode, slot } of survivingSlots) {
    const first = firstRects.get(mode);
    const last = slot.getBoundingClientRect();
    if (first) {
      const dx = first.left - last.left;
      const dy = first.top - last.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        slot.style.transition = 'none';
        slot.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        flipTargets.push(slot);
        continue;
      }
    }
    slot.style.transition = '';
    slot.style.transform = '';
  }

  if (heightChanged) {
    grid.style.height = `${prevH}px`;
  } else {
    grid.style.height = '';
    grid.style.transition = '';
  }

  // Single layout commit before starting transitions
  if (newGhosts.length > 0 || enteringSlots.length > 0 || flipTargets.length > 0 || heightChanged) {
    void grid.offsetHeight;
  }

  // Play ghost exits
  for (const ghost of newGhosts) {
    ghost.classList.add('is-exiting-float');
    const finishGhost = () => removeGhostNow(ghost);
    const onEnd = (ev) => {
      if (ev.target === ghost && (ev.propertyName === 'opacity' || ev.propertyName === 'transform')) {
        finishGhost();
      }
    };
    ghost.addEventListener('transitionend', onEnd);
    const timerId = window.setTimeout(finishGhost, 240);
    ghostExitState.set(ghost, { timerId, onEnd });
  }

  // Play entering slots
  for (const slot of enteringSlots) {
    slot.classList.remove('is-grid-enter');
  }

  // Play FLIP transitions on surviving slots
  for (const slot of flipTargets) {
    slot.style.transition = 'transform 230ms var(--ease-out-expo)';
    slot.style.transform = 'translate3d(0, 0, 0)';
    const finishFlip = () => {
      cancelSlotFlip(slot);
      slot.style.transition = '';
      slot.style.transform = '';
    };
    const onEnd = (ev) => {
      if (ev.target === slot && ev.propertyName === 'transform') {
        finishFlip();
      }
    };
    slot.addEventListener('transitionend', onEnd);
    const timerId = window.setTimeout(finishFlip, 270);
    slotFlipState.set(slot, { timerId, onEnd });
  }

  // Play smooth grid height animation
  if (heightChanged) {
    grid.style.transition = 'height 230ms var(--ease-out-expo)';
    grid.style.height = `${nextH}px`;
    const finishHeight = () => {
      cancelGridHeightAnim(grid);
      grid.style.height = '';
      grid.style.transition = '';
    };
    const onEnd = (ev) => {
      if (ev.target === grid && ev.propertyName === 'height') {
        finishHeight();
      }
    };
    grid.addEventListener('transitionend', onEnd);
    const timerId = window.setTimeout(finishHeight, 270);
    gridHeightState.set(grid, { timerId, onEnd });
  }

  return true;
}

export function syncTotalCountControls(container, { settings, modeQuotas, animate = true }) {
  if (!container) return false;
  const view = container.querySelector('.count-panel-total');
  if (!view) return false;

  const enabledModes = MODE_ORDER.filter((m) => (settings.enabledModes || []).includes(m));
  const isEmpty = enabledModes.length === 0;
  const val = Math.max(1, Math.min(800, Math.round(Number(settings.totalCount) || 20)));

  const totalCollapse = view.querySelector('.count-total-collapse');
  const emptyCollapse = view.querySelector('.count-empty-collapse');
  setFieldCollapseState(totalCollapse, !isEmpty);
  setFieldCollapseState(emptyCollapse, isEmpty);

  const subEl = view.querySelector('.count-total-sub');
  if (subEl && !isEmpty) {
    subEl.textContent = `Chia đều cho ${enabledModes.length} dạng`;
  }

  const input = view.querySelector('#total-count-num');
  if (input && document.activeElement !== input) {
    input.value = String(val);
  }
  const decBtn = view.querySelector('.stepper-dec');
  const incBtn = view.querySelector('.stepper-inc');
  if (decBtn) decBtn.disabled = val <= 1;
  if (incBtn) incBtn.disabled = val >= 800;

  const preview = view.querySelector('.split-preview');
  if (preview) {
    syncSplitPreview(preview, enabledModes, modeQuotas, { animate });
  }
  return true;
}

export function syncCountControls(container, { settings, modeQuotas, animate = true }) {
  if (!container) return;
  const currentViewEl = container.querySelector(':scope > .count-panel-view');
  const currentMode = currentViewEl?.getAttribute('data-count-view') || null;
  const targetMode = settings.countMode === 'total' ? 'total' : 'per_mode';

  if (currentMode === targetMode) {
    if (targetMode === 'per_mode') {
      if (syncPerModeCountControls(container, { settings, animate })) return;
    } else if (syncTotalCountControls(container, { settings, modeQuotas, animate })) {
      return;
    }
  }

  const isTabSwitch = currentMode !== null && currentMode !== targetMode;
  renderCountControls(container, { settings, modeQuotas });
  if (isTabSwitch && animate) {
    const nextView = container.querySelector(':scope > .count-panel-view');
    triggerCountPanelEnter(nextView);
  }
}

export function renderContextPills(container, { manifest, settings }) {
  container.textContent = '';
  const contexts = Array.isArray(manifest?.contexts) ? manifest.contexts : [];
  const selectedSet = new Set(settings.selectedContexts || []);
  const isAll = selectedSet.size === 0;

  const frag = document.createDocumentFragment();
  frag.appendChild(
    htmlToElement(`
      <button
        type="button"
        class="filter-pill ${isAll ? 'is-active' : ''}"
        data-action="clear-contexts"
        aria-pressed="${isAll ? 'true' : 'false'}"
      >Tất cả (${contexts.length})</button>
    `)
  );

  for (const ctx of contexts) {
    const active = selectedSet.has(ctx.id);
    frag.appendChild(
      htmlToElement(`
        <button
          type="button"
          class="filter-pill ${active ? 'is-active' : ''}"
          data-action="toggle-context"
          data-context="${escapeHtml(ctx.id)}"
          aria-pressed="${active ? 'true' : 'false'}"
          title="${escapeHtml(ctx.name)}"
        >${escapeHtml(ctx.nameVi)}</button>
      `)
    );
  }

  container.appendChild(frag);
}

export function renderSummaryBar(container, { summary, settings }) {
  container.textContent = '';
  const {
    topicCount,
    modeCount,
    plannedTotal,
    unseenRemaining,
    errorMsg,
    warnings,
  } = summary;

  const box = htmlToElement(`
    <div class="summary-bar-inner">
      <div class="summary-stats">
        <div class="summary-stat">
          <span class="summary-stat-val">${topicCount}</span>
          <span class="summary-stat-lbl">Chủ đề</span>
        </div>
        <div class="summary-stat">
          <span class="summary-stat-val">${modeCount}</span>
          <span class="summary-stat-lbl">Thể loại</span>
        </div>
        <div class="summary-stat">
          <span class="summary-stat-val">${formatNumber(plannedTotal)}</span>
          <span class="summary-stat-lbl">Số câu</span>
        </div>
        <div class="summary-stat">
          <span class="summary-stat-val">${formatNumber(unseenRemaining)}</span>
          <span class="summary-stat-lbl">Câu mới</span>
        </div>
      </div>
      ${
        errorMsg
          ? `<div class="summary-alert is-error" role="alert">${icon('alert-triangle', { size: 16 })}<span>${escapeHtml(errorMsg)}</span></div>`
          : ''
      }
      ${
        !errorMsg && warnings.length > 0
          ? `<div class="summary-alert is-warn">${icon('lightbulb', { size: 16 })}<span>${warnings.map((w) => escapeHtml(w)).join(' · ')}</span></div>`
          : ''
      }
      ${
        !errorMsg && plannedTotal > 40 && settings.viewMode !== 'focus'
          ? `<div class="summary-alert is-tip">${icon('sparkles', { size: 16 })}<span>Đề dài (${plannedTotal} câu) — gợi ý chọn hiển thị <strong>Từng câu</strong> ở Bước 2 để làm bài đỡ mỏi mắt.</span></div>`
          : ''
      }
    </div>
  `);
  container.appendChild(box);
}

/* ==================== PROMPT & DIALOGUE FORMATTERS ==================== */

function renderTextWithBlank(rawText, blankText = null, mode = 'mc') {
  const parts = String(rawText || '').split('____');
  if (parts.length === 1) return escapeHtml(rawText);

  const blankHtml = blankText
    ? `<span class="inline-blank is-filled">${escapeHtml(blankText)}</span><span class="sr-only blank-sr hidden">chỗ trống</span>`
    : `<span class="inline-blank ${mode === 'fill' ? 'is-fill-blank' : ''}" aria-hidden="true">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</span><span class="sr-only blank-sr">chỗ trống</span>`;

  return parts.map((p) => escapeHtml(p)).join(blankHtml);
}

function renderDialogueOrPrompt(rawText, blankText = null, mode = 'mc') {
  const text = String(rawText || '');
  if (isMiniDialogue({ q: text })) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const rows = lines
      .map((line) => {
        const m = line.match(/^\s*([AB]):\s*(.*)$/);
        if (m) {
          const speaker = m[1];
          const body = renderTextWithBlank(m[2], blankText, mode);
          return `
            <div class="dialogue-line dialogue-${speaker.toLowerCase()}">
              <span class="speaker-pill speaker-${speaker.toLowerCase()}"><span class="sr-only">Người nói </span>${speaker}</span>
              <span class="dialogue-bubble">${body}</span>
            </div>
          `;
        }
        return `<div class="dialogue-line"><span class="dialogue-bubble">${renderTextWithBlank(line, blankText, mode)}</span></div>`;
      })
      .join('');
    return `<div class="dialogue-box">${rows}</div>`;
  }
  return `<div class="q-prompt-text">${renderTextWithBlank(text, blankText, mode)}</div>`;
}

function renderMultilineTranslation(trans) {
  const text = String(trans || '').trim();
  if (!text) return '';
  if (/^\s*A:\s+/m.test(text) && /\r?\n\s*B:\s+/m.test(text)) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    return lines
      .map((line) => {
        const m = line.match(/^\s*([AB]):\s*(.*)$/);
        if (m) {
          return `<div class="trans-line"><span class="trans-speaker">${escapeHtml(m[1])}:</span> ${escapeHtml(m[2])}</div>`;
        }
        return `<div class="trans-line">${escapeHtml(line)}</div>`;
      })
      .join('');
  }
  return `<span>${escapeHtml(text)}</span>`;
}

/**
 * Safely parses Error Identification `[A:...]...[D:...]` into clickable inline underlined buttons.
 * Zero raw interpolation of JSON text!
 */
function renderErrorSentence(item, selectedIdx, gradeResult, isLocked) {
  const raw = String(item.q || '');
  const regex = /\[([A-D]):([^\]]+)\]/g;
  let lastIdx = 0;
  let match;
  const parts = [];

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      parts.push(escapeHtml(raw.slice(lastIdx, match.index)));
    }
    const letter = match[1];
    const slotText = match[2];
    const idx = LETTERS.indexOf(letter);

    let stateCls = '';
    if (gradeResult) {
      if (idx === gradeResult.expectedIndex) {
        stateCls = 'is-correct';
      } else if (idx === selectedIdx && !gradeResult.correct) {
        stateCls = 'is-wrong';
      }
    } else if (idx === selectedIdx) {
      stateCls = 'is-selected';
    }

    parts.push(
      `<button type="button" class="err-slot ${stateCls}" data-action="select-option" data-qid="${escapeHtml(item.id)}" data-idx="${idx}" ${isLocked ? 'disabled' : ''} aria-pressed="${idx === selectedIdx ? 'true' : 'false'}"><span class="err-slot-tag">(${escapeHtml(letter)})</span><span class="err-slot-text">${escapeHtml(slotText)}</span></button>`
    );
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < raw.length) {
    parts.push(escapeHtml(raw.slice(lastIdx)));
  }

  return `<div class="error-sentence">${parts.join('')}</div>`;
}

/* ==================== QUESTION CARD RENDERER ==================== */

function renderFeedbackHtml(item, gradeResult, settings) {
  if (!gradeResult) return '';

  let statusCls = 'feedback-wrong';
  let statusIconHtml = icon('x-circle', { size: 19 });
  let statusTitle = 'Chưa đúng';

  if (gradeResult.correct) {
    statusCls = 'feedback-correct';
    statusIconHtml = icon('check-circle-2', { size: 19 });
    statusTitle = 'Chính xác!';
  } else if (gradeResult.unanswered) {
    statusCls = 'feedback-skipped';
    statusIconHtml = icon('circle-dashed', { size: 19 });
    statusTitle = 'Chưa trả lời (bỏ trống)';
  }

  let answerHtml = '';
  if (item.type === 'mc') {
    if (!gradeResult.correct) {
      const opts = item.displayOpts || item.opts || [];
      const correctText = opts[gradeResult.expectedIndex] ?? '';
      answerHtml = `<div class="fb-answer">Đáp án đúng: <strong>${escapeHtml(gradeResult.expectedLetter)}. ${escapeHtml(correctText)}</strong></div>`;
    }
  } else if (item.type === 'error') {
    const opts = item.displayOpts || item.opts || [];
    const wrongSeg = opts[gradeResult.expectedIndex] ?? '';
    answerHtml = `
      <div class="fb-error-fix">
        <div class="fb-fix-row">
          <span class="fb-fix-label">Sửa lỗi (${escapeHtml(gradeResult.expectedLetter)}):</span>
          <span class="err-wrong-strike">${escapeHtml(wrongSeg)}</span>
          <span class="err-arrow" aria-hidden="true">→</span>
          <span class="err-right-pill">${escapeHtml(item.correction || '')}</span>
        </div>
        ${
          item.correctedSentence
            ? `<div class="fb-corrected-sentence"><strong>Câu đúng:</strong> ${escapeHtml(item.correctedSentence)}</div>`
            : ''
        }
      </div>
    `;
  } else if (item.type === 'order') {
    if (!gradeResult.correct) {
      answerHtml = `<div class="fb-answer">Câu đúng: <strong>${escapeHtml(item.a)}</strong></div>`;
    }
    if (Array.isArray(item.altAnswers) && item.altAnswers.length > 0) {
      answerHtml += `<div class="fb-alt">Cách sắp xếp khác hợp lệ: ${item.altAnswers.map((a) => `<code>${escapeHtml(a)}</code>`).join(' · ')}</div>`;
    }
  } else if (item.type === 'fill') {
    if (!gradeResult.correct) {
      answerHtml = `<div class="fb-answer">Đáp án đúng: <strong>${escapeHtml(item.a)}</strong></div>`;
    }
    if (Array.isArray(item.altAnswers) && item.altAnswers.length > 0) {
      answerHtml += `<div class="fb-alt">Đáp án tương đương: ${item.altAnswers.map((a) => `<code>${escapeHtml(a)}</code>`).join(' · ')}</div>`;
    }
  }

  const expHtml =
    settings.showExplanation && item.exp
      ? `<div class="fb-exp"><span class="fb-label">${icon('book-open', { size: 14 })}<strong>Giải thích:</strong></span> ${escapeHtml(item.exp)}</div>`
      : '';

  const transHtml = item.trans
    ? `<div class="fb-trans"><span class="fb-label">${icon('languages', { size: 14 })}<strong>Dịch nghĩa:</strong></span> ${renderMultilineTranslation(item.trans)}</div>`
    : '';

  const tipHtml =
    settings.showSpeakingTip && item.tip
      ? `<div class="fb-tip"><span class="fb-tip-badge">${icon('lightbulb', { size: 14 })}<span>Mẹo phát âm &amp; sử dụng:</span></span> ${escapeHtml(item.tip)}</div>`
      : '';

  return `
    <div class="feedback-box ${statusCls}" role="status">
      <div class="fb-header" tabindex="-1">
        <span class="fb-icon" aria-hidden="true">${statusIconHtml}</span>
        <span class="fb-title">${escapeHtml(statusTitle)}</span>
      </div>
      ${answerHtml}
      ${expHtml}
      ${transHtml}
      ${tipHtml}
    </div>
  `;
}

export function buildQuestionCardElement({
  item,
  number,
  total,
  answer,
  gradeResult,
  settings,
  topicMap,
  contextMap,
  isGraded,
}) {
  const isRevealed = Boolean(gradeResult);
  const isLocked = isGraded || isRevealed;
  const modeInfo = MODE_META_VI[item.type] || { icon: 'help-circle', label: item.type };
  const diffInfo = DIFF_META_VI[item.difficulty] || DIFF_META_VI.medium;
  const topicMeta = topicMap.get(item.tag);
  const ctxMeta = contextMap.get(item.context);

  const showTopic =
    settings.showTopicTag === 'always' ||
    (settings.showTopicTag === 'after_grade' && isRevealed);
  const showCtx =
    settings.showContextTag === 'always' ||
    (settings.showContextTag === 'after_grade' && isRevealed);

  const pills = [];
  pills.push(
    `<span class="q-badge badge-mode">${modeIcon(item.type, { size: 12 })}<span>${escapeHtml(modeInfo.label)}</span></span>`
  );
  if (settings.showDifficulty) {
    pills.push(
      `<span class="q-badge ${diffInfo.cls}">${escapeHtml(diffInfo.label)} · ${escapeHtml(diffInfo.cefr)}</span>`
    );
  }
  if (isMiniDialogue(item)) {
    pills.push(
      `<span class="q-badge badge-dialogue">${icon('message-circle', { size: 12 })}<span>Hội thoại</span></span>`
    );
  }
  if (showTopic && topicMeta) {
    pills.push(
      `<span class="q-badge badge-topic">${topicIcon(topicMeta.id, { size: 12, iconName: topicMeta.icon })}<span>${escapeHtml(topicMeta.nameVi)}</span></span>`
    );
  }
  if (showCtx && ctxMeta) {
    pills.push(`<span class="q-badge badge-ctx">${escapeHtml(ctxMeta.nameVi)}</span>`);
  }

  let cardStateCls = '';
  if (gradeResult) {
    cardStateCls = gradeResult.correct
      ? 'card-correct'
      : gradeResult.unanswered
      ? 'card-skipped'
      : 'card-wrong';
  }

  const transHintHtml =
    settings.showTranslationHint && !isRevealed && item.trans
      ? `<div class="q-trans-hint"><span class="fb-label">${icon('languages', { size: 14 })}<em>Gợi ý nghĩa:</em></span> ${renderMultilineTranslation(item.trans)}</div>`
      : '';

  let bodyHtml = '';

  if (item.type === 'mc') {
    const selectedIdx = typeof answer === 'number' ? answer : null;
    const opts = item.displayOpts || item.opts || [];
    const hints = item.displayOptHints || item.optHints || null;
    const blankPreview = selectedIdx !== null ? opts[selectedIdx] : null;
    const showHints = Boolean(hints && (settings.showWordTypeHints || isRevealed));

    const optButtons = opts
      .map((optText, idx) => {
        let cls = '';
        if (gradeResult) {
          if (idx === gradeResult.expectedIndex) cls = 'is-correct';
          else if (idx === selectedIdx && !gradeResult.correct) cls = 'is-wrong';
          else cls = 'is-dim';
        } else if (idx === selectedIdx) {
          cls = 'is-selected';
        }
        const hintRaw = showHints && hints[idx] ? hints[idx] : '';
        const hintDisplay = POS_VI[hintRaw.toLowerCase()] || hintRaw;
        return `
          <button
            type="button"
            class="choice-btn ${cls}"
            data-action="select-option"
            data-qid="${escapeHtml(item.id)}"
            data-idx="${idx}"
            ${isLocked ? 'disabled' : ''}
            aria-pressed="${idx === selectedIdx ? 'true' : 'false'}"
          >
            <span class="choice-letter">${LETTERS[idx]}</span>
            <span class="choice-text">${escapeHtml(optText)}</span>
            ${hintDisplay ? `<span class="pos-pill">${escapeHtml(hintDisplay)}</span>` : ''}
          </button>
        `;
      })
      .join('');

    bodyHtml = `
      ${renderDialogueOrPrompt(item.q, blankPreview, 'mc')}
      ${transHintHtml}
      <div class="choice-grid">${optButtons}</div>
    `;
  } else if (item.type === 'order') {
    const tokens = item.displayTokens || item.tokens || [];
    const placedIndices = Array.isArray(answer) ? answer : [];
    const placedSet = new Set(placedIndices);
    const chipStateCls = gradeResult
      ? gradeResult.correct
        ? 'is-chip-correct'
        : 'is-chip-wrong'
      : '';

    const placedHtml =
      placedIndices.length === 0
        ? `<span class="reorder-placeholder">Chạm vào các từ bên dưới theo đúng thứ tự...</span>`
        : placedIndices
            .map((tokIdx, pos) => {
              const word = tokens[tokIdx] ?? '';
              return `<button type="button" class="word-chip in-answer ${chipStateCls}" data-action="order-remove" data-qid="${escapeHtml(item.id)}" data-pos="${pos}" aria-label="Bỏ từ &quot;${escapeHtml(word)}&quot;" ${isLocked ? 'disabled' : ''}>${escapeHtml(word)}</button>`;
            })
            .join('');

    const bankHtml = tokens
      .map((word, tokIdx) => {
        const used = placedSet.has(tokIdx);
        return `<button type="button" class="word-chip ${used ? 'is-used' : ''}" data-action="order-add" data-qid="${escapeHtml(item.id)}" data-idx="${tokIdx}" aria-label="Thêm từ &quot;${escapeHtml(word)}&quot;" ${isLocked || used ? 'disabled' : ''}>${escapeHtml(word)}</button>`;
      })
      .join('');

    const isOrderReady = tokens.length > 0 && placedIndices.length === tokens.length;
    const instantBtn =
      settings.feedbackMode === 'instant' && !isLocked
        ? `<button type="button" class="btn-instant-check ${isOrderReady ? 'is-ready' : ''}" data-action="instant-check" data-qid="${escapeHtml(item.id)}" ${placedIndices.length === 0 ? 'disabled' : ''}>${icon('check', { size: 15, strokeWidth: 2.3 })}<span>Kiểm tra câu này</span></button>`
        : '';

    const areaStateCls = gradeResult
      ? gradeResult.correct
        ? 'is-correct'
        : gradeResult.unanswered
        ? ''
        : 'is-wrong'
      : '';

    bodyHtml = `
      <div class="order-instruction">Sắp xếp các từ thành câu tiếng Anh tự nhiên:</div>
      ${transHintHtml}
      <div class="reorder-area ${placedIndices.length > 0 ? 'has-chips' : ''} ${areaStateCls}" role="group" aria-label="Câu bạn đang ghép">${placedHtml}</div>
      <div class="order-toolbar">
        <button type="button" class="btn-chip-tool" data-action="order-undo" data-qid="${escapeHtml(item.id)}" ${isLocked || placedIndices.length === 0 ? 'disabled' : ''}>${icon('undo-2', { size: 14 })}<span>Hoàn tác</span></button>
        <button type="button" class="btn-chip-tool" data-action="order-clear" data-qid="${escapeHtml(item.id)}" ${isLocked || placedIndices.length === 0 ? 'disabled' : ''}>${icon('trash-2', { size: 14 })}<span>Xóa hết</span></button>
        <span class="order-count-hint">${placedIndices.length}/${tokens.length} từ</span>
      </div>
      <div class="word-bank" role="group" aria-label="Kho từ gợi ý">${bankHtml}</div>
      ${instantBtn}
    `;
  } else if (item.type === 'fill') {
    const val = typeof answer === 'string' ? answer : '';
    const posRaw = item.posHint || '';
    const posDisplay = POS_VI[posRaw.toLowerCase()] || posRaw;
    const showPos = Boolean(posDisplay && (settings.showWordTypeHints || isRevealed));
    const inputId = `fill-input-${item.id}`;

    const instantBtn =
      settings.feedbackMode === 'instant' && !isLocked
        ? `<button type="button" class="btn-instant-check ${val.trim() ? 'is-ready' : ''}" data-action="instant-check" data-qid="${escapeHtml(item.id)}" ${!val.trim() ? 'disabled' : ''}>${icon('check', { size: 15, strokeWidth: 2.3 })}<span>Kiểm tra câu này</span></button>`
        : '';

    bodyHtml = `
      ${renderDialogueOrPrompt(item.q, val.trim() ? val.trim() : null, 'fill')}
      ${transHintHtml}
      <div class="fill-cues">
        <span class="hint-badge">${icon('lightbulb', { size: 13 })}<span>Từ gợi ý: <strong>${escapeHtml(item.hint || '')}</strong></span></span>
        ${showPos ? `<span class="pos-pill">${escapeHtml(posDisplay)}</span>` : ''}
      </div>
      <div class="fill-input-row">
        <input
          type="text"
          id="${escapeHtml(inputId)}"
          name="${escapeHtml(inputId)}"
          class="fill-input ${gradeResult ? (gradeResult.correct ? 'is-correct' : gradeResult.unanswered ? 'is-skipped' : 'is-wrong') : ''}"
          value="${escapeHtml(val)}"
          placeholder="Nhập đáp án tiếng Anh..."
          aria-label="Đáp án điền từ câu ${number}"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"
          spellcheck="false"
          data-action="fill-input"
          data-qid="${escapeHtml(item.id)}"
          ${isLocked ? 'disabled' : ''}
        >
        ${instantBtn}
      </div>
    `;
  } else if (item.type === 'error') {
    const selectedIdx = typeof answer === 'number' ? answer : null;
    const opts = item.displayOpts || item.opts || [];

    const optButtons = opts
      .map((optText, idx) => {
        let cls = '';
        if (gradeResult) {
          if (idx === gradeResult.expectedIndex) cls = 'is-correct';
          else if (idx === selectedIdx && !gradeResult.correct) cls = 'is-wrong';
          else cls = 'is-dim';
        } else if (idx === selectedIdx) {
          cls = 'is-selected';
        }
        return `
          <button
            type="button"
            class="choice-btn choice-error-btn ${cls}"
            data-action="select-option"
            data-qid="${escapeHtml(item.id)}"
            data-idx="${idx}"
            ${isLocked ? 'disabled' : ''}
            aria-pressed="${idx === selectedIdx ? 'true' : 'false'}"
          >
            <span class="choice-letter">${LETTERS[idx]}</span>
            <span class="choice-text">${escapeHtml(optText)}</span>
          </button>
        `;
      })
      .join('');

    bodyHtml = `
      <div class="order-instruction">Chạm trực tiếp vào phần gạch chân sai hoặc chọn nút A / B / C / D bên dưới:</div>
      ${renderErrorSentence(item, selectedIdx, gradeResult, isLocked)}
      ${transHintHtml}
      <div class="choice-grid">${optButtons}</div>
    `;
  }

  return htmlToElement(`
    <article class="question-card ${cardStateCls}" data-qid="${escapeHtml(item.id)}" data-mode="${escapeHtml(item.type)}">
      <header class="q-card-header">
        <span class="q-num">Câu ${number} <span class="q-num-total">/ ${total}</span></span>
        <div class="q-badges">${pills.join('')}</div>
      </header>
      <div class="q-card-body">
        ${bodyHtml}
      </div>
      ${renderFeedbackHtml(item, gradeResult, settings)}
    </article>
  `);
}

export function renderQuizContent(container, state) {
  container.textContent = '';
  const {
    items,
    answers,
    itemResults,
    settings,
    topicMap,
    contextMap,
    isGraded,
    reviewFilter,
    focusIndex,
  } = state;

  if (!items || items.length === 0) {
    container.appendChild(
      htmlToElement(`
        <div class="empty-card">
          <div class="empty-card-icon" aria-hidden="true">${icon('search', { size: 28 })}</div>
          <h3>Không có câu hỏi nào phù hợp</h3>
          <p>Hãy thử mở rộng bộ lọc độ khó, ngữ cảnh, hoặc tắt chế độ "Chỉ câu sai".</p>
        </div>
      `)
    );
    return;
  }

  const matchesFilter = (item) => {
    if (!isGraded || reviewFilter === 'all') return true;
    const r = itemResults.get(item.id);
    if (!r) return false;
    if (reviewFilter === 'correct') return r.correct;
    if (reviewFilter === 'wrong') return !r.correct && !r.unanswered;
    if (reviewFilter === 'unanswered') return r.unanswered;
    return true;
  };

  const frag = document.createDocumentFragment();

  if (settings.viewMode === 'focus' && !isGraded) {
    const safeIdx = Math.max(0, Math.min(items.length - 1, focusIndex));
    const item = items[safeIdx];
    frag.appendChild(
      buildQuestionCardElement({
        item,
        number: safeIdx + 1,
        total: items.length,
        answer: answers.get(item.id),
        gradeResult: itemResults.get(item.id) || null,
        settings,
        topicMap,
        contextMap,
        isGraded,
      })
    );
    container.appendChild(frag);
    return;
  }

  // In Focus mode AFTER grading, show focus card when 'all' OR show filtered card list smoothly
  const filteredEntries = items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => matchesFilter(item));

  if (filteredEntries.length === 0) {
    const filterLabels = {
      wrong: 'câu sai',
      correct: 'câu đúng',
      unanswered: 'câu bỏ trống',
    };
    const emptyIcon = reviewFilter === 'wrong' || reviewFilter === 'unanswered' ? 'check-circle-2' : 'info';
    frag.appendChild(
      htmlToElement(`
        <div class="empty-card empty-card-inline">
          ${icon(emptyIcon, { size: 20 })}
          <p>Không có <strong>${escapeHtml(filterLabels[reviewFilter] || 'câu hỏi')}</strong> nào trong bài này.</p>
        </div>
      `)
    );
    container.appendChild(frag);
    return;
  }

  if (settings.viewMode === 'focus' && isGraded && reviewFilter === 'all') {
    const safeIdx = Math.max(0, Math.min(items.length - 1, focusIndex));
    const item = items[safeIdx];
    frag.appendChild(
      buildQuestionCardElement({
        item,
        number: safeIdx + 1,
        total: items.length,
        answer: answers.get(item.id),
        gradeResult: itemResults.get(item.id) || null,
        settings,
        topicMap,
        contextMap,
        isGraded,
      })
    );
    container.appendChild(frag);
    return;
  }

  // Scroll layout (or filtered review)
  let lastMode = null;
  const showGroupHeaders = settings.layoutMode === 'grouped';
  let partNum = 0;

  for (const { item, idx } of filteredEntries) {
    if (showGroupHeaders && item.type !== lastMode) {
      partNum += 1;
      lastMode = item.type;
      const mInfo = MODE_META_VI[item.type] || { icon: 'book-open', label: item.type, desc: '' };
      const countInSection = filteredEntries.filter((e) => e.item.type === item.type).length;
      frag.appendChild(
        htmlToElement(`
          <div class="quiz-section-header">
            <h2 class="quiz-section-title">${modeIcon(item.type, { size: 19 })}<span>Phần ${partNum}: ${escapeHtml(mInfo.label)}</span> <span class="section-count">(${countInSection} câu)</span></h2>
            <p class="quiz-section-desc">${escapeHtml(mInfo.desc)}</p>
          </div>
        `)
      );
    }

    frag.appendChild(
      buildQuestionCardElement({
        item,
        number: idx + 1,
        total: items.length,
        answer: answers.get(item.id),
        gradeResult: itemResults.get(item.id) || null,
        settings,
        topicMap,
        contextMap,
        isGraded,
      })
    );
  }

  container.appendChild(frag);
}

export function renderFocusNavigator(container, { items, answers, itemResults, focusIndex, isItemAnswered }) {
  container.textContent = '';
  const frag = document.createDocumentFragment();
  items.forEach((item, idx) => {
    const r = itemResults.get(item.id);
    const answered = isItemAnswered(item, answers.get(item.id));
    let cls = '';
    if (idx === focusIndex) cls += ' is-current';
    if (r) {
      cls += r.correct ? ' is-correct' : r.unanswered ? ' is-skipped' : ' is-wrong';
    } else if (answered) {
      cls += ' is-answered';
    }
    frag.appendChild(
      htmlToElement(`
        <button
          type="button"
          class="nav-dot ${cls.trim()}"
          data-action="focus-jump"
          data-qindex="${idx}"
          data-qid="${escapeHtml(item.id)}"
          aria-label="Đi tới câu ${idx + 1}"
          aria-current="${idx === focusIndex ? 'step' : 'false'}"
        >${idx + 1}</button>
      `)
    );
  });
  container.appendChild(frag);
}

/* ==================== SCORE / REVIEW PANEL ==================== */

function getEncouragementVi(percent, passed) {
  if (percent === 100) return 'Xuất sắc tuyệt đối! Phong độ thật ấn tượng.';
  if (passed && percent >= 90) return 'Rất ấn tượng! Bạn nắm rất chắc các cấu trúc này.';
  if (passed) return 'Chúc mừng bạn đã vượt qua mức điểm đạt.';
  if (percent >= 60) return 'Khá tốt rồi! Ôn kỹ lại các câu sai là bật lên ngay.';
  return 'Đừng nản nhé! Xem kỹ giải thích rồi làm lại các câu sai để nắm chắc hơn.';
}

function buildBreakdownListHtml(entries, getItemMeta, passScore) {
  if (entries.length === 0) return '<p class="bd-empty muted">Không có dữ liệu.</p>';
  const safePass = Math.max(0, Math.min(100, Number(passScore) || 80));

  const items = entries
    .map(([key, st]) => {
      const total = Number(st.total) || 0;
      const correct = Number(st.correct) || 0;
      const pct = total === 0 ? 0 : Math.max(0, Math.min(100, Number(st.percent) || 0));

      let statusCls = 'is-danger';
      if (pct >= safePass && total > 0) statusCls = 'is-pass';
      else if (pct >= 40) statusCls = 'is-warn';

      let hintText;
      if (pct === 100 && total > 0) {
        hintText = 'Hoàn hảo · Đạt chuẩn';
      } else if (pct >= safePass && total > 0) {
        hintText = `Đạt chuẩn (≥ ${safePass}%)`;
      } else {
        const needed = Math.max(1, Math.ceil((safePass * total) / 100) - correct);
        hintText = `Cần thêm ${needed} câu đúng để đạt ${safePass}%`;
      }

      const meta = getItemMeta(key, st);

      return `
        <li class="bd-item ${statusCls}">
          <div class="bd-item-top">
            <div class="bd-item-info">
              <span class="bd-item-icon" aria-hidden="true">${meta.iconHtml}</span>
              <div class="bd-item-titles">
                <strong>${escapeHtml(meta.title)}</strong>
                <small>${escapeHtml(meta.subtitle)}</small>
              </div>
            </div>
            <div class="bd-item-right">
              <span class="bd-item-frac">${correct}/${total}</span>
              <span class="bd-item-pct">${pct}%</span>
            </div>
          </div>
          <div class="bd-meter-track">
            <div class="bd-meter-clip"><div class="bd-meter-fill" style="width:${pct}%"></div></div>
            <span class="bd-meter-target" style="left:${safePass}%" title="Mục tiêu đạt chuẩn ${safePass}%" aria-hidden="true"></span>
          </div>
          <div class="bd-item-foot">
            <span class="bd-item-hint">${escapeHtml(hintText)}</span>
            <span class="bd-item-goal">Mục tiêu ${safePass}%</span>
          </div>
        </li>
      `;
    })
    .join('');

  return `<ul class="bd-list">${items}</ul>`;
}

function buildBreakdownCardHtml({ title, headIconName, entries, getItemMeta, passScore }) {
  const safePass = Math.max(0, Math.min(100, Number(passScore) || 80));
  const passedCount = entries.filter(
    ([, st]) => st.total > 0 && st.percent >= safePass
  ).length;
  let summaryCls = 'is-none';
  if (entries.length > 0 && passedCount === entries.length) summaryCls = 'is-all-pass';
  else if (passedCount > 0) summaryCls = 'is-partial';

  const summaryHtml =
    entries.length > 0
      ? `<span class="bd-head-summary ${summaryCls}">${passedCount}/${entries.length} đạt chuẩn</span>`
      : '';

  return `
    <div class="breakdown-card">
      <div class="bd-card-head">
        <div class="bd-head-title">
          <span class="bd-head-icon" aria-hidden="true">${icon(headIconName, { size: 15 })}</span>
          <h3>${escapeHtml(title)}</h3>
        </div>
        ${summaryHtml}
      </div>
      ${buildBreakdownListHtml(entries, getItemMeta, safePass)}
    </div>
  `;
}

export function renderScorePanel(container, { grade, durationSec, passScore, cycledKeys, topicMap, reviewFilter }) {
  container.textContent = '';
  const passed = grade.percent >= passScore;
  const retryCount = grade.wrong + grade.unanswered;

  const topicEntries = Object.entries(grade.byTopic || {}).sort((a, b) => a[1].percent - b[1].percent);
  const modeEntries = MODE_ORDER.filter((m) => grade.byMode && grade.byMode[m]).map((m) => [
    m,
    grade.byMode[m],
  ]);

  const cycledHtml =
    Array.isArray(cycledKeys) && cycledKeys.length > 0
      ? `<div class="cycled-notice">${icon('refresh-cw', { size: 15 })}<span>Bạn đã luyện hết câu mới ở <strong>${cycledKeys.length}</strong> nhóm chủ đề — bài tập đã tự động xoay vòng lại các câu cũ nhất.</span></div>`
      : '';

  const statusPillHtml = passed
    ? `${icon('trophy', { size: 15 })}<span>Đạt chuẩn (≥ ${passScore}%)</span>`
    : `${icon('target', { size: 15 })}<span>Chưa đạt chuẩn (${passScore}%)</span>`;

  const scoreActionsHtml =
    retryCount > 0
      ? `
        <div class="score-actions has-retry">
          <button type="button" class="btn btn-gold score-act-primary" data-action="retry-wrong">${icon('target', { size: 17 })}<span>Làm lại câu sai (${retryCount})</span></button>
          <button type="button" class="btn btn-score-soft score-act-secondary" data-action="new-same-config">${icon('refresh-cw', { size: 16 })}<span>Đề mới tương tự</span></button>
          <button type="button" class="btn btn-score-ghost score-act-tertiary" data-action="back-to-setup">${icon('sliders-horizontal', { size: 16 })}<span>Tùy chỉnh lại</span></button>
        </div>
      `
      : `
        <div class="score-actions is-perfect">
          <button type="button" class="btn btn-gold score-act-primary" data-action="new-same-config">${icon('refresh-cw', { size: 17 })}<span>Đề mới tương tự</span></button>
          <button type="button" class="btn btn-score-ghost score-act-tertiary" data-action="back-to-setup">${icon('sliders-horizontal', { size: 16 })}<span>Tùy chỉnh lại</span></button>
        </div>
      `;

  const topicBreakdownHtml = buildBreakdownCardHtml({
    title: 'Kết quả theo chủ đề',
    headIconName: 'book-open',
    entries: topicEntries,
    passScore,
    getItemMeta: (tid, st) => {
      const t = topicMap.get(tid);
      return {
        iconHtml: topicIcon(tid, { size: 15, iconName: t?.icon }),
        title: t ? t.nameVi : tid,
        subtitle: t ? t.name : `${st.total} câu đã luyện`,
      };
    },
  });

  const modeBreakdownHtml = buildBreakdownCardHtml({
    title: 'Kết quả theo thể loại',
    headIconName: 'layout-grid',
    entries: modeEntries,
    passScore,
    getItemMeta: (mid, st) => {
      const m = MODE_META_VI[mid];
      return {
        iconHtml: modeIcon(mid, { size: 15 }),
        title: m ? m.label : mid,
        subtitle: `${st.total} câu đã luyện`,
      };
    },
  });

  const panel = htmlToElement(`
    <div class="score-wrapper">
      <div class="score-hero ${passed ? 'is-pass' : 'is-fail'}">
        <div class="score-status-pill">${statusPillHtml}</div>
        <h2 class="score-heading">Hoàn thành bài luyện tập</h2>
        <div class="score-percent-big">${grade.percent}%</div>
        <div class="score-kpi-strip">
          <div class="score-kpi-tile">
            <span class="score-kpi-head">${icon('check-circle-2', { size: 14 })}<span>Đúng</span></span>
            <strong class="score-kpi-val ${grade.correct > 0 ? 'is-ok' : ''}">${grade.correct}/${grade.total}</strong>
          </div>
          <div class="score-kpi-tile">
            <span class="score-kpi-head">${icon('x-circle', { size: 14 })}<span>Sai</span></span>
            <strong class="score-kpi-val ${grade.wrong > 0 ? 'is-bad' : ''}">${grade.wrong}</strong>
          </div>
          <div class="score-kpi-tile">
            <span class="score-kpi-head">${icon('circle-dashed', { size: 14 })}<span>Bỏ trống</span></span>
            <strong class="score-kpi-val">${grade.unanswered}</strong>
          </div>
          <div class="score-kpi-tile">
            <span class="score-kpi-head">${icon('timer', { size: 14 })}<span>Thời gian</span></span>
            <strong class="score-kpi-val is-time">${escapeHtml(formatDuration(durationSec))}</strong>
          </div>
        </div>
        <p class="score-encouragement">${escapeHtml(getEncouragementVi(grade.percent, passed))}</p>
      </div>

      ${cycledHtml}

      ${scoreActionsHtml}

      <div class="breakdown-grid">
        ${topicBreakdownHtml}
        ${modeBreakdownHtml}
      </div>

      <div class="review-tabs" role="tablist" aria-label="Lọc câu hỏi xem lại">
        <button type="button" role="tab" aria-controls="quiz-content" aria-selected="${reviewFilter === 'all' ? 'true' : 'false'}" class="review-tab ${reviewFilter === 'all' ? 'is-active' : ''}" data-action="review-filter" data-filter="all">Tất cả (${grade.total})</button>
        <button type="button" role="tab" aria-controls="quiz-content" aria-selected="${reviewFilter === 'wrong' ? 'true' : 'false'}" class="review-tab tab-wrong ${reviewFilter === 'wrong' ? 'is-active' : ''}" data-action="review-filter" data-filter="wrong">Câu sai (${grade.wrong})</button>
        <button type="button" role="tab" aria-controls="quiz-content" aria-selected="${reviewFilter === 'correct' ? 'true' : 'false'}" class="review-tab tab-correct ${reviewFilter === 'correct' ? 'is-active' : ''}" data-action="review-filter" data-filter="correct">Câu đúng (${grade.correct})</button>
        <button type="button" role="tab" aria-controls="quiz-content" aria-selected="${reviewFilter === 'unanswered' ? 'true' : 'false'}" class="review-tab tab-skipped ${reviewFilter === 'unanswered' ? 'is-active' : ''}" data-action="review-filter" data-filter="unanswered">Bỏ trống (${grade.unanswered})</button>
      </div>
    </div>
  `);

  container.appendChild(panel);
}

/* ==================== STATS & HISTORY MODAL ==================== */

export function renderStatsModalBody(
  container,
  { manifest, progress, history, topicMap, activeTab = 'topics' }
) {
  container.textContent = '';

  const safeTab =
    activeTab === 'history' || activeTab === 'backup' ? activeTab : 'topics';

  const topics = Array.isArray(manifest?.topics) ? manifest.topics : [];
  let totalSeen = 0;
  let totalBank = 0;
  for (const t of topics) {
    const cov = computeTopicCoverage(t, progress);
    totalSeen += cov.seen;
    totalBank += cov.total;
  }
  const coveragePct = totalBank === 0 ? 0 : Math.round((totalSeen / totalBank) * 100);

  let statCorrect = 0;
  let statTotal = 0;
  for (const st of Object.values(progress?.topicStats || {})) {
    statCorrect += Number(st.correct) || 0;
    statTotal += Number(st.total) || 0;
  }
  const accPct = statTotal === 0 ? 0 : Math.round((statCorrect / statTotal) * 100);
  const wrongCount = Object.keys(progress?.wrong || {}).length;
  const attemptsCount = Array.isArray(history) ? history.length : 0;
  const streakDays = computeStudyStreakDays(history);

  const topicBarsHtml = topics
    .map((t) => {
      const cov = computeTopicCoverage(t, progress);
      const st = progress?.topicStats?.[t.id];
      const tAcc = st && st.total > 0 ? `${Math.round((st.correct / st.total) * 100)}% đúng` : 'Chưa làm';
      const lowCls = st && st.total > 0 && st.correct / st.total < 0.6 ? 'is-low' : st && st.total > 0 && st.correct / st.total >= 0.8 ? 'is-high' : '';
      const rowTip = `${t.nameVi} (${t.name}) — Đã luyện ${formatNumber(cov.seen)} / ${formatNumber(cov.total)} câu (${cov.pct}%)`;
      return `
        <div class="stat-topic-row" title="${escapeHtml(rowTip)}">
          <div class="stat-topic-top">
            <span class="stat-topic-name">
              ${topicIcon(t.id, { size: 15, iconName: t.icon })}
              <span class="stat-topic-titles">
                <strong>${escapeHtml(t.nameVi)}</strong>
                <small>${escapeHtml(t.name)}</small>
              </span>
            </span>
            <span class="stat-topic-meta">
              <span class="stat-seen">${formatNumber(cov.seen)}/${formatNumber(cov.total)}</span>
              <span class="stat-meta-sep" aria-hidden="true">·</span>
              <span class="stat-acc ${lowCls}">${escapeHtml(tAcc)}</span>
            </span>
          </div>
          <div class="mini-bar lg"><div class="mini-bar-fill" style="width:${cov.pct}%"></div></div>
        </div>
      `;
    })
    .join('');

  const recent = (history || []).slice(0, 20);
  const formatHistTopicText = (h) =>
    h.topics.length === topics.length && topics.length > 0
      ? `Tất cả (${topics.length})`
      : h.topics.length > 2
      ? `${h.topics.length} chủ đề`
      : h.topics.map((id) => topicMap.get(id)?.nameVi || id).join(', ') || '—';

  const formatHistModesHtml = (h) =>
    Array.isArray(h.modes) && h.modes.length > 0
      ? `<span class="hist-mode-icons">${h.modes
          .map((m) => {
            const label = MODE_META_VI[m]?.label || m;
            return `<span class="hist-mode-chip" title="${escapeHtml(label)}">${modeIcon(m, { size: 13, label })}</span>`;
          })
          .join('')}</span>`
      : '—';

  const historyHtml =
    recent.length === 0
      ? `<div class="empty-inline">Chưa có bài luyện tập nào được lưu. Hoàn thành bài đầu tiên để xem lịch sử nhé.</div>`
      : `
        <div class="hist-desktop-wrap table-scroll">
          <table class="history-table">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Chủ đề</th>
                <th class="hist-col-modes">Dạng</th>
                <th class="hist-col-score">Điểm</th>
                <th class="hist-col-pct">%</th>
                <th class="hist-col-dur">Làm trong</th>
                <th class="hist-col-status">Kết quả</th>
              </tr>
            </thead>
            <tbody>
              ${recent
                .map((h) => `
                    <tr>
                      <td>${escapeHtml(formatDateTimeVi(h.date))}</td>
                      <td>${escapeHtml(formatHistTopicText(h))}</td>
                      <td class="hist-cell-modes">${formatHistModesHtml(h)}</td>
                      <td class="hist-cell-score">${h.score}/${h.total}</td>
                      <td class="hist-cell-pct"><strong>${h.percent}%</strong></td>
                      <td class="hist-cell-dur">${escapeHtml(formatDuration(h.durationSec))}</td>
                      <td class="hist-cell-status"><span class="hist-badge ${h.pass ? 'is-pass' : 'is-fail'}">${h.pass ? 'Đạt' : 'Chưa đạt'}</span></td>
                    </tr>
                  `)
                .join('')}
            </tbody>
          </table>
        </div>
        <div class="hist-mobile-list">
          ${recent
            .map((h) => `
              <article class="hist-mobile-card ${h.pass ? 'is-pass' : 'is-fail'}">
                <div class="hist-mc-top">
                  <span class="hist-mc-date">${icon('clock', { size: 13 })}<span>${escapeHtml(formatDateTimeVi(h.date))}</span></span>
                  <span class="hist-badge ${h.pass ? 'is-pass' : 'is-fail'}">${h.pass ? 'Đạt' : 'Chưa đạt'}</span>
                </div>
                <div class="hist-mc-mid">
                  <div class="hist-mc-topics">${escapeHtml(formatHistTopicText(h))}</div>
                  <div class="hist-mc-score">
                    <strong>${h.percent}%</strong>
                    <span>(${h.score}/${h.total})</span>
                  </div>
                </div>
                <div class="hist-mc-bottom">
                  ${formatHistModesHtml(h)}
                  <span class="hist-mc-dur">${icon('timer', { size: 13 })}<span>${escapeHtml(formatDuration(h.durationSec))}</span></span>
                </div>
              </article>
            `)
            .join('')}
        </div>
      `;

  const el = htmlToElement(`
    <div class="stats-modal-content">
      <div class="stats-tabs" role="tablist" aria-label="Mục thống kê học tập">
        <button
          type="button"
          role="tab"
          id="stats-tab-topics"
          class="stats-tab-btn ${safeTab === 'topics' ? 'is-active' : ''}"
          data-action="switch-stats-tab"
          data-tab="topics"
          aria-selected="${safeTab === 'topics' ? 'true' : 'false'}"
          aria-controls="stats-panel-topics"
        >${icon('bar-chart-3', { size: 15 })}<span>Chủ đề</span></button>
        <button
          type="button"
          role="tab"
          id="stats-tab-history"
          class="stats-tab-btn ${safeTab === 'history' ? 'is-active' : ''}"
          data-action="switch-stats-tab"
          data-tab="history"
          aria-selected="${safeTab === 'history' ? 'true' : 'false'}"
          aria-controls="stats-panel-history"
        >${icon('clock', { size: 15 })}<span>Lịch sử</span>${attemptsCount > 0 ? `<span class="stats-tab-count">${Math.min(20, attemptsCount)}</span>` : ''}</button>
        <button
          type="button"
          role="tab"
          id="stats-tab-backup"
          class="stats-tab-btn ${safeTab === 'backup' ? 'is-active' : ''}"
          data-action="switch-stats-tab"
          data-tab="backup"
          aria-selected="${safeTab === 'backup' ? 'true' : 'false'}"
          aria-controls="stats-panel-backup"
        >${icon('save', { size: 15 })}<span>Sao lưu</span></button>
      </div>

      <div id="stats-panel-topics" class="stats-tabpanel ${safeTab === 'topics' ? '' : 'hidden'}" role="tabpanel" aria-labelledby="stats-tab-topics">
        <div class="stats-kpi-grid">
          <div class="kpi-card">
            <div class="kpi-val">${formatNumber(totalSeen)} / ${formatNumber(totalBank)}</div>
            <div class="kpi-lbl">Đã luyện (${coveragePct}%)</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-val">${statTotal === 0 ? '—' : `${accPct}%`}</div>
            <div class="kpi-lbl">Độ chính xác (${formatNumber(statCorrect)}/${formatNumber(statTotal)})</div>
          </div>
          <div class="kpi-card kpi-mistakes">
            <div class="kpi-val">${formatNumber(wrongCount)}</div>
            <div class="kpi-lbl">Câu cần ôn lại</div>
            <button type="button" class="btn-kpi-action" data-action="practice-mistakes-now" ${wrongCount === 0 ? 'disabled' : ''}>${icon('target', { size: 12 })}<span>Ôn ngay</span></button>
          </div>
          <div class="kpi-card">
            <div class="kpi-val">${formatNumber(attemptsCount)}</div>
            <div class="kpi-lbl">Bài đã hoàn thành</div>
            ${
              streakDays > 0
                ? `<span class="kpi-streak-pill">${icon('flame', { size: 12 })}<span>Chuỗi ${streakDays} ngày</span></span>`
                : ''
            }
          </div>
        </div>

        <section class="stats-section">
          <h4>${icon('book-open', { size: 16 })}<span>Tiến độ theo chủ đề (${topics.length})</span></h4>
          <div class="stat-topic-list">${topicBarsHtml}</div>
        </section>
      </div>

      <div id="stats-panel-history" class="stats-tabpanel ${safeTab === 'history' ? '' : 'hidden'}" role="tabpanel" aria-labelledby="stats-tab-history">
        <section class="stats-section">
          <h4>${icon('clock', { size: 16 })}<span>20 lần làm bài gần nhất</span></h4>
          ${historyHtml}
        </section>
      </div>

      <div id="stats-panel-backup" class="stats-tabpanel ${safeTab === 'backup' ? '' : 'hidden'}" role="tabpanel" aria-labelledby="stats-tab-backup">
        <section class="stats-section stats-data-actions">
          <h4>${icon('save', { size: 16 })}<span>Sao lưu &amp; Quản lý tiến độ</span></h4>
          <p class="data-actions-note">Tiến độ học, câu sai và lịch sử điểm được tự động lưu ngay trên thiết bị này. Hãy tải tệp sao lưu khi bạn muốn chuyển sang máy khác hoặc lưu dự phòng.</p>
          <div class="data-btn-group">
            <button type="button" class="btn-sec" data-action="export-backup">${icon('download', { size: 15 })}<span>Sao lưu tiến độ</span></button>
            <button type="button" class="btn-sec" data-action="trigger-import">${icon('upload', { size: 15 })}<span>Khôi phục tiến độ</span></button>
            <input type="file" id="import-backup-input" name="importBackupFile" class="hidden" accept=".json,application/json" aria-label="Chọn tệp sao lưu tiến độ">
            ${
              totalSeen > 0
                ? `<button type="button" class="btn-sec btn-sec-warn" data-action="confirm-reset-seen-all">${icon('rotate-ccw', { size: 15 })}<span>Đặt lại ${formatNumber(totalSeen)} câu đã luyện</span></button>`
                : ''
            }
            <button type="button" class="btn-sec btn-sec-danger" data-action="confirm-clear-all">${icon('trash-2', { size: 15 })}<span>Xóa toàn bộ tiến độ</span></button>
          </div>
        </section>
      </div>
    </div>
  `);

  container.appendChild(el);
}
