import {
  LANGUAGES,
  TARGET_LANGUAGES,
  MSG,
  PROVIDERS,
  LOCAL_LLM_PRESETS,
  getLanguageInfo
} from '../shared/constants.js';
import {
  checkBrowserAiStatus,
  translateWithBrowserAi
} from '../offscreen/browser-ai.js';

const $ = (id) => document.getElementById(id);

const els = {
  saveStatus: $('saveStatus'),
  saveBtn: $('saveBtn'),
  sourceLang: $('sourceLang'),
  targetLang: $('targetLang'),
  inputTargetLang: $('inputTargetLang'),
  theme: $('theme'),

  provider: $('provider'),
  providerLocalLlm: $('providerLocalLlm'),
  providerBrowserAi: $('providerBrowserAi'),
  providerDeepl: $('providerDeepl'),
  providerLibre: $('providerLibre'),
  providerOpenai: $('providerOpenai'),
  localLlmBackend: $('localLlmBackend'),
  localLlmUrl: $('localLlmUrl'),
  localLlmModel: $('localLlmModel'),
  refreshLocalModelsBtn: $('refreshLocalModelsBtn'),
  localModelsPickerWrap: $('localModelsPickerWrap'),
  localModelsSelect: $('localModelsSelect'),
  localModelsHint: $('localModelsHint'),
  localLlmTemperature: $('localLlmTemperature'),
  localLlmTimeoutSec: $('localLlmTimeoutSec'),
  localLlmApiKey: $('localLlmApiKey'),
  localLlmContextPrompt: $('localLlmContextPrompt'),
  ollamaCorsHint: $('ollamaCorsHint'),
  downloadBrowserAiBtn: $('downloadBrowserAiBtn'),
  browserAiStatusText: $('browserAiStatusText'),
  deeplApiKey: $('deeplApiKey'),
  deeplFreeApi: $('deeplFreeApi'),
  libreUrl: $('libreUrl'),
  libreApiKey: $('libreApiKey'),
  openaiUrl: $('openaiUrl'),
  openaiApiKey: $('openaiApiKey'),
  openaiModel: $('openaiModel'),
  testProviderBtn: $('testProviderBtn'),
  testProviderResult: $('testProviderResult'),

  pageMode: $('pageMode'),
  translateTitle: $('translateTitle'),
  observeDynamicContent: $('observeDynamicContent'),
  showPageFloatingBar: $('showPageFloatingBar'),

  selectionEnabled: $('selectionEnabled'),
  selectionTrigger: $('selectionTrigger'),
  selectionShowDictionary: $('selectionShowDictionary'),

  inputEnabled: $('inputEnabled'),
  inputMode: $('inputMode'),
  inputDebounceMs: $('inputDebounceMs'),
  inputTripleSpace: $('inputTripleSpace'),
  inputSmartFlip: $('inputSmartFlip'),

  openShortcutsBtn: $('openShortcutsBtn'),
  excludedDomains: $('excludedDomains'),

  saveHistory: $('saveHistory'),
  clearHistoryBtn: $('clearHistoryBtn'),
  historySearch: $('historySearch'),
  historyList: $('historyList')
};

let allHistory = [];
let statusTimer = null;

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

function updateProviderPanels() {
  const p = els.provider.value;
  els.providerLocalLlm.classList.toggle('hidden', p !== PROVIDERS.LOCAL_LLM);
  els.providerBrowserAi.classList.toggle('hidden', p !== PROVIDERS.BROWSER_AI);
  els.providerDeepl.classList.toggle('hidden', p !== PROVIDERS.DEEPL);
  els.providerLibre.classList.toggle('hidden', p !== PROVIDERS.LIBRE);
  els.providerOpenai.classList.toggle('hidden', p !== PROVIDERS.OPENAI);
  els.ollamaCorsHint.classList.toggle('hidden', els.localLlmBackend.value !== 'ollama');
  if (p === PROVIDERS.BROWSER_AI) {
    refreshBrowserAiStatusDisplay();
  }
}

