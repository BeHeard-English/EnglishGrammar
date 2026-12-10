/**
 * app.js — Main browser controller for Be Heard | Grammar Master.
 * Connects storage, lazy db-loader, quiz-engine, grader, icons, and renderer via event delegation.
 */

import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  resetSettings,
  loadProgress,
  markSeen,
  recordGradingResults,
  resetSeen,
  loadHistory,
  addHistory,
  loadTheme,
  saveTheme,
  clearAll,
  exportBackup,
  importBackup,
} from './storage.js';
import { loadManifest, loadPools } from './db-loader.js';
import { buildQuiz, computeModeQuotas, MODE_ORDER } from './quiz-engine.js';
import { gradeItem, gradeQuiz } from './grader.js';
import { icon } from './icons.js';
import {
  escapeHtml,
  formatDuration,
  formatNumber,
  getModeSourceCount,
  isTopicAvailableForSettings,
  isModeAvailableForSettings,
  estimateTopicModePool,
  syncSplitPreview,
  renderTopicsByCategory,
  renderModeCards,
  syncCountControls,
  renderContextPills,
  renderSummaryBar,
  renderQuizContent,
  renderFocusNavigator,
  renderScorePanel,
  renderStatsModalBody,
  buildQuestionCardElement,
} from './renderer.js';

const THEME_META_COLOR = Object.freeze({
  light: '#031383',
  dark: '#070c1f',
});

const state = {
  manifest: null,
  topicMap: new Map(),
  contextMap: new Map(),
  settings: loadSettings(),
  userBase: null,
  activePreset: null,
  progress: loadProgress(),
  history: loadHistory(),
  searchQuery: '',
  levelFilter: 'all', // 'all' | 'a1' | 'a2' | 'b1'
  expandedCategories: new Set(),
  statsTab: 'topics', // 'topics' | 'history' | 'backup'
  isLoadingQuiz: false,
  view: 'setup', // 'setup' | 'test'
  wizardStep: 1, // 1 | 2 | 3 (used when resolvedSetupLayout === 'wizard')
  resolvedSetupLayout: 'full', // 'wizard' | 'full'
  advPanelOpen: false,
  advCustomCount: 0,
  startBtnVisible: true,
  allowUnload: false,
  presetPulseTimer: null,
  presetPulseCleanups: [],
  vtThemeTimer: null,
  themeSaveTimer: null,
  pendingThemeSave: null,
  themeVeilEl: null,
  themeVeilAnim: null,
  themeVeilTimer: null,
  themeVeilRaf: null,
  pendingTheme: null,
  themeTransitionAnim: null,
  themeTransitionSeq: 0,
  lastWrongCount: -1,
  lastStreak: 0,

  // Active quiz state
  quiz: null, // { items, warnings, cycledKeys, requestedTotal, actualTotal, modeQuotas }
  answers: new Map(), // qid -> number (mc/error) | number[] (order displayTokens indices) | string (fill)
  itemResults: new Map(), // qid -> gradeItem result (populated on instant check or final submit)
  recordedIds: new Set(), // qids already written to progress stats
  seenIds: new Set(), // qids already passed to markSeen in current quiz
  instantStreak: 0,
  isGraded: false,
  gradeSummary: null,
  reviewFilter: 'all',
  focusIndex: 0,
  focusNavExpanded: false,
  activeMs: 0,
  lastResumeMs: null,

  // Timer state
  timerInterval: null,
  timerRemainingSec: 0,
  timerInitialSec: 0,
  isPaused: false,

  // Confirm modal callback & modal focus stack
  confirmCallback: null,
  modalStack: [],

  // App install prompt state
  deferredInstallPrompt: null,
  isInstallingApp: false,
};

const dom = {};

function cacheDom() {
  dom.appShell = document.querySelector('.app-shell');
  dom.appMain = document.getElementById('app-main');
  dom.appError = document.getElementById('app-load-error');
  dom.presetMistakeCount = document.getElementById('preset-mistake-count');
  dom.installAppBtn = document.getElementById('install-app-btn');
  dom.themeToggleBtn = document.getElementById('theme-toggle-btn');
  dom.themeColorMeta = document.querySelector('meta[name="theme-color"]');

  dom.setupView = document.getElementById('setup-view');
  dom.setupStepper = document.getElementById('setup-stepper');
  dom.stepperAdvDot = document.getElementById('stepper-adv-dot');
  dom.presetBar = document.querySelector('.preset-bar');
  dom.quickTopicActions = document.querySelector('.quick-topic-actions');
  dom.topicSearch = document.getElementById('topic-search');
  dom.topicSearchClear = document.getElementById('topic-search-clear');
  dom.topicSearchKbd = document.getElementById('topic-search-kbd') || document.querySelector('.search-kbd');
  dom.topicSearchMetaCollapse = document.getElementById('topic-search-meta-collapse');
  dom.topicSearchMeta = document.getElementById('topic-search-meta');
  dom.toggleAllCatsBtn = document.getElementById('toggle-all-cats-btn');
  dom.topicsContainer = document.getElementById('topics-container');
  dom.modesContainer = document.getElementById('modes-container');
  dom.countControls = document.getElementById('count-controls');
  dom.diffSelectionMeta = document.getElementById('diff-selection-meta');
  dom.contextPills = document.getElementById('context-pills');
  dom.summaryBar = document.getElementById('live-summary-bar');
  dom.startBtn = document.getElementById('start-quiz-btn');
  dom.stickyLaunchBar = document.getElementById('sticky-launch-bar');
  dom.stickyLaunchSummary = document.getElementById('sticky-launch-summary');
  dom.stickyStartBtn = document.getElementById('sticky-start-btn');
  dom.stickyStartLabel = document.getElementById('sticky-start-label');
  dom.wizS1Status = document.getElementById('wiz-s1-status');
  dom.wizQuickStartBtn = document.getElementById('wiz-quick-start-btn');
  dom.wizNextBtn = document.getElementById('wiz-next-btn');
  dom.wizAdvBtn = document.getElementById('wiz-adv-btn');
  dom.wizAdvPill = document.getElementById('wiz-adv-pill');
  dom.wizS2StartBtn = document.getElementById('wiz-s2-start-btn');
  dom.wizS2StartLabel = document.getElementById('wiz-s2-start-label');
  dom.wizS3StartBtn = document.getElementById('wiz-s3-start-btn');
  dom.wizS3StartLabel = document.getElementById('wiz-s3-start-label');
  dom.loadingOverlay = document.getElementById('loading-indicator');
  dom.loadingText = document.getElementById('loading-text');
  dom.advToggleBtn = document.getElementById('adv-toggle-btn');
  dom.advActiveBadge = document.getElementById('adv-active-badge');
  dom.advActiveBadgeWizard = document.getElementById('adv-active-badge-wizard');
  dom.advToggleHint = document.getElementById('adv-toggle-hint');
  dom.advPanel = document.getElementById('advanced-panel');
  dom.sourceScopeCollapse = document.getElementById('source-scope-collapse');
  dom.resetSeenCollapse = document.getElementById('reset-seen-collapse');
  dom.resetSeenSelectedLabel = document.getElementById('reset-seen-selected-label');

  dom.timerTotalWrap = document.getElementById('timer-total-wrap');
  dom.timerPerQWrap = document.getElementById('timer-perq-wrap');
  dom.timerAutoWrap = document.getElementById('timer-auto-wrap');
  dom.timerMinutesInput = document.getElementById('timer-minutes-input');
  dom.timerPerQInput = document.getElementById('timer-perq-input');
  dom.passScoreInput = document.getElementById('pass-score-input');
  dom.passScoreVal = document.getElementById('pass-score-val');

  dom.testView = document.getElementById('test-view');
  dom.stickyHud = document.getElementById('sticky-hud');
  dom.hudProgressText = document.getElementById('hud-progress-text');
  dom.hudStreak = document.getElementById('hud-streak');
  dom.hudProgressBar = document.getElementById('hud-progress-bar');
  dom.hudTimer = document.getElementById('hud-timer');
  dom.hudTimerText = document.getElementById('hud-timer-text');
  dom.hudPauseBtn = document.getElementById('hud-pause-btn');
  dom.quizWarningsCollapse = document.getElementById('quiz-warnings-collapse');
  dom.quizWarnings = document.getElementById('quiz-warnings');
  dom.scorePanel = document.getElementById('score-panel');
  dom.focusBarTop = document.getElementById('focus-bar-top');
  dom.focusBarBottom = document.getElementById('focus-bar-bottom');
  dom.focusNavGrid = document.getElementById('focus-nav-grid');
  dom.focusNavExpand = document.getElementById('focus-nav-expand');
  dom.focusPrevBtn = document.getElementById('focus-prev-btn');
  dom.focusNextBtn = document.getElementById('focus-next-btn');
  dom.focusPosLabel = document.getElementById('focus-pos-label');
  dom.quizContent = document.getElementById('quiz-content');
  dom.quizStage = dom.quizContent?.closest('.quiz-stage') || null;
  dom.submitWrap = document.getElementById('submit-wrap');
  dom.submitBtn = document.getElementById('submit-quiz-btn');
  dom.submitLabel = document.getElementById('submit-quiz-label');
  dom.pauseOverlay = document.getElementById('pause-overlay');
  dom.resumeQuizBtn = document.getElementById('resume-quiz-btn');

  dom.statsModal = document.getElementById('stats-modal');
  dom.statsModalBody = document.getElementById('stats-modal-body');
  dom.confirmModal = document.getElementById('confirm-modal');
  dom.confirmTitle = document.getElementById('confirm-title');
  dom.confirmMessage = document.getElementById('confirm-message');
  dom.confirmOkBtn = document.getElementById('confirm-ok-btn');
  dom.installModal = document.getElementById('install-modal');
  dom.installModalDynamic = document.getElementById('install-modal-dynamic');
  dom.installModalFooter = document.getElementById('install-modal-footer');
  dom.toastContainer = document.getElementById('toast-container');
}

/* ==================== MOTION HELPERS & THEME (LIGHT / DARK) ==================== */

const popTimers = new WeakMap();
const modalCloseTimers = new WeakMap();
const modalCloseHandlers = new WeakMap();
const modalOpenRafs = new WeakMap();
const pillHideTimers = new WeakMap();
const pillHideHandlers = new WeakMap();
const pillEnterRafs = new WeakMap();

function prefersReducedMotion() {
  try {
    return Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

function triggerPopAnimation(el, cls = 'is-pop', durationMs = 260) {
  if (!el || prefersReducedMotion()) return;
  const prevTimer = popTimers.get(el);
  if (prevTimer) window.clearTimeout(prevTimer);
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  const tid = window.setTimeout(() => {
    el.classList.remove(cls);
    popTimers.delete(el);
  }, durationMs);
  popTimers.set(el, tid);
}

function setCollapseOpen(el, open) {
  if (!el) return;
  const isOpen = Boolean(open);
  el.classList.toggle('is-open', isOpen);
  el.toggleAttribute('inert', !isOpen);
  el.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
}

function cancelPillPending(el) {
  if (!el) return;
  const raf = pillEnterRafs.get(el);
  if (raf !== undefined) {
    window.cancelAnimationFrame(raf);
    pillEnterRafs.delete(el);
  }
  const tid = pillHideTimers.get(el);
  if (tid !== undefined) {
    window.clearTimeout(tid);
    pillHideTimers.delete(el);
  }
  const handler = pillHideHandlers.get(el);
  if (handler) {
    el.removeEventListener('transitionend', handler);
    pillHideHandlers.delete(el);
  }
}

function setPillVisible(el, show) {
  if (!el) return;
  const shouldShow = Boolean(show);
  const isHidden = el.classList.contains('hidden');
  const isLeaving = el.classList.contains('is-pill-leaving');
  const isShowing = el.classList.contains('is-pill-visible');

  if (shouldShow) {
    cancelPillPending(el);
    el.classList.remove('is-pill-leaving');
    el.removeAttribute('aria-hidden');

    if (prefersReducedMotion()) {
      el.classList.remove('hidden', 'is-pill-enter');
      el.classList.add('is-pill-visible');
      return;
    }

    if (isHidden) {
      el.classList.remove('hidden', 'is-pill-visible');
      el.classList.add('is-pill-enter');
      void el.offsetWidth;
      const rafId = window.requestAnimationFrame(() => {
        pillEnterRafs.delete(el);
        if (el.classList.contains('hidden') || el.classList.contains('is-pill-leaving')) return;
        el.classList.remove('is-pill-enter');
        el.classList.add('is-pill-visible');
      });
      pillEnterRafs.set(el, rafId);
    } else if (isLeaving || !isShowing) {
      el.classList.remove('is-pill-enter');
      el.classList.add('is-pill-visible');
    }
    return;
  }

  if (isHidden) {
    cancelPillPending(el);
    el.classList.remove('is-pill-visible', 'is-pill-enter', 'is-pill-leaving');
    return;
  }
  if (isLeaving) return;

  cancelPillPending(el);
  el.classList.remove('is-pill-visible', 'is-pill-enter', 'is-pop');

  if (prefersReducedMotion()) {
    el.classList.add('hidden');
    el.classList.remove('is-pill-leaving');
    return;
  }

  el.classList.add('is-pill-leaving');
  const finishHide = () => {
    cancelPillPending(el);
    if (el.classList.contains('is-pill-leaving')) {
      el.classList.remove('is-pill-leaving');
      el.classList.add('hidden');
    }
  };
  const onEnd = (ev) => {
    if (ev.target === el && (ev.propertyName === 'opacity' || ev.propertyName === 'transform')) {
      finishHide();
    }
  };
  pillHideHandlers.set(el, onEnd);
  el.addEventListener('transitionend', onEnd);
  const tid = window.setTimeout(finishHide, 175);
  pillHideTimers.set(el, tid);
}

function getSystemTheme() {
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // Ignore matchMedia errors
  }
  return 'light';
}

function getCurrentTheme() {
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'dark' || attr === 'light') return attr;
  return loadTheme() || getSystemTheme();
}

function syncThemeColorMeta(theme) {
  const resolved = theme === 'dark' ? 'dark' : 'light';
  if (dom.themeColorMeta) {
    const target = THEME_META_COLOR[resolved];
    if (dom.themeColorMeta.getAttribute('content') !== target) {
      dom.themeColorMeta.setAttribute('content', target);
    }
  }
}

function applyTheme(theme, options = {}) {
  const resolved = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', resolved);
  if (!(options && options.deferMeta === true)) {
    syncThemeColorMeta(resolved);
  }
  if (dom.themeToggleBtn) {
    const isDark = resolved === 'dark';
    dom.themeToggleBtn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    dom.themeToggleBtn.setAttribute(
      'aria-label',
      isDark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'
    );
    dom.themeToggleBtn.setAttribute(
      'title',
      isDark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'
    );
  }
}

function initTheme() {
  const saved = loadTheme();
  applyTheme(saved || getSystemTheme());
  window.addEventListener('pagehide', flushPendingThemeSave);

  try {
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onSystemChange = (e) => {
        if (!loadTheme() && state.pendingThemeSave === null) {
          applyTheme(e.matches ? 'dark' : 'light');
        }
      };
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onSystemChange);
      } else if (typeof mq.addListener === 'function') {
        mq.addListener(onSystemChange);
      }
    }
  } catch {
    // Ignore unsupported listener APIs
  }
}

function shouldUseLowPowerThemeFade() {
  try {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn && conn.saveData === true) return true;
    if (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 2) return true;
    if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 2) {
      return true;
    }
  } catch {
    // Ignore restricted navigator properties
  }
  return false;
}

function computeThemeWipeDuration(maxR) {
  return Math.max(320, Math.min(440, Math.round(220 + maxR * 0.13)));
}

function flushPendingThemeSave() {
  if (state.themeSaveTimer !== null) {
    window.clearTimeout(state.themeSaveTimer);
    state.themeSaveTimer = null;
  }
  if (state.pendingThemeSave !== null) {
    const themeToSave = state.pendingThemeSave;
    state.pendingThemeSave = null;
    saveTheme(themeToSave);
  }
}

function scheduleThemeSave(theme, seq) {
  state.pendingThemeSave = theme;
  if (state.themeSaveTimer !== null) {
    window.clearTimeout(state.themeSaveTimer);
  }
  state.themeSaveTimer = window.setTimeout(() => {
    state.themeSaveTimer = null;
    if (state.themeTransitionSeq !== seq) return;
    flushPendingThemeSave();
  }, 0);
}

function beginVtThemeFreeze(seq, safetyMs = 620) {
  if (state.vtThemeTimer !== null) {
    window.clearTimeout(state.vtThemeTimer);
    state.vtThemeTimer = null;
  }
  const rootClass = document.documentElement.classList;
  if (!rootClass.contains('is-vt-theme')) {
    rootClass.add('is-vt-theme');
  }
  state.vtThemeTimer = window.setTimeout(() => {
    if (state.themeTransitionSeq === seq) {
      cancelThemeTransitionAnim();
      document.documentElement.classList.remove('is-vt-theme');
      state.vtThemeTimer = null;
      syncThemeColorMeta(getCurrentTheme());
      flushPendingThemeSave();
    }
  }, safetyMs);
}

function endVtThemeFreeze(seq) {
  if (seq !== undefined && state.themeTransitionSeq !== seq) return;
  if (state.vtThemeTimer !== null) {
    window.clearTimeout(state.vtThemeTimer);
    state.vtThemeTimer = null;
  }
  document.documentElement.classList.remove('is-vt-theme');
}

function cancelThemeFadeVeil() {
  if (state.themeVeilRaf !== null) {
    window.cancelAnimationFrame(state.themeVeilRaf);
    state.themeVeilRaf = null;
  }
  if (state.themeVeilTimer !== null) {
    window.clearTimeout(state.themeVeilTimer);
    state.themeVeilTimer = null;
  }
  if (state.themeVeilAnim) {
    try {
      state.themeVeilAnim.cancel();
    } catch {
      // Ignore errors when cancelling finished or detached animations
    }
    state.themeVeilAnim = null;
  }
  if (state.themeVeilEl) {
    state.themeVeilEl.remove();
    state.themeVeilEl = null;
  }
}

function cancelThemeTransitionAnim() {
  if (state.themeTransitionAnim) {
    try {
      state.themeTransitionAnim.cancel();
    } catch {
      // Ignore errors when cancelling finished or detached animations
    }
    state.themeTransitionAnim = null;
  }
  try {
    const rootEl = document.documentElement;
    const anims =
      typeof document.getAnimations === 'function'
        ? document.getAnimations()
        : rootEl && typeof rootEl.getAnimations === 'function'
          ? rootEl.getAnimations({ subtree: true })
          : [];
    for (const anim of anims) {
      if (anim && anim.effect && anim.effect.pseudoElement === '::view-transition-new(root)') {
        try {
          anim.cancel();
        } catch {
          // Ignore errors when cancelling finished or detached animations
        }
      }
    }
  } catch {
    // Ignore unsupported or restricted getAnimations APIs
  }
}

function applyThemeWithGpuFade(prevTheme, next, transitionSeq) {
  cancelThemeTransitionAnim();
  cancelThemeFadeVeil();
  state.pendingTheme = null;

  const fallbackBg = prevTheme === 'dark' ? '#070c1f' : '#f0f7ff';
  let prevBg = fallbackBg;
  try {
    const bodyBg = document.body ? window.getComputedStyle(document.body).backgroundColor : '';
    if (bodyBg && bodyBg !== 'rgba(0, 0, 0, 0)' && bodyBg !== 'transparent') {
      prevBg = bodyBg;
    }
  } catch {
    prevBg = fallbackBg;
  }

  if (!document.body) {
    endVtThemeFreeze(transitionSeq);
    applyTheme(next);
    scheduleThemeSave(next, transitionSeq);
    return;
  }

  const veil = document.createElement('div');
  veil.className = 'theme-fade-veil';
  veil.setAttribute('aria-hidden', 'true');
  veil.style.backgroundColor = prevBg;
  document.body.appendChild(veil);
  state.themeVeilEl = veil;

  // Freeze CSS transitions while flipping theme so zero heavy box-shadow repaints occur
  beginVtThemeFreeze(transitionSeq, 360);
  applyTheme(next);
  scheduleThemeSave(next, transitionSeq);

  const cleanup = () => {
    if (state.themeVeilEl === veil) {
      cancelThemeFadeVeil();
    } else {
      veil.remove();
    }
    endVtThemeFreeze(transitionSeq);
  };

  state.themeVeilTimer = window.setTimeout(cleanup, 360);

  const startFade = () => {
    state.themeVeilRaf = null;
    if (state.themeTransitionSeq !== transitionSeq || state.themeVeilEl !== veil) return;
    endVtThemeFreeze(transitionSeq);
    if (state.themeVeilTimer !== null) {
      window.clearTimeout(state.themeVeilTimer);
    }
    state.themeVeilTimer = window.setTimeout(cleanup, 280);
    if (typeof veil.animate === 'function') {
      try {
        const anim = veil.animate(
          { opacity: [0.72, 0] },
          {
            duration: 200,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'forwards',
          }
        );
        state.themeVeilAnim = anim;
        if (anim && anim.finished && typeof anim.finished.then === 'function') {
          anim.finished.then(cleanup, cleanup);
        }
        return;
      } catch {
        // Fall back to explicit opacity CSS transition if WAAPI throws
      }
    }
    veil.style.transition = 'opacity 200ms cubic-bezier(0.22, 1, 0.36, 1)';
    veil.style.opacity = '0';
  };

  if (typeof window.requestAnimationFrame === 'function') {
    // Allow 1 painted frame with html.is-vt-theme active before releasing transitions & fading veil
    state.themeVeilRaf = window.requestAnimationFrame(() => {
      if (state.themeTransitionSeq !== transitionSeq || state.themeVeilEl !== veil) return;
      state.themeVeilRaf = window.requestAnimationFrame(startFade);
    });
  } else {
    startFade();
  }
}

