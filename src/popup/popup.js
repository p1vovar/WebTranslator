import {
  LANGUAGES,
  TARGET_LANGUAGES,
  MSG,
  PROVIDERS,
  getLanguageInfo
} from '../shared/constants.js';

const $ = (id) => document.getElementById(id);

const els = {
  providerQuickSelect: $('providerQuickSelect'),
  openOptionsBtn: $('openOptionsBtn'),
  pageStatusPill: $('pageStatusPill'),
  pageUnsupportedNote: $('pageUnsupportedNote'),
  pageControls: $('pageControls'),
  pageTargetLang: $('pageTargetLang'),
  modeReplaceBtn: $('modeReplaceBtn'),
  modeBilingualBtn: $('modeBilingualBtn'),
  translatePageBtn: $('translatePageBtn'),
  translatePageBtnText: $('translatePageBtnText'),
  restorePageBtn: $('restorePageBtn'),

  detectedLangHint: $('detectedLangHint'),
  manualSourceLang: $('manualSourceLang'),
  manualTargetLang: $('manualTargetLang'),
  swapLangsBtn: $('swapLangsBtn'),
  manualInput: $('manualInput'),
  clearInputBtn: $('clearInputBtn'),
  manualOutputBox: $('manualOutputBox'),
  manualOutputText: $('manualOutputText'),
  manualPhonetic: $('manualPhonetic'),
  manualDict: $('manualDict'),
  charCount: $('charCount'),
  speakOutputBtn: $('speakOutputBtn'),
  copyOutputBtn: $('copyOutputBtn'),

  toggleSelection: $('toggleSelection'),
  toggleInput: $('toggleInput'),
  inputTargetLang: $('inputTargetLang')
};

let settings = null;
let activeTab = null;
let statusPollTimer = null;
let manualDebounce = null;
let manualReqId = 0;
let lastManualTranslation = '';
let lastDetectedLang = 'auto';

