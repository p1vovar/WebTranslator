(() => {
  const WT = (globalThis.__WebTranslator = globalThis.__WebTranslator || {});
  if (WT._selectionTranslatorLoaded) return;
  WT._selectionTranslatorLoaded = true;

  let fabEl = null;
  let popoverEl = null;
  let lastPointer = { x: window.innerWidth / 2, y: window.innerHeight / 3 };
  let activeRequestId = 0;
  let currentSelectionText = '';
  let currentAnchorRect = null;
  let currentTargetLang = null;
  let selectionTimer = null;

  function hideFab() {
    if (fabEl) {
      fabEl.remove();
      fabEl = null;
    }
  }

  function hidePopover() {
    WT.stopSpeech();
    if (popoverEl) {
      popoverEl.remove();
      popoverEl = null;
    }
    activeRequestId += 1;
  }

  function hideAll() {
    hideFab();
    hidePopover();
  }

  function getSelectedTextAndRect() {
    const active = document.activeElement;
    // Handle selection inside <input> / <textarea>
    if (
      active &&
      (active.tagName === 'TEXTAREA' ||
        (active.tagName === 'INPUT' &&
          (active.getAttribute('type') || 'text').toLowerCase() !== 'password'))
    ) {
      try {
        const start = active.selectionStart;
        const end = active.selectionEnd;
        if (typeof start === 'number' && typeof end === 'number' && end > start) {
          const text = active.value.slice(start, end).trim();
          if (text) {
            return {
              text,
              rect: {
                left: lastPointer.x,
                right: lastPointer.x + 2,
                top: lastPointer.y - 12,
                bottom: lastPointer.y + 8,
                width: 2,
                height: 20
              }
            };
          }
        }
      } catch {
        // Some input types don't support selectionStart
      }
    }

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      return null;
    }

    const text = sel.toString().trim();
    if (!text) return null;

    // Ignore selection inside password field or our own UI
    const anchorEl =
      sel.anchorNode && sel.anchorNode.nodeType === 1
        ? sel.anchorNode
        : sel.anchorNode?.parentElement;
    if (anchorEl && anchorEl.closest && anchorEl.closest('#wt-extension-host')) {
      return null;
    }

    const range = sel.getRangeAt(0);
    let rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      const rects = range.getClientRects();
      rect = rects.length > 0 ? rects[rects.length - 1] : null;
    }
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      rect = {
        left: lastPointer.x,
        right: lastPointer.x + 2,
        top: lastPointer.y - 12,
        bottom: lastPointer.y + 8,
        width: 2,
        height: 20
      };
    }

    return { text, rect };
  }

  function showFab(text, rect) {
    hideFab();
    const { root } = WT.ui.ensureHost();

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wt-fab wt-interactive';
    btn.title = 'Перевести выделенный текст';
    btn.setAttribute('aria-label', 'Перевести выделенный текст');
    btn.innerHTML = WT.ui.ICONS.translate;

    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideFab();
      openPopover(text, rect);
    });

    root.appendChild(btn);
    fabEl = btn;

    WT.ui.positionFloating(btn, rect, {
      align: 'right',
      gap: 6,
      fallbackWidth: 32,
      fallbackHeight: 32
    });
  }

  async function openPopover(text, anchorRect, overrideTargetLang) {
    const cleanText = String(text || '').trim();
    if (!cleanText) return;

    hideFab();
    hidePopover();

    currentSelectionText = cleanText;
    currentAnchorRect = anchorRect || {
      left: lastPointer.x,
      right: lastPointer.x + 2,
      top: lastPointer.y,
      bottom: lastPointer.y + 20,
      width: 2,
      height: 20
    };
    currentTargetLang = overrideTargetLang || WT.settings.targetLang || 'ru';

    const myReqId = ++activeRequestId;
    const { root } = WT.ui.ensureHost();

    const card = document.createElement('div');
    card.className = 'wt-popover wt-interactive';

    // Header
    const header = document.createElement('div');
    header.className = 'wt-popover-header';

    const langRow = document.createElement('div');
    langRow.className = 'wt-lang-row';

    const sourceBadge = document.createElement('span');
    sourceBadge.className = 'wt-lang-badge';
    sourceBadge.textContent =
      WT.settings.sourceLang && WT.settings.sourceLang !== 'auto'
        ? WT.getLanguageName(WT.settings.sourceLang)
        : 'Определение...';

    const arrow = document.createElement('span');
    arrow.className = 'wt-arrow';
    arrow.textContent = '→';

    const targetSelect = WT.ui.buildLanguageSelect(currentTargetLang, (newLang) => {
      currentTargetLang = newLang;
      WT.saveSettings({ targetLang: newLang });
      openPopover(currentSelectionText, currentAnchorRect, newLang);
    });

    langRow.append(sourceBadge, arrow, targetSelect);

    const closeBtn = WT.ui.createIconButton('close', 'Закрыть (Esc)', () => {
      hidePopover();
    });

    header.append(langRow, closeBtn);

    // Body
    const body = document.createElement('div');
    body.className = 'wt-popover-body';

    // Source text preview
    const srcWrap = document.createElement('div');
    srcWrap.className = 'wt-source-preview';

    const srcLeft = document.createElement('div');
    srcLeft.style.minWidth = '0';
    srcLeft.style.flex = '1';

    const srcTextEl = document.createElement('div');
    srcTextEl.className = 'wt-source-text';
    srcTextEl.textContent = cleanText;
    srcLeft.appendChild(srcTextEl);

    const srcPhoneticEl = document.createElement('div');
    srcPhoneticEl.className = 'wt-phonetic';
    srcPhoneticEl.style.display = 'none';
    srcLeft.appendChild(srcPhoneticEl);

    let detectedLangForTts = WT.settings.sourceLang || 'auto';
    const srcSpeakBtn = WT.ui.createIconButton('volume', 'Озвучить оригинал', () => {
      const playing = WT.speakText(cleanText, detectedLangForTts, () => {
        srcSpeakBtn.classList.remove('wt-active');
      });
      srcSpeakBtn.classList.toggle('wt-active', playing);
    });

    srcWrap.append(srcLeft, srcSpeakBtn);
    body.appendChild(srcWrap);

    // Shimmer loading placeholder
    const contentSlot = document.createElement('div');
    const shimmer = document.createElement('div');
    shimmer.className = 'wt-shimmer';
    shimmer.innerHTML = `
      <div class="wt-shimmer-line" style="width: 92%"></div>
      <div class="wt-shimmer-line" style="width: 74%"></div>
    `;
    contentSlot.appendChild(shimmer);
    body.appendChild(contentSlot);

    // Footer
    const footer = document.createElement('div');
    footer.className = 'wt-popover-footer';

    const brand = document.createElement('span');
    brand.className = 'wt-brand-mini';
    brand.textContent = 'WebTranslator';

    const actions = document.createElement('div');
    actions.className = 'wt-footer-actions';

    let finalTranslatedText = '';

    const speakOutBtn = WT.ui.createIconButton('volume', 'Озвучить перевод', () => {
      if (!finalTranslatedText) return;
      const playing = WT.speakText(finalTranslatedText, currentTargetLang, () => {
        speakOutBtn.classList.remove('wt-active');
      });
      speakOutBtn.classList.toggle('wt-active', playing);
    });
    speakOutBtn.disabled = true;

    const copyBtn = WT.ui.createIconButton('copy', 'Копировать перевод', async () => {
      if (!finalTranslatedText) return;
      const ok = await WT.copyToClipboard(finalTranslatedText);
      if (ok) {
        copyBtn.innerHTML = WT.ui.ICONS.check;
        copyBtn.classList.add('wt-success');
        setTimeout(() => {
          copyBtn.innerHTML = WT.ui.ICONS.copy;
          copyBtn.classList.remove('wt-success');
        }, 1600);
      }
    });
    copyBtn.disabled = true;

    actions.append(speakOutBtn, copyBtn);
    footer.append(brand, actions);

    card.append(header, body, footer);
    root.appendChild(card);
    popoverEl = card;

    WT.ui.positionFloating(card, currentAnchorRect, {
      align: 'left',
      gap: 10,
      fallbackWidth: 360,
      fallbackHeight: 190
    });

    // Perform translation
    const res = await WT.sendMessage({
      type: WT.MSG.TRANSLATE_TEXT,
      text: cleanText,
      sourceLang: WT.settings.sourceLang || 'auto',
      targetLang: currentTargetLang,
      includeDict: true,
      recordHistory: true,
      origin: 'selection'
    });

    if (myReqId !== activeRequestId || !popoverEl) return;

    contentSlot.textContent = '';

    if (!res || !res.ok || !res.result) {
      const errEl = document.createElement('div');
      errEl.className = 'wt-error';
      errEl.textContent = res?.error || 'Ошибка перевода. Проверьте подключение и настройки.';
      contentSlot.appendChild(errEl);
      sourceBadge.textContent = 'Ошибка';
      return;
    }

    const { translatedText, detectedSourceLang, sourcePhonetic, targetPhonetic, dictionary } =
      res.result;

    finalTranslatedText = translatedText || '';
    detectedLangForTts = detectedSourceLang || 'en';
    sourceBadge.textContent = WT.getLanguageName(detectedSourceLang || 'auto');

    if (sourcePhonetic) {
      srcPhoneticEl.textContent = `[${sourcePhonetic}]`;
      srcPhoneticEl.style.display = 'block';
    }

    const outEl = document.createElement('div');
    outEl.className = 'wt-translated-text';
    outEl.textContent = finalTranslatedText;
    contentSlot.appendChild(outEl);

    if (targetPhonetic) {
      const trPhonetic = document.createElement('div');
      trPhonetic.className = 'wt-phonetic';
      trPhonetic.textContent = targetPhonetic;
      contentSlot.appendChild(trPhonetic);
    }

    if (Array.isArray(dictionary) && dictionary.length > 0 && WT.settings.selectionShowDictionary) {
      const dictWrap = document.createElement('div');
      dictWrap.className = 'wt-dict';
      for (const entry of dictionary) {
        const row = document.createElement('div');
        row.className = 'wt-dict-row';

        const pos = document.createElement('span');
        pos.className = 'wt-dict-pos';
        pos.textContent = entry.pos;

        const terms = document.createElement('span');
        terms.className = 'wt-dict-terms';
        terms.textContent = entry.terms.join(', ');

        row.append(pos, terms);
        dictWrap.appendChild(row);
      }
      contentSlot.appendChild(dictWrap);
    }

    speakOutBtn.disabled = !finalTranslatedText;
    copyBtn.disabled = !finalTranslatedText;

    // Re-position after content expands so it stays cleanly inside viewport
    WT.ui.positionFloating(card, currentAnchorRect, {
      align: 'left',
      gap: 10,
      fallbackWidth: 360,
      fallbackHeight: 220
    });
  }

  function handleSelectionEvent(event) {
    if (WT.ui.isEventInsideHost(event)) return;
    if (!WT.settings.selectionEnabled) return;
    if (WT.isDomainExcluded()) return;

    if (event.type === 'mouseup') {
      lastPointer = { x: event.clientX, y: event.clientY };
    }

    if (selectionTimer) clearTimeout(selectionTimer);
    selectionTimer = setTimeout(() => {
      selectionTimer = null;
      const selInfo = getSelectedTextAndRect();
      if (!selInfo || !WT.domUtils.isTranslatableText(selInfo.text)) {
        hideFab();
        return;
      }

      const trigger = WT.settings.selectionTrigger || 'button';
      if (trigger === 'alt_key') {
        if (event.altKey) {
          openPopover(selInfo.text, selInfo.rect);
        }
        return;
      }

      if (trigger === 'instant') {
        openPopover(selInfo.text, selInfo.rect);
        return;
      }

      showFab(selInfo.text, selInfo.rect);
    }, 35);
  }

  function translateSelectionNow(explicitText) {
    const selInfo = getSelectedTextAndRect();
    const text = (selInfo && selInfo.text) || String(explicitText || '').trim();
    if (!text) return false;
    openPopover(text, selInfo?.rect);
    return true;
  }

  function init() {
    document.addEventListener('mouseup', handleSelectionEvent, true);
    document.addEventListener('keyup', (e) => {
      if (e.key === 'Escape') {
        hideAll();
        return;
      }
      if (e.shiftKey && (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End')) {
        handleSelectionEvent(e);
      }
    }, true);

    document.addEventListener('mousedown', (e) => {
      if (WT.ui.isEventInsideHost(e)) return;
      hideAll();
    }, true);

    window.addEventListener('scroll', () => {
      hideFab();
    }, { passive: true, capture: true });
  }

  WT.selectionTranslator = {
    init,
    translateSelectionNow,
    hideAll
  };
})();