function toggleTheme() {
  const current = state.pendingTheme || getCurrentTheme();
  const next = current === 'dark' ? 'light' : 'dark';
  const transitionSeq = ++state.themeTransitionSeq;

  if (prefersReducedMotion()) {
    cancelThemeTransitionAnim();
    cancelThemeFadeVeil();
    endVtThemeFreeze();
    state.pendingTheme = null;
    if (state.themeSaveTimer !== null) {
      window.clearTimeout(state.themeSaveTimer);
      state.themeSaveTimer = null;
    }
    state.pendingThemeSave = null;
    applyTheme(next);
    saveTheme(next);
    return;
  }

  if (typeof document.startViewTransition === 'function' && !shouldUseLowPowerThemeFade()) {
    const rect = dom.themeToggleBtn?.getBoundingClientRect();
    const x =
      rect && (rect.width > 0 || rect.height > 0)
        ? rect.left + rect.width / 2
        : window.innerWidth - 40;
    const y =
      rect && (rect.width > 0 || rect.height > 0)
        ? rect.top + rect.height / 2
        : 40;

    cancelThemeFadeVeil();
    if (state.themeSaveTimer !== null) {
      window.clearTimeout(state.themeSaveTimer);
      state.themeSaveTimer = null;
    }
    state.pendingTheme = next;
    state.pendingThemeSave = next;
    beginVtThemeFreeze(transitionSeq, 620);

    let applied = false;
    try {
      const vt = document.startViewTransition(() => {
        applied = true;
        if (state.themeTransitionSeq === transitionSeq) {
          state.pendingTheme = null;
          applyTheme(next, { deferMeta: true });
        }
      });
      if (vt && vt.ready && typeof vt.ready.then === 'function') {
        vt.ready
          .then(() => {
            if (state.themeTransitionSeq !== transitionSeq) return;
            cancelThemeTransitionAnim();
            try {
              const rootEl = document.documentElement;
              const vv = window.visualViewport;
              const readPseudoSize = (pseudo) => {
                try {
                  const cs = window.getComputedStyle(rootEl, pseudo);
                  return [parseFloat(cs.width) || 0, parseFloat(cs.height) || 0];
                } catch {
                  return [0, 0];
                }
              };
              let [snapPseudoW, snapPseudoH] = readPseudoSize('::view-transition-new(root)');
              if (snapPseudoW <= 0 || snapPseudoH <= 0) {
                const [vtW, vtH] = readPseudoSize('::view-transition');
                if (snapPseudoW <= 0) snapPseudoW = vtW;
                if (snapPseudoH <= 0) snapPseudoH = vtH;
              }
              const snapX = x + (vv ? vv.offsetLeft : 0);
              const snapY = y + (vv ? vv.offsetTop : 0);
              const snapW = Math.max(
                window.innerWidth || 0,
                rootEl.clientWidth || 0,
                vv ? vv.width + vv.offsetLeft : 0,
                snapPseudoW
              );
              const snapH = Math.max(
                window.innerHeight || 0,
                rootEl.clientHeight || 0,
                vv ? vv.height + vv.offsetTop : 0,
                snapPseudoH
              );
              const cornerR = Math.hypot(
                Math.max(snapX, snapW - snapX),
                Math.max(snapY, snapH - snapY)
              );
              // Slight overshoot past the farthest corner so the arc glides off-screen smoothly
              // without crawling inside the bottom-left wedge or stopping short of mobile safe-areas.
              const maxR = Math.ceil(cornerR * 1.06) + 28;
              const duration = computeThemeWipeDuration(maxR);
              beginVtThemeFreeze(transitionSeq, duration + 180);

              const anim = rootEl.animate(
                {
                  clipPath: [
                    `circle(0px at ${snapX}px ${snapY}px)`,
                    `circle(${maxR}px at ${snapX}px ${snapY}px)`,
                  ],
                },
                {
                  duration,
                  easing: 'cubic-bezier(0.37, 0, 0.63, 1)',
                  fill: 'backwards',
                  pseudoElement: '::view-transition-new(root)',
                }
              );
              state.themeTransitionAnim = anim;
            } catch {
              // Ignore animation errors on rapid toggles or partial pseudo-element support
            }
          })
          .catch(() => {});
      }
      if (vt && vt.updateCallbackDone && typeof vt.updateCallbackDone.then === 'function') {
        vt.updateCallbackDone.then(
          () => {},
          () => {
            if (state.themeTransitionSeq === transitionSeq) {
              state.pendingTheme = null;
              if (!applied) applyTheme(next);
              cancelThemeTransitionAnim();
              endVtThemeFreeze(transitionSeq);
              syncThemeColorMeta(getCurrentTheme());
              flushPendingThemeSave();
            }
          }
        );
      }
      if (vt && vt.finished && typeof vt.finished.then === 'function') {
        const onFinished = () => {
          if (state.themeTransitionSeq === transitionSeq) {
            state.pendingTheme = null;
            cancelThemeTransitionAnim();
            endVtThemeFreeze(transitionSeq);
            syncThemeColorMeta(getCurrentTheme());
            flushPendingThemeSave();
          }
        };
        vt.finished.then(onFinished, onFinished);
      } else {
        syncThemeColorMeta(getCurrentTheme());
        scheduleThemeSave(next, transitionSeq);
      }
      return;
    } catch {
      if (state.themeTransitionSeq === transitionSeq) {
        state.pendingTheme = null;
      }
      cancelThemeTransitionAnim();
      endVtThemeFreeze(transitionSeq);
      if (applied) {
        syncThemeColorMeta(getCurrentTheme());
        scheduleThemeSave(next, transitionSeq);
        return;
      }
      // Fall through to pure-GPU opacity veil fallback if startViewTransition throws
    }
  }

  applyThemeWithGpuFade(current, next, transitionSeq);
}

/* ==================== TOAST & MODALS ==================== */

const TOAST_ICONS = Object.freeze({
  info: 'info',
  success: 'check-circle-2',
  warn: 'alert-triangle',
  error: 'x-circle',
});

function showToast(message, type = 'info') {
  if (!dom.toastContainer) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', 'status');
  const iconName = TOAST_ICONS[type] || 'info';
  el.innerHTML = `${icon(iconName, { size: 16 })}<span>${escapeHtml(message)}</span>`;
  dom.toastContainer.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-visible'));
  window.setTimeout(() => {
    el.classList.remove('is-visible');
    window.setTimeout(() => el.remove(), 260);
  }, 3200);
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableElements(container) {
  if (!container) return [];
  return [...container.querySelectorAll(FOCUSABLE_SELECTOR)].filter((el) => {
    if (el.classList.contains('hidden')) return false;
    if (el.closest('.hidden')) return false;
    return el.offsetParent !== null || el === document.activeElement;
  });
}

function isModalEffectivelyOpen(el) {
  return Boolean(
    el && !el.classList.contains('hidden') && !el.classList.contains('is-closing')
  );
}

function cancelModalPending(el) {
  if (!el) return;
  const openRaf = modalOpenRafs.get(el);
  if (openRaf !== undefined) {
    window.cancelAnimationFrame(openRaf);
    modalOpenRafs.delete(el);
  }
  const closeTid = modalCloseTimers.get(el);
  if (closeTid !== undefined) {
    window.clearTimeout(closeTid);
    modalCloseTimers.delete(el);
  }
  const closeHandler = modalCloseHandlers.get(el);
  if (closeHandler) {
    el.removeEventListener('transitionend', closeHandler);
    modalCloseHandlers.delete(el);
  }
  el.classList.remove('is-closing');
}

function getTopActiveDialog() {
  for (let i = state.modalStack.length - 1; i >= 0; i -= 1) {
    const entry = state.modalStack[i];
    if (isModalEffectivelyOpen(entry?.el)) {
      return entry.el;
    }
  }
  return null;
}

function hasBlockingModalOpen() {
  return (
    isModalEffectivelyOpen(dom.statsModal) ||
    isModalEffectivelyOpen(dom.confirmModal) ||
    isModalEffectivelyOpen(dom.installModal)
  );
}

function syncBodyModalLock() {
  document.body.classList.toggle('modal-open', hasBlockingModalOpen());
}

function openModal(el, initialFocusEl = null, { lockScroll = true } = {}) {
  if (!el) return;
  cancelModalPending(el);
  const alreadyOpen = state.modalStack.some((item) => item.el === el);
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  el.classList.remove('hidden', 'is-closing');
  el.removeAttribute('inert');
  if (!alreadyOpen) {
    state.modalStack.push({ el, previousFocus });
  }
  if (lockScroll) {
    syncBodyModalLock();
  }
  const target =
    initialFocusEl && !initialFocusEl.disabled
      ? initialFocusEl
      : getFocusableElements(el)[0] || el;

  if (prefersReducedMotion()) {
    el.classList.add('is-open');
    if (target && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
    return;
  }

  void el.offsetWidth;
  const rafId = window.requestAnimationFrame(() => {
    modalOpenRafs.delete(el);
    if (!isModalEffectivelyOpen(el)) return;
    el.classList.add('is-open');
    if (target && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  });
  modalOpenRafs.set(el, rafId);
}

function closeModal(el, { restoreFocus = true, immediate = false } = {}) {
  if (!el) return;
  const idx = state.modalStack.findIndex((item) => item.el === el);
  let prev = null;
  if (idx !== -1) {
    prev = state.modalStack[idx].previousFocus;
    state.modalStack.splice(idx, 1);
  }

  const wasHidden = el.classList.contains('hidden');
  if (!immediate && (wasHidden || el.classList.contains('is-closing'))) {
    syncBodyModalLock();
    return;
  }
  cancelModalPending(el);
  el.classList.remove('is-open');
  el.setAttribute('inert', '');

  if (immediate || wasHidden || prefersReducedMotion()) {
    el.classList.add('hidden');
    el.classList.remove('is-closing');
    syncBodyModalLock();
  } else {
    el.classList.add('is-closing');
    // Release body scroll lock immediately so rapid Esc spam never leaves modal-open stuck
    syncBodyModalLock();

    const panelEl = el.querySelector('.modal-card, .pause-box');
    const finishClose = () => {
      cancelModalPending(el);
      el.classList.add('hidden');
      syncBodyModalLock();
    };
    const onEnd = (ev) => {
      if (ev.target === panelEl || ev.target === el) {
        finishClose();
      }
    };
    modalCloseHandlers.set(el, onEnd);
    el.addEventListener('transitionend', onEnd);
    const tid = window.setTimeout(finishClose, 280);
    modalCloseTimers.set(el, tid);
  }

  if (
    restoreFocus &&
    prev &&
    prev.isConnected &&
    !prev.closest('.hidden') &&
    !prev.closest('[inert]')
  ) {
    prev.focus({ preventScroll: true });
  }
}

function trapModalTab(e) {
  const dialog = getTopActiveDialog();
  if (!dialog) return;
  const focusables = getFocusableElements(dialog);
  if (focusables.length === 0) {
    e.preventDefault();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (!dialog.contains(active)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus({ preventScroll: true });
    return;
  }
  if (e.shiftKey && active === first) {
    e.preventDefault();
    last.focus({ preventScroll: true });
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus({ preventScroll: true });
  }
}

function openConfirmModal({ title, message, okLabel = 'Xác nhận', danger = false, onConfirm }) {
  dom.confirmTitle.textContent = title;
  dom.confirmMessage.textContent = message;
  dom.confirmOkBtn.textContent = okLabel;
  dom.confirmOkBtn.classList.toggle('is-danger', Boolean(danger));
  dom.confirmModal.classList.toggle('is-danger', Boolean(danger));
  state.confirmCallback = onConfirm;
  openModal(dom.confirmModal, dom.confirmOkBtn);
}

function closeConfirmModal({ restoreFocus = true } = {}) {
  state.confirmCallback = null;
  closeModal(dom.confirmModal, { restoreFocus });
}

function openStatsModal(tabOverride = null) {
  if (tabOverride === 'topics' || tabOverride === 'history' || tabOverride === 'backup') {
    state.statsTab = tabOverride;
  }
  state.progress = loadProgress();
  state.history = loadHistory();
  const wasOpen = isModalEffectivelyOpen(dom.statsModal);
  renderStatsModalBody(dom.statsModalBody, {
    manifest: state.manifest,
    progress: state.progress,
    history: state.history,
    topicMap: state.topicMap,
    activeTab: state.statsTab,
  });
  if (!wasOpen) {
    const activeTabBtn = dom.statsModalBody.querySelector('.stats-tab-btn.is-active');
    const closeBtn = dom.statsModal.querySelector('[data-action="close-stats"]');
    openModal(dom.statsModal, activeTabBtn || closeBtn);
  }
}

function switchStatsTab(tabName) {
  if (tabName !== 'topics' && tabName !== 'history' && tabName !== 'backup') return;
  const prevTab = state.statsTab;
  state.statsTab = tabName;
  dom.statsModalBody.querySelectorAll('[data-action="switch-stats-tab"]').forEach((btn) => {
    const active = btn.getAttribute('data-tab') === tabName;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  ['topics', 'history', 'backup'].forEach((name) => {
    const panel = document.getElementById(`stats-panel-${name}`);
    if (!panel) return;
    const isTarget = name === tabName;
    panel.classList.toggle('hidden', !isTarget);
    if (isTarget && prevTab !== tabName) {
      triggerPopAnimation(panel, 'is-tab-enter', 190);
    } else if (!isTarget) {
      panel.classList.remove('is-tab-enter');
    }
  });
  if (dom.statsModalBody) dom.statsModalBody.scrollTop = 0;
}

function closeStatsModal({ restoreFocus = true } = {}) {
  closeModal(dom.statsModal, { restoreFocus });
}

/* ==================== APP INSTALL MODAL & SERVICE WORKER ==================== */

const INSTALL_INLINE_ICONS = Object.freeze({
  share:
    '<svg class="icon" xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" x2="12" y1="2" y2="15"/></svg>',
  'plus-square':
    '<svg class="icon" xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M8 12h8"/><path d="M12 8v8"/></svg>',
  'more-vertical':
    '<svg class="icon" xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/></svg>',
});

function detectInstallMode() {
  if (state.deferredInstallPrompt) return 'native';
  const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
  const platform = typeof navigator !== 'undefined' ? String(navigator.platform || '') : '';
  const maxTouchPoints =
    typeof navigator !== 'undefined' && typeof navigator.maxTouchPoints === 'number'
      ? navigator.maxTouchPoints
      : 0;

  if (/FBAN|FBAV|FB_IAB|Zalo|Instagram|Line\/|Musical_ly|TikTok|BytedanceWebview/i.test(ua)) {
    return 'in_app';
  }
  const isIos =
    /iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  if (isIos) {
    if (/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua)) return 'ios_alt';
    return 'ios_safari';
  }
  return 'android_manual';
}

function renderInstallModalContent() {
  if (!dom.installModalDynamic || !dom.installModalFooter) return;
  const mode = detectInstallMode();

  if (mode === 'native') {
    dom.installModalDynamic.innerHTML = `
      <div class="install-note-card">
        ${icon('info', { size: 16 })}
        <span>Nhấn <strong>Đồng ý cài đặt</strong> để thêm Grammar Master dưới dạng ứng dụng trên máy.</span>
      </div>
    `;
    dom.installModalFooter.innerHTML = `
      <button type="button" class="btn-sec install-btn-later" data-action="close-install">Để sau</button>
      <button type="button" id="install-confirm-btn" class="btn btn-gold install-btn-confirm" data-action="confirm-install-app">
        ${icon('download', { size: 17, strokeWidth: 2.2 })}
        <span>Đồng ý cài đặt</span>
      </button>
    `;
    return;
  }

  if (mode === 'ios_safari') {
    dom.installModalDynamic.innerHTML = `
      <div class="install-steps-card">
        <p class="install-steps-title">Hướng dẫn cài trên iPhone / iPad (Safari)</p>
        <ol class="install-steps">
          <li class="install-step">
            <span class="install-step-num" aria-hidden="true">1</span>
            <span class="install-step-text">Chạm biểu tượng <span class="nowrap"><strong>Chia sẻ</strong> <span class="install-inline-badge" aria-hidden="true">${INSTALL_INLINE_ICONS.share}</span></span> ở thanh dưới cùng trình duyệt.</span>
          </li>
          <li class="install-step">
            <span class="install-step-num" aria-hidden="true">2</span>
            <span class="install-step-text">Cuộn nhẹ và chọn <strong>Thêm vào Màn hình</strong> <span class="nowrap"><strong>chính</strong> <span class="install-inline-badge" aria-hidden="true">${INSTALL_INLINE_ICONS['plus-square']}</span>.</span></span>
          </li>
          <li class="install-step">
            <span class="install-step-num" aria-hidden="true">3</span>
            <span class="install-step-text">Nhấn <span class="nowrap"><strong>Thêm</strong> <span class="install-inline-badge" aria-hidden="true">${icon('check', { size: 13, strokeWidth: 2.6 })}</span></span> ở góc trên phải để hoàn tất.</span>
          </li>
        </ol>
      </div>
    `;
  } else if (mode === 'ios_alt') {
    dom.installModalDynamic.innerHTML = `
      <div class="install-steps-card">
        <p class="install-steps-title">Hướng dẫn cài trên iPhone / iPad</p>
        <ol class="install-steps">
          <li class="install-step">
            <span class="install-step-num" aria-hidden="true">1</span>
            <span class="install-step-text">Chạm biểu tượng <strong>Chia sẻ</strong> <span class="install-inline-badge" aria-hidden="true">${INSTALL_INLINE_ICONS.share}</span> ở góc trên phải trình duyệt.</span>
          </li>
          <li class="install-step">
            <span class="install-step-num" aria-hidden="true">2</span>
            <span class="install-step-text">Chọn <strong>Thêm vào Màn hình chính</strong> <span class="install-inline-badge" aria-hidden="true">${INSTALL_INLINE_ICONS['plus-square']}</span> rồi nhấn <strong>Thêm</strong>.</span>
          </li>
        </ol>
        <p class="install-steps-hint">Nếu không thấy tùy chọn này, hãy mở trang bằng trình duyệt <strong>Safari</strong>.</p>
      </div>
    `;
  } else if (mode === 'in_app') {
    dom.installModalDynamic.innerHTML = `
      <div class="install-note-card is-warn">
        ${icon('info', { size: 16 })}
        <span>Hãy mở trang bằng <strong>Chrome</strong> (Android) hoặc <strong>Safari</strong> (iPhone) để cài đặt ứng dụng.</span>
      </div>
    `;
  } else {
    dom.installModalDynamic.innerHTML = `
      <div class="install-steps-card">
        <p class="install-steps-title">Hướng dẫn cài trên trình duyệt điện thoại</p>
        <ol class="install-steps">
          <li class="install-step">
            <span class="install-step-num" aria-hidden="true">1</span>
            <span class="install-step-text">Chạm biểu tượng menu <span class="install-inline-badge" aria-hidden="true">${INSTALL_INLINE_ICONS['more-vertical']}</span> ở góc trên phải trình duyệt.</span>
          </li>
          <li class="install-step">
            <span class="install-step-num" aria-hidden="true">2</span>
            <span class="install-step-text">Chọn <strong>Cài đặt ứng dụng</strong> (hoặc <strong>Thêm vào màn hình chính</strong>) và xác nhận.</span>
          </li>
        </ol>
      </div>
    `;
  }

  dom.installModalFooter.innerHTML = `
    <button type="button" id="install-done-btn" class="btn-modal-ok install-btn-done" data-action="close-install">Đã hiểu</button>
  `;
}

function openInstallModal() {
  if (!dom.installModal) return;
  renderInstallModalContent();
  const focusTarget =
    document.getElementById('install-confirm-btn') ||
    document.getElementById('install-done-btn') ||
    dom.installModal.querySelector('[data-action="close-install"]');
  openModal(dom.installModal, focusTarget);
}

function closeInstallModal({ restoreFocus = true } = {}) {
  closeModal(dom.installModal, { restoreFocus });
}

async function handleConfirmInstallApp() {
  const promptEvent = state.deferredInstallPrompt;
  if (!promptEvent || state.isInstallingApp) {
    renderInstallModalContent();
    return;
  }
  state.isInstallingApp = true;
  const confirmBtn = document.getElementById('install-confirm-btn');
  if (confirmBtn) confirmBtn.disabled = true;
  // Clear before prompting because beforeinstallprompt is one-shot per specification
  state.deferredInstallPrompt = null;

  try {
    if (typeof promptEvent.prompt === 'function') {
      await promptEvent.prompt();
    }
    const choice = await promptEvent.userChoice;
    const isInstalledNow =
      document.documentElement.getAttribute('data-app-installed') === 'true';
    closeInstallModal({ restoreFocus: !isInstalledNow });
    if (choice && choice.outcome === 'accepted') {
      if (!isInstalledNow) {
        showToast('Đang cài đặt Grammar Master vào màn hình chính...', 'success');
      }
    } else {
      showToast('Bạn có thể cài đặt lại bất cứ lúc nào.', 'info');
    }
  } catch {
    closeInstallModal();
    showToast('Chưa thể mở hộp thoại cài đặt. Hãy thử lại sau.', 'warn');
  } finally {
    state.isInstallingApp = false;
    if (confirmBtn) confirmBtn.disabled = false;
  }
}

function initInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    if (isModalEffectivelyOpen(dom.installModal)) {
      renderInstallModalContent();
      document.getElementById('install-confirm-btn')?.focus({ preventScroll: true });
    }
  });

  window.addEventListener('appinstalled', () => {
    state.deferredInstallPrompt = null;
    document.documentElement.setAttribute('data-app-installed', 'true');
    if (isModalEffectivelyOpen(dom.installModal)) {
      closeInstallModal({ restoreFocus: false });
    }
    showToast('Đã cài đặt ứng dụng thành công!', 'success');
  });

  try {
    if (window.matchMedia) {
      const mq = window.matchMedia('(display-mode: standalone)');
      if (mq.matches) {
        document.documentElement.setAttribute('data-standalone', 'true');
      }
      const onStandaloneChange = (ev) => {
        if (ev.matches) {
          document.documentElement.setAttribute('data-standalone', 'true');
          if (isModalEffectivelyOpen(dom.installModal)) {
            closeInstallModal({ restoreFocus: false });
          }
        }
      };
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onStandaloneChange);
      } else if (typeof mq.addListener === 'function') {
        mq.addListener(onStandaloneChange);
      }
    }
  } catch {
    // Ignore unsupported matchMedia APIs
  }
}

function initServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const { protocol, hostname } = window.location || {};
  const isAllowedOrigin =
    protocol === 'https:' ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]';
  if (!isAllowedOrigin) return;

  const register = () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  };
  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}

/* ==================== HELPERS ==================== */

function countAnswered() {
  const items = state.quiz?.items || [];
  let n = 0;
  for (const item of items) {
    if (isItemAnswered(item, state.answers.get(item.id))) n += 1;
  }
  return n;
}

function markItemsSeenOnce(items) {
  if (!Array.isArray(items) || items.length === 0) return;
  const fresh = [];
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || !item.id) continue;
    if (state.seenIds.has(item.id)) continue;
    state.seenIds.add(item.id);
    fresh.push(item);
  }
  if (fresh.length > 0) {
    state.progress = markSeen(fresh);
  }
}

function initDefaultExpandedCategories() {
  const cats = Array.isArray(state.manifest?.categories) ? state.manifest.categories : [];
  const allCatIds = cats.map((c) => c.id);
  const isMobile =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(max-width: 600px)').matches;

  if (!isMobile) {
    state.expandedCategories = new Set(allCatIds);
    return;
  }

  const open = new Set();
  for (const tid of state.settings.selectedTopics || []) {
    const t = state.topicMap.get(tid);
    if (t && t.category) open.add(t.category);
  }
  if (open.size === 0 && allCatIds.length > 0) {
    open.add(allCatIds.includes('tenses') ? 'tenses' : allCatIds[0]);
  }
  state.expandedCategories = open;
}

function syncTopicFilterUi(counts = null) {
  const hasQuery = String(state.searchQuery || '').trim().length > 0;
  const hasLevel = state.levelFilter !== 'all';

  if (dom.topicSearchClear) {
    dom.topicSearchClear.classList.toggle('is-visible', hasQuery);
    dom.topicSearchClear.toggleAttribute('inert', !hasQuery);
    dom.topicSearchClear.setAttribute('aria-hidden', hasQuery ? 'false' : 'true');
  }
  if (dom.topicSearchKbd) {
    dom.topicSearchKbd.classList.toggle('is-visible', !hasQuery);
  }

  document.querySelectorAll('[data-action="filter-level"]').forEach((btn) => {
    const active = btn.getAttribute('data-level') === state.levelFilter;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  if (dom.topicSearchMeta && dom.topicSearchMetaCollapse) {
    if (hasQuery || hasLevel) {
      if (counts) {
        const parts = [];
        if (hasLevel) parts.push(`trình độ ${state.levelFilter.toUpperCase()}`);
        if (hasQuery) parts.push(`"${state.searchQuery.trim()}"`);
        dom.topicSearchMeta.textContent = `Hiển thị ${counts.visibleCount} / ${counts.totalCount} chủ đề (${parts.join(' · ')})`;
        setCollapseOpen(dom.topicSearchMetaCollapse, true);
      }
    } else {
      setCollapseOpen(dom.topicSearchMetaCollapse, false);
    }
  }

  if (dom.toggleAllCatsBtn && state.manifest) {
    const cats = Array.isArray(state.manifest.categories) ? state.manifest.categories : [];
    const allOpen = cats.length > 0 && cats.every((c) => state.expandedCategories.has(c.id));
    dom.toggleAllCatsBtn.disabled = hasQuery || hasLevel;
    dom.toggleAllCatsBtn.setAttribute(
      'aria-label',
      allOpen ? 'Thu gọn tất cả nhóm chủ đề' : 'Mở tất cả nhóm chủ đề'
    );
    dom.toggleAllCatsBtn.innerHTML = allOpen
      ? `${icon('chevrons-down-up', { size: 14 })}<span>Thu gọn</span>`
      : `${icon('chevrons-up-down', { size: 14 })}<span>Mở tất cả</span>`;
  }
}

function renderTopicsOnly() {
  if (!state.manifest) return;
  const counts = renderTopicsByCategory(dom.topicsContainer, {
    manifest: state.manifest,
    settings: state.settings,
    progress: state.progress,
    searchQuery: state.searchQuery,
    levelFilter: state.levelFilter,
    expandedCategories: state.expandedCategories,
  });
  syncTopicFilterUi(counts);
}

function syncCategoryAccordionInPlace() {
  if (!state.manifest || !dom.topicsContainer) return false;
  const sections = dom.topicsContainer.querySelectorAll('.topic-category[data-category]');
  if (sections.length === 0) return false;

  const isFiltering =
    String(state.searchQuery || '').trim().length > 0 || state.levelFilter !== 'all';

  sections.forEach((section) => {
    const catId = section.getAttribute('data-category');
    const isOpen = isFiltering ? true : state.expandedCategories.has(catId);
    section.classList.toggle('is-open', isOpen);
    section.classList.toggle('is-collapsed', !isOpen);

    const header = section.querySelector('.topic-cat-header');
    if (header) {
      header.classList.toggle('is-open', isOpen);
      header.classList.toggle('is-collapsed', !isOpen);
    }

    const btn = section.querySelector('.cat-accordion-btn');
    if (btn) {
      btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }

    const collapse = section.querySelector('.topic-grid-collapse');
    if (collapse) {
      collapse.classList.toggle('is-open', isOpen);
      collapse.toggleAttribute('inert', !isOpen);
    }
  });

  syncTopicFilterUi();
  return true;
}

function syncAdvancedPanelState() {
  if (!dom.advPanel) return;
  const isWizard = state.resolvedSetupLayout === 'wizard';
  const isExpanded = isWizard || state.advPanelOpen;
  dom.advPanel.classList.toggle('is-open', state.advPanelOpen);
  dom.advPanel.toggleAttribute('inert', !isExpanded);
  dom.advPanel.setAttribute('aria-hidden', isExpanded ? 'false' : 'true');
  if (dom.advToggleBtn) {
    dom.advToggleBtn.setAttribute('aria-expanded', state.advPanelOpen ? 'true' : 'false');
  }
}

const PRESET_OWNED_KEYS = Object.freeze({
  quick: new Set(['countMode', 'totalCount', 'poolStrategy', 'feedbackMode', 'timerMode']),
  standard: new Set(['countMode', 'totalCount', 'poolStrategy', 'feedbackMode', 'timerMode']),
  comprehensive: new Set([
    'selectedTopics',
    'enabledModes',
    'countMode',
    'perModeCounts',
    'topicDistribution',
    'poolStrategy',
    'feedbackMode',
    'timerMode',
  ]),
  mock_exam: new Set([
    'enabledModes',
    'countMode',
    'totalCount',
    'poolStrategy',
    'feedbackMode',
    'timerMode',
    'timerMinutes',
    'autoSubmitOnTimeout',
    'showTopicTag',
    'showContextTag',
    'showTranslationHint',
  ]),
  mistakes: new Set([
    'selectedTopics',
    'enabledModes',
    'countMode',
    'totalCount',
    'poolStrategy',
    'feedbackMode',
    'selectedContexts',
    'difficulties',
    'dialogueFilter',
    'timerMode',
  ]),
});

const USER_BASE_KEYS = new Set([
  'selectedTopics',
  'enabledModes',
  'countMode',
  'totalCount',
  'perModeCounts',
  'difficulties',
  'selectedContexts',
  'dialogueFilter',
  'topicDistribution',
  'poolStrategy',
  'feedbackMode',
  'timerMode',
  'timerMinutes',
  'autoSubmitOnTimeout',
  'showTopicTag',
  'showContextTag',
  'showTranslationHint',
]);

function reconcileSelectionForBank(settingsObj, manifest, { allowFallback = false } = {}) {
  if (!manifest || !settingsObj || settingsObj.useExpandedBank !== false) {
    return {
      selectedTopics: [...(settingsObj?.selectedTopics || [])],
      enabledModes: [...(settingsObj?.enabledModes || [])],
      changed: false,
    };
  }

  const rawTopics = Array.isArray(settingsObj.selectedTopics) ? settingsObj.selectedTopics : [];
  let nextTopics = rawTopics.filter((id) => {
    const t = state.topicMap.get(id);
    return t && isTopicAvailableForSettings(t, settingsObj);
  });
  if (allowFallback && nextTopics.length === 0) {
    const ps = state.topicMap.get('present_simple');
    if (ps && isTopicAvailableForSettings(ps, settingsObj)) {
      nextTopics = ['present_simple'];
    } else {
      const firstAvail = (manifest.topics || []).find((t) =>
        isTopicAvailableForSettings(t, settingsObj)
      );
      nextTopics = firstAvail ? [firstAvail.id] : [];
    }
  }

  const probe = { ...settingsObj, selectedTopics: nextTopics };
  const rawModes = Array.isArray(settingsObj.enabledModes) ? settingsObj.enabledModes : [];
  let nextModes = MODE_ORDER.filter(
    (m) => rawModes.includes(m) && isModeAvailableForSettings(m, manifest, probe)
  );
  if (allowFallback && nextModes.length === 0) {
    nextModes = MODE_ORDER.filter((m) => isModeAvailableForSettings(m, manifest, probe));
  }

  const changed =
    nextTopics.length !== rawTopics.length ||
    nextTopics.some((id, i) => id !== rawTopics[i]) ||
    nextModes.length !== rawModes.length ||
    nextModes.some((m, i) => m !== rawModes[i]);

  return { selectedTopics: nextTopics, enabledModes: nextModes, changed };
}

function getEligibleWrongEntries(settings = state.settings) {
  const wrongEntries = Object.values(state.progress?.wrong || {});
  const useExpanded = settings?.useExpandedBank !== false;
  if (useExpanded || !state.manifest) {
    return wrongEntries.filter((e) => state.topicMap.has(e?.tag));
  }
  return wrongEntries.filter((e) => {
    const t = state.topicMap.get(e?.tag);
    return t && getModeSourceCount(t.modes?.[e?.type], false) > 0;
  });
}

function cloneUserBase(src = state.settings) {
  const s = src || DEFAULT_SETTINGS;
  return {
    selectedTopics: [...(s.selectedTopics || [])],
    enabledModes: [...(s.enabledModes || [])],
    countMode: s.countMode ?? DEFAULT_SETTINGS.countMode,
    totalCount: Number(s.totalCount) || DEFAULT_SETTINGS.totalCount,
    perModeCounts: {
      ...DEFAULT_SETTINGS.perModeCounts,
      ...(s.perModeCounts || {}),
    },
    difficulties: [...(s.difficulties || DEFAULT_SETTINGS.difficulties)],
    selectedContexts: [...(s.selectedContexts || [])],
    dialogueFilter: s.dialogueFilter ?? DEFAULT_SETTINGS.dialogueFilter,
    topicDistribution: s.topicDistribution ?? DEFAULT_SETTINGS.topicDistribution,
    poolStrategy: s.poolStrategy ?? DEFAULT_SETTINGS.poolStrategy,
    feedbackMode: s.feedbackMode ?? DEFAULT_SETTINGS.feedbackMode,
    timerMode: s.timerMode ?? DEFAULT_SETTINGS.timerMode,
    timerMinutes: Number(s.timerMinutes) || DEFAULT_SETTINGS.timerMinutes,
    autoSubmitOnTimeout: Boolean(s.autoSubmitOnTimeout),
    showTopicTag: s.showTopicTag ?? DEFAULT_SETTINGS.showTopicTag,
    showContextTag: s.showContextTag ?? DEFAULT_SETTINGS.showContextTag,
    showTranslationHint: Boolean(s.showTranslationHint),
  };
}

function captureUserBase(fromSettings = state.settings) {
  state.userBase = cloneUserBase(fromSettings);
  return state.userBase;
}

function didSettingValueChange(prev, next, key) {
  const a = prev?.[key];
  const b = next?.[key];
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length !== b.length || a.some((v, i) => v !== b[i]);
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
      if (a[k] !== b[k]) return true;
    }
    return false;
  }
  return a !== b;
}

function handleManualSettingsMutation(prevSettings, changedKeys) {
  const mutated = changedKeys.filter((k) => didSettingValueChange(prevSettings, state.settings, k));
  if (mutated.length === 0) return;

  if (!state.activePreset) {
    captureUserBase(state.settings);
    return;
  }

  const owned = PRESET_OWNED_KEYS[state.activePreset];
  const brokePreset = owned ? mutated.some((k) => owned.has(k)) : true;
  if (brokePreset) {
    state.activePreset = null;
    captureUserBase(state.settings);
    return;
  }

  if (!state.userBase) {
    captureUserBase(state.settings);
    return;
  }
  const latest = cloneUserBase(state.settings);
  for (const k of mutated) {
    if (USER_BASE_KEYS.has(k)) {
      state.userBase[k] = latest[k];
    }
  }
}

function syncPresetChips() {
  const activePreset = state.activePreset;
  document.querySelectorAll('[data-action="apply-preset"]').forEach((btn) => {
    const match = activePreset !== null && btn.getAttribute('data-preset') === activePreset;
    btn.classList.toggle('is-active', match);
    btn.setAttribute('aria-pressed', match ? 'true' : 'false');
  });
}

function clearStartButtonPulseListeners() {
  if (state.presetPulseTimer !== null) {
    window.clearTimeout(state.presetPulseTimer);
    state.presetPulseTimer = null;
  }
  if (state.presetPulseCleanups.length > 0) {
    state.presetPulseCleanups.forEach((fn) => fn());
    state.presetPulseCleanups = [];
  }
}

function pulseStartButtons() {
  const targets = [
    dom.stickyStartBtn,
    dom.wizQuickStartBtn,
    dom.wizS2StartBtn,
    dom.wizS3StartBtn,
    dom.startBtn,
  ].filter(Boolean);
  clearStartButtonPulseListeners();
  targets.forEach((btn) => btn.classList.remove('is-pulse'));

  if (
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }

  requestAnimationFrame(() => {
    targets.forEach((btn) => {
      if (btn.disabled) return;
      const onAnimEnd = (e) => {
        if (e.animationName === 'ctaHaloGold' || e.animationName === 'ctaHaloBrand') {
          btn.classList.remove('is-pulse');
          btn.removeEventListener('animationend', onAnimEnd);
        }
      };
      btn.addEventListener('animationend', onAnimEnd);
      state.presetPulseCleanups.push(() => btn.removeEventListener('animationend', onAnimEnd));
      btn.classList.add('is-pulse');
    });
    state.presetPulseTimer = window.setTimeout(() => {
      targets.forEach((btn) => btn.classList.remove('is-pulse'));
      clearStartButtonPulseListeners();
    }, 760);
  });
}

/* ==================== HYBRID SETUP LAYOUT & SCROLL FADES ==================== */

function resolveSetupLayout(pref = state.settings.setupLayout) {
  if (pref === 'wizard' || pref === 'full') return pref;
  try {
    if (window.matchMedia && window.matchMedia('(max-width: 600px)').matches) {
      return 'wizard';
    }
  } catch {
    // Fallback to full layout
  }
  return 'full';
}

function syncWizardStepper(summary = null) {
  if (!dom.setupStepper) return;
  const s = summary || (state.manifest ? computeSetupSummary() : null);
  const topicCount = s ? s.topicCount : (state.settings.selectedTopics || []).length;
  const modeCount = s ? s.modeCount : (state.settings.enabledModes || []).length;
  const plannedTotal = s ? s.plannedTotal : 0;

  dom.setupStepper.querySelectorAll('[data-action="wizard-goto"]').forEach((btn) => {
    const step = Number(btn.getAttribute('data-step'));
    const isActive = step === state.wizardStep;
    const wasDone = btn.classList.contains('is-done');
    const isDone =
      (step === 1 && state.wizardStep > 1 && topicCount > 0) ||
      (step === 2 && state.wizardStep > 2 && modeCount > 0 && plannedTotal > 0);

    btn.classList.toggle('is-active', isActive);
    btn.classList.toggle('is-done', isDone);
    if (isActive) {
      btn.setAttribute('aria-current', 'step');
    } else {
      btn.removeAttribute('aria-current');
    }

    const numEl = btn.querySelector('.stepper-num');
    if (numEl) {
      if (isDone !== wasDone || numEl.childNodes.length === 0) {
        numEl.innerHTML = isDone
          ? icon('check', { size: 13, strokeWidth: 2.8 })
          : String(step);
      }
      if (!wasDone && isDone) {
        triggerPopAnimation(numEl, 'is-pop', 240);
      }
    }
  });

  if (dom.stepperAdvDot) {
    dom.stepperAdvDot.classList.toggle('is-visible', state.advCustomCount > 0);
  }
}

function applySetupLayout() {
  const pref = state.settings.setupLayout;
  const attrLayout = pref === 'wizard' || pref === 'full' ? pref : 'auto';
  const resolved = resolveSetupLayout(pref);
  state.resolvedSetupLayout = resolved;
  document.documentElement.setAttribute('data-setup-layout', attrLayout);

  if (dom.setupView) {
    dom.setupView.setAttribute('data-wizard-step', String(state.wizardStep));
  }

  document.querySelectorAll('[data-action="set-setup-layout"]').forEach((btn) => {
    const active = btn.getAttribute('data-layout') === resolved;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  syncAdvancedPanelState();
  syncWizardStepper();
  updateStickyLaunchBarVisibility();
  updateAllScrollFades();
}

function initSetupLayoutListener() {
  applySetupLayout();
  try {
    if (window.matchMedia) {
      const mq = window.matchMedia('(max-width: 600px)');
      const onLayoutMediaChange = () => {
        if (state.settings.setupLayout === 'auto') {
          applySetupLayout();
        }
      };
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onLayoutMediaChange);
      } else if (typeof mq.addListener === 'function') {
        mq.addListener(onLayoutMediaChange);
      }
    }
  } catch {
    // Ignore unsupported matchMedia listener APIs
  }
}

function setSetupLayoutMode(mode) {
  if (mode !== 'wizard' && mode !== 'full') return;
  state.settings = saveSettings({ setupLayout: mode });
  applySetupLayout();
  syncStickyLaunchBar();
}

function goToWizardStep(step, { scroll = true } = {}) {
  const prevStep = state.wizardStep;
  const clamped = Math.max(1, Math.min(3, Math.round(Number(step) || 1)));
  state.wizardStep = clamped;
  if (dom.setupView) {
    if (clamped !== prevStep) {
      dom.setupView.setAttribute('data-step-dir', clamped > prevStep ? 'next' : 'prev');
    }
    dom.setupView.setAttribute('data-wizard-step', String(clamped));
  }
  syncAdvancedPanelState();
  const summary = state.manifest ? computeSetupSummary() : null;
  syncWizardStepper(summary);
  syncStickyLaunchBar(summary);
  updateAllScrollFades();

  if (scroll && state.resolvedSetupLayout === 'wizard' && dom.setupStepper) {
    const rect = dom.setupStepper.getBoundingClientRect();
    if (rect.top < 8) {
      const targetY = Math.max(0, window.scrollY + rect.top - 10);
      window.scrollTo({ top: targetY, behavior: 'smooth' });
    }
  }
}

function syncScrollFade(el) {
  if (!el) return;
  if (el.id === 'focus-nav-grid' && el.classList.contains('is-expanded')) {
    el.classList.remove('has-scroll-right');
    return;
  }
  const overflow = el.scrollWidth - el.clientWidth;
  const hasRight = overflow > 2 && el.scrollLeft < overflow - 2;
  el.classList.toggle('has-scroll-right', hasRight);
}

let scrollFadeRaf = false;
function updateAllScrollFades() {
  if (scrollFadeRaf) return;
  scrollFadeRaf = true;
  window.requestAnimationFrame(() => {
    scrollFadeRaf = false;
    syncScrollFade(dom.presetBar);
    syncScrollFade(dom.quickTopicActions);
    syncScrollFade(dom.focusNavGrid);
  });
}

function initScrollFades() {
  [dom.presetBar, dom.quickTopicActions, dom.focusNavGrid].forEach((el) => {
    if (!el) return;
    el.addEventListener(
      'scroll',
      () => {
        syncScrollFade(el);
      },
      { passive: true }
    );
  });
  window.addEventListener('resize', updateAllScrollFades, { passive: true });
  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    document.fonts.ready.then(() => updateAllScrollFades());
  }
  updateAllScrollFades();
}

