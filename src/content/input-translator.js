(() => {
  const WT = (globalThis.__WebTranslator = globalThis.__WebTranslator || {});
  if (WT._inputTranslatorLoaded) return;
  WT._inputTranslatorLoaded = true;

  let activeInput = null;
  let barEl = null;
  let fabEl = null;
  let debounceTimer = null;
  let liveRequestId = 0;
  let lastLiveTranslated = '';
  let lastLiveSourceText = '';
  let lastLiveDetectedLang = 'auto';
  let customTargetLangForField = null;
  let dismissedForEl = null;
  let isApplyingProgrammatic = false;
  let spaceTimestamps = [];

  // Undo map per element: WeakMap<Element, { original: string, translated: string }>
  const undoMap = new WeakMap();

  function hideBar() {
    if (barEl) {
      barEl.remove();
      barEl = null;
    }
    liveRequestId += 1;
  }

  function hideFab() {
    if (fabEl) {
      fabEl.remove();
      fabEl = null;
    }
  }

  function hideAll() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    hideBar();
    hideFab();
  }

  function getEffectiveTargetLang() {
    return customTargetLangForField || WT.settings.inputTargetLang || 'en';
  }

  function repositionWidgets() {
    if (!activeInput || !activeInput.isConnected) {
      hideAll();
      return;
    }
    const rect = activeInput.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      hideAll();
      return;
    }

    if (barEl) {
      WT.ui.positionFloating(barEl, rect, {
        align: 'left',
        gap: 6,
        fallbackWidth: Math.min(420, Math.max(260, rect.width)),
        fallbackHeight: 100
      });
    }

    if (fabEl) {
      WT.ui.positionFloating(
        fabEl,
        {
          left: rect.right - 34,
          right: rect.right - 2,
          top: rect.bottom - 34,
          bottom: rect.bottom,
          width: 32,
          height: 32
        },
        {
          align: 'right',
          gap: 4,
          fallbackWidth: 32,
          fallbackHeight: 32
        }
      );
    }
  }

  function applyReplacement(el, translatedText, originalText, detectedLang, targetLang) {
    if (!el || !el.isConnected) return false;
    isApplyingProgrammatic = true;
    const ok = WT.domUtils.setInputValue(el, translatedText);
    setTimeout(() => {
      isApplyingProgrammatic = false;
    }, 60);

    if (ok) {
      undoMap.set(el, { original: originalText, translated: translatedText });
      hideBar();

      const fromShort = WT.getLanguageShort(detectedLang);
      const toShort = WT.getLanguageShort(targetLang);
      WT.ui.showToast(`Переведено (${fromShort} → ${toShort})`, {
        actionLabel: 'Отменить',
        durationMs: 4500,
        onAction: () => {
          const rec = undoMap.get(el);
          if (rec && el.isConnected) {
            isApplyingProgrammatic = true;
            WT.domUtils.setInputValue(el, rec.original);
            setTimeout(() => {
              isApplyingProgrammatic = false;
            }, 60);
          }
        }
      });

      // Record explicit input replacement to history
      WT.sendMessage({
        type: WT.MSG.TRANSLATE_TEXT,
        text: originalText,
        sourceLang: detectedLang || 'auto',
        targetLang,
        recordHistory: true,
        origin: 'input'
      });
    }
    return ok;
  }

  function showInputFab(el) {
    hideFab();
    if (!el || !el.isConnected) return;
    const { root } = WT.ui.ensureHost();

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wt-fab wt-interactive';
    btn.title = 'Перевести текст в поле (Alt+Shift+I)';
    btn.setAttribute('aria-label', 'Перевести текст в поле');
    btn.innerHTML = WT.ui.ICONS.translate;

    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      requestLivePreview(el, true);
    });

    root.appendChild(btn);
    fabEl = btn;
    repositionWidgets();
  }

  function renderLiveBar(el, { loading, translatedText, sourceText, detectedLang, targetLang, error }) {
    if (!el || !el.isConnected) return;
    const { root } = WT.ui.ensureHost();

    if (!barEl || !barEl.isConnected) {
      barEl = document.createElement('div');
      barEl.className = 'wt-input-bar wt-interactive';
      barEl.addEventListener('mousedown', (e) => {
        // Keep focus on input field unless interacting with select
        if (e.target.tagName !== 'SELECT') {
          e.preventDefault();
        }
      });
      root.appendChild(barEl);
    }

    barEl.textContent = '';

    // Top row: language direction + close
    const top = document.createElement('div');
    top.className = 'wt-input-bar-top';

    const meta = document.createElement('div');
    meta.className = 'wt-input-bar-meta';

    const srcSpan = document.createElement('span');
    srcSpan.textContent = loading ? 'Ввод' : WT.getLanguageShort(detectedLang || 'auto');

    const arrow = document.createElement('span');
    arrow.textContent = '→';

    const langSelect = WT.ui.buildLanguageSelect(targetLang, (newLang) => {
      customTargetLangForField = newLang;
      WT.saveSettings({ inputTargetLang: newLang });
      requestLivePreview(el, true);
    });

    meta.append(srcSpan, arrow, langSelect);

    const closeBtn = WT.ui.createIconButton('close', 'Скрыть подсказку для этого поля', () => {
      dismissedForEl = el;
      hideBar();
    });

    top.append(meta, closeBtn);
    barEl.appendChild(top);

    // Translation content
    if (loading) {
      const shimmer = document.createElement('div');
      shimmer.className = 'wt-shimmer';
      shimmer.innerHTML = `<div class="wt-shimmer-line" style="width: 82%"></div>`;
      barEl.appendChild(shimmer);
    } else if (error) {
      const errEl = document.createElement('div');
      errEl.className = 'wt-error';
      errEl.textContent = error;
      barEl.appendChild(errEl);
    } else {
      const textEl = document.createElement('div');
      textEl.className = 'wt-input-bar-text';
      textEl.textContent = translatedText;
      barEl.appendChild(textEl);

      // Action buttons
      const actions = document.createElement('div');
      actions.className = 'wt-input-bar-actions';

      const copyBtn = WT.ui.createIconButton('copy', 'Копировать перевод', async () => {
        const ok = await WT.copyToClipboard(translatedText);
        if (ok) {
          copyBtn.innerHTML = WT.ui.ICONS.check;
          copyBtn.classList.add('wt-success');
          setTimeout(() => {
            copyBtn.innerHTML = WT.ui.ICONS.copy;
            copyBtn.classList.remove('wt-success');
          }, 1400);
        }
      });

      const replaceBtn = document.createElement('button');
      replaceBtn.type = 'button';
      replaceBtn.className = 'wt-pill-btn wt-primary';
      replaceBtn.innerHTML = `${WT.ui.ICONS.replace}<span>Заменить</span>`;
      replaceBtn.title = 'Заменить текст в поле (Alt+Shift+I)';
      replaceBtn.addEventListener('click', () => {
        applyReplacement(el, translatedText, sourceText, detectedLang, targetLang);
      });

      actions.append(copyBtn, replaceBtn);
      barEl.appendChild(actions);
    }

    repositionWidgets();
  }

  async function requestLivePreview(el, forceShow = false) {
    if (!el || !el.isConnected) return;
    const rawValue = WT.domUtils.getInputValue(el);
    const trimmed = rawValue.trim();

    if (!trimmed || !WT.domUtils.isTranslatableText(trimmed)) {
      hideBar();
      return;
    }

    // If user just replaced with this exact translated text, don't immediately re-open bar
    const prevUndo = undoMap.get(el);
    if (!forceShow && prevUndo && prevUndo.translated.trim() === trimmed) {
      hideBar();
      return;
    }

    let targetLang = getEffectiveTargetLang();
    const myReqId = ++liveRequestId;

    if (forceShow) {
      renderLiveBar(el, { loading: true, targetLang });
    }

    let res = await WT.sendMessage({
      type: WT.MSG.TRANSLATE_TEXT,
      text: trimmed,
      sourceLang: 'auto',
      targetLang,
      recordHistory: false
    });

    if (myReqId !== liveRequestId || el !== activeInput) return;

    if (!res || !res.ok || !res.result) {
      if (forceShow) {
        renderLiveBar(el, {
          loading: false,
          targetLang,
          error: res?.error || 'Ошибка перевода'
        });
      }
      return;
    }

    let { translatedText, detectedSourceLang } = res.result;

    // If user is already typing in the target language:
    const normDetected = WT.normalizeLangCode(detectedSourceLang);
    const normTarget = WT.normalizeLangCode(targetLang);

    if (normDetected === normTarget || translatedText.trim().toLowerCase() === trimmed.toLowerCase()) {
      const altLang = WT.normalizeLangCode(WT.settings.targetLang || 'ru');
      if (forceShow && WT.settings.inputSmartFlip && altLang && altLang !== normTarget) {
        targetLang = altLang;
        res = await WT.sendMessage({
          type: WT.MSG.TRANSLATE_TEXT,
          text: trimmed,
          sourceLang: 'auto',
          targetLang,
          recordHistory: false
        });
        if (myReqId !== liveRequestId || el !== activeInput) return;
        if (res && res.ok && res.result) {
          translatedText = res.result.translatedText;
          detectedSourceLang = res.result.detectedSourceLang;
        }
      } else if (!forceShow) {
        hideBar();
        return;
      }
    }

    lastLiveSourceText = rawValue;
    lastLiveTranslated = translatedText;
    lastLiveDetectedLang = detectedSourceLang || 'auto';

    renderLiveBar(el, {
      loading: false,
      translatedText,
      sourceText: rawValue,
      detectedLang: lastLiveDetectedLang,
      targetLang
    });
  }

  async function translateInputNow(targetEl = null, stripTrailingSpaces = false) {
    const el =
      targetEl ||
      WT.domUtils.resolveEditableTarget(document.activeElement) ||
      activeInput;

    if (!el || !el.isConnected) return false;
    activeInput = el;

    let rawValue = WT.domUtils.getInputValue(el);
    if (stripTrailingSpaces) {
      rawValue = rawValue.replace(/[ \u00A0]{3}$/, '');
    }
    const trimmed = rawValue.trim();
    if (!trimmed || !WT.domUtils.isTranslatableText(trimmed)) {
      return false;
    }

    // If live bar already has a fresh translation for this exact text, apply immediately!
    let targetLang = getEffectiveTargetLang();
    if (
      !stripTrailingSpaces &&
      barEl &&
      lastLiveTranslated &&
      lastLiveSourceText.trim() === trimmed
    ) {
      return applyReplacement(el, lastLiveTranslated, rawValue, lastLiveDetectedLang, targetLang);
    }

    let res = await WT.sendMessage({
      type: WT.MSG.TRANSLATE_TEXT,
      text: trimmed,
      sourceLang: 'auto',
      targetLang,
      recordHistory: false
    });

    if (!res || !res.ok || !res.result) {
      WT.ui.showToast(res?.error || 'Не удалось перевести текст', { variant: 'error' });
      return false;
    }

    let { translatedText, detectedSourceLang } = res.result;

    // Smart flip if detected language equals target language
    const normDetected = WT.normalizeLangCode(detectedSourceLang);
    const normTarget = WT.normalizeLangCode(targetLang);
    const altLang = WT.normalizeLangCode(WT.settings.targetLang || 'ru');

    if (
      WT.settings.inputSmartFlip &&
      (normDetected === normTarget || translatedText.trim().toLowerCase() === trimmed.toLowerCase()) &&
      altLang &&
      altLang !== normTarget
    ) {
      targetLang = altLang;
      res = await WT.sendMessage({
        type: WT.MSG.TRANSLATE_TEXT,
        text: trimmed,
        sourceLang: 'auto',
        targetLang,
        recordHistory: false
      });
      if (res && res.ok && res.result) {
        translatedText = res.result.translatedText;
        detectedSourceLang = res.result.detectedSourceLang;
      }
    }

    if (!translatedText) return false;
    return applyReplacement(el, translatedText, rawValue, detectedSourceLang || 'auto', targetLang);
  }

  function handleInputEvent(event) {
    if (isApplyingProgrammatic) return;
    if (!WT.settings.inputEnabled) return;
    if (WT.isDomainExcluded()) return;
    if (WT.ui.isEventInsideHost(event)) return;

    const el = WT.domUtils.resolveEditableTarget(event.target);
    if (!el) return;

    activeInput = el;
    const val = WT.domUtils.getInputValue(el);

    if (!val.trim()) {
      dismissedForEl = null;
      hideAll();
      return;
    }

    const mode = WT.settings.inputMode || 'live';

    if (mode === 'button') {
      showInputFab(el);
      return;
    }

    if (mode === 'live' && dismissedForEl !== el) {
      hideFab();
      if (debounceTimer) clearTimeout(debounceTimer);
      const delay = Math.max(200, Number(WT.settings.inputDebounceMs) || 450);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        requestLivePreview(el, false);
      }, delay);
    }
  }

  function handleKeyDown(event) {
    if (!WT.settings.inputEnabled) return;
    if (WT.isDomainExcluded()) return;
    if (WT.ui.isEventInsideHost(event)) return;

    if (event.key === 'Escape' && (barEl || fabEl)) {
      hideAll();
      return;
    }

    // Triple-space quick translate
    if (!WT.settings.inputTripleSpace) return;
    if (event.key !== ' ' || event.ctrlKey || event.altKey || event.metaKey) {
      spaceTimestamps = [];
      return;
    }

    const el = WT.domUtils.resolveEditableTarget(event.target);
    if (!el) return;

    const now = Date.now();
    spaceTimestamps = spaceTimestamps.filter((t) => now - t < 650);
    spaceTimestamps.push(now);

    if (spaceTimestamps.length >= 3) {
      const val = WT.domUtils.getInputValue(el);
      if (val.trim().length >= 2) {
        spaceTimestamps = [];
        // Wait a tick for the 3rd space to be inserted, then strip all 3 and translate
        setTimeout(() => {
          translateInputNow(el, true);
        }, 20);
      }
    }
  }

  function handleFocusIn(event) {
    if (WT.ui.isEventInsideHost(event)) return;
    const el = WT.domUtils.resolveEditableTarget(event.target);
    if (!el) {
      activeInput = null;
      hideAll();
      return;
    }

    if (activeInput !== el) {
      activeInput = el;
      customTargetLangForField = null;
      dismissedForEl = null;
      spaceTimestamps = [];
      hideAll();
    }

    if (!WT.settings.inputEnabled || WT.isDomainExcluded()) return;

    const val = WT.domUtils.getInputValue(el);
    if (val.trim()) {
      const mode = WT.settings.inputMode || 'live';
      if (mode === 'button') {
        showInputFab(el);
      }
    }
  }

  function handleFocusOut(event) {
    const nextTarget = event.relatedTarget;
    if (nextTarget && nextTarget.id === 'wt-extension-host') return;

    // Slight delay so clicks inside Shadow DOM buttons complete cleanly
    setTimeout(() => {
      const curActive = document.activeElement;
      if (curActive && curActive.id === 'wt-extension-host') return;
      const resolved = WT.domUtils.resolveEditableTarget(curActive);
      if (!resolved) {
        hideAll();
      }
    }, 150);
  }

  function init() {
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    document.addEventListener('input', handleInputEvent, true);
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener(
      'mousedown',
      (e) => {
        if (WT.ui.isEventInsideHost(e)) return;
        if (activeInput && (e.target === activeInput || activeInput.contains(e.target))) return;
        hideAll();
      },
      true
    );
    window.addEventListener('scroll', repositionWidgets, { passive: true, capture: true });
    window.addEventListener('resize', repositionWidgets, { passive: true });
  }

  WT.onSettingsChange(() => {
    if (!WT.settings.inputEnabled) {
      hideAll();
    }
  });

  WT.inputTranslator = {
    init,
    translateInputNow,
    hideAll
  };
})();
