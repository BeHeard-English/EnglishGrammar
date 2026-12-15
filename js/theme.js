/**
 * theme.js — Shared Light/Dark theme controller for Be Heard apps.
 * Provides View Transitions circular clip-path wipe from the toggle button,
 * pure-GPU opacity veil fallback for low-power/unsupported browsers,
 * OS color-scheme sync, and synchronized theme-color <meta> updates.
 */

import { loadTheme, saveTheme } from './storage.js';

export const THEME_META_COLOR = Object.freeze({
  light: '#031383',
  dark: '#070c1f',
});

export function getSystemTheme() {
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // Ignore matchMedia errors
  }
  return 'light';
}

export function prefersReducedMotion() {
  try {
    return Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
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

export function createThemeController({ getToggleBtn, getThemeMeta, onApplied } = {}) {
  const controllerState = {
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
  };

  function resolveToggleBtn() {
    return typeof getToggleBtn === 'function' ? getToggleBtn() : null;
  }

  function resolveThemeMeta() {
    return typeof getThemeMeta === 'function' ? getThemeMeta() : null;
  }

  function getCurrentTheme() {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'dark' || attr === 'light') return attr;
    return loadTheme() || getSystemTheme();
  }

  function syncThemeColorMeta(theme) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    const meta = resolveThemeMeta();
    if (meta) {
      const target = THEME_META_COLOR[resolved];
      if (meta.getAttribute('content') !== target) {
        meta.setAttribute('content', target);
      }
    }
  }

  function applyTheme(theme, options = {}) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', resolved);
    if (!(options && options.deferMeta === true)) {
      syncThemeColorMeta(resolved);
    }
    const btn = resolveToggleBtn();
    if (btn) {
      const isDark = resolved === 'dark';
      btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      btn.setAttribute(
        'aria-label',
        isDark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'
      );
      btn.setAttribute(
        'title',
        isDark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'
      );
    }
    if (typeof onApplied === 'function') {
      onApplied(resolved);
    }
  }

  function flushPendingThemeSave() {
    if (controllerState.themeSaveTimer !== null) {
      window.clearTimeout(controllerState.themeSaveTimer);
      controllerState.themeSaveTimer = null;
    }
    if (controllerState.pendingThemeSave !== null) {
      const themeToSave = controllerState.pendingThemeSave;
      controllerState.pendingThemeSave = null;
      saveTheme(themeToSave);
    }
  }

  function scheduleThemeSave(theme, seq) {
    controllerState.pendingThemeSave = theme;
    if (controllerState.themeSaveTimer !== null) {
      window.clearTimeout(controllerState.themeSaveTimer);
    }
    controllerState.themeSaveTimer = window.setTimeout(() => {
      controllerState.themeSaveTimer = null;
      if (controllerState.themeTransitionSeq !== seq) return;
      flushPendingThemeSave();
    }, 0);
  }

  function cancelThemeFadeVeil() {
    if (controllerState.themeVeilRaf !== null) {
      window.cancelAnimationFrame(controllerState.themeVeilRaf);
      controllerState.themeVeilRaf = null;
    }
    if (controllerState.themeVeilTimer !== null) {
      window.clearTimeout(controllerState.themeVeilTimer);
      controllerState.themeVeilTimer = null;
    }
    if (controllerState.themeVeilAnim) {
      try {
        controllerState.themeVeilAnim.cancel();
      } catch {
        // Ignore errors when cancelling finished or detached animations
      }
      controllerState.themeVeilAnim = null;
    }
    if (controllerState.themeVeilEl) {
      controllerState.themeVeilEl.remove();
      controllerState.themeVeilEl = null;
    }
  }

  function cancelThemeTransitionAnim() {
    if (controllerState.themeTransitionAnim) {
      try {
        controllerState.themeTransitionAnim.cancel();
      } catch {
        // Ignore errors when cancelling finished or detached animations
      }
      controllerState.themeTransitionAnim = null;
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

  function beginVtThemeFreeze(seq, safetyMs = 620) {
    if (controllerState.vtThemeTimer !== null) {
      window.clearTimeout(controllerState.vtThemeTimer);
      controllerState.vtThemeTimer = null;
    }
    const rootClass = document.documentElement.classList;
    if (!rootClass.contains('is-vt-theme')) {
      rootClass.add('is-vt-theme');
    }
    controllerState.vtThemeTimer = window.setTimeout(() => {
      if (controllerState.themeTransitionSeq === seq) {
        cancelThemeTransitionAnim();
        document.documentElement.classList.remove('is-vt-theme');
        controllerState.vtThemeTimer = null;
        syncThemeColorMeta(getCurrentTheme());
        flushPendingThemeSave();
      }
    }, safetyMs);
  }

  function endVtThemeFreeze(seq) {
    if (seq !== undefined && controllerState.themeTransitionSeq !== seq) return;
    if (controllerState.vtThemeTimer !== null) {
      window.clearTimeout(controllerState.vtThemeTimer);
      controllerState.vtThemeTimer = null;
    }
    document.documentElement.classList.remove('is-vt-theme');
  }

  function applyThemeWithGpuFade(prevTheme, next, transitionSeq) {
    cancelThemeTransitionAnim();
    cancelThemeFadeVeil();
    controllerState.pendingTheme = null;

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
    controllerState.themeVeilEl = veil;

    beginVtThemeFreeze(transitionSeq, 360);
    applyTheme(next);
    scheduleThemeSave(next, transitionSeq);

    const cleanup = () => {
      if (controllerState.themeVeilEl === veil) {
        cancelThemeFadeVeil();
      } else {
        veil.remove();
      }
      endVtThemeFreeze(transitionSeq);
    };

    controllerState.themeVeilTimer = window.setTimeout(cleanup, 360);

    const startFade = () => {
      controllerState.themeVeilRaf = null;
      if (
        controllerState.themeTransitionSeq !== transitionSeq ||
        controllerState.themeVeilEl !== veil
      ) {
        return;
      }
      endVtThemeFreeze(transitionSeq);
      if (controllerState.themeVeilTimer !== null) {
        window.clearTimeout(controllerState.themeVeilTimer);
      }
      controllerState.themeVeilTimer = window.setTimeout(cleanup, 280);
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
          controllerState.themeVeilAnim = anim;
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
      controllerState.themeVeilRaf = window.requestAnimationFrame(() => {
        if (
          controllerState.themeTransitionSeq !== transitionSeq ||
          controllerState.themeVeilEl !== veil
        ) {
          return;
        }
        controllerState.themeVeilRaf = window.requestAnimationFrame(startFade);
      });
    } else {
      startFade();
    }
  }

  function toggleTheme() {
    const current = controllerState.pendingTheme || getCurrentTheme();
    const next = current === 'dark' ? 'light' : 'dark';
    const transitionSeq = ++controllerState.themeTransitionSeq;

    if (prefersReducedMotion()) {
      cancelThemeTransitionAnim();
      cancelThemeFadeVeil();
      endVtThemeFreeze();
      controllerState.pendingTheme = null;
      if (controllerState.themeSaveTimer !== null) {
        window.clearTimeout(controllerState.themeSaveTimer);
        controllerState.themeSaveTimer = null;
      }
      controllerState.pendingThemeSave = null;
      applyTheme(next);
      saveTheme(next);
      return;
    }

    if (typeof document.startViewTransition === 'function' && !shouldUseLowPowerThemeFade()) {
      const btn = resolveToggleBtn();
      const rect = btn?.getBoundingClientRect();
      const x =
        rect && (rect.width > 0 || rect.height > 0)
          ? rect.left + rect.width / 2
          : window.innerWidth - 40;
      const y =
        rect && (rect.width > 0 || rect.height > 0)
          ? rect.top + rect.height / 2
          : 40;

      cancelThemeFadeVeil();
      if (controllerState.themeSaveTimer !== null) {
        window.clearTimeout(controllerState.themeSaveTimer);
        controllerState.themeSaveTimer = null;
      }
      controllerState.pendingTheme = next;
      controllerState.pendingThemeSave = next;
      beginVtThemeFreeze(transitionSeq, 620);

      let applied = false;
      try {
        const vt = document.startViewTransition(() => {
          applied = true;
          if (controllerState.themeTransitionSeq === transitionSeq) {
            controllerState.pendingTheme = null;
            applyTheme(next, { deferMeta: true });
          }
        });
        if (vt && vt.ready && typeof vt.ready.then === 'function') {
          vt.ready
            .then(() => {
              if (controllerState.themeTransitionSeq !== transitionSeq) return;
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
                controllerState.themeTransitionAnim = anim;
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
              if (controllerState.themeTransitionSeq === transitionSeq) {
                controllerState.pendingTheme = null;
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
            if (controllerState.themeTransitionSeq === transitionSeq) {
              controllerState.pendingTheme = null;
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
        if (controllerState.themeTransitionSeq === transitionSeq) {
          controllerState.pendingTheme = null;
        }
        cancelThemeTransitionAnim();
        endVtThemeFreeze(transitionSeq);
        if (applied) {
          syncThemeColorMeta(getCurrentTheme());
          scheduleThemeSave(next, transitionSeq);
          return;
        }
      }
    }

    applyThemeWithGpuFade(current, next, transitionSeq);
  }

  function initTheme() {
    const saved = loadTheme();
    applyTheme(saved || getSystemTheme());
    window.addEventListener('pagehide', flushPendingThemeSave);

    try {
      if (window.matchMedia) {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        const onSystemChange = (e) => {
          if (!loadTheme() && controllerState.pendingThemeSave === null) {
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

  return {
    getCurrentTheme,
    applyTheme,
    initTheme,
    toggleTheme,
  };
}