function computeSteppedCount(current, delta, min, max) {
  const cur = Number.isFinite(current) ? Math.round(current) : min;
  if (delta < 0) {
    return Math.max(min, cur + delta);
  }
  if (cur === 1 && min === 1 && delta === 5) {
    return Math.min(max, 5);
  }
  return Math.min(max, cur + delta);
}

function syncStepperButtons(container, value, min, max) {
  if (!container) return;
  const decBtn = container.querySelector('.stepper-dec');
  const incBtn = container.querySelector('.stepper-inc');
  if (decBtn) decBtn.disabled = value <= min;
  if (incBtn) incBtn.disabled = value >= max;
}

function countCustomAdvancedSettings(s = state.settings) {
  const d = DEFAULT_SETTINGS;
  const tags = [];
  let count = 0;

  if (s.useExpandedBank !== d.useExpandedBank) {
    count += 1;
    tags.push(s.useExpandedBank ? 'Kho mở rộng' : 'Bộ câu hỏi gốc');
  }
  if (s.sortByDifficulty !== d.sortByDifficulty) {
    count += 1;
    tags.push('Dễ → Khó');
  }
  if (s.dialogueFilter !== d.dialogueFilter) {
    count += 1;
    tags.push(s.dialogueFilter === 'dialogue' ? 'Hội thoại A/B' : 'Câu đơn');
  }
  if (s.poolStrategy !== d.poolStrategy) {
    count += 1;
    tags.push(s.poolStrategy === 'mistakes_only' ? 'Chỉ câu sai' : 'Toàn bộ kho');
  }
  if (s.topicDistribution !== d.topicDistribution) {
    count += 1;
    tags.push(s.topicDistribution === 'weak_first' ? 'Ưu tiên yếu' : 'Ngẫu nhiên');
  }
  if ((s.selectedContexts || []).length > 0) {
    count += 1;
    tags.push(`${s.selectedContexts.length} ngữ cảnh`);
  }
  if (s.layoutMode !== d.layoutMode) {
    count += 1;
    tags.push('Trộn dạng');
  }
  if (s.shuffleOptions !== d.shuffleOptions) count += 1;
  if (s.timerMode !== d.timerMode) {
    count += 1;
    tags.push(
      s.timerMode === 'total'
        ? `Bấm giờ ${s.timerMinutes}p`
        : `${s.timerSecondsPerQ}s/câu`
    );
  }
  if (s.timerMode !== 'none' && s.autoSubmitOnTimeout !== d.autoSubmitOnTimeout) {
    count += 1;
  }
  if (s.passScore !== d.passScore) {
    count += 1;
    tags.push(`Đạt ${s.passScore}%`);
  }
  if (s.showTopicTag !== d.showTopicTag) count += 1;
  if (s.showContextTag !== d.showContextTag) count += 1;
  if (s.showDifficulty !== d.showDifficulty) count += 1;
  if (s.showTranslationHint !== d.showTranslationHint) count += 1;
  if (s.showExplanation !== d.showExplanation) count += 1;
  if (s.showSpeakingTip !== d.showSpeakingTip) count += 1;
  if (s.showWordTypeHints !== d.showWordTypeHints) count += 1;
  if (s.capitalizeOrderHint !== d.capitalizeOrderHint) count += 1;

  return { count, tags };
}

function syncAdvancedBadge() {
  const { count, tags } = countCustomAdvancedSettings(state.settings);
  state.advCustomCount = count;

  [dom.advActiveBadge, dom.advActiveBadgeWizard].forEach((badge) => {
    if (!badge) return;
    if (count > 0) {
      badge.textContent = `${count} tùy chỉnh đang bật`;
      setPillVisible(badge, true);
    } else {
      setPillVisible(badge, false);
    }
  });
  if (dom.advToggleHint) {
    if (count > 0 && tags.length > 0) {
      const preview = tags.slice(0, 3).join(' · ');
      dom.advToggleHint.textContent = tags.length > 3 ? `${preview} · +${tags.length - 3}` : preview;
    } else {
      dom.advToggleHint.textContent = 'Nguồn câu hỏi · Hình thức câu · Ngữ cảnh · Thời gian';
    }
  }
  if (dom.stepperAdvDot) {
    dom.stepperAdvDot.classList.toggle('is-visible', count > 0);
  }
  if (dom.wizAdvPill) {
    if (count > 0) {
      dom.wizAdvPill.textContent = String(count);
      setPillVisible(dom.wizAdvPill, true);
    } else {
      setPillVisible(dom.wizAdvPill, false);
    }
  }
}

function isStartBtnInViewport() {
  if (!dom.startBtn || state.view !== 'setup') return false;
  const r = dom.startBtn.getBoundingClientRect();
  const vh = window.innerHeight || document.documentElement.clientHeight || 0;
  return r.width > 0 && r.height > 0 && r.top < vh && r.bottom > 0;
}

function updateStickyLaunchBarVisibility() {
  if (!dom.stickyLaunchBar) return;
  const startVisible = isStartBtnInViewport();
  state.startBtnVisible = startVisible;

  const isSetupReady = state.view === 'setup' && Boolean(state.manifest);
  const isWizard = state.resolvedSetupLayout === 'wizard';
  const barMode = isWizard ? `w${state.wizardStep}` : 'full';
  dom.stickyLaunchBar.setAttribute('data-bar-mode', barMode);

  let shouldShow = false;
  if (isSetupReady) {
    if (isWizard) {
      shouldShow = state.wizardStep < 3 || !startVisible;
    } else {
      shouldShow = !startVisible;
    }
  }

  dom.stickyLaunchBar.classList.remove('hidden');
  dom.stickyLaunchBar.classList.toggle('is-visible', shouldShow);
  dom.stickyLaunchBar.classList.toggle('is-hidden', !shouldShow);
  dom.stickyLaunchBar.setAttribute('aria-hidden', shouldShow ? 'false' : 'true');
  dom.stickyLaunchBar.toggleAttribute('inert', !shouldShow);
  document.body.classList.toggle('has-sticky-bar', shouldShow);
}

function syncStickyLaunchBar(summary = null) {
  if (!dom.stickyLaunchBar) return;
  updateStickyLaunchBarVisibility();

  if (!state.manifest) return;
  const s = summary || computeSetupSummary();
  const isDisabled = Boolean(s.errorMsg) || state.isLoadingQuiz;
  const startLabel = state.isLoadingQuiz
    ? 'Đang tải...'
    : s.errorMsg
    ? 'Bắt đầu'
    : `Bắt đầu (${formatNumber(s.plannedTotal)} câu)`;

  if (dom.stickyLaunchSummary) {
    if (s.errorMsg) {
      dom.stickyLaunchSummary.textContent =
        s.topicCount === 0
          ? 'Chọn ít nhất 1 chủ đề'
          : s.modeCount === 0
          ? 'Chọn ít nhất 1 dạng bài'
          : 'Không có câu khả dụng';
      dom.stickyLaunchSummary.classList.add('is-error');
    } else {
      dom.stickyLaunchSummary.textContent = `${s.topicCount} chủ đề · ${s.modeCount} dạng · ${formatNumber(s.plannedTotal)} câu`;
      dom.stickyLaunchSummary.classList.remove('is-error');
    }
  }
  if (dom.stickyStartBtn) dom.stickyStartBtn.disabled = isDisabled;
  if (dom.stickyStartLabel) dom.stickyStartLabel.textContent = startLabel;

  // Wizard Step 1 bar
  if (dom.wizS1Status) {
    if (s.topicCount === 0) {
      dom.wizS1Status.textContent = 'Chưa chọn chủ đề';
      dom.wizS1Status.classList.add('is-error');
    } else {
      dom.wizS1Status.textContent = `Đã chọn ${s.topicCount} chủ đề`;
      dom.wizS1Status.classList.remove('is-error');
    }
  }
  if (dom.wizQuickStartBtn) dom.wizQuickStartBtn.disabled = isDisabled;
  if (dom.wizNextBtn) dom.wizNextBtn.disabled = s.topicCount === 0 || state.isLoadingQuiz;

  // Wizard Step 2 bar
  if (dom.wizS2StartBtn) dom.wizS2StartBtn.disabled = isDisabled;
  if (dom.wizS2StartLabel) dom.wizS2StartLabel.textContent = startLabel;
  if (dom.wizAdvPill) {
    if (state.advCustomCount > 0) {
      dom.wizAdvPill.textContent = String(state.advCustomCount);
      setPillVisible(dom.wizAdvPill, true);
    } else {
      setPillVisible(dom.wizAdvPill, false);
    }
  }

  // Wizard Step 3 bar
  if (dom.wizS3StartBtn) dom.wizS3StartBtn.disabled = isDisabled;
  if (dom.wizS3StartLabel) dom.wizS3StartLabel.textContent = startLabel;
}

function initStickyBarObserver() {
  if (!dom.startBtn) return;

  if (typeof window.IntersectionObserver === 'function') {
    const observer = new window.IntersectionObserver(
      () => {
        updateStickyLaunchBarVisibility();
      },
      { threshold: [0, 0.05] }
    );
    observer.observe(dom.startBtn);
  }

  let rafPending = false;
  const onViewportShift = () => {
    if (state.view !== 'setup' || rafPending) return;
    rafPending = true;
    window.requestAnimationFrame(() => {
      rafPending = false;
      updateStickyLaunchBarVisibility();
    });
  };
  window.addEventListener('scroll', onViewportShift, { passive: true });
  window.addEventListener('resize', onViewportShift, { passive: true });
  updateStickyLaunchBarVisibility();
}

function syncViewClasses() {
  const inQuiz = state.view === 'test';
  document.body.classList.toggle('is-in-quiz', inQuiz);
  dom.appShell?.classList.toggle('is-in-quiz', inQuiz);
  if (inQuiz && isModalEffectivelyOpen(dom.installModal)) {
    closeInstallModal({ restoreFocus: false });
  }
  syncStickyLaunchBar();
}

function syncSummaryAndLaunch(summaryOverride = null) {
  if (!state.manifest) return null;
  const summary = summaryOverride || computeSetupSummary();
  renderSummaryBar(dom.summaryBar, {
    summary,
    settings: state.settings,
  });
  if (dom.startBtn) {
    dom.startBtn.disabled = Boolean(summary.errorMsg) || state.isLoadingQuiz;
  }
  syncPresetChips();
  syncResetSeenButton();
  syncWizardStepper(summary);
  syncStickyLaunchBar(summary);
  return summary;
}

function syncModeAvailInPlace() {
  if (!state.manifest || !dom.modesContainer) return false;
  const cards = dom.modesContainer.querySelectorAll('.mode-card[data-mode]');
  if (cards.length !== MODE_ORDER.length) return false;

  const enabledSet = new Set(state.settings.enabledModes || []);
  const selectedTopics = (state.settings.selectedTopics || []).filter((id) => {
    const t = state.topicMap.get(id);
    return t && isTopicAvailableForSettings(t, state.settings);
  });
  const totalContexts = Array.isArray(state.manifest.contexts)
    ? state.manifest.contexts.length
    : 10;

  cards.forEach((card) => {
    const mode = card.getAttribute('data-mode');
    if (!mode) return;
    const isAvail = isModeAvailableForSettings(mode, state.manifest, state.settings);
    const isEnabled = isAvail && enabledSet.has(mode);
    card.classList.toggle('is-disabled', !isAvail);
    card.classList.toggle('is-selected', isEnabled);
    if (!isAvail) {
      card.setAttribute('aria-disabled', 'true');
    } else {
      card.removeAttribute('aria-disabled');
    }
    const cb = card.querySelector('.mode-checkbox');
    if (cb) {
      cb.disabled = !isAvail;
      cb.checked = isEnabled;
    }

    let modeAvail = 0;
    let approx = false;
    if (isAvail) {
      for (const tid of selectedTopics) {
        const t = state.topicMap.get(tid);
        if (!t) continue;
        const est = estimateTopicModePool(
          t.modes?.[mode],
          state.settings,
          state.progress,
          tid,
          mode,
          totalContexts
        );
        modeAvail += est.count;
        if (est.isApprox) approx = true;
      }
    }

    const badge = card.querySelector('.mode-avail-badge');
    if (badge) {
      badge.classList.toggle('is-unavail', !isAvail);
      badge.classList.toggle('is-zero', isAvail && modeAvail === 0 && selectedTopics.length > 0);
      badge.textContent = !isAvail
        ? 'Chưa có câu hỏi'
        : selectedTopics.length === 0
        ? 'Chọn chủ đề'
        : `${approx ? '~' : ''}${formatNumber(modeAvail)} câu sẵn sàng`;
    }
  });

  return true;
}

function syncTopicSelectionInPlace({ syncSummary = true } = {}) {
  if (!state.manifest || !dom.topicsContainer) return false;
  if (dom.topicsContainer.querySelector('.skel-topics-wrap')) return false;

  const hasCards = dom.topicsContainer.querySelector('.topic-card[data-topic]') !== null;
  const hasEmptyNotice = dom.topicsContainer.querySelector('.empty-inline') !== null;
  if (!hasCards && !hasEmptyNotice) return false;

  const selectedSet = new Set(state.settings.selectedTopics || []);

  dom.topicsContainer.querySelectorAll('.topic-card[data-topic]').forEach((card) => {
    const tid = card.getAttribute('data-topic');
    const topicMeta = state.topicMap.get(tid);
    const isAvail = !topicMeta || isTopicAvailableForSettings(topicMeta, state.settings);
    const isSelected = isAvail && selectedSet.has(tid);
    card.classList.toggle('is-disabled', !isAvail);
    card.classList.toggle('is-selected', isSelected);
    if (!isAvail) {
      card.setAttribute('aria-disabled', 'true');
    } else {
      card.removeAttribute('aria-disabled');
    }
    const cb = card.querySelector('.topic-checkbox');
    if (cb) {
      cb.disabled = !isAvail;
      cb.checked = isSelected;
    }
  });

  const topics = Array.isArray(state.manifest.topics) ? state.manifest.topics : [];
  dom.topicsContainer.querySelectorAll('.topic-category[data-category]').forEach((section) => {
    const catId = section.getAttribute('data-category');
    const catTopics = topics.filter((t) => t.category === catId);
    const availCatTopics = catTopics.filter((t) =>
      isTopicAvailableForSettings(t, state.settings)
    );
    const selectedInCat = availCatTopics.filter((t) => selectedSet.has(t.id)).length;
    const allSelectedInCat =
      selectedInCat === availCatTopics.length && availCatTopics.length > 0;

    section.classList.toggle('has-selected', selectedInCat > 0);

    const pill = section.querySelector('.cat-count-pill');
    if (pill) {
      pill.textContent = `${selectedInCat}/${availCatTopics.length}`;
      pill.classList.toggle('has-selected', selectedInCat > 0);
    }
    const toggleBtn = section.querySelector('[data-action="toggle-category"]');
    if (toggleBtn) {
      toggleBtn.disabled = availCatTopics.length === 0;
      toggleBtn.classList.toggle('is-all-selected', allSelectedInCat);
      toggleBtn.removeAttribute('aria-label');
      const fullLabel = toggleBtn.querySelector('.cat-select-label-full');
      const shortLabel = toggleBtn.querySelector('.cat-select-label-short');
      if (fullLabel || shortLabel) {
        if (fullLabel) fullLabel.textContent = allSelectedInCat ? 'Bỏ cả nhóm' : 'Chọn cả nhóm';
        if (shortLabel) shortLabel.textContent = allSelectedInCat ? 'Bỏ hết' : 'Chọn hết';
      } else {
        toggleBtn.textContent = allSelectedInCat ? 'Bỏ cả nhóm' : 'Chọn cả nhóm';
      }
    }
  });

  if (!syncModeAvailInPlace()) {
    renderModeCards(dom.modesContainer, {
      settings: state.settings,
      manifest: state.manifest,
      progress: state.progress,
    });
  }

  if (syncSummary) {
    syncSummaryAndLaunch();
  }
  return true;
}

function syncModeSelectionInPlace() {
  if (!state.manifest || !dom.modesContainer) return false;
  const cards = dom.modesContainer.querySelectorAll('.mode-card[data-mode]');
  if (cards.length !== MODE_ORDER.length) return false;

  const enabledSet = new Set(state.settings.enabledModes || []);
  cards.forEach((card) => {
    const mode = card.getAttribute('data-mode');
    const isAvail = isModeAvailableForSettings(mode, state.manifest, state.settings);
    const isEnabled = isAvail && enabledSet.has(mode);
    card.classList.toggle('is-disabled', !isAvail);
    card.classList.toggle('is-selected', isEnabled);
    if (!isAvail) {
      card.setAttribute('aria-disabled', 'true');
    } else {
      card.removeAttribute('aria-disabled');
    }
    const cb = card.querySelector('.mode-checkbox');
    if (cb) {
      cb.disabled = !isAvail;
      cb.checked = isEnabled;
    }
  });

  const summary = computeSetupSummary();
  syncCountControls(dom.countControls, {
    settings: state.settings,
    modeQuotas: summary.modeQuotas,
    animate: true,
  });

  syncSummaryAndLaunch(summary);
  return true;
}