async function refreshBrowserAiStatusDisplay() {
  const targetLang = els.targetLang.value || 'ru';
  const sourceLang = targetLang === 'en' ? 'ru' : 'en';
  const status = await checkBrowserAiStatus({ sourceLang, targetLang });

  if (!status.supported) {
    els.browserAiStatusText.textContent = status.message;
    els.browserAiStatusText.className = 'test-result err';
    return;
  }

  if (status.availability === 'available' || status.availability === 'readily') {
    els.browserAiStatusText.textContent = `Готово к работе офлайн (${status.pair})`;
    els.browserAiStatusText.className = 'test-result ok';
  } else if (status.availability === 'downloadable' || status.availability === 'after-download') {
    els.browserAiStatusText.textContent = `Модель (${status.pair}) доступна для загрузки — нажмите кнопку слева.`;
    els.browserAiStatusText.className = 'test-result';
  } else if (status.availability === 'downloading') {
    els.browserAiStatusText.textContent = `Идёт загрузка модели (${status.pair})...`;
    els.browserAiStatusText.className = 'test-result';
  } else {
    els.browserAiStatusText.textContent = `Пара ${status.pair} пока недоступна (${status.availability}).`;
    els.browserAiStatusText.className = 'test-result err';
  }
}

function collectFormSettings() {
  const domains = els.excludedDomains.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return {
    sourceLang: els.sourceLang.value,
    targetLang: els.targetLang.value,
    inputTargetLang: els.inputTargetLang.value,
    theme: els.theme.value,

    provider: els.provider.value,
    localLlmBackend: els.localLlmBackend.value,
    localLlmUrl:
      els.localLlmUrl.value.trim() ||
      (LOCAL_LLM_PRESETS[els.localLlmBackend.value]?.defaultUrl ?? 'http://localhost:11434'),
    localLlmModel: els.localLlmModel.value.trim() || 'qwen2.5:7b',
    localLlmApiKey: els.localLlmApiKey.value.trim(),
    localLlmTemperature: Math.max(0, Math.min(1, Number(els.localLlmTemperature.value) || 0.1)),
    localLlmTimeoutMs:
      Math.max(5, Math.min(300, Number(els.localLlmTimeoutSec.value) || 60)) * 1000,
    localLlmContextPrompt: els.localLlmContextPrompt.value.trim(),

    deeplApiKey: els.deeplApiKey.value.trim(),
    deeplFreeApi: els.deeplFreeApi.checked,
    libreUrl: els.libreUrl.value.trim() || 'https://libretranslate.com/translate',
    libreApiKey: els.libreApiKey.value.trim(),
    openaiUrl: els.openaiUrl.value.trim() || 'https://api.openai.com/v1/chat/completions',
    openaiApiKey: els.openaiApiKey.value.trim(),
    openaiModel: els.openaiModel.value.trim() || 'gpt-4o-mini',

    pageMode: els.pageMode.value,
    translateTitle: els.translateTitle.checked,
    observeDynamicContent: els.observeDynamicContent.checked,
    showPageFloatingBar: els.showPageFloatingBar.checked,

    selectionEnabled: els.selectionEnabled.checked,
    selectionTrigger: els.selectionTrigger.value,
    selectionShowDictionary: els.selectionShowDictionary.checked,

    inputEnabled: els.inputEnabled.checked,
    inputMode: els.inputMode.value,
    inputDebounceMs: Math.max(200, Math.min(2000, Number(els.inputDebounceMs.value) || 450)),
    inputTripleSpace: els.inputTripleSpace.checked,
    inputSmartFlip: els.inputSmartFlip.checked,

    excludedDomains: domains,
    saveHistory: els.saveHistory.checked
  };
}