function applyTheme(theme) {
  let mode = theme || 'auto';
  if (mode === 'auto') {
    mode = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', mode);
}

function populateSelect(selectEl, items, selectedValue) {
  selectEl.textContent = '';
  for (const lang of items) {
    const opt = document.createElement('option');
    opt.value = lang.code;
    opt.textContent = lang.name;
    if (lang.code.toLowerCase() === String(selectedValue || '').toLowerCase()) {
      opt.selected = true;
    }
    selectEl.appendChild(opt);
  }
}

function updateProviderSelectLabels() {
  const localOption = els.providerQuickSelect.querySelector(`option[value="${PROVIDERS.LOCAL_LLM}"]`);
  if (localOption) {
    const model = (settings?.localLlmModel || '').trim();
    localOption.textContent = model ? `Локальная LLM (${model})` : 'Локальная LLM';
  }
  els.providerQuickSelect.value = settings?.provider || PROVIDERS.GOOGLE_FREE;
}

async function sendRuntime(msg) {
  return chrome.runtime.sendMessage(msg);
}

async function sendToActiveTab(payload) {
  if (!activeTab || typeof activeTab.id !== 'number') {
    return { ok: false, error: 'Вкладка не найдена' };
  }
  return sendRuntime({
    type: 'WT_ENSURE_AND_SEND',
    tabId: activeTab.id,
    payload
  });
}

function updatePageUI(status) {
  const mode = status?.mode || settings?.pageMode || 'replace';
  els.modeReplaceBtn.classList.toggle('active', mode === 'replace');
  els.modeBilingualBtn.classList.toggle('active', mode === 'bilingual');

  if (!status || !status.isActive) {
    els.pageStatusPill.textContent = 'Оригинал';
    els.pageStatusPill.classList.remove('active');
    els.translatePageBtnText.textContent = 'Перевести страницу';
    els.restorePageBtn.classList.add('hidden');
    stopStatusPolling();
    return;
  }

  els.pageStatusPill.classList.add('active');
  els.restorePageBtn.classList.remove('hidden');

  if (status.isTranslating) {
    const pct =
      status.totalCount > 0
        ? Math.min(99, Math.round((status.translatedCount / status.totalCount) * 100))
        : 0;
    els.pageStatusPill.textContent = pct > 0 ? `Перевод ${pct}%` : 'Переводим...';
    els.translatePageBtnText.textContent = 'Перевести заново';
    startStatusPolling();
  } else if (status.showingTranslation) {
    els.pageStatusPill.textContent = 'Переведено';
    els.translatePageBtnText.textContent = 'Перевести заново';
    stopStatusPolling();
  } else {
    els.pageStatusPill.textContent = 'Оригинал (кэш)';
    els.translatePageBtnText.textContent = 'Показать перевод';
    stopStatusPolling();
  }
}

function startStatusPolling() {
  if (statusPollTimer) return;
  statusPollTimer = setInterval(async () => {
    await refreshTabStatus();
  }, 550);
}

function stopStatusPolling() {
  if (statusPollTimer) {
    clearInterval(statusPollTimer);
    statusPollTimer = null;
  }
}

async function refreshTabStatus() {
  if (!activeTab || !/^https?:\/\//i.test(activeTab.url || '')) {
    els.pageControls.classList.add('hidden');
    els.pageUnsupportedNote.classList.remove('hidden');
    els.pageStatusPill.textContent = 'Недоступно';
    return;
  }

  els.pageControls.classList.remove('hidden');
  els.pageUnsupportedNote.classList.add('hidden');

  try {
    const res = await chrome.tabs.sendMessage(
      activeTab.id,
      { type: MSG.PAGE_GET_STATUS },
      { frameId: 0 }
    );
    if (res && res.ok && res.status) {
      updatePageUI(res.status);
    } else {
      updatePageUI(null);
    }
  } catch {
    updatePageUI(null);
  }
}

async function savePartialSettings(partial) {
  const res = await sendRuntime({ type: MSG.SAVE_SETTINGS, settings: partial });
  if (res && res.ok && res.settings) {
    settings = res.settings;
    applyTheme(settings.theme);
  }
}

async function runManualTranslation() {
  const text = els.manualInput.value;
  els.clearInputBtn.classList.toggle('hidden', !text);

  if (!text.trim()) {
    els.manualOutputBox.classList.add('hidden');
    els.detectedLangHint.textContent = '';
    lastManualTranslation = '';
    return;
  }

  const reqId = ++manualReqId;
  els.manualOutputBox.classList.remove('hidden');
  els.manualOutputText.textContent = 'Переводим...';
  els.manualOutputText.className = 'output-text loading';
  els.manualPhonetic.classList.add('hidden');
  els.manualDict.classList.add('hidden');
  els.charCount.textContent = `${text.length} симв.`;

  const sourceLang = els.manualSourceLang.value;
  const targetLang = els.manualTargetLang.value;

  const res = await sendRuntime({
    type: MSG.TRANSLATE_TEXT,
    text,
    sourceLang,
    targetLang,
    includeDict: true,
    recordHistory: true,
    origin: 'popup'
  });

  if (reqId !== manualReqId) return;

  if (!res || !res.ok || !res.result) {
    els.manualOutputText.textContent = res?.error || 'Ошибка перевода';
    els.manualOutputText.className = 'output-text error';
    lastManualTranslation = '';
    return;
  }

  const { translatedText, detectedSourceLang, targetPhonetic, dictionary } = res.result;
  lastManualTranslation = translatedText || '';
  lastDetectedLang = detectedSourceLang || sourceLang;

  els.manualOutputText.textContent = lastManualTranslation;
  els.manualOutputText.className = 'output-text';

  if (sourceLang === 'auto' && detectedSourceLang && detectedSourceLang !== 'auto') {
    els.detectedLangHint.textContent = `Язык: ${getLanguageInfo(detectedSourceLang).name}`;
  } else {
    els.detectedLangHint.textContent = '';
  }

  if (targetPhonetic) {
    els.manualPhonetic.textContent = targetPhonetic;
    els.manualPhonetic.classList.remove('hidden');
  } else {
    els.manualPhonetic.classList.add('hidden');
  }

  els.manualDict.textContent = '';
  if (Array.isArray(dictionary) && dictionary.length > 0) {
    for (const entry of dictionary) {
      const row = document.createElement('div');
      row.className = 'dict-row';
      const pos = document.createElement('span');
      pos.className = 'dict-pos';
      pos.textContent = entry.pos;
      const terms = document.createElement('span');
      terms.className = 'dict-terms';
      terms.textContent = entry.terms.join(', ');
      row.append(pos, terms);
      els.manualDict.appendChild(row);
    }
    els.manualDict.classList.remove('hidden');
  } else {
    els.manualDict.classList.add('hidden');
  }
}

function scheduleManualTranslation() {
  if (manualDebounce) clearTimeout(manualDebounce);
  els.clearInputBtn.classList.toggle('hidden', !els.manualInput.value);
  if (!els.manualInput.value.trim()) {
    els.manualOutputBox.classList.add('hidden');
    els.detectedLangHint.textContent = '';
    return;
  }
  manualDebounce = setTimeout(() => {
    manualDebounce = null;
    runManualTranslation();
  }, 350);
}

function bindEvents() {
  els.providerQuickSelect.addEventListener('change', async () => {
    await savePartialSettings({ provider: els.providerQuickSelect.value });
    if (els.manualInput.value.trim()) {
      runManualTranslation();
    }
  });

  els.openOptionsBtn.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  els.pageTargetLang.addEventListener('change', async () => {
    const lang = els.pageTargetLang.value;
    await savePartialSettings({ targetLang: lang });
    if (!els.restorePageBtn.classList.contains('hidden')) {
      const res = await sendToActiveTab({
        type: MSG.PAGE_TRANSLATE,
        options: { targetLang: lang, mode: settings.pageMode }
      });
      if (res && res.ok) updatePageUI(res.status);
    }
  });

  const handleModeClick = async (mode) => {
    await savePartialSettings({ pageMode: mode });
    els.modeReplaceBtn.classList.toggle('active', mode === 'replace');
    els.modeBilingualBtn.classList.toggle('active', mode === 'bilingual');
    if (!els.restorePageBtn.classList.contains('hidden')) {
      const res = await sendToActiveTab({ type: MSG.PAGE_SET_MODE, mode });
      if (res && res.ok) updatePageUI(res.status);
    }
  };

  els.modeReplaceBtn.addEventListener('click', () => handleModeClick('replace'));
  els.modeBilingualBtn.addEventListener('click', () => handleModeClick('bilingual'));

  els.translatePageBtn.addEventListener('click', async () => {
    els.translatePageBtn.disabled = true;
    const res = await sendToActiveTab({
      type: MSG.PAGE_TRANSLATE,
      options: {
        targetLang: els.pageTargetLang.value,
        mode: settings.pageMode
      }
    });
    els.translatePageBtn.disabled = false;
    if (res && res.ok) {
      updatePageUI(res.status);
    } else {
      els.pageStatusPill.textContent = res?.error || 'Ошибка';
    }
  });

  els.restorePageBtn.addEventListener('click', async () => {
    const res = await sendToActiveTab({ type: MSG.PAGE_RESTORE });
    if (res && res.ok) {
      updatePageUI(res.status);
    }
  });

  // Manual translator
  els.manualInput.addEventListener('input', scheduleManualTranslation);
  els.manualSourceLang.addEventListener('change', runManualTranslation);
  els.manualTargetLang.addEventListener('change', runManualTranslation);

  els.swapLangsBtn.addEventListener('click', () => {
    const currentSrc = els.manualSourceLang.value;
    const currentDst = els.manualTargetLang.value;
    const effectiveSrc =
      currentSrc === 'auto'
        ? lastDetectedLang && lastDetectedLang !== 'auto'
          ? lastDetectedLang
          : currentDst === 'ru'
            ? 'en'
            : 'ru'
        : currentSrc;

    if (effectiveSrc === currentDst) return;

    els.manualSourceLang.value = currentDst;
    els.manualTargetLang.value = effectiveSrc;

    if (lastManualTranslation) {
      els.manualInput.value = lastManualTranslation;
    }
    runManualTranslation();
  });

  els.clearInputBtn.addEventListener('click', () => {
    els.manualInput.value = '';
    els.manualInput.focus();
    runManualTranslation();
  });

  els.copyOutputBtn.addEventListener('click', async () => {
    if (!lastManualTranslation) return;
    try {
      await navigator.clipboard.writeText(lastManualTranslation);
      els.copyOutputBtn.classList.add('success');
      setTimeout(() => els.copyOutputBtn.classList.remove('success'), 1400);
    } catch {
      // Ignore clipboard failure
    }
  });

  els.speakOutputBtn.addEventListener('click', () => {
    if (!lastManualTranslation || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(lastManualTranslation);
    utter.lang = getLanguageInfo(els.manualTargetLang.value).tts;
    els.speakOutputBtn.classList.add('active');
    utter.onend = () => els.speakOutputBtn.classList.remove('active');
    utter.onerror = () => els.speakOutputBtn.classList.remove('active');
    window.speechSynthesis.speak(utter);
  });

  // Feature toggles
  els.toggleSelection.addEventListener('change', () => {
    savePartialSettings({ selectionEnabled: els.toggleSelection.checked });
  });

  els.toggleInput.addEventListener('change', () => {
    savePartialSettings({ inputEnabled: els.toggleInput.checked });
  });

  els.inputTargetLang.addEventListener('change', () => {
    savePartialSettings({ inputTargetLang: els.inputTargetLang.value });
  });
}

async function init() {
  const [settingsRes, tabs] = await Promise.all([
    sendRuntime({ type: MSG.GET_SETTINGS }),
    chrome.tabs.query({ active: true, currentWindow: true })
  ]);

  settings = settingsRes?.settings || {};
  activeTab = tabs?.[0] || null;

  applyTheme(settings.theme);
  updateProviderSelectLabels();

  populateSelect(els.pageTargetLang, TARGET_LANGUAGES, settings.targetLang || 'ru');
  populateSelect(els.manualSourceLang, LANGUAGES, settings.sourceLang || 'auto');
  populateSelect(els.manualTargetLang, TARGET_LANGUAGES, settings.targetLang || 'ru');
  populateSelect(els.inputTargetLang, TARGET_LANGUAGES, settings.inputTargetLang || 'en');

  els.toggleSelection.checked = Boolean(settings.selectionEnabled);
  els.toggleInput.checked = Boolean(settings.inputEnabled);

  bindEvents();
  await refreshTabStatus();
}

window.addEventListener('unload', () => {
  stopStatusPolling();
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
});

init();
