(() => {
  const WT = (globalThis.__WebTranslator = globalThis.__WebTranslator || {});
  if (WT._pageTranslatorLoaded) return;
  WT._pageTranslatorLoaded = true;

  const isTopFrame = (() => {
    try {
      return window === window.top;
    } catch {
      return false;
    }
  })();

  const BILINGUAL_STYLE_ID = 'wt-bilingual-style';
  const BILINGUAL_CSS = `
    .wt-bilingual-translation {
      display: block;
      margin-top: 4px;
      padding: 3px 0 3px 10px;
      border-left: 2.5px solid #6366f1;
      color: inherit;
      opacity: 0.88;
      font-size: 0.94em;
      line-height: 1.45;
      font-weight: 400;
    }
  `;

  const state = {
    isActive: false,
    showingTranslation: false,
    isTranslating: false,
    mode: 'replace', // 'replace' | 'bilingual'
    targetLang: 'ru',
    sourceLang: 'auto',
    translatedCount: 0,
    totalCount: 0,
    runId: 0,
    originalTitle: null,
    translatedTitle: null,
    nodeMap: new Map(), // Text -> { original, translated }
    bilingualBlocks: new Map(), // Element -> { blockEl, translationEl, original, translated }
    observer: null,
    mutationQueue: new Set(),
    mutationTimer: null,
    barEl: null,
    barStatusEl: null,
    barToggleBtn: null,
    barModeBtn: null,
    barSelectEl: null
  };

  function ensureBilingualStyle() {
    if (document.getElementById(BILINGUAL_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = BILINGUAL_STYLE_ID;
    style.setAttribute('data-wt-ignore', 'true');
    style.textContent = BILINGUAL_CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  function removeBilingualStyle() {
    const el = document.getElementById(BILINGUAL_STYLE_ID);
    if (el) el.remove();
  }

  function updateBadge(active) {
    if (!isTopFrame) return;
    WT.sendMessage({ type: 'WT_SET_BADGE', active: Boolean(active) });
  }

  function updateFloatingBar() {
    if (!isTopFrame) return;
    if (!state.isActive || !WT.settings.showPageFloatingBar) {
      removeFloatingBar();
      return;
    }

    if (!state.barEl || !state.barEl.isConnected) {
      createFloatingBar();
    }

    if (state.barStatusEl) {
      if (state.isTranslating) {
        const pct =
          state.totalCount > 0
            ? Math.min(99, Math.round((state.translatedCount / state.totalCount) * 100))
            : 0;
        state.barStatusEl.textContent = pct > 0 ? `Перевод: ${pct}%` : 'Перевод...';
      } else if (state.showingTranslation) {
        state.barStatusEl.textContent = 'Переведено';
      } else {
        state.barStatusEl.textContent = 'Оригинал';
      }
    }

    if (state.barToggleBtn) {
      state.barToggleBtn.textContent = state.showingTranslation ? 'Оригинал' : 'Перевод';
      state.barToggleBtn.classList.toggle('wt-primary', !state.showingTranslation);
    }

    if (state.barModeBtn) {
      state.barModeBtn.textContent = state.mode === 'bilingual' ? 'Замена' : 'Двуязычно';
      state.barModeBtn.title =
        state.mode === 'bilingual'
          ? 'Переключить на замену текста'
          : 'Переключить на двуязычный режим';
    }

    if (state.barSelectEl && state.barSelectEl.value !== state.targetLang) {
      state.barSelectEl.value = state.targetLang;
    }
  }

  function createFloatingBar() {
    const { root } = WT.ui.ensureHost();
    removeFloatingBar();

    const bar = document.createElement('div');
    bar.className = 'wt-page-bar wt-interactive';

    const brand = document.createElement('div');
    brand.className = 'wt-page-bar-brand';
    brand.innerHTML = WT.ui.ICONS.globe;
    bar.appendChild(brand);

    const statusEl = document.createElement('span');
    statusEl.className = 'wt-page-bar-status';
    statusEl.textContent = 'Перевод...';
    bar.appendChild(statusEl);

    const selectEl = WT.ui.buildLanguageSelect(state.targetLang, (newLang) => {
      WT.saveSettings({ targetLang: newLang });
      translatePage({ targetLang: newLang, mode: state.mode });
    });
    bar.appendChild(selectEl);

    const modeBtn = document.createElement('button');
    modeBtn.type = 'button';
    modeBtn.className = 'wt-pill-btn';
    modeBtn.addEventListener('click', () => {
      const nextMode = state.mode === 'bilingual' ? 'replace' : 'bilingual';
      setMode(nextMode);
    });
    bar.appendChild(modeBtn);

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'wt-pill-btn';
    toggleBtn.addEventListener('click', () => {
      toggleOriginalAndTranslation();
    });
    bar.appendChild(toggleBtn);

    const closeBtn = WT.ui.createIconButton('close', 'Вернуть оригинал и закрыть', () => {
      restorePage();
    });
    bar.appendChild(closeBtn);

    root.appendChild(bar);

    state.barEl = bar;
    state.barStatusEl = statusEl;
    state.barToggleBtn = toggleBtn;
    state.barModeBtn = modeBtn;
    state.barSelectEl = selectEl;
  }

  function removeFloatingBar() {
    if (state.barEl) {
      state.barEl.remove();
      state.barEl = null;
      state.barStatusEl = null;
      state.barToggleBtn = null;
      state.barModeBtn = null;
      state.barSelectEl = null;
    }
  }

  function stopObserver() {
    if (state.observer) {
      state.observer.disconnect();
      state.observer = null;
    }
    if (state.mutationTimer) {
      clearTimeout(state.mutationTimer);
      state.mutationTimer = null;
    }
    state.mutationQueue.clear();
  }

  function startObserver() {
    stopObserver();
    if (!WT.settings.observeDynamicContent || !document.body) return;

    state.observer = new MutationObserver((mutations) => {
      if (!state.isActive || !state.showingTranslation) return;
      for (const m of mutations) {
        if (m.type === 'childList' && m.addedNodes.length > 0) {
          for (const added of m.addedNodes) {
            if (added.nodeType === 1 || added.nodeType === 3) {
              if (!WT.domUtils.isNodeIgnored(added)) {
                state.mutationQueue.add(added);
              }
            }
          }
        }
      }
      if (state.mutationQueue.size > 0 && !state.mutationTimer) {
        state.mutationTimer = setTimeout(() => {
          state.mutationTimer = null;
          flushMutationQueue();
        }, 320);
      }
    });

    state.observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  async function flushMutationQueue() {
    if (!state.isActive || !state.showingTranslation) {
      state.mutationQueue.clear();
      return;
    }

    const roots = Array.from(state.mutationQueue).filter((n) => n.isConnected);
    state.mutationQueue.clear();
    if (roots.length === 0) return;

    const myRunId = state.runId;
    if (state.mode === 'bilingual') {
      const blocks = [];
      const seen = new Set();
      for (const root of roots) {
        if (root.nodeType !== 1) continue;
        if (WT.domUtils.BILINGUAL_BLOCK_TAGS.has(root.tagName) && !state.bilingualBlocks.has(root)) {
          if (!WT.domUtils.isElementIgnored(root) && !root.querySelector('p,h1,h2,h3,h4,h5,h6,li,blockquote')) {
            const text = (root.innerText || root.textContent || '').trim();
            if (WT.domUtils.isTranslatableText(text) && !seen.has(root)) {
              seen.add(root);
              blocks.push(root);
            }
          }
        }
        for (const el of WT.domUtils.collectBilingualBlocks(root)) {
          if (!state.bilingualBlocks.has(el) && !seen.has(el)) {
            seen.add(el);
            blocks.push(el);
          }
        }
      }
      if (blocks.length > 0) {
        await translateBilingualBlocks(blocks, myRunId);
      }
    } else {
      const nodes = [];
      const seen = new Set();
      for (const root of roots) {
        if (root.nodeType === 3) {
          if (
            !state.nodeMap.has(root) &&
            !seen.has(root) &&
            WT.domUtils.isTranslatableText(root.nodeValue) &&
            !WT.domUtils.isNodeIgnored(root)
          ) {
            seen.add(root);
            nodes.push(root);
          }
        } else if (root.nodeType === 1) {
          for (const tn of WT.domUtils.collectTranslatableTextNodes(root)) {
            if (!state.nodeMap.has(tn) && !seen.has(tn)) {
              seen.add(tn);
              nodes.push(tn);
            }
          }
        }
      }
      if (nodes.length > 0) {
        await translateTextNodes(nodes, myRunId);
      }
    }
  }

  function clearDomTranslations() {
    // Restore replaced text nodes
    for (const [node, record] of state.nodeMap.entries()) {
      if (node && node.isConnected && record && typeof record.original === 'string') {
        node.nodeValue = record.original;
      }
    }
    state.nodeMap.clear();

    // Remove bilingual blocks
    for (const [, record] of state.bilingualBlocks.entries()) {
      if (record.translationEl && record.translationEl.isConnected) {
        record.translationEl.remove();
      }
    }
    state.bilingualBlocks.clear();
    removeBilingualStyle();

    // Restore title
    if (state.originalTitle !== null) {
      document.title = state.originalTitle;
      state.originalTitle = null;
      state.translatedTitle = null;
    }
  }

  async function translateTitleIfEnabled(myRunId) {
    if (!isTopFrame || !WT.settings.translateTitle) return;
    if (!document.title || !WT.domUtils.isTranslatableText(document.title)) return;

    if (state.originalTitle === null) {
      state.originalTitle = document.title;
    }
    const res = await WT.sendMessage({
      type: WT.MSG.TRANSLATE_TEXT,
      text: state.originalTitle,
      sourceLang: state.sourceLang,
      targetLang: state.targetLang,
      recordHistory: false
    });
    if (myRunId !== state.runId || !state.isActive || !state.showingTranslation) return;
    if (res && res.ok && res.result?.translatedText) {
      state.translatedTitle = res.result.translatedText;
      document.title = state.translatedTitle;
    }
  }

  async function translateTextNodes(nodes, myRunId) {
    const BATCH_SIZE = 28;
    const validNodes = nodes.filter((n) => n && n.isConnected && WT.domUtils.isTranslatableText(n.nodeValue));
    if (validNodes.length === 0) return;

    state.totalCount += validNodes.length;
    updateFloatingBar();

    for (let i = 0; i < validNodes.length; i += BATCH_SIZE) {
      if (myRunId !== state.runId || !state.isActive) return;

      const slice = validNodes.slice(i, i + BATCH_SIZE).filter((n) => n.isConnected);
      if (slice.length === 0) continue;

      const originals = slice.map((n) => n.nodeValue);
      const textsToSend = originals.map((t) => t.trim());

      const res = await WT.sendMessage({
        type: WT.MSG.TRANSLATE_BATCH,
        texts: textsToSend,
        sourceLang: state.sourceLang,
        targetLang: state.targetLang
      });

      if (myRunId !== state.runId || !state.isActive) return;

      if (!res || !res.ok || !Array.isArray(res.results)) {
        if (isTopFrame && i === 0) {
          WT.ui.showToast(res?.error || 'Не удалось перевести страницу', { variant: 'error' });
        }
        return;
      }

      slice.forEach((node, idx) => {
        const item = res.results[idx];
        const orig = originals[idx];
        if (!item || typeof item.translatedText !== 'string') return;
        const formatted = WT.domUtils.preserveWhitespace(orig, item.translatedText);
        state.nodeMap.set(node, { original: orig, translated: formatted });
        if (state.showingTranslation && node.isConnected) {
          node.nodeValue = formatted;
        }
      });

      state.translatedCount += slice.length;
      updateFloatingBar();
    }
  }

  async function translateBilingualBlocks(blocks, myRunId) {
    const BATCH_SIZE = 16;
    const validBlocks = blocks.filter((el) => el && el.isConnected && !state.bilingualBlocks.has(el));
    if (validBlocks.length === 0) return;

    ensureBilingualStyle();
    state.totalCount += validBlocks.length;
    updateFloatingBar();

    for (let i = 0; i < validBlocks.length; i += BATCH_SIZE) {
      if (myRunId !== state.runId || !state.isActive) return;

      const slice = validBlocks.slice(i, i + BATCH_SIZE).filter((el) => el.isConnected);
      if (slice.length === 0) continue;

      const texts = slice.map((el) => (el.innerText || el.textContent || '').trim());
      const res = await WT.sendMessage({
        type: WT.MSG.TRANSLATE_BATCH,
        texts,
        sourceLang: state.sourceLang,
        targetLang: state.targetLang
      });

      if (myRunId !== state.runId || !state.isActive) return;

      if (!res || !res.ok || !Array.isArray(res.results)) {
        if (isTopFrame && i === 0) {
          WT.ui.showToast(res?.error || 'Не удалось перевести страницу', { variant: 'error' });
        }
        return;
      }

      slice.forEach((blockEl, idx) => {
        const item = res.results[idx];
        const origText = texts[idx];
        if (!item || typeof item.translatedText !== 'string') return;
        const trText = item.translatedText.trim();
        if (!trText || trText.toLowerCase() === origText.toLowerCase()) return;

        const trEl = document.createElement('span');
        trEl.className = 'wt-bilingual-translation';
        trEl.setAttribute('data-wt-bilingual', 'true');
        trEl.setAttribute('data-wt-ignore', 'true');
        trEl.setAttribute('translate', 'no');
        trEl.textContent = trText;

        if (!state.showingTranslation) {
          trEl.style.display = 'none';
        }

        blockEl.appendChild(trEl);
        state.bilingualBlocks.set(blockEl, {
          blockEl,
          translationEl: trEl,
          original: origText,
          translated: trText
        });
      });

      state.translatedCount += slice.length;
      updateFloatingBar();
    }
  }

  async function translatePage(options = {}) {
    // Clean any previous translation first so we translate cleanly from original text
    state.runId += 1;
    const myRunId = state.runId;
    stopObserver();
    clearDomTranslations();

    state.mode = options.mode || WT.settings.pageMode || 'replace';
    state.targetLang = options.targetLang || WT.settings.targetLang || 'ru';
    state.sourceLang = options.sourceLang || WT.settings.sourceLang || 'auto';
    state.isActive = true;
    state.showingTranslation = true;
    state.isTranslating = true;
    state.translatedCount = 0;
    state.totalCount = 0;

    updateBadge(true);
    updateFloatingBar();

    try {
      const titlePromise = translateTitleIfEnabled(myRunId);

      if (state.mode === 'bilingual') {
        const blocks = WT.domUtils.collectBilingualBlocks(document.body);
        await translateBilingualBlocks(blocks, myRunId);
      } else {
        const nodes = WT.domUtils.collectTranslatableTextNodes(document.body);
        await translateTextNodes(nodes, myRunId);
      }

      await titlePromise;
    } finally {
      if (myRunId === state.runId) {
        state.isTranslating = false;
        updateFloatingBar();
        if (state.isActive && state.showingTranslation) {
          startObserver();
        }
      }
    }

    return getStatus();
  }

  function toggleOriginalAndTranslation() {
    if (!state.isActive) return getStatus();

    state.showingTranslation = !state.showingTranslation;

    if (state.mode === 'bilingual') {
      for (const [, record] of state.bilingualBlocks.entries()) {
        if (record.translationEl && record.translationEl.isConnected) {
          record.translationEl.style.display = state.showingTranslation ? 'block' : 'none';
        }
      }
    } else {
      for (const [node, record] of state.nodeMap.entries()) {
        if (node && node.isConnected) {
          node.nodeValue = state.showingTranslation ? record.translated : record.original;
        }
      }
    }

    if (state.originalTitle !== null) {
      document.title =
        state.showingTranslation && state.translatedTitle
          ? state.translatedTitle
          : state.originalTitle;
    }

    if (state.showingTranslation) {
      startObserver();
    } else {
      stopObserver();
    }

    updateBadge(state.showingTranslation);
    updateFloatingBar();
    return getStatus();
  }

  function restorePage() {
    state.runId += 1;
    stopObserver();
    clearDomTranslations();
    state.isActive = false;
    state.showingTranslation = false;
    state.isTranslating = false;
    state.translatedCount = 0;
    state.totalCount = 0;
    updateBadge(false);
    removeFloatingBar();
    return getStatus();
  }

  async function togglePage() {
    if (state.isActive) {
      return restorePage();
    }
    return translatePage();
  }

  async function setMode(nextMode) {
    const mode = nextMode === 'bilingual' ? 'bilingual' : 'replace';
    WT.saveSettings({ pageMode: mode });
    if (state.isActive) {
      return translatePage({ mode, targetLang: state.targetLang });
    }
    state.mode = mode;
    return getStatus();
  }

  function getStatus() {
    return {
      isActive: state.isActive,
      showingTranslation: state.showingTranslation,
      isTranslating: state.isTranslating,
      mode: state.mode,
      targetLang: state.targetLang,
      translatedCount: state.translatedCount,
      totalCount: state.totalCount
    };
  }

  WT.onSettingsChange(() => {
    if (state.isActive) {
      updateFloatingBar();
    }
  });

  WT.pageTranslator = {
    translatePage,
    restorePage,
    togglePage,
    toggleOriginalAndTranslation,
    setMode,
    getStatus
  };
})();