async function ensureCustomHostPermission(formSettings) {
  let customUrl = '';
  if (formSettings.provider === PROVIDERS.LOCAL_LLM) {
    customUrl = formSettings.localLlmUrl;
  } else if (formSettings.provider === PROVIDERS.LIBRE) {
    customUrl = formSettings.libreUrl;
  } else if (formSettings.provider === PROVIDERS.OPENAI) {
    customUrl = formSettings.openaiUrl;
  }
  if (!customUrl) return;

  try {
    const normalized = /^https?:\/\//i.test(customUrl) ? customUrl : `http://${customUrl}`;
    const parsed = new URL(normalized);
    const originPattern = `${parsed.origin}/*`;
    const hasPerm = await chrome.permissions.contains({ origins: [originPattern] });
    if (!hasPerm) {
      await chrome.permissions.request({ origins: [originPattern] });
    }
  } catch {
    // Invalid URL or permission denied; user will see error on test/translate
  }
}

function showSavedIndicator(text = 'Сохранено ✓') {
  els.saveStatus.textContent = text;
  els.saveStatus.classList.remove('hidden');
  if (statusTimer) clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    els.saveStatus.classList.add('hidden');
  }, 2200);
}

async function saveForm() {
  const next = collectFormSettings();
  await ensureCustomHostPermission(next);
  const res = await chrome.runtime.sendMessage({ type: MSG.SAVE_SETTINGS, settings: next });
  if (res && res.ok) {
    applyTheme(next.theme);
    showSavedIndicator('Сохранено ✓');
  }
}

function originLabel(origin) {
  switch (origin) {
    case 'selection':
      return 'Выделение';
    case 'input':
      return 'Поле ввода';
    case 'popup':
    default:
      return 'Окно расширения';
  }
}

function formatTime(ts) {
  try {
    return new Date(ts).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

function renderHistory(filter = '') {
  const q = filter.trim().toLowerCase();
  const filtered = q
    ? allHistory.filter(
        (item) =>
          item.sourceText.toLowerCase().includes(q) ||
          item.translatedText.toLowerCase().includes(q)
      )
    : allHistory;

  els.historyList.textContent = '';

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = q ? 'Ничего не найдено' : 'История переводов пока пуста';
    els.historyList.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const card = document.createElement('div');
    card.className = 'history-item';

    const meta = document.createElement('div');
    meta.className = 'history-meta';

    const leftMeta = document.createElement('span');
    leftMeta.textContent = `${getLanguageInfo(item.sourceLang).short} → ${getLanguageInfo(item.targetLang).short} · ${originLabel(item.origin)} · ${formatTime(item.timestamp)}`;

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'history-copy-btn';
    copyBtn.textContent = 'Копировать';
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(item.translatedText);
        copyBtn.textContent = 'Скопировано ✓';
        setTimeout(() => {
          copyBtn.textContent = 'Копировать';
        }, 1400);
      } catch {
        // Ignore
      }
    });

    meta.append(leftMeta, copyBtn);

    const src = document.createElement('div');
    src.className = 'history-src';
    src.textContent = item.sourceText;

    const dst = document.createElement('div');
    dst.className = 'history-dst';
    dst.textContent = item.translatedText;

    card.append(meta, src, dst);
    els.historyList.appendChild(card);
  }
}

async function loadHistory() {
  const res = await chrome.runtime.sendMessage({ type: MSG.GET_HISTORY });
  allHistory = res?.history || [];
  renderHistory(els.historySearch.value);
}