function syncContextPillsInPlace() {
  if (!dom.contextPills) return false;
  const allBtn = dom.contextPills.querySelector('[data-action="clear-contexts"]');
  if (!allBtn) return false;
  const selectedSet = new Set(state.settings.selectedContexts || []);
  const isAll = selectedSet.size === 0;
  allBtn.classList.toggle('is-active', isAll);
  allBtn.setAttribute('aria-pressed', isAll ? 'true' : 'false');

  dom.contextPills.querySelectorAll('[data-action="toggle-context"]').forEach((btn) => {
    const active = selectedSet.has(btn.getAttribute('data-context'));
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  return true;
}

function updateTopicSelection(selectedTopics) {
  const prev = state.settings;
  const useExpanded = prev.useExpandedBank !== false;
  let nextTopics = Array.isArray(selectedTopics) ? [...selectedTopics] : [];
  if (!useExpanded && state.manifest) {
    nextTopics = nextTopics.filter((id) => {
      const t = state.topicMap.get(id);
      return t && isTopicAvailableForSettings(t, prev);
    });
  }

  const nextPatch = { selectedTopics: nextTopics };
  let modesChanged = false;
  if (!useExpanded && state.manifest) {
    const probe = { ...prev, selectedTopics: nextTopics };
    const prevModes = MODE_ORDER.filter((m) => (prev.enabledModes || []).includes(m));
    const filteredModes = prevModes.filter((m) =>
      isModeAvailableForSettings(m, state.manifest, probe)
    );
    if (
      filteredModes.length !== prevModes.length ||
      filteredModes.some((m, i) => m !== prevModes[i])
    ) {
      nextPatch.enabledModes = filteredModes;
      modesChanged = true;
    }
  }

  state.settings = saveSettings(nextPatch);
  handleManualSettingsMutation(prev, Object.keys(nextPatch));
  if (!syncTopicSelectionInPlace({ syncSummary: !modesChanged })) {
    renderSetup();
    return;
  }
  if (modesChanged) {
    const summary = computeSetupSummary();
    syncCountControls(dom.countControls, {
      settings: state.settings,
      modeQuotas: summary.modeQuotas,
      animate: true,
    });
    syncSummaryAndLaunch(summary);
  }
}

function updateSettings(patch, { rebuildCounts = true, fromPreset = false } = {}) {
  const prev = state.settings;
  const bankChanged =
    Object.prototype.hasOwnProperty.call(patch || {}, 'useExpandedBank') &&
    patch.useExpandedBank !== prev.useExpandedBank;

  let effectivePatch = { ...(patch || {}) };
  if (bankChanged && state.manifest) {
    const candidate = { ...prev, ...effectivePatch };
    const rec = reconcileSelectionForBank(candidate, state.manifest, {
      allowFallback: true,
    });
    if (rec.changed) {
      effectivePatch = {
        ...effectivePatch,
        selectedTopics: rec.selectedTopics,
        enabledModes: rec.enabledModes,
      };
    }
  }

  state.settings = saveSettings(effectivePatch);
  if (!fromPreset) {
    handleManualSettingsMutation(prev, Object.keys(effectivePatch));
  }
  if (!state.manifest) return;

  if (bankChanged) {
    renderTopicsOnly();
  }
  const patchedTopics = syncTopicSelectionInPlace({ syncSummary: false });
  if (!patchedTopics) {
    renderSetup();
    return;
  }
  const summary = computeSetupSummary();
  if (rebuildCounts || bankChanged) {
    syncCountControls(dom.countControls, {
      settings: state.settings,
      modeQuotas: summary.modeQuotas,
      animate: true,
    });
  }
  if (!syncContextPillsInPlace()) {
    renderContextPills(dom.contextPills, {
      manifest: state.manifest,
      settings: state.settings,
    });
  }
  syncAdvancedControlStates();
  syncSummaryAndLaunch(summary);
  updateAllScrollFades();

  if (bankChanged && !fromPreset) {
    const modeCount = MODE_ORDER.filter((m) =>
      isModeAvailableForSettings(m, state.manifest, state.settings)
    ).length;
    const topicCount = state.manifest.topics.filter((t) =>
      isTopicAvailableForSettings(t, state.settings)
    ).length;
    showToast(
      state.settings.useExpandedBank === false
        ? 'Đã chuyển sang bộ câu hỏi gốc — chủ đề và dạng bài chưa có câu hỏi đã tạm khóa.'
        : `Đã bật kho câu hỏi mở rộng — mở đầy đủ ${topicCount} chủ đề và ${modeCount} dạng bài.`,
      'info'
    );
  }
}

function isItemAnswered(item, rawAnswer) {
  if (!item) return false;
  if (item.type === 'mc' || item.type === 'error') {
    return typeof rawAnswer === 'number' && Number.isInteger(rawAnswer);
  }
  if (item.type === 'order') {
    return Array.isArray(rawAnswer) && rawAnswer.length > 0;
  }
  if (item.type === 'fill') {
    return typeof rawAnswer === 'string' && rawAnswer.trim().length > 0;
  }
  return false;
}

function answerForGrader(item, rawAnswer) {
  if (item.type === 'order') {
    if (!Array.isArray(rawAnswer)) return [];
    const tokens = item.displayTokens || item.tokens || [];
    return rawAnswer.map((idx) => tokens[idx]).filter((t) => typeof t === 'string');
  }
  return rawAnswer;
}

function computeSetupSummary() {
  const s = state.settings;
  const manifest = state.manifest;
  const useExpanded = s.useExpandedBank !== false;
  const selectedTopics = (s.selectedTopics || []).filter((id) => {
    const t = state.topicMap.get(id);
    return t && isTopicAvailableForSettings(t, s);
  });
  const enabledModes = MODE_ORDER.filter(
    (m) => (s.enabledModes || []).includes(m) && isModeAvailableForSettings(m, manifest, s)
  );
  const modeQuotas = computeModeQuotas({ ...s, enabledModes });
  const plannedTotal = Object.values(modeQuotas).reduce((a, b) => a + b, 0);
  const totalContexts = Array.isArray(manifest?.contexts) ? manifest.contexts.length : 10;

  let estimatedPool = 0;
  let isApprox = false;
  let unseenRemaining = 0;
  const modeAvail = { mc: 0, order: 0, fill: 0, error: 0 };
  const warnings = [];

  for (const tid of selectedTopics) {
    const t = state.topicMap.get(tid);
    if (!t) continue;
    for (const m of enabledModes) {
      const modeMeta = t.modes?.[m];
      if (!modeMeta || modeMeta.available === false) continue;
      const modeTotal = getModeSourceCount(modeMeta, useExpanded);
      if (modeTotal <= 0) continue;
      const est = estimateTopicModePool(modeMeta, s, state.progress, tid, m, totalContexts);
      modeAvail[m] = (modeAvail[m] || 0) + est.count;
      estimatedPool += est.count;
      if (est.isApprox) isApprox = true;

      const seenList = state.progress?.seen?.[`${tid}:${m}`] || [];
      unseenRemaining += Math.max(0, modeTotal - seenList.length);
    }
  }

  let errorMsg = '';
  if (selectedTopics.length === 0) {
    errorMsg = 'Hãy chọn ít nhất 1 chủ đề ngữ pháp để bắt đầu.';
  } else if (enabledModes.length === 0) {
    errorMsg = 'Hãy chọn ít nhất 1 thể loại bài tập đang khả dụng.';
  } else if ((s.difficulties || []).length === 0) {
    errorMsg = 'Hãy chọn ít nhất 1 mức độ khó (Dễ / Vừa / Khó).';
  } else if (plannedTotal === 0) {
    errorMsg = 'Số lượng câu hỏi phải lớn hơn 0.';
  } else if (s.poolStrategy === 'mistakes_only' && estimatedPool === 0) {
    errorMsg = 'Không có câu sai nào thuộc các chủ đề & thể loại đã chọn.';
  } else if (estimatedPool === 0 && !isApprox) {
    errorMsg = useExpanded
      ? 'Không có câu hỏi khả dụng với bộ lọc hiện tại (thử đổi bộ lọc Hội thoại hoặc Ngữ cảnh).'
      : 'Không có câu hỏi khả dụng trong bộ câu hỏi nền tảng gốc theo bộ lọc hiện tại (thử đổi bộ lọc hoặc bật Kho câu hỏi mở rộng).';
  }

  if (
    s.dialogueFilter === 'dialogue' &&
    (enabledModes.includes('order') || enabledModes.includes('error'))
  ) {
    warnings.push('Bộ lọc "Hội thoại A/B" chỉ có ở Trắc nghiệm & Điền từ (Sắp xếp/Tìm lỗi sẽ trả về 0 câu).');
  }
  if (!errorMsg && estimatedPool > 0 && estimatedPool < plannedTotal) {
    warnings.push(
      `Số câu khả dụng (${isApprox ? '~' : ''}${formatNumber(estimatedPool)}) ít hơn dự kiến (${formatNumber(plannedTotal)}) — bài tập sẽ lấy tối đa có thể.`
    );
  }
  if (
    !errorMsg &&
    s.poolStrategy === 'unseen_first' &&
    unseenRemaining < plannedTotal &&
    estimatedPool >= plannedTotal
  ) {
    warnings.push('Một số nhóm sắp hết câu mới — bài tập sẽ tự xoay vòng câu cũ nhất.');
  }

  return {
    topicCount: selectedTopics.length,
    modeCount: enabledModes.length,
    modeQuotas,
    modeAvail,
    plannedTotal,
    estimatedPool,
    isApprox,
    unseenRemaining,
    errorMsg,
    warnings,
  };
}

/* ==================== RENDER SETUP ==================== */

function syncHeaderBadges() {
  const wrongCount = Object.keys(state.progress?.wrong || {}).length;
  const increased = state.lastWrongCount >= 0 && wrongCount > state.lastWrongCount;
  state.lastWrongCount = wrongCount;
  if (dom.presetMistakeCount) {
    const wasVisible =
      !dom.presetMistakeCount.classList.contains('hidden') &&
      !dom.presetMistakeCount.classList.contains('is-pill-leaving');
    if (wrongCount > 0) {
      dom.presetMistakeCount.textContent = String(wrongCount);
      setPillVisible(dom.presetMistakeCount, true);
      if (increased && wasVisible) {
        triggerPopAnimation(dom.presetMistakeCount, 'is-pop', 260);
      }
    } else {
      setPillVisible(dom.presetMistakeCount, false);
    }
  }
}

function countSeenInSelection(s = state.settings, progress = state.progress) {
  const topics = (s.selectedTopics || []).filter((id) => state.topicMap.has(id));
  if (topics.length === 0) return 0;
  const modes =
    Array.isArray(s.enabledModes) && s.enabledModes.length > 0
      ? MODE_ORDER.filter((m) => s.enabledModes.includes(m))
      : MODE_ORDER;
  const uniqueIds = new Set();
  const seenMap = progress?.seen || {};
  for (const tid of topics) {
    for (const m of modes) {
      const list = seenMap[`${tid}:${m}`];
      if (Array.isArray(list)) {
        for (const id of list) uniqueIds.add(id);
      }
    }
  }
  return uniqueIds.size;
}

function syncResetSeenButton() {
  if (!dom.resetSeenCollapse) return;
  const topics = (state.settings.selectedTopics || []).filter((id) => state.topicMap.has(id));
  const seenCount = countSeenInSelection();
  const shouldShow =
    seenCount > 0 &&
    topics.length > 0 &&
    state.settings.poolStrategy !== 'mistakes_only';
  setCollapseOpen(dom.resetSeenCollapse, shouldShow);
  if (dom.resetSeenSelectedLabel && seenCount > 0) {
    dom.resetSeenSelectedLabel.textContent = `Đặt lại ${formatNumber(seenCount)} câu đã luyện (nhóm đang chọn)`;
  }
}

function syncAdvancedControlStates() {
  const s = state.settings;

  // Segmented buttons / toggle pills
  document.querySelectorAll('[data-setting]').forEach((el) => {
    const key = el.getAttribute('data-setting');
    const val = el.getAttribute('data-value');
    if (el.tagName === 'INPUT' && el.type === 'checkbox') {
      el.checked = Boolean(s[key]);
    } else if (el.tagName === 'SELECT') {
      el.value = String(s[key] ?? '');
    } else if (val !== null) {
      el.classList.toggle('is-active', String(s[key]) === val);
      el.setAttribute('aria-pressed', String(s[key]) === val ? 'true' : 'false');
    }
  });

  // Difficulty cards
  const diffSet = new Set(s.difficulties || []);
  document.querySelectorAll('[data-action="toggle-diff"]').forEach((btn) => {
    const d = btn.getAttribute('data-diff');
    const active = diffSet.has(d);
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  if (dom.diffSelectionMeta) {
    if (diffSet.size >= 3) {
      dom.diffSelectionMeta.textContent = 'Đủ 3 mức · Chọn linh hoạt';
    } else if (diffSet.size === 2) {
      dom.diffSelectionMeta.textContent = 'Đang chọn 2/3 mức';
    } else {
      dom.diffSelectionMeta.textContent = 'Chỉ 1 mức · Chạm để thêm';
    }
  }

  // Count mode tabs
  document.querySelectorAll('[data-action="set-count-mode"]').forEach((btn) => {
    const active = btn.getAttribute('data-value') === s.countMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  if (dom.countControls) {
    dom.countControls.setAttribute(
      'aria-labelledby',
      s.countMode === 'total' ? 'tab-count-total' : 'tab-count-per-mode'
    );
  }

  // Timer conditional fields (smooth 0fr <-> 1fr collapse + inert)
  setCollapseOpen(dom.sourceScopeCollapse, s.useExpandedBank === false);
  setCollapseOpen(dom.timerTotalWrap, s.timerMode === 'total');
  setCollapseOpen(dom.timerPerQWrap, s.timerMode === 'per_question');
  setCollapseOpen(dom.timerAutoWrap, s.timerMode !== 'none');
  if (dom.timerMinutesInput && document.activeElement !== dom.timerMinutesInput) {
    dom.timerMinutesInput.value = String(s.timerMinutes);
  }
  if (dom.timerPerQInput && document.activeElement !== dom.timerPerQInput) {
    dom.timerPerQInput.value = String(s.timerSecondsPerQ);
  }
  document.querySelectorAll('[data-action="set-timer-mins"]').forEach((btn) => {
    btn.classList.toggle('is-active', Number(btn.getAttribute('data-mins')) === s.timerMinutes);
  });

  if (dom.passScoreInput && document.activeElement !== dom.passScoreInput) {
    dom.passScoreInput.value = String(s.passScore);
  }
  if (dom.passScoreVal) {
    dom.passScoreVal.textContent = `${s.passScore}%`;
  }

  syncAdvancedBadge();
  syncResetSeenButton();
}

function renderSetup() {
  if (!state.manifest) return;
  syncHeaderBadges();
  renderTopicsOnly();

  renderModeCards(dom.modesContainer, {
    settings: state.settings,
    manifest: state.manifest,
    progress: state.progress,
  });

  const summary = computeSetupSummary();

  syncCountControls(dom.countControls, {
    settings: state.settings,
    modeQuotas: summary.modeQuotas,
    animate: false,
  });

  renderContextPills(dom.contextPills, {
    manifest: state.manifest,
    settings: state.settings,
  });

  syncAdvancedControlStates();
  syncPresetChips();
  syncWizardStepper(summary);

  renderSummaryBar(dom.summaryBar, {
    summary,
    settings: state.settings,
  });

  if (dom.startBtn) {
    dom.startBtn.disabled = Boolean(summary.errorMsg) || state.isLoadingQuiz;
  }
  syncStickyLaunchBar(summary);
  updateAllScrollFades();
}

/* ==================== PRESETS ==================== */

function applyPreset(presetName) {
  if (!state.manifest) return;
  const validPresets = new Set(['quick', 'standard', 'comprehensive', 'mock_exam', 'mistakes']);
  if (!validPresets.has(presetName)) return;

  // Toggle-off: clicking the already-active preset restores userBase cleanly
  if (state.activePreset === presetName) {
    const rawRestored = cloneUserBase(state.userBase || state.settings);
    const restoredWithBank = {
      ...rawRestored,
      useExpandedBank: state.settings.useExpandedBank,
    };
    const rec = reconcileSelectionForBank(restoredWithBank, state.manifest, {
      allowFallback: true,
    });
    const finalRestored = rec.changed
      ? {
          ...rawRestored,
          selectedTopics: rec.selectedTopics,
          enabledModes: rec.enabledModes,
        }
      : rawRestored;
    state.activePreset = null;
    updateSettings(finalRestored, { fromPreset: true });
    showToast('Đã tắt cấu hình nhanh — khôi phục lựa chọn trước đó.', 'info');
    return;
  }

  // Validate mistakes availability BEFORE touching userBase or activePreset
  let wrongEntries = null;
  if (presetName === 'mistakes') {
    const allWrong = Object.values(state.progress?.wrong || {});
    if (allWrong.length === 0) {
      showToast('Chưa có câu sai nào — hoàn thành 1 bài luyện tập trước nhé.', 'warn');
      return;
    }
    wrongEntries = getEligibleWrongEntries(state.settings);
    if (wrongEntries.length === 0) {
      showToast('Chưa có câu sai nào trong bộ câu hỏi nền tảng gốc.', 'warn');
      return;
    }
  }

  // Snapshot manual baseline only when entering preset mode from manual setup
  if (state.activePreset === null || !state.userBase) {
    captureUserBase(state.settings);
  }

  const base = cloneUserBase(state.userBase);
  const availTopicIds = state.manifest.topics
    .filter((t) => isTopicAvailableForSettings(t, state.settings))
    .map((t) => t.id);
  const availTopicSet = new Set(availTopicIds);
  const psTopic = state.topicMap.get('present_simple');
  const fallbackTopic =
    psTopic && isTopicAvailableForSettings(psTopic, state.settings)
      ? ['present_simple']
      : availTopicIds.slice(0, 1);
  const validBaseTopics = (base.selectedTopics || []).filter((id) => availTopicSet.has(id));
  const baseTopics = validBaseTopics.length > 0 ? validBaseTopics : fallbackTopic;

  const availModesFor = (topicIds) =>
    MODE_ORDER.filter((m) =>
      isModeAvailableForSettings(m, state.manifest, {
        ...state.settings,
        selectedTopics: topicIds,
      })
    );
  const availBaseModes = availModesFor(baseTopics);
  const validBaseModes = availBaseModes.filter((m) => (base.enabledModes || []).includes(m));
  const baseModes =
    validBaseModes.length > 0 ? validBaseModes : availBaseModes.slice(0, 2);

  let nextPatch = null;
  let toastMsg = '';

  if (presetName === 'quick') {
    nextPatch = {
      ...base,
      selectedTopics: [...baseTopics],
      enabledModes: [...baseModes],
      countMode: 'total',
      totalCount: 10,
      poolStrategy: 'unseen_first',
      feedbackMode: 'instant',
      timerMode: 'none',
    };
    toastMsg = `Đã áp dụng Luyện nhanh: 10 câu · ${nextPatch.selectedTopics.length} chủ đề · ${nextPatch.enabledModes.length} dạng · chấm ngay.`;
  } else if (presetName === 'standard') {
    nextPatch = {
      ...base,
      selectedTopics: [...baseTopics],
      enabledModes: [...baseModes],
      countMode: 'total',
      totalCount: 20,
      poolStrategy: 'unseen_first',
      feedbackMode: 'exam',
      timerMode: 'none',
    };
    toastMsg = `Đã áp dụng Chuẩn: 20 câu · ${nextPatch.selectedTopics.length} chủ đề · ${nextPatch.enabledModes.length} dạng · chấm khi nộp.`;
  } else if (presetName === 'comprehensive') {
    const compModes = availModesFor(availTopicIds);
    const compTotal = compModes.length * 10;
    nextPatch = {
      ...base,
      selectedTopics: [...availTopicIds],
      enabledModes: [...compModes],
      countMode: 'per_mode',
      perModeCounts: { mc: 10, order: 10, fill: 10, error: 10 },
      topicDistribution: 'balanced',
      poolStrategy: 'unseen_first',
      feedbackMode: 'exam',
      timerMode: 'none',
    };
    toastMsg = `Đã áp dụng Tổng ôn: ${compTotal} câu · ${nextPatch.selectedTopics.length} chủ đề · ${nextPatch.enabledModes.length} dạng (10 câu/dạng).`;
  } else if (presetName === 'mock_exam') {
    const mockModes = availModesFor(baseTopics);
    nextPatch = {
      ...base,
      selectedTopics: [...baseTopics],
      enabledModes: [...mockModes],
      countMode: 'total',
      totalCount: 30,
      poolStrategy: 'unseen_first',
      feedbackMode: 'exam',
      timerMode: 'total',
      timerMinutes: 15,
      autoSubmitOnTimeout: true,
      showTopicTag: 'after_grade',
      showContextTag: 'after_grade',
      showTranslationHint: false,
    };
    toastMsg = `Đã áp dụng Thi thử: 30 câu / 15 phút · ${nextPatch.selectedTopics.length} chủ đề · ${nextPatch.enabledModes.length} dạng.`;
  } else if (presetName === 'mistakes') {
    const wTopics = [
      ...new Set(wrongEntries.map((e) => e.tag).filter((t) => availTopicSet.has(t))),
    ];
    const targetTopics = wTopics.length > 0 ? wTopics : [...availTopicIds];
    const availTargetModes = availModesFor(targetTopics);
    const wModes = availTargetModes.filter((m) =>
      wrongEntries.some((e) => e.type === m && targetTopics.includes(e.tag))
    );
    const targetModes = wModes.length > 0 ? wModes : availTargetModes;
    const mistakeTotal = Math.max(1, Math.min(40, wrongEntries.length));
    nextPatch = {
      ...base,
      selectedTopics: targetTopics,
      enabledModes: targetModes,
      countMode: 'total',
      totalCount: mistakeTotal,
      poolStrategy: 'mistakes_only',
      feedbackMode: 'instant',
      selectedContexts: [],
      difficulties: ['easy', 'medium', 'hard'],
      dialogueFilter: 'all',
      timerMode: 'none',
    };
    toastMsg = `Đã áp dụng Ôn câu sai: ${mistakeTotal} câu · ${targetTopics.length} chủ đề · ${targetModes.length} dạng · chấm ngay.`;
  }

  state.activePreset = presetName;
  updateSettings(nextPatch, { fromPreset: true });
  pulseStartButtons();
  showToast(toastMsg, 'success');
}

/* ==================== TIMER ==================== */

function stopTimer() {
  if (state.timerInterval !== null) {
    window.clearInterval(state.timerInterval);
    state.timerInterval = null;
  }
}

function updateTimerDisplay() {
  if (!dom.hudTimer) return;
  const s = state.settings;
  dom.hudPauseBtn?.classList.toggle('hidden', state.isGraded);
  if (s.timerMode === 'none' || state.isGraded) {
    dom.hudTimer.classList.add('hidden');
    return;
  }
  dom.hudTimer.classList.remove('hidden');

  const rem = Math.max(0, state.timerRemainingSec);
  const suffix =
    s.timerMode === 'per_question' && s.viewMode === 'focus' ? ' / câu' : '';
  const text = `${formatDuration(rem)}${suffix}`;
  if (dom.hudTimerText) {
    dom.hudTimerText.textContent = text;
  } else {
    dom.hudTimer.innerHTML = `${icon('timer', { size: 15 })}<span>${escapeHtml(text)}</span>`;
  }

  const ratio = state.timerInitialSec > 0 ? rem / state.timerInitialSec : 1;
  const redThreshold = state.timerInitialSec <= 60 ? 10 : 30;
  dom.hudTimer.classList.toggle('is-danger', rem <= redThreshold);
  dom.hudTimer.classList.toggle('is-warn', rem > redThreshold && ratio < 0.2);
}

function startTimer(forNewQuestion = false) {
  stopTimer();
  const s = state.settings;
  if (s.timerMode === 'none' || state.isGraded) {
    updateTimerDisplay();
    return;
  }

  if (s.timerMode === 'total') {
    if (!forNewQuestion) {
      state.timerInitialSec = Math.max(1, s.timerMinutes) * 60;
      state.timerRemainingSec = state.timerInitialSec;
    }
  } else if (s.timerMode === 'per_question') {
    if (s.viewMode === 'focus') {
      state.timerInitialSec = Math.max(5, s.timerSecondsPerQ);
      state.timerRemainingSec = state.timerInitialSec;
    } else if (!forNewQuestion) {
      const n = state.quiz?.items?.length || 1;
      state.timerInitialSec = Math.max(5, s.timerSecondsPerQ) * n;
      state.timerRemainingSec = state.timerInitialSec;
    }
  }

  updateTimerDisplay();

  state.timerInterval = window.setInterval(() => {
    if (state.isPaused || state.isGraded) return;
    state.timerRemainingSec -= 1;
    updateTimerDisplay();

    if (state.timerRemainingSec <= 0) {
      handleTimeout();
    }
  }, 1000);
}

function handleTimeout() {
  const s = state.settings;
  if (s.timerMode === 'per_question' && s.viewMode === 'focus' && state.quiz) {
    const isLast = state.focusIndex >= state.quiz.items.length - 1;
    if (!isLast && s.autoSubmitOnTimeout) {
      showToast('Hết giờ câu này — chuyển sang câu tiếp theo.', 'warn');
      goToFocusIndex(state.focusIndex + 1);
      return;
    }
  }

  stopTimer();
  if (s.autoSubmitOnTimeout) {
    showToast('Hết thời gian! Bài làm đã được nộp tự động.', 'warn');
    finalizeQuiz();
  } else {
    showToast('Đã hết thời gian dự kiến — bạn vẫn có thể hoàn thành và nộp bài.', 'warn');
  }
}

function setPaused(paused, { restoreFocus = true } = {}) {
  if (state.view !== 'test' || state.isGraded) return;
  const next = Boolean(paused);
  if (next === state.isPaused) return;

  const now = Date.now();
  if (next) {
    if (state.lastResumeMs !== null) {
      state.activeMs += Math.max(0, now - state.lastResumeMs);
      state.lastResumeMs = null;
    }
  } else {
    state.lastResumeMs = now;
  }

  state.isPaused = next;
  dom.quizContent.setAttribute('aria-hidden', next ? 'true' : 'false');
  if (dom.hudPauseBtn) {
    dom.hudPauseBtn.innerHTML = next
      ? `${icon('play', { size: 14 })}<span>Tiếp tục</span>`
      : `${icon('pause', { size: 14 })}<span>Tạm dừng</span>`;
  }
  if (next) {
    openModal(dom.pauseOverlay, dom.resumeQuizBtn, { lockScroll: false });
  } else {
    closeModal(dom.pauseOverlay, { restoreFocus });
  }
}

function updateStreakPill() {
  if (!dom.hudStreak) return;
  const cur = state.instantStreak;
  const shouldShow = state.settings.feedbackMode === 'instant' && !state.isGraded && cur >= 2;
  const wasVisible =
    !dom.hudStreak.classList.contains('hidden') &&
    !dom.hudStreak.classList.contains('is-pill-leaving');
  const increased = cur >= 2 && cur > state.lastStreak;
  state.lastStreak = cur;
  if (shouldShow) {
    dom.hudStreak.innerHTML = `${icon('flame', { size: 14 })}<span>${cur} đúng liên tiếp</span>`;
    setPillVisible(dom.hudStreak, true);
    if (increased && wasVisible) {
      triggerPopAnimation(dom.hudStreak, 'is-pop', 260);
    }
  } else {
    setPillVisible(dom.hudStreak, false);
  }
}

/* ==================== QUIZ LIFECYCLE ==================== */

function setLoading(loading, text = 'Đang chuẩn bị bài tập...') {
  state.isLoadingQuiz = loading;
  if (dom.loadingText && loading) dom.loadingText.textContent = text;
  setCollapseOpen(dom.loadingOverlay, loading);
  const summary = state.manifest ? computeSetupSummary() : null;
  if (dom.startBtn && summary) {
    dom.startBtn.disabled = loading || Boolean(summary.errorMsg);
  }
  syncStickyLaunchBar(summary);
}

async function startQuizWithConfig(customConfig = null, customItems = null) {
  if (!state.manifest || state.isLoadingQuiz) return;
  const cfg = customConfig ? { ...state.settings, ...customConfig } : { ...state.settings };

  let built;
  if (Array.isArray(customItems)) {
    // Re-prepare exact items (e.g., "Làm lại câu sai") without extra fetches
    const tempPools = {};
    const topicSet = new Set();
    const modeSet = new Set();
    const counts = { mc: 0, order: 0, fill: 0, error: 0 };
    for (const rawItem of customItems) {
      const key = `${rawItem.tag}:${rawItem.type}`;
      if (!tempPools[key]) tempPools[key] = [];
      tempPools[key].push(rawItem);
      topicSet.add(rawItem.tag);
      modeSet.add(rawItem.type);
      counts[rawItem.type] = (counts[rawItem.type] || 0) + 1;
    }
    built = buildQuiz({
      pools: tempPools,
      config: {
        ...cfg,
        selectedTopics: [...topicSet],
        enabledModes: MODE_ORDER.filter((m) => modeSet.has(m)),
        countMode: 'per_mode',
        perModeCounts: counts,
        difficulties: ['easy', 'medium', 'hard'],
        selectedContexts: [],
        dialogueFilter: 'all',
        poolStrategy: 'all',
        topicDistribution: 'random',
        useExpandedBank: true,
      },
      progress: state.progress,
    });
  } else {
    const validTopics = (cfg.selectedTopics || []).filter((id) => {
      const t = state.topicMap.get(id);
      return t && isTopicAvailableForSettings(t, cfg);
    });
    const probeCfg = { ...cfg, selectedTopics: validTopics };
    const validModes = MODE_ORDER.filter(
      (m) => (cfg.enabledModes || []).includes(m) && isModeAvailableForSettings(m, state.manifest, probeCfg)
    );
    if (validTopics.length === 0 || validModes.length === 0) {
      showToast('Vui lòng chọn ít nhất 1 chủ đề và 1 thể loại bài tập đang khả dụng.', 'error');
      return;
    }

    try {
      setLoading(true, 'Đang tải bài tập đã chọn...');
      const pools = await loadPools(
        state.manifest,
        validTopics,
        validModes,
        ({ loaded, total }) => {
          if (dom.loadingText) {
            dom.loadingText.textContent = `Đang tải kho bài tập (${loaded}/${total})...`;
          }
        },
        { useExpandedBank: cfg.useExpandedBank !== false }
      );
      state.progress = loadProgress();
      built = buildQuiz({
        pools,
        config: { ...cfg, selectedTopics: validTopics, enabledModes: validModes },
        progress: state.progress,
      });
    } catch (err) {
      console.error(err);
      showToast('Không thể tải kho bài tập. Vui lòng kiểm tra kết nối và thử lại.', 'error');
      return;
    } finally {
      setLoading(false);
    }
  }

  if (!built || built.actualTotal === 0) {
    const firstWarn = built?.warnings?.[0] || 'Không có câu hỏi nào phù hợp với bộ lọc hiện tại.';
    showToast(firstWarn, 'warn');
    return;
  }

  stopTimer();
  teardownFocusPagerObserver();
  closeModal(dom.pauseOverlay, { restoreFocus: false, immediate: true });
  state.allowUnload = false;
  state.view = 'test';
  state.quiz = built;
  state.answers = new Map();
  state.itemResults = new Map();
  state.recordedIds = new Set();
  state.seenIds = new Set();
  state.instantStreak = 0;
  state.lastStreak = 0;
  state.isGraded = false;
  state.gradeSummary = null;
  state.reviewFilter = 'all';
  state.focusIndex = 0;
  state.focusNavExpanded = false;
  state.activeMs = 0;
  state.lastResumeMs = Date.now();
  state.isPaused = false;

  dom.quizContent.setAttribute('aria-hidden', 'false');
  if (dom.hudPauseBtn) {
    dom.hudPauseBtn.innerHTML = `${icon('pause', { size: 14 })}<span>Tạm dừng</span>`;
  }
  dom.setupView.classList.add('hidden');
  dom.testView.classList.remove('hidden');
  syncViewClasses();
  dom.scorePanel.classList.add('hidden');
  dom.scorePanel.textContent = '';
  dom.submitWrap.classList.remove('hidden');
  const submitText =
    state.settings.feedbackMode === 'instant'
      ? 'Hoàn thành & Xem tổng kết'
      : 'Nộp bài & Xem kết quả';
  if (dom.submitLabel) {
    dom.submitLabel.textContent = submitText;
  } else if (dom.submitBtn) {
    dom.submitBtn.innerHTML = `${icon('check-check', { size: 21, strokeWidth: 2.2 })}<span>${escapeHtml(submitText)}</span>`;
  }

  renderQuizWarnings();
  renderTestWorkspace();
  updateStreakPill();

  if (state.settings.timerMode !== 'none') {
    startTimer(false);
  } else {
    updateTimerDisplay();
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderQuizWarnings() {
  if (!dom.quizWarnings) return;
  const notices = [...(state.quiz?.warnings || [])];
  if (state.quiz?.cycledKeys?.length > 0) {
    notices.push(
      `Đã hết câu mới ở ${state.quiz.cycledKeys.length} nhóm — tự động bổ sung các câu đã làm cũ nhất.`
    );
  }
  if (notices.length === 0) {
    if (!dom.quizWarningsCollapse || !dom.quizWarningsCollapse.classList.contains('is-open')) {
      dom.quizWarnings.textContent = '';
    }
    setCollapseOpen(dom.quizWarningsCollapse, false);
    return;
  }
  dom.quizWarnings.innerHTML = notices
    .map((msg) => `<div class="quiz-notice-item">${icon('info', { size: 15 })}<span>${escapeHtml(msg)}</span></div>`)
    .join('');
  setCollapseOpen(dom.quizWarningsCollapse, true);
}

function syncFocusNavExpandUi(total) {
  if (!dom.focusNavGrid) return;
  dom.focusNavGrid.classList.toggle('is-expanded', state.focusNavExpanded);
  if (dom.focusNavExpand) {
    const canExpand = total > 8;
    dom.focusNavExpand.classList.toggle('hidden', !canExpand);
    dom.focusNavExpand.setAttribute('aria-expanded', state.focusNavExpanded ? 'true' : 'false');
    dom.focusNavExpand.innerHTML = state.focusNavExpanded
      ? `<span>Thu gọn</span>${icon('chevron-up', { size: 14, strokeWidth: 2.1 })}`
      : `<span>Mở rộng</span>${icon('chevron-down', { size: 14, strokeWidth: 2.1 })}`;
  }
  if (!state.focusNavExpanded && dom.focusNavGrid.scrollWidth > dom.focusNavGrid.clientWidth) {
    const curDot = dom.focusNavGrid.querySelector('.nav-dot.is-current');
    if (curDot && typeof curDot.scrollIntoView === 'function') {
      curDot.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'auto' });
    }
  }
  syncScrollFade(dom.focusNavGrid);
}

function updateHudNumbersOnly(changedQid = null) {
  const items = state.quiz?.items || [];
  const total = items.length;
  const answeredCount = countAnswered();
  const pct = total === 0 ? 0 : Math.round((answeredCount / total) * 100);
  dom.hudProgressText.textContent = `Đã làm ${answeredCount} / ${total}`;
  dom.hudProgressBar.style.width = `${pct}%`;

  if (changedQid && dom.focusNavGrid && !state.itemResults.has(changedQid)) {
    const item = items.find((it) => it.id === changedQid);
    const dot = dom.focusNavGrid.querySelector(
      `.nav-dot[data-qid="${CSS.escape(changedQid)}"]`
    );
    if (item && dot) {
      dot.classList.toggle('is-answered', isItemAnswered(item, state.answers.get(changedQid)));
    }
  }
}

let focusPagerObserver = null;
let focusStageInView = false;
let focusPagerMql = null;

function isMobileFocusPagerViewport() {
  try {
    return Boolean(window.matchMedia && window.matchMedia('(max-width: 699px)').matches);
  } catch {
    return false;
  }
}

function applyFocusPagerScoreHidden(shouldHide) {
  if (!dom.focusBarBottom) return;
  const hidden = Boolean(shouldHide && isMobileFocusPagerViewport());
  dom.focusBarBottom.classList.toggle('is-score-hidden', hidden);
  dom.focusBarBottom.inert = hidden;
  if (hidden) {
    dom.focusBarBottom.setAttribute('aria-hidden', 'true');
  } else {
    dom.focusBarBottom.removeAttribute('aria-hidden');
  }
}

function ensureFocusPagerMediaListener() {
  if (focusPagerMql || !window.matchMedia) return;
  focusPagerMql = window.matchMedia('(max-width: 699px)');
  const onChange = () => {
    if (!focusPagerObserver) return;
    applyFocusPagerScoreHidden(!focusStageInView);
  };
  if (typeof focusPagerMql.addEventListener === 'function') {
    focusPagerMql.addEventListener('change', onChange);
  } else if (typeof focusPagerMql.addListener === 'function') {
    focusPagerMql.addListener(onChange);
  }
}

function teardownFocusPagerObserver() {
  if (focusPagerObserver) {
    focusPagerObserver.disconnect();
    focusPagerObserver = null;
  }
  focusStageInView = false;
  if (dom.focusBarBottom) {
    dom.focusBarBottom.classList.remove('is-score-hidden');
    dom.focusBarBottom.inert = false;
    dom.focusBarBottom.removeAttribute('aria-hidden');
  }
}

function syncFocusPagerObserver(showFocusUi) {
  const shouldObserve = Boolean(
    state.view === 'test' &&
      state.isGraded &&
      showFocusUi &&
      dom.quizStage &&
      dom.focusBarBottom
  );
  if (!shouldObserve) {
    teardownFocusPagerObserver();
    return;
  }

  ensureFocusPagerMediaListener();
  const rect = dom.quizStage.getBoundingClientRect();
  const vh = window.innerHeight || document.documentElement.clientHeight || 0;
  focusStageInView = rect.height > 0 && rect.top < vh - 80 && rect.bottom > 40;
  applyFocusPagerScoreHidden(!focusStageInView);

  if (!focusPagerObserver && typeof window.IntersectionObserver === 'function') {
    focusPagerObserver = new window.IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        focusStageInView = Boolean(entry.isIntersecting);
        applyFocusPagerScoreHidden(!focusStageInView);
      },
      { root: null, rootMargin: '0px 0px -80px 0px', threshold: 0 }
    );
    focusPagerObserver.observe(dom.quizStage);
  }
}

function updateHudProgress() {
  const items = state.quiz?.items || [];
  const total = items.length;
  updateHudNumbersOnly(null);

  const showFocusUi =
    state.settings.viewMode === 'focus' &&
    (!state.isGraded || state.reviewFilter === 'all') &&
    total > 0;
  dom.focusBarTop.classList.toggle('hidden', !showFocusUi);
  dom.focusBarBottom.classList.toggle('hidden', !showFocusUi);

  if (showFocusUi) {
    renderFocusNavigator(dom.focusNavGrid, {
      items,
      answers: state.answers,
      itemResults: state.itemResults,
      focusIndex: state.focusIndex,
      isItemAnswered,
    });
    syncFocusNavExpandUi(total);
    dom.focusPosLabel.textContent = `Câu ${state.focusIndex + 1} / ${total}`;
    dom.focusPrevBtn.disabled = state.focusIndex <= 0;
    dom.focusNextBtn.disabled = state.focusIndex >= total - 1;
  }

  syncFocusPagerObserver(showFocusUi);
}

function renderTestWorkspace() {
  renderQuizContent(dom.quizContent, {
    items: state.quiz?.items || [],
    answers: state.answers,
    itemResults: state.itemResults,
    settings: state.settings,
    topicMap: state.topicMap,
    contextMap: state.contextMap,
    isGraded: state.isGraded,
    reviewFilter: state.reviewFilter,
    focusIndex: state.focusIndex,
  });
  updateHudProgress();
}

function restoreCardFocus(card, focusSpec) {
  if (!card || !focusSpec) return;
  let target = null;
  if (typeof focusSpec === 'string') {
    target = card.querySelector(focusSpec);
  } else if (focusSpec.kind === 'order-add') {
    target =
      card.querySelector('.word-bank .word-chip:not(:disabled)') ||
      card.querySelector('.btn-instant-check:not(:disabled)') ||
      card.querySelector('[data-action="order-undo"]:not(:disabled)');
  } else if (focusSpec.kind === 'order-remove') {
    const placed = card.querySelectorAll('.reorder-area .word-chip:not(:disabled)');
    if (placed.length > 0) {
      const idx = Math.max(0, Math.min(placed.length - 1, focusSpec.pos - 1));
      target = placed[idx];
    } else {
      target = card.querySelector('.word-bank .word-chip:not(:disabled)');
    }
  } else if (focusSpec.kind === 'order-undo') {
    target =
      card.querySelector('[data-action="order-undo"]:not(:disabled)') ||
      card.querySelector('.word-bank .word-chip:not(:disabled)');
  } else if (focusSpec.kind === 'order-clear') {
    target = card.querySelector('.word-bank .word-chip:not(:disabled)');
  }
  if (target && typeof target.focus === 'function') {
    target.focus({ preventScroll: true });
  }
}

function rerenderSingleCard(qid, focusSpec = null) {
  const items = state.quiz?.items || [];
  const idx = items.findIndex((it) => it.id === qid);
  if (idx === -1) return;
  const existing = dom.quizContent.querySelector(
    `.question-card[data-qid="${CSS.escape(qid)}"]`
  );
  if (!existing) return;
  const fresh = buildQuestionCardElement({
    item: items[idx],
    number: idx + 1,
    total: items.length,
    answer: state.answers.get(qid),
    gradeResult: state.itemResults.get(qid) || null,
    settings: state.settings,
    topicMap: state.topicMap,
    contextMap: state.contextMap,
    isGraded: state.isGraded,
  });
  existing.replaceWith(fresh);
  updateHudProgress();
  if (focusSpec) restoreCardFocus(fresh, focusSpec);
}

function scrollFocusCardBelowHud() {
  const card = dom.quizContent?.querySelector('.question-card');
  if (!card) return;
  const hudBottom = dom.stickyHud ? dom.stickyHud.getBoundingClientRect().bottom : 0;
  const cardRect = card.getBoundingClientRect();
  if (cardRect.top < hudBottom + 8) {
    const targetY = Math.max(0, window.scrollY + cardRect.top - hudBottom - 12);
    window.scrollTo({ top: targetY, behavior: 'smooth' });
  }
}

function patchExamOptionSelectionInPlace(qid, selectedIdx) {
  const card = dom.quizContent?.querySelector(
    `.question-card[data-qid="${CSS.escape(qid)}"]`
  );
  if (!card) return false;
  const item = state.quiz?.items?.find((it) => it.id === qid);
  if (!item) return false;

  card.querySelectorAll('.choice-btn[data-idx]').forEach((btn) => {
    const isSel = Number(btn.getAttribute('data-idx')) === selectedIdx;
    btn.classList.toggle('is-selected', isSel);
    btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
  });

  if (item.type === 'error') {
    card.querySelectorAll('.err-slot[data-idx]').forEach((slot) => {
      const isSel = Number(slot.getAttribute('data-idx')) === selectedIdx;
      slot.classList.toggle('is-selected', isSel);
      slot.setAttribute('aria-pressed', isSel ? 'true' : 'false');
    });
  } else if (item.type === 'mc') {
    const opts = item.displayOpts || item.opts || [];
    const blankText = opts[selectedIdx] ?? '';
    card.querySelectorAll('.inline-blank').forEach((blank) => {
      const srSibling =
        blank.nextElementSibling && blank.nextElementSibling.classList.contains('blank-sr')
          ? blank.nextElementSibling
          : null;
      blank.textContent = blankText;
      blank.classList.add('is-filled');
      blank.removeAttribute('aria-hidden');
      srSibling?.classList.add('hidden');
    });
  }

  updateHudNumbersOnly(qid);
  return true;
}

function goToFocusIndex(newIndex) {
  const total = state.quiz?.items?.length || 0;
  if (total === 0) return;
  const prevIndex = state.focusIndex;
  const clamped = Math.max(0, Math.min(total - 1, newIndex));
  if (clamped === prevIndex) return;
  const dir = clamped > prevIndex ? 'next' : 'prev';
  state.focusIndex = clamped;
  renderTestWorkspace();
  const activeCard = dom.quizContent?.querySelector('.question-card');
  if (activeCard) {
    triggerPopAnimation(activeCard, dir === 'next' ? 'is-slide-next' : 'is-slide-prev', 230);
  }
  scrollFocusCardBelowHud();
  if (
    state.settings.timerMode === 'per_question' &&
    state.settings.viewMode === 'focus' &&
    !state.isGraded
  ) {
    startTimer(true);
  }
  const hasFinePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (hasFinePointer) {
    const activeFill = dom.quizContent.querySelector('.fill-input:not(:disabled)');
    if (activeFill) activeFill.focus({ preventScroll: true });
  }
}

function instantCheckItem(qid) {
  if (state.isGraded || state.itemResults.has(qid)) return;
  const item = state.quiz?.items?.find((it) => it.id === qid);
  if (!item) return;

  const rawAnswer = state.answers.get(qid);
  const ans = answerForGrader(item, rawAnswer);
  const result = gradeItem(item, ans);
  state.itemResults.set(qid, result);
  state.instantStreak = result.correct ? state.instantStreak + 1 : 0;

  if (isItemAnswered(item, rawAnswer)) {
    markItemsSeenOnce([item]);
  }

  if (!state.recordedIds.has(qid)) {
    state.recordedIds.add(qid);
    state.progress = recordGradingResults([result]);
  }
  syncHeaderBadges();

  rerenderSingleCard(qid, '.fb-header');
  updateStreakPill();
}

function requestSubmitQuiz() {
  if (!state.quiz || state.isGraded) return;
  const items = state.quiz.items;
  const unanswered = items.length - countAnswered();

  if (unanswered > 0) {
    openConfirmModal({
      title: 'Còn câu chưa làm',
      message: `Bạn còn ${unanswered} / ${items.length} câu chưa trả lời. Bạn vẫn muốn nộp bài ngay chứ?`,
      okLabel: 'Nộp bài luôn',
      danger: false,
      onConfirm: () => finalizeQuiz(),
    });
  } else {
    finalizeQuiz();
  }
}

function finalizeQuiz() {
  if (!state.quiz || state.isGraded) return;
  stopTimer();

  // Accumulate active milliseconds ONLY when not paused (paused time strictly excluded)
  if (!state.isPaused && state.lastResumeMs !== null) {
    state.activeMs += Math.max(0, Date.now() - state.lastResumeMs);
  }
  state.lastResumeMs = null;
  if (state.isPaused) {
    state.isPaused = false;
    dom.quizContent.setAttribute('aria-hidden', 'false');
    closeModal(dom.pauseOverlay, { restoreFocus: false, immediate: true });
  }

  const items = state.quiz.items;
  const graderAnswers = {};
  const answeredItems = [];
  for (const item of items) {
    const rawAns = state.answers.get(item.id);
    if (isItemAnswered(item, rawAns)) {
      answeredItems.push(item);
    }
    graderAnswers[item.id] = answerForGrader(item, rawAns);
  }

  // Mark ONLY actually answered items as seen (deduplicated against instant checks)
  markItemsSeenOnce(answeredItems);

  const grade = gradeQuiz(items, graderAnswers);
  state.isGraded = true;
  state.gradeSummary = grade;
  state.reviewFilter = 'all';

  const unrecordedResults = [];
  for (const r of grade.results) {
    state.itemResults.set(r.id, r);
    if (!state.recordedIds.has(r.id)) {
      state.recordedIds.add(r.id);
      unrecordedResults.push(r);
    }
  }

  if (unrecordedResults.length > 0) {
    state.progress = recordGradingResults(unrecordedResults);
  }

  const durationSec =
    state.activeMs > 0 ? Math.max(1, Math.round(state.activeMs / 1000)) : 0;
  const topicsUsed = [...new Set(items.map((it) => it.tag))];
  const modesUsed = MODE_ORDER.filter((m) => items.some((it) => it.type === m));
  const passScore = state.settings.passScore;

  state.history = addHistory({
    date: new Date().toISOString(),
    topics: topicsUsed,
    modes: modesUsed,
    score: grade.score,
    total: grade.total,
    percent: grade.percent,
    durationSec,
    pass: grade.percent >= passScore,
    passScore,
    byTopic: grade.byTopic,
    byMode: grade.byMode,
  });

  syncHeaderBadges();
  updateTimerDisplay();
  updateStreakPill();
  dom.submitWrap.classList.add('hidden');
  dom.scorePanel.classList.remove('hidden');

  renderScorePanel(dom.scorePanel, {
    grade,
    durationSec,
    passScore,
    cycledKeys: state.quiz.cycledKeys,
    topicMap: state.topicMap,
    reviewFilter: state.reviewFilter,
  });

  renderTestWorkspace();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function returnToSetup() {
  stopTimer();
  teardownFocusPagerObserver();
  state.isPaused = false;
  state.activeMs = 0;
  state.lastResumeMs = null;
  state.instantStreak = 0;
  state.lastStreak = 0;
  state.focusNavExpanded = false;
  state.allowUnload = false;
  closeModal(dom.pauseOverlay, { restoreFocus: false, immediate: true });
  dom.quizContent.setAttribute('aria-hidden', 'false');
  state.view = 'setup';
  state.quiz = null;
  state.answers.clear();
  state.itemResults.clear();
  state.recordedIds.clear();
  state.seenIds.clear();
  state.isGraded = false;
  state.gradeSummary = null;

  dom.testView.classList.add('hidden');
  dom.setupView.classList.remove('hidden');
  updateStreakPill();
  state.progress = loadProgress();
  state.history = loadHistory();
  renderSetup();
  syncViewClasses();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function requestExitQuiz() {
  if (state.isGraded) {
    returnToSetup();
    return;
  }
  openConfirmModal({
    title: 'Thoát bài làm hiện tại?',
    message: 'Các câu trả lời chưa nộp sẽ không được lưu vào lịch sử điểm. Bạn có chắc muốn quay về màn hình tùy chỉnh?',
    okLabel: 'Thoát bài làm',
    danger: true,
    onConfirm: () => returnToSetup(),
  });
}

function launchMistakesPractice() {
  const allWrong = Object.values(state.progress?.wrong || {});
  if (allWrong.length === 0) {
    showToast('Chưa có câu sai nào — bạn đang làm rất tốt!', 'info');
    return;
  }
  const wrongEntries = getEligibleWrongEntries(state.settings);
  if (wrongEntries.length === 0) {
    showToast('Chưa có câu sai nào trong bộ câu hỏi nền tảng gốc.', 'warn');
    return;
  }
  closeStatsModal({ restoreFocus: false });
  const wTopics = [
    ...new Set(
      wrongEntries.map((e) => e.tag).filter((t) => {
        const tm = state.topicMap.get(t);
        return tm && isTopicAvailableForSettings(tm, state.settings);
      })
    ),
  ];
  const wModes = MODE_ORDER.filter(
    (m) =>
      isModeAvailableForSettings(m, state.manifest, {
        ...state.settings,
        selectedTopics: wTopics,
      }) && wrongEntries.some((e) => e.type === m)
  );
  const mistakeConfig = {
    ...state.settings,
    selectedTopics: wTopics,
    enabledModes: wModes,
    countMode: 'total',
    totalCount: Math.min(50, wrongEntries.length),
    difficulties: ['easy', 'medium', 'hard'],
    selectedContexts: [],
    dialogueFilter: 'all',
    poolStrategy: 'mistakes_only',
  };
  startQuizWithConfig(mistakeConfig);
}

function startMistakesPracticeNow() {
  const allWrong = Object.values(state.progress?.wrong || {});
  if (allWrong.length === 0) {
    showToast('Chưa có câu sai nào — bạn đang làm rất tốt!', 'info');
    return;
  }
  const wrongEntries = getEligibleWrongEntries(state.settings);
  if (wrongEntries.length === 0) {
    showToast('Chưa có câu sai nào trong bộ câu hỏi nền tảng gốc.', 'warn');
    return;
  }
  if (state.view === 'test' && !state.isGraded) {
    openConfirmModal({
      title: 'Bắt đầu ôn câu sai?',
      message: 'Bài làm hiện tại chưa được nộp và sẽ bị hủy nếu bạn chuyển sang ôn câu sai. Bạn có muốn tiếp tục?',
      okLabel: 'Chuyển sang ôn sai',
      danger: true,
      onConfirm: () => launchMistakesPractice(),
    });
    return;
  }
  launchMistakesPractice();
}

/* ==================== BACKUP EXPORT / IMPORT ==================== */

function handleExportBackup() {
  try {
    const payload = exportBackup();
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `beheard-grammar-backup-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Đã tải xuống tệp sao lưu tiến độ.', 'success');
  } catch (err) {
    showToast(err?.message || 'Không thể tạo tệp sao lưu.', 'error');
  }
}

function handleImportFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const restored = importBackup(String(reader.result || ''));
      let importedSettings = restored.settings;
      if (state.manifest) {
        const rec = reconcileSelectionForBank(importedSettings, state.manifest, {
          allowFallback: true,
        });
        if (rec.changed) {
          importedSettings = saveSettings({
            ...importedSettings,
            selectedTopics: rec.selectedTopics,
            enabledModes: rec.enabledModes,
          });
        }
      }
      state.settings = importedSettings;
      state.activePreset = null;
      captureUserBase(state.settings);
      state.progress = restored.progress;
      state.history = restored.history;
      applySetupLayout();
      renderSetup();
      openStatsModal();
      showToast('Khôi phục tiến độ học tập thành công!', 'success');
    } catch (err) {
      showToast(err?.message || 'Tệp sao lưu không hợp lệ.', 'error');
    }
  };
  reader.onerror = () => {
    showToast('Không thể đọc tệp đã chọn.', 'error');
  };
  reader.readAsText(file, 'utf-8');
}

/* ==================== EVENT DELEGATION ==================== */

function bindEvents() {
  // Search topics
  dom.topicSearch?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderTopicsOnly();
  });

  // Warn before accidental tab close / refresh during active quiz with >= 1 answer
  window.addEventListener('beforeunload', (e) => {
    if (
      state.view === 'test' &&
      !state.isGraded &&
      !state.allowUnload &&
      countAnswered() > 0
    ) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // Advanced panel toggle (smooth CSS Grid 0fr -> 1fr collapse + inert)
  dom.advToggleBtn?.addEventListener('click', () => {
    state.advPanelOpen = !state.advPanelOpen;
    syncAdvancedPanelState();
  });

  // Global click delegation
  document.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target.closest('[data-action]') : null;
    if (!target) {
      // Close modal when clicking backdrop
      if (e.target === dom.statsModal) closeStatsModal();
      if (e.target === dom.confirmModal) closeConfirmModal();
      if (e.target === dom.installModal) closeInstallModal();
      return;
    }

    const action = target.getAttribute('data-action');

    switch (action) {
      case 'toggle-theme':
        toggleTheme();
        break;
      case 'open-install-modal':
        openInstallModal();
        break;
      case 'close-install':
        closeInstallModal();
        break;
      case 'confirm-install-app':
        handleConfirmInstallApp();
        break;
      case 'open-stats':
        openStatsModal();
        break;
      case 'close-stats':
        closeStatsModal();
        break;
      case 'switch-stats-tab':
        switchStatsTab(target.getAttribute('data-tab'));
        break;
      case 'close-confirm':
        closeConfirmModal();
        break;
      case 'confirm-ok': {
        const cb = state.confirmCallback;
        const statsWasOpen = isModalEffectivelyOpen(dom.statsModal);
        closeConfirmModal({ restoreFocus: false });
        if (typeof cb === 'function') cb();
        if (statsWasOpen && isModalEffectivelyOpen(dom.statsModal)) {
          const fallbackFocus =
            dom.statsModalBody.querySelector('.stats-tab-btn.is-active') ||
            dom.statsModal.querySelector('[data-action="close-stats"]');
          fallbackFocus?.focus({ preventScroll: true });
        }
        break;
      }
      case 'practice-mistakes-now':
        startMistakesPracticeNow();
        break;
      case 'set-setup-layout':
        setSetupLayoutMode(target.getAttribute('data-layout'));
        break;
      case 'wizard-goto':
        goToWizardStep(Number(target.getAttribute('data-step')));
        break;
      case 'wizard-next':
        goToWizardStep(state.wizardStep + 1);
        break;
      case 'wizard-prev':
        goToWizardStep(state.wizardStep - 1);
        break;
      case 'apply-preset':
        applyPreset(target.getAttribute('data-preset'));
        break;
      case 'clear-topic-search':
        state.searchQuery = '';
        if (dom.topicSearch) {
          dom.topicSearch.value = '';
          dom.topicSearch.focus({ preventScroll: true });
        }
        renderTopicsOnly();
        break;
      case 'clear-topic-filters':
        state.searchQuery = '';
        state.levelFilter = 'all';
        if (dom.topicSearch) dom.topicSearch.value = '';
        renderTopicsOnly();
        break;
      case 'filter-level': {
        const lvl = target.getAttribute('data-level') || 'all';
        if (lvl === 'all' || lvl === 'a1' || lvl === 'a2' || lvl === 'b1') {
          state.levelFilter = lvl;
          renderTopicsOnly();
        }
        break;
      }
      case 'toggle-cat-accordion': {
        const catId = target.getAttribute('data-category');
        if (!catId) break;
        if (state.expandedCategories.has(catId)) {
          state.expandedCategories.delete(catId);
        } else {
          state.expandedCategories.add(catId);
        }
        if (!syncCategoryAccordionInPlace()) {
          renderTopicsOnly();
          const freshBtn = dom.topicsContainer?.querySelector(
            `.cat-accordion-btn[data-category="${CSS.escape(catId)}"]`
          );
          freshBtn?.focus({ preventScroll: true });
        }
        break;
      }
      case 'toggle-all-categories': {
        if (!state.manifest) break;
        const allCatIds = (state.manifest.categories || []).map((c) => c.id);
        const allOpen =
          allCatIds.length > 0 && allCatIds.every((id) => state.expandedCategories.has(id));
        state.expandedCategories = allOpen ? new Set() : new Set(allCatIds);
        if (!syncCategoryAccordionInPlace()) {
          renderTopicsOnly();
        }
        break;
      }
      case 'select-all-topics':
        if (state.manifest) {
          updateTopicSelection(
            state.manifest.topics
              .filter((t) => isTopicAvailableForSettings(t, state.settings))
              .map((t) => t.id)
          );
        }
        break;
      case 'clear-all-topics':
        updateTopicSelection([]);
        break;
      case 'select-tenses-topics':
        if (state.manifest) {
          const tenses = state.manifest.topics
            .filter(
              (t) =>
                t.category === 'tenses' && isTopicAvailableForSettings(t, state.settings)
            )
            .map((t) => t.id);
          updateTopicSelection(tenses);
        }
        break;
      case 'select-weak-topics': {
        if (!state.manifest) break;
        const weak = state.manifest.topics
          .filter((t) => {
            if (!isTopicAvailableForSettings(t, state.settings)) return false;
            const st = state.progress?.topicStats?.[t.id];
            return st && st.total > 0 && st.correct / st.total < 0.75;
          })
          .map((t) => t.id);
        if (weak.length === 0) {
          showToast(
            state.settings.useExpandedBank === false
              ? 'Chưa có chủ đề yếu (<75% đúng) trong bộ câu hỏi nền tảng gốc.'
              : 'Chưa có chủ đề yếu (<75% đúng). Làm thêm bài để nhận gợi ý nhé.',
            'info'
          );
        } else {
          updateTopicSelection(weak);
          showToast(`Đã chọn ${weak.length} chủ đề cần cải thiện.`, 'success');
        }
        break;
      }
      case 'toggle-category': {
        if (!state.manifest) break;
        const catId = target.getAttribute('data-category');
        const catTopics = state.manifest.topics
          .filter((t) => t.category === catId && isTopicAvailableForSettings(t, state.settings))
          .map((t) => t.id);
        if (catTopics.length === 0) break;
        const cur = new Set(state.settings.selectedTopics || []);
        const allIn = catTopics.every((id) => cur.has(id));
        if (allIn) {
          catTopics.forEach((id) => cur.delete(id));
        } else {
          catTopics.forEach((id) => cur.add(id));
        }
        updateTopicSelection([...cur]);
        break;
      }
      case 'set-count-mode': {
        const val = target.getAttribute('data-value');
        if (val === 'per_mode' || val === 'total') {
          updateSettings({ countMode: val });
        }
        break;
      }
      case 'count-step': {
        const scope = target.getAttribute('data-count-scope');
        const delta = Number(target.getAttribute('data-delta'));
        if (!Number.isFinite(delta) || delta === 0) break;
        const stepper = target.closest('.count-stepper');

        if (scope === 'per_mode') {
          const mode = target.getAttribute('data-mode');
          if (!mode) break;
          const cur = Number(state.settings.perModeCounts?.[mode]) || 10;
          const next = computeSteppedCount(cur, delta, 1, 200);
          const prev = state.settings;
          state.settings = saveSettings({
            perModeCounts: {
              ...state.settings.perModeCounts,
              [mode]: next,
            },
          });
          handleManualSettingsMutation(prev, ['perModeCounts']);
          const numEl = stepper?.querySelector('[data-action="per-mode-input"]');
          if (numEl) {
            numEl.value = String(next);
            if (next !== cur) triggerPopAnimation(numEl, 'is-bumped', 180);
          }
          syncStepperButtons(stepper, next, 1, 200);
        } else if (scope === 'total') {
          const cur = Number(state.settings.totalCount) || 20;
          const next = computeSteppedCount(cur, delta, 1, 800);
          const prev = state.settings;
          state.settings = saveSettings({ totalCount: next });
          handleManualSettingsMutation(prev, ['totalCount']);
          const numEl = stepper?.querySelector('[data-action="total-count-input"]');
          if (numEl) {
            numEl.value = String(next);
            if (next !== cur) triggerPopAnimation(numEl, 'is-bumped', 180);
          }
          syncStepperButtons(stepper, next, 1, 800);
          const box = target.closest('.total-count-box');
          const preview = box?.querySelector('.split-preview');
          if (preview) {
            const q = computeModeQuotas(state.settings);
            const enabledModes = MODE_ORDER.filter((m) =>
              (state.settings.enabledModes || []).includes(m)
            );
            syncSplitPreview(preview, enabledModes, q, { animate: false });
          }
        } else {
          break;
        }

        const summary = computeSetupSummary();
        renderSummaryBar(dom.summaryBar, { summary, settings: state.settings });
        if (dom.startBtn) {
          dom.startBtn.disabled = Boolean(summary.errorMsg) || state.isLoadingQuiz;
        }
        syncPresetChips();
        syncWizardStepper(summary);
        syncStickyLaunchBar(summary);
        break;
      }
      case 'toggle-diff': {
        const d = target.getAttribute('data-diff');
        if (!d) break;
        const cur = new Set(state.settings.difficulties || []);
        if (cur.has(d)) {
          if (cur.size <= 1) {
            showToast('Cần giữ ít nhất 1 mức độ khó.', 'warn');
            triggerPopAnimation(target, 'is-locked-shake', 240);
            break;
          }
          cur.delete(d);
        } else {
          cur.add(d);
        }
        updateSettings(
          { difficulties: ['easy', 'medium', 'hard'].filter((x) => cur.has(x)) },
          { rebuildCounts: false }
        );
        break;
      }
      case 'clear-contexts':
        updateSettings({ selectedContexts: [] }, { rebuildCounts: false });
        break;
      case 'toggle-context': {
        const ctxId = target.getAttribute('data-context');
        const cur = new Set(state.settings.selectedContexts || []);
        if (cur.has(ctxId)) cur.delete(ctxId);
        else cur.add(ctxId);
        const totalCtx = state.manifest?.contexts?.length || 10;
        updateSettings(
          { selectedContexts: cur.size >= totalCtx ? [] : [...cur] },
          { rebuildCounts: false }
        );
        break;
      }
      case 'set-setting': {
        const key = target.getAttribute('data-setting');
        const val = target.getAttribute('data-value');
        if (key && val !== null) {
          updateSettings({ [key]: val }, { rebuildCounts: false });
        }
        break;
      }
      case 'set-timer-mins': {
        const mins = Number(target.getAttribute('data-mins'));
        if (Number.isFinite(mins) && mins >= 1) {
          updateSettings({ timerMinutes: mins }, { rebuildCounts: false });
        }
        break;
      }
      case 'reset-seen-selected': {
        const topics = state.settings.selectedTopics || [];
        const modes = state.settings.enabledModes || [];
        const seenCount = countSeenInSelection();
        if (seenCount === 0 || topics.length === 0) break;
        const scopeLabel = `${formatNumber(seenCount)} câu đã luyện trong ${topics.length} chủ đề & ${modes.length || 4} dạng đang chọn`;
        openConfirmModal({
          title: 'Đặt lại câu đã luyện?',
          message: `Đặt lại trạng thái "đã luyện" cho ${scopeLabel}? Điểm thống kê và lịch sử làm bài vẫn được giữ nguyên.`,
          okLabel: 'Đặt lại',
          danger: false,
          onConfirm: () => {
            state.progress = resetSeen(
              topics.length > 0 ? topics : null,
              modes.length > 0 ? modes : null
            );
            renderSetup();
            showToast('Đã đặt lại trạng thái câu đã luyện.', 'success');
          },
        });
        break;
      }
      case 'reset-settings':
        state.settings = resetSettings();
        state.activePreset = null;
        captureUserBase(state.settings);
        applySetupLayout();
        renderSetup();
        showToast('Đã khôi phục cài đặt mặc định.', 'info');
        break;
      case 'start-quiz':
        startQuizWithConfig();
        break;

      // Active quiz interactions
      case 'select-option': {
        if (state.isGraded) break;
        const qid = target.getAttribute('data-qid');
        const idx = Number(target.getAttribute('data-idx'));
        if (!qid || !Number.isInteger(idx)) break;
        if (state.itemResults.has(qid)) break;

        const isErrSlot = target.classList.contains('err-slot');
        state.answers.set(qid, idx);
        if (state.settings.feedbackMode === 'instant') {
          instantCheckItem(qid);
        } else if (!patchExamOptionSelectionInPlace(qid, idx)) {
          const sel = isErrSlot
            ? `.err-slot[data-idx="${idx}"]`
            : `.choice-btn[data-idx="${idx}"]`;
          rerenderSingleCard(qid, sel);
        }
        break;
      }
      case 'order-add': {
        if (state.isGraded) break;
        const qid = target.getAttribute('data-qid');
        const tokIdx = Number(target.getAttribute('data-idx'));
        if (!qid || !Number.isInteger(tokIdx) || state.itemResults.has(qid)) break;
        const cur = Array.isArray(state.answers.get(qid)) ? [...state.answers.get(qid)] : [];
        if (!cur.includes(tokIdx)) {
          cur.push(tokIdx);
          state.answers.set(qid, cur);
          rerenderSingleCard(qid, { kind: 'order-add' });
          const card = dom.quizContent?.querySelector(
            `.question-card[data-qid="${CSS.escape(qid)}"]`
          );
          const placedChips = card?.querySelectorAll('.word-chip.in-answer');
          const lastChip = placedChips && placedChips.length > 0
            ? placedChips[placedChips.length - 1]
            : null;
          if (lastChip) triggerPopAnimation(lastChip, 'is-chip-new', 200);
        }
        break;
      }
      case 'order-remove': {
        if (state.isGraded) break;
        const qid = target.getAttribute('data-qid');
        const pos = Number(target.getAttribute('data-pos'));
        if (!qid || !Number.isInteger(pos) || state.itemResults.has(qid)) break;
        const cur = Array.isArray(state.answers.get(qid)) ? [...state.answers.get(qid)] : [];
        if (pos >= 0 && pos < cur.length) {
          cur.splice(pos, 1);
          state.answers.set(qid, cur);
          rerenderSingleCard(qid, { kind: 'order-remove', pos });
        }
        break;
      }
      case 'order-undo': {
        if (state.isGraded) break;
        const qid = target.getAttribute('data-qid');
        if (!qid || state.itemResults.has(qid)) break;
        const cur = Array.isArray(state.answers.get(qid)) ? [...state.answers.get(qid)] : [];
        if (cur.length > 0) {
          cur.pop();
          state.answers.set(qid, cur);
          rerenderSingleCard(qid, { kind: 'order-undo' });
        }
        break;
      }
      case 'order-clear': {
        if (state.isGraded) break;
        const qid = target.getAttribute('data-qid');
        if (!qid || state.itemResults.has(qid)) break;
        state.answers.set(qid, []);
        rerenderSingleCard(qid, { kind: 'order-clear' });
        break;
      }
      case 'instant-check': {
        const qid = target.getAttribute('data-qid');
        if (qid) instantCheckItem(qid);
        break;
      }
      case 'toggle-focus-nav-expand': {
        state.focusNavExpanded = !state.focusNavExpanded;
        syncFocusNavExpandUi(state.quiz?.items?.length || 0);
        break;
      }
      case 'focus-prev':
        goToFocusIndex(state.focusIndex - 1);
        break;
      case 'focus-next':
        goToFocusIndex(state.focusIndex + 1);
        break;
      case 'focus-jump': {
        const qIndex = Number(target.getAttribute('data-qindex'));
        if (Number.isInteger(qIndex)) goToFocusIndex(qIndex);
        break;
      }
      case 'toggle-pause':
        setPaused(!state.isPaused);
        break;
      case 'resume-quiz':
        setPaused(false);
        break;
      case 'exit-quiz':
        requestExitQuiz();
        break;
      case 'submit-quiz':
        requestSubmitQuiz();
        break;

      // Review panel actions
      case 'review-filter': {
        const filter = target.getAttribute('data-filter') || 'all';
        state.reviewFilter = filter;
        if (filter === 'all' && state.quiz?.items) {
          state.focusIndex = Math.max(
            0,
            Math.min(Math.max(0, state.quiz.items.length - 1), state.focusIndex)
          );
        }
        dom.scorePanel.querySelectorAll('[data-action="review-filter"]').forEach((btn) => {
          const active = btn.getAttribute('data-filter') === filter;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        renderTestWorkspace();
        break;
      }
      case 'retry-wrong': {
        if (!state.gradeSummary) break;
        const retryItems = state.gradeSummary.results
          .filter((r) => !r.correct)
          .map((r) => r.item);
        if (retryItems.length === 0) {
          showToast('Bạn đã làm đúng hết rồi!', 'success');
          break;
        }
        startQuizWithConfig(null, retryItems);
        break;
      }
      case 'new-same-config':
        startQuizWithConfig();
        break;
      case 'back-to-setup':
        returnToSetup();
        break;

      // Stats modal data actions
      case 'export-backup':
        handleExportBackup();
        break;
      case 'trigger-import': {
        const fileInput = document.getElementById('import-backup-input');
        if (fileInput) {
          fileInput.value = '';
          fileInput.click();
        }
        break;
      }
      case 'confirm-reset-seen-all': {
        const total = state.manifest?.totalQuestions || 0;
        const totalLabel = total > 0 ? `Tất cả ${formatNumber(total)} câu hỏi` : 'Tất cả câu hỏi';
        openConfirmModal({
          title: 'Đặt lại toàn bộ câu đã luyện?',
          message: `${totalLabel} sẽ được đánh dấu lại là "chưa làm". Điểm thống kê và lịch sử vẫn được giữ nguyên.`,
          okLabel: 'Đặt lại tất cả',
          danger: false,
          onConfirm: () => {
            state.progress = resetSeen();
            renderSetup();
            openStatsModal();
            showToast('Đã đặt lại toàn bộ lịch sử câu đã luyện.', 'success');
          },
        });
        break;
      }
      case 'confirm-clear-all':
        openConfirmModal({
          title: 'Xóa toàn bộ tiến độ học tập?',
          message: 'Hành động này sẽ xóa vĩnh viễn cài đặt, câu đã luyện, danh sách câu sai và lịch sử điểm trên thiết bị này. Bạn nên sao lưu tiến độ trước khi xóa.',
          okLabel: 'Xóa vĩnh viễn',
          danger: true,
          onConfirm: () => {
            clearAll();
            state.settings = loadSettings();
            state.activePreset = null;
            captureUserBase(state.settings);
            state.progress = loadProgress();
            state.history = loadHistory();
            applySetupLayout();
            renderSetup();
            openStatsModal();
            showToast('Đã xóa toàn bộ tiến độ đã lưu.', 'info');
          },
        });
        break;

      default:
        break;
    }
  });

  // Change events (checkboxes, selects, file import)
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (!(el instanceof Element)) return;
    if (el.id === 'import-backup-input') {
      handleImportFile(el.files && el.files[0]);
      return;
    }

    const action = el.getAttribute('data-action');
    if (action === 'toggle-topic') {
      const tid = el.getAttribute('data-topic');
      const topicMeta = state.topicMap.get(tid);
      if (
        el.disabled ||
        !topicMeta ||
        !isTopicAvailableForSettings(topicMeta, state.settings)
      ) {
        if ('checked' in el) el.checked = false;
        return;
      }
      const cur = new Set(state.settings.selectedTopics || []);
      if (el.checked) cur.add(tid);
      else cur.delete(tid);
      updateTopicSelection([...cur]);
      return;
    }

    if (action === 'toggle-mode') {
      const m = el.getAttribute('data-mode');
      if (
        el.disabled ||
        (state.manifest && !isModeAvailableForSettings(m, state.manifest, state.settings))
      ) {
        if ('checked' in el) el.checked = false;
        return;
      }
      const cur = new Set(state.settings.enabledModes || []);
      if (el.checked) cur.add(m);
      else cur.delete(m);
      const prev = state.settings;
      state.settings = saveSettings({
        enabledModes: MODE_ORDER.filter((x) => cur.has(x)),
      });
      handleManualSettingsMutation(prev, ['enabledModes']);
      if (!syncModeSelectionInPlace()) {
        renderSetup();
      }
      return;
    }

    if (action === 'per-mode-input') {
      const mode = el.getAttribute('data-mode');
      if (!mode) return;
      const fallback = Number(state.settings.perModeCounts?.[mode]) || 10;
      const raw = el.value.trim();
      const parsed = raw === '' ? NaN : Number(raw);
      const n = Number.isFinite(parsed)
        ? Math.max(1, Math.min(200, Math.round(parsed)))
        : fallback;
      el.value = String(n);
      const prev = state.settings;
      state.settings = saveSettings({
        perModeCounts: { ...state.settings.perModeCounts, [mode]: n },
      });
      handleManualSettingsMutation(prev, ['perModeCounts']);
      syncStepperButtons(el.closest('.count-stepper'), n, 1, 200);
      const summary = computeSetupSummary();
      renderSummaryBar(dom.summaryBar, { summary, settings: state.settings });
      if (dom.startBtn) dom.startBtn.disabled = Boolean(summary.errorMsg) || state.isLoadingQuiz;
      syncPresetChips();
      syncWizardStepper(summary);
      syncStickyLaunchBar(summary);
      return;
    }

    if (action === 'total-count-input') {
      const fallback = Number(state.settings.totalCount) || 20;
      const raw = el.value.trim();
      const parsed = raw === '' ? NaN : Number(raw);
      const n = Number.isFinite(parsed)
        ? Math.max(1, Math.min(800, Math.round(parsed)))
        : fallback;
      el.value = String(n);
      const prev = state.settings;
      state.settings = saveSettings({ totalCount: n });
      handleManualSettingsMutation(prev, ['totalCount']);
      syncStepperButtons(el.closest('.count-stepper'), n, 1, 800);
      const preview = el.closest('.total-count-box')?.querySelector('.split-preview');
      if (preview) {
        const q = computeModeQuotas(state.settings);
        const enabledModes = MODE_ORDER.filter((m) => (state.settings.enabledModes || []).includes(m));
        syncSplitPreview(preview, enabledModes, q, { animate: false });
      }
      const summary = computeSetupSummary();
      renderSummaryBar(dom.summaryBar, { summary, settings: state.settings });
      if (dom.startBtn) dom.startBtn.disabled = Boolean(summary.errorMsg) || state.isLoadingQuiz;
      syncPresetChips();
      syncWizardStepper(summary);
      syncStickyLaunchBar(summary);
      return;
    }

    const settingKey = el.getAttribute('data-setting');
    if (settingKey) {
      if (el.type === 'checkbox') {
        updateSettings({ [settingKey]: el.checked });
      } else if (el.tagName === 'SELECT') {
        updateSettings({ [settingKey]: el.value });
      }
    }
  });

  // Restore clamped numeric input values safely if left blank/invalid on blur
  document.addEventListener('focusout', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement)) return;
    const action = el.getAttribute('data-action');
    if (action === 'per-mode-input') {
      const mode = el.getAttribute('data-mode');
      if (!mode) return;
      const saved = Number(state.settings.perModeCounts?.[mode]) || 10;
      const raw = el.value.trim();
      const parsed = raw === '' ? NaN : Number(raw);
      const n = Number.isFinite(parsed)
        ? Math.max(1, Math.min(200, Math.round(parsed)))
        : saved;
      el.value = String(n);
      syncStepperButtons(el.closest('.count-stepper'), n, 1, 200);
    } else if (action === 'total-count-input') {
      const saved = Number(state.settings.totalCount) || 20;
      const raw = el.value.trim();
      const parsed = raw === '' ? NaN : Number(raw);
      const n = Number.isFinite(parsed)
        ? Math.max(1, Math.min(800, Math.round(parsed)))
        : saved;
      el.value = String(n);
      syncStepperButtons(el.closest('.count-stepper'), n, 1, 800);
    } else if (el.id === 'timer-minutes-input' && el.value.trim() === '') {
      el.value = String(state.settings.timerMinutes || 15);
    } else if (el.id === 'timer-perq-input' && el.value.trim() === '') {
      el.value = String(state.settings.timerSecondsPerQ || 45);
    }
  });

  // Input events (fill-in-the-blank typing, numeric steppers, pass-score slider)
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!(el instanceof Element)) return;
    const action = el.getAttribute('data-action');

    if (action === 'fill-input') {
      const qid = el.getAttribute('data-qid');
      if (!qid || state.isGraded || state.itemResults.has(qid)) return;
      const val = el.value;
      const trimmed = val.trim();
      state.answers.set(qid, val);

      // Update live blank preview & instant check button without replacing focused input
      const card = el.closest('.question-card');
      if (card) {
        card.querySelectorAll('.inline-blank').forEach((blank) => {
          const srSibling =
            blank.nextElementSibling && blank.nextElementSibling.classList.contains('blank-sr')
              ? blank.nextElementSibling
              : null;
          if (trimmed) {
            blank.textContent = trimmed;
            blank.classList.add('is-filled');
            blank.removeAttribute('aria-hidden');
            srSibling?.classList.add('hidden');
          } else {
            blank.innerHTML = '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
            blank.classList.remove('is-filled');
            blank.setAttribute('aria-hidden', 'true');
            srSibling?.classList.remove('hidden');
          }
        });
        const instantBtn = card.querySelector('[data-action="instant-check"]');
        if (instantBtn) {
          instantBtn.disabled = !trimmed;
          instantBtn.classList.toggle('is-ready', Boolean(trimmed));
        }
      }
      updateHudNumbersOnly(qid);
      return;
    }

    if (action === 'per-mode-input') {
      const mode = el.getAttribute('data-mode');
      if (!mode || el.value.trim() === '') return;
      const parsed = Number(el.value);
      if (!Number.isFinite(parsed)) return;
      const n = Math.max(1, Math.min(200, Math.round(parsed)));
      const prev = state.settings;
      state.settings = saveSettings({
        perModeCounts: { ...state.settings.perModeCounts, [mode]: n },
      });
      handleManualSettingsMutation(prev, ['perModeCounts']);
      syncStepperButtons(el.closest('.count-stepper'), n, 1, 200);
      const summary = computeSetupSummary();
      renderSummaryBar(dom.summaryBar, { summary, settings: state.settings });
      if (dom.startBtn) dom.startBtn.disabled = Boolean(summary.errorMsg) || state.isLoadingQuiz;
      syncPresetChips();
      syncWizardStepper(summary);
      syncStickyLaunchBar(summary);
      return;
    }

    if (action === 'total-count-input') {
      if (el.value.trim() === '') return;
      const parsed = Number(el.value);
      if (!Number.isFinite(parsed)) return;
      const n = Math.max(1, Math.min(800, Math.round(parsed)));
      const prev = state.settings;
      state.settings = saveSettings({ totalCount: n });
      handleManualSettingsMutation(prev, ['totalCount']);
      syncStepperButtons(el.closest('.count-stepper'), n, 1, 800);
      const box = el.closest('.total-count-box');
      if (box) {
        const preview = box.querySelector('.split-preview');
        const q = computeModeQuotas(state.settings);
        const enabledModes = MODE_ORDER.filter((m) => (state.settings.enabledModes || []).includes(m));
        if (preview) {
          syncSplitPreview(preview, enabledModes, q, { animate: false });
        }
      }
      const summary = computeSetupSummary();
      renderSummaryBar(dom.summaryBar, { summary, settings: state.settings });
      if (dom.startBtn) dom.startBtn.disabled = Boolean(summary.errorMsg) || state.isLoadingQuiz;
      syncPresetChips();
      syncWizardStepper(summary);
      syncStickyLaunchBar(summary);
      return;
    }

    if (el.id === 'timer-minutes-input') {
      if (el.value === '') return;
      const mins = Math.max(1, Math.min(180, Math.round(Number(el.value) || 15)));
      const prev = state.settings;
      state.settings = saveSettings({ timerMinutes: mins });
      handleManualSettingsMutation(prev, ['timerMinutes']);
      syncAdvancedControlStates();
      syncPresetChips();
      return;
    }

    if (el.id === 'timer-perq-input') {
      if (el.value === '') return;
      const secs = Math.max(5, Math.min(600, Math.round(Number(el.value) || 45)));
      state.settings = saveSettings({ timerSecondsPerQ: secs });
      syncAdvancedBadge();
      return;
    }

    if (el.id === 'pass-score-input') {
      const pct = Math.max(10, Math.min(100, Math.round(Number(el.value) || 80)));
      state.settings = saveSettings({ passScore: pct });
      if (dom.passScoreVal) dom.passScoreVal.textContent = `${pct}%`;
      syncAdvancedBadge();
    }
  });

  // Keyboard ergonomics & modal focus trap
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && getTopActiveDialog()) {
      trapModalTab(e);
      return;
    }

    if (e.key === 'Escape') {
      if (isModalEffectivelyOpen(dom.confirmModal)) {
        closeConfirmModal();
        return;
      }
      if (isModalEffectivelyOpen(dom.installModal)) {
        closeInstallModal();
        return;
      }
      if (isModalEffectivelyOpen(dom.statsModal)) {
        closeStatsModal();
        return;
      }
      if (state.isPaused) {
        setPaused(false);
        return;
      }
      if (e.target === dom.topicSearch && state.searchQuery) {
        e.preventDefault();
        state.searchQuery = '';
        dom.topicSearch.value = '';
        renderTopicsOnly();
        return;
      }
    }

    // Arrow key navigation inside Stats 3-tab bar
    if (
      (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
      e.target instanceof Element &&
      e.target.matches('[data-action="switch-stats-tab"]')
    ) {
      e.preventDefault();
      const order = ['topics', 'history', 'backup'];
      const curIdx = order.indexOf(e.target.getAttribute('data-tab'));
      if (curIdx !== -1) {
        const nextIdx = (curIdx + (e.key === 'ArrowRight' ? 1 : -1) + order.length) % order.length;
        const nextTab = order[nextIdx];
        switchStatsTab(nextTab);
        document.getElementById(`stats-tab-${nextTab}`)?.focus({ preventScroll: true });
      }
      return;
    }

    // Enter inside fill-in-the-blank input
    if (
      e.key === 'Enter' &&
      e.target instanceof Element &&
      e.target.matches('[data-action="fill-input"]')
    ) {
      e.preventDefault();
      const qid = e.target.getAttribute('data-qid');
      if (state.settings.feedbackMode === 'instant') {
        if (e.target.value.trim()) instantCheckItem(qid);
      } else if (state.settings.viewMode === 'focus' && state.quiz) {
        if (state.focusIndex < state.quiz.items.length - 1) {
          goToFocusIndex(state.focusIndex + 1);
        }
      }
      return;
    }

    const isTyping =
      e.target instanceof Element &&
      (e.target.tagName === 'INPUT' ||
        e.target.tagName === 'TEXTAREA' ||
        e.target.tagName === 'SELECT' ||
        e.target.isContentEditable);
    const hasModifier = e.ctrlKey || e.metaKey || e.altKey;
    const modalOpen = hasBlockingModalOpen();

    // "/" focuses topic search on Setup view
    if (e.key === '/' && !isTyping && !hasModifier && !modalOpen && state.view === 'setup') {
      if (dom.topicSearch) {
        e.preventDefault();
        if (state.resolvedSetupLayout === 'wizard' && state.wizardStep !== 1) {
          goToWizardStep(1, { scroll: false });
        }
        dom.topicSearch.focus();
      }
      return;
    }

    // Focus mode keyboard shortcuts when not typing
    if (
      !isTyping &&
      !modalOpen &&
      state.view === 'test' &&
      !state.isPaused &&
      state.settings.viewMode === 'focus' &&
      (!state.isGraded || state.reviewFilter === 'all')
    ) {
      if (e.key === 'ArrowLeft') {
        goToFocusIndex(state.focusIndex - 1);
        return;
      }
      if (e.key === 'ArrowRight') {
        goToFocusIndex(state.focusIndex + 1);
        return;
      }

      if (!hasModifier && state.quiz && state.quiz.items.length > 0) {
        const curItem = state.quiz.items[state.focusIndex];
        if (!curItem) return;

        // 1-4 or A-D select option on unlocked mc / error question
        if (
          !state.isGraded &&
          !state.itemResults.has(curItem.id) &&
          (curItem.type === 'mc' || curItem.type === 'error')
        ) {
          const lower = e.key.toLowerCase();
          const keyMap = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };
          if (Object.prototype.hasOwnProperty.call(keyMap, lower)) {
            const optIdx = keyMap[lower];
            const opts = curItem.displayOpts || curItem.opts || [];
            if (optIdx < opts.length) {
              e.preventDefault();
              state.answers.set(curItem.id, optIdx);
              if (state.settings.feedbackMode === 'instant') {
                instantCheckItem(curItem.id);
              } else if (patchExamOptionSelectionInPlace(curItem.id, optIdx)) {
                const card = dom.quizContent?.querySelector(
                  `.question-card[data-qid="${CSS.escape(curItem.id)}"]`
                );
                card?.querySelector(`.choice-btn[data-idx="${optIdx}"]`)?.focus({
                  preventScroll: true,
                });
              } else {
                rerenderSingleCard(curItem.id, `.choice-btn[data-idx="${optIdx}"]`);
              }
            }
            return;
          }
        }

        // Enter advances to next question once current item is instant-graded
        const isInteractiveTarget =
          e.target && (e.target.tagName === 'BUTTON' || e.target.tagName === 'A');
        if (
          e.key === 'Enter' &&
          !isInteractiveTarget &&
          !state.isGraded &&
          state.settings.feedbackMode === 'instant' &&
          state.itemResults.has(curItem.id) &&
          state.focusIndex < state.quiz.items.length - 1
        ) {
          e.preventDefault();
          goToFocusIndex(state.focusIndex + 1);
        }
      }
    }
  });
}

/* ==================== BOOTSTRAP ==================== */

async function init() {
  cacheDom();
  initTheme();
  initSetupLayoutListener();
  initScrollFades();
  initInstallPrompt();
  bindEvents();

  if (window.location.protocol === 'file:') {
    // Banner is already displayed by classic inline script; skip failing fetch
    return;
  }

  initServiceWorker();

  try {
    const manifest = await loadManifest();
    state.manifest = manifest;
    state.topicMap = new Map((manifest.topics || []).map((t) => [t.id, t]));
    state.contextMap = new Map((manifest.contexts || []).map((c) => [c.id, c]));

    // Prune any stale topic IDs saved from an older catalog
    const validSelected = (state.settings.selectedTopics || []).filter((id) =>
      state.topicMap.has(id)
    );
    if (validSelected.length !== state.settings.selectedTopics.length) {
      state.settings = saveSettings({
        selectedTopics:
          validSelected.length > 0
            ? validSelected
            : manifest.topics?.[0]
            ? [manifest.topics[0].id]
            : [],
      });
    }

    const rec = reconcileSelectionForBank(state.settings, manifest, { allowFallback: true });
    if (rec.changed) {
      state.settings = saveSettings({
        selectedTopics: rec.selectedTopics,
        enabledModes: rec.enabledModes,
      });
    }

    captureUserBase(state.settings);
    state.activePreset = null;
    initDefaultExpandedCategories();
    dom.appError?.classList.add('hidden');
    renderSetup();
    syncViewClasses();
    initStickyBarObserver();
  } catch (err) {
    console.error(err);
    if (dom.appError) {
      dom.appError.classList.remove('hidden');
      dom.appError.innerHTML = `
        <div class="protocol-banner-title">
          ${icon('alert-triangle', { size: 18 })}
          <span>Không thể tải kho bài tập</span>
        </div>
        <p>Kết nối tạm thời bị gián đoạn nên chưa thể mở danh sách chủ đề. Vui lòng kiểm tra mạng và tải lại trang.</p>
      `;
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