async function init() {
  const res = await chrome.runtime.sendMessage({ type: MSG.GET_SETTINGS });
  const s = res?.settings || {};

  applyTheme(s.theme);
  populateSelect(els.sourceLang, LANGUAGES, s.sourceLang || 'auto');
  populateSelect(els.targetLang, TARGET_LANGUAGES, s.targetLang || 'ru');
  populateSelect(els.inputTargetLang, TARGET_LANGUAGES, s.inputTargetLang || 'en');
  els.theme.value = s.theme || 'auto';

  els.provider.value = s.provider || PROVIDERS.GOOGLE_FREE;
  els.localLlmBackend.value = s.localLlmBackend || 'ollama';
  els.localLlmUrl.value = s.localLlmUrl || 'http://localhost:11434';
  els.localLlmModel.value = s.localLlmModel || 'qwen2.5:7b';
  els.localLlmApiKey.value = s.localLlmApiKey || '';
  els.localLlmTemperature.value = s.localLlmTemperature ?? 0.1;
  els.localLlmTimeoutSec.value = Math.round((s.localLlmTimeoutMs || 60000) / 1000);
  els.localLlmContextPrompt.value = s.localLlmContextPrompt || '';

  els.deeplApiKey.value = s.deeplApiKey || '';
  els.deeplFreeApi.checked = s.deeplFreeApi !== false;
  els.libreUrl.value = s.libreUrl || 'https://libretranslate.com/translate';
  els.libreApiKey.value = s.libreApiKey || '';
  els.openaiUrl.value = s.openaiUrl || 'https://api.openai.com/v1/chat/completions';
  els.openaiApiKey.value = s.openaiApiKey || '';
  els.openaiModel.value = s.openaiModel || 'gpt-4o-mini';
  updateProviderPanels();

  els.pageMode.value = s.pageMode || 'replace';
  els.translateTitle.checked = s.translateTitle !== false;
  els.observeDynamicContent.checked = s.observeDynamicContent !== false;
  els.showPageFloatingBar.checked = s.showPageFloatingBar !== false;

  els.selectionEnabled.checked = s.selectionEnabled !== false;
  els.selectionTrigger.value = s.selectionTrigger || 'button';
  els.selectionShowDictionary.checked = s.selectionShowDictionary !== false;

  els.inputEnabled.checked = s.inputEnabled !== false;
  els.inputMode.value = s.inputMode || 'live';
  els.inputDebounceMs.value = s.inputDebounceMs || 450;
  els.inputTripleSpace.checked = s.inputTripleSpace !== false;
  els.inputSmartFlip.checked = s.inputSmartFlip !== false;

  els.excludedDomains.value = Array.isArray(s.excludedDomains) ? s.excludedDomains.join('\n') : '';
  els.saveHistory.checked = s.saveHistory !== false;

  await loadHistory();

  // Bind events
  els.provider.addEventListener('change', updateProviderPanels);
  els.targetLang.addEventListener('change', () => {
    if (els.provider.value === PROVIDERS.BROWSER_AI) {
      refreshBrowserAiStatusDisplay();
    }
  });

  els.localLlmBackend.addEventListener('change', () => {
    const preset = LOCAL_LLM_PRESETS[els.localLlmBackend.value];
    if (preset) {
      els.localLlmUrl.value = preset.defaultUrl;
      const curModel = els.localLlmModel.value.trim();
      const presetDefaultModels = Object.values(LOCAL_LLM_PRESETS).map((p) => p.defaultModel);
      if (!curModel || presetDefaultModels.includes(curModel)) {
        els.localLlmModel.value = preset.defaultModel;
      }
    }
    els.ollamaCorsHint.classList.toggle('hidden', els.localLlmBackend.value !== 'ollama');
  });

  els.localModelsSelect.addEventListener('change', () => {
    if (els.localModelsSelect.value) {
      els.localLlmModel.value = els.localModelsSelect.value;
    }
  });

  els.refreshLocalModelsBtn.addEventListener('click', async () => {
    const form = collectFormSettings();
    await ensureCustomHostPermission(form);
    els.refreshLocalModelsBtn.disabled = true;
    els.localModelsHint.textContent = 'Ищем установленные модели...';

    const res = await chrome.runtime.sendMessage({
      type: MSG.LIST_LOCAL_MODELS,
      settings: form
    });
    els.refreshLocalModelsBtn.disabled = false;

    if (!res || !res.ok) {
      els.localModelsPickerWrap.classList.add('hidden');
      els.localModelsHint.textContent = res?.error || 'Не удалось получить список моделей';
      return;
    }

    const models = Array.isArray(res.models) ? res.models : [];
    if (models.length === 0) {
      els.localModelsPickerWrap.classList.add('hidden');
      els.localModelsHint.textContent =
        'Сервер отвечает, но список моделей пуст. Загрузите модель (например: ollama pull qwen2.5:7b).';
      return;
    }

    els.localModelsSelect.textContent = '';
    for (const m of models) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.label || m.id;
      if (m.id === els.localLlmModel.value.trim()) {
        opt.selected = true;
      }
      els.localModelsSelect.appendChild(opt);
    }
    if (!models.some((m) => m.id === els.localLlmModel.value.trim())) {
      els.localLlmModel.value = models[0].id;
    }
    els.localModelsPickerWrap.classList.remove('hidden');
    els.localModelsHint.textContent = `Найдено моделей: ${models.length}. Выберите модель из списка выше.`;
  });

  els.downloadBrowserAiBtn.addEventListener('click', async () => {
    const targetLang = els.targetLang.value || 'ru';
    const sourceLang = targetLang === 'en' ? 'ru' : 'en';
    els.downloadBrowserAiBtn.disabled = true;
    els.browserAiStatusText.textContent = 'Проверяем и подготавливаем локальную модель...';
    els.browserAiStatusText.className = 'test-result';

    try {
      const sample = sourceLang === 'en' ? 'Hello, world!' : 'Привет, мир!';
      const res = await translateWithBrowserAi({
        text: sample,
        sourceLang,
        targetLang,
        onDownloadProgress: (pct) => {
          els.browserAiStatusText.textContent = `Загрузка модели (${sourceLang} → ${targetLang}): ${pct}%`;
        }
      });
      els.browserAiStatusText.textContent = `Модель готова офлайн (${sourceLang} → ${targetLang}): «${res.translatedText}»`;
      els.browserAiStatusText.className = 'test-result ok';
    } catch (err) {
      els.browserAiStatusText.textContent = err?.message || 'Не удалось загрузить модель';
      els.browserAiStatusText.className = 'test-result err';
    } finally {
      els.downloadBrowserAiBtn.disabled = false;
    }
  });

  els.theme.addEventListener('change', () => applyTheme(els.theme.value));
  els.saveBtn.addEventListener('click', saveForm);

  els.testProviderBtn.addEventListener('click', async () => {
    await saveForm();
    els.testProviderResult.textContent = 'Проверяем...';
    els.testProviderResult.className = 'test-result';

    // For Chrome Built-in AI, test directly in this visible page first so user activation allows model download
    if (els.provider.value === PROVIDERS.BROWSER_AI) {
      try {
        const res = await translateWithBrowserAi({
          text: 'Hello, world!',
          sourceLang: 'en',
          targetLang: 'ru',
          onDownloadProgress: (pct) => {
            els.testProviderResult.textContent = `Загрузка локальной модели: ${pct}%`;
          }
        });
        els.testProviderResult.textContent = `Успешно (офлайн): «${res.translatedText}»`;
        els.testProviderResult.className = 'test-result ok';
        refreshBrowserAiStatusDisplay();
      } catch (err) {
        els.testProviderResult.textContent = `Ошибка: ${err?.message || 'не удалось выполнить перевод'}`;
        els.testProviderResult.className = 'test-result err';
      }
      return;
    }

    const testRes = await chrome.runtime.sendMessage({
      type: MSG.TRANSLATE_TEXT,
      text: 'Hello, world!',
      sourceLang: 'en',
      targetLang: 'ru',
      recordHistory: false
    });
    if (testRes && testRes.ok && testRes.result?.translatedText) {
      els.testProviderResult.textContent = `Успешно: «${testRes.result.translatedText}»`;
      els.testProviderResult.className = 'test-result ok';
    } else {
      els.testProviderResult.textContent = `Ошибка: ${testRes?.error || 'не удалось выполнить перевод'}`;
      els.testProviderResult.className = 'test-result err';
    }
  });

  els.openShortcutsBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  });

  els.historySearch.addEventListener('input', () => {
    renderHistory(els.historySearch.value);
  });

  els.clearHistoryBtn.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: MSG.CLEAR_HISTORY });
    allHistory = [];
    renderHistory('');
  });
}

init();
