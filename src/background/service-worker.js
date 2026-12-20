import { MSG, PROVIDERS } from '../shared/constants.js';
import {
  getSettings,
  saveSettings,
  getHistory,
  addHistoryItem,
  clearHistory
} from './storage.js';
import {
  translateText,
  translateBatch,
  listLocalModels,
  clearTranslationCache
} from './translators.js';

const OFFSCREEN_PATH = 'src/offscreen/ai-worker.html';
let offscreenCreating = null;

async function ensureOffscreenDocument() {
  if (!chrome.offscreen) {
    throw new Error('Этот браузер не поддерживает offscreen API для встроенного переводчика.');
  }
  const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_PATH);
  if (typeof chrome.runtime.getContexts === 'function') {
    const existing = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [offscreenUrl]
    });
    if (existing.length > 0) return;
  }

  if (offscreenCreating) {
    await offscreenCreating;
    return;
  }

  offscreenCreating = chrome.offscreen
    .createDocument({
      url: OFFSCREEN_PATH,
      reasons: ['WORKERS'],
      justification: 'Запуск локальной встроенной нейросети перевода браузера (Chrome Translator API)'
    })
    .catch((err) => {
      // Ignore if already exists in older Chrome without getContexts
      if (!/Only a single offscreen/i.test(err?.message || '')) {
        throw err;
      }
    })
    .finally(() => {
      offscreenCreating = null;
    });

  await offscreenCreating;
}

async function callOffscreenAi(payload) {
  await ensureOffscreenDocument();
  const res = await chrome.runtime.sendMessage({
    ...payload,
    target: 'offscreen'
  });
  if (!res || !res.ok) {
    throw new Error(res?.error || 'Ошибка встроенной нейросети браузера');
  }
  return res;
}

const browserAiBridge = {
  async browserAiTranslate({ text, sourceLang, targetLang }) {
    const res = await callOffscreenAi({
      type: MSG.OFFSCREEN_TRANSLATE,
      text,
      sourceLang,
      targetLang
    });
    return res.result;
  },
  async browserAiTranslateBatch({ texts, sourceLang, targetLang }) {
    const res = await callOffscreenAi({
      type: MSG.OFFSCREEN_TRANSLATE_BATCH,
      texts,
      sourceLang,
      targetLang
    });
    return res.results;
  }
};

const CONTENT_SCRIPT_FILES = [
  'src/content/shared-state.js',
  'src/content/dom-utils.js',
  'src/content/ui-host.js',
  'src/content/page-translator.js',
  'src/content/selection-translator.js',
  'src/content/input-translator.js',
  'src/content/main.js'
];

function isInjectableUrl(url = '') {
  return /^https?:\/\//i.test(url);
}

async function ensureContentScript(tabId, tabUrl) {
  if (tabUrl && !isInjectableUrl(tabUrl)) {
    return false;
  }
  try {
    const pong = await chrome.tabs.sendMessage(tabId, { type: MSG.PING });
    if (pong && pong.ok) return true;
  } catch {
    // Script not yet loaded in this tab; try injecting
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: CONTENT_SCRIPT_FILES
    });
    return true;
  } catch {
    return false;
  }
}

async function sendToTab(tabId, message, options = {}) {
  const sendOpts = typeof options.frameId === 'number' ? { frameId: options.frameId } : undefined;
  try {
    return await chrome.tabs.sendMessage(tabId, message, sendOpts);
  } catch {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab || !isInjectableUrl(tab.url)) {
      return { ok: false, error: 'Недоступно на этой странице' };
    }
    const injected = await ensureContentScript(tabId, tab.url);
    if (!injected) {
      return { ok: false, error: 'Не удалось подключиться к странице' };
    }
    try {
      return await chrome.tabs.sendMessage(tabId, message, sendOpts);
    } catch (err) {
      return { ok: false, error: err?.message || 'Ошибка связи со страницей' };
    }
  }
}

function setupContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'wt-translate-selection',
      title: 'Перевести выделенный текст',
      contexts: ['selection']
    });
    chrome.contextMenus.create({
      id: 'wt-translate-input',
      title: 'Перевести текст в поле ввода',
      contexts: ['editable']
    });
    chrome.contextMenus.create({
      id: 'wt-translate-page',
      title: 'Перевести всю страницу',
      contexts: ['page', 'frame', 'selection', 'editable']
    });
    chrome.contextMenus.create({
      id: 'wt-restore-page',
      title: 'Вернуть оригинал страницы',
      contexts: ['page', 'frame']
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  setupContextMenus();
});

chrome.runtime.onStartup.addListener(() => {
  setupContextMenus();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab || typeof tab.id !== 'number') return;

  if (info.menuItemId === 'wt-translate-selection') {
    await sendToTab(
      tab.id,
      { type: MSG.SELECTION_TRANSLATE_NOW, text: info.selectionText || '' },
      { frameId: info.frameId }
    );
  } else if (info.menuItemId === 'wt-translate-input') {
    await sendToTab(
      tab.id,
      { type: MSG.INPUT_TRANSLATE_NOW },
      { frameId: info.frameId }
    );
  } else if (info.menuItemId === 'wt-translate-page') {
    await sendToTab(tab.id, { type: MSG.PAGE_TRANSLATE });
  } else if (info.menuItemId === 'wt-restore-page') {
    await sendToTab(tab.id, { type: MSG.PAGE_RESTORE });
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || typeof tab.id !== 'number') return;

  if (command === 'translate-page') {
    await sendToTab(tab.id, { type: MSG.PAGE_TOGGLE });
  } else if (command === 'translate-selection') {
    await sendToTab(tab.id, { type: MSG.SELECTION_TRANSLATE_NOW });
  } else if (command === 'translate-input') {
    await sendToTab(tab.id, { type: MSG.INPUT_TRANSLATE_NOW });
  }
});

async function broadcastSettings(settings) {
  const tabs = await chrome.tabs.query({}).catch(() => []);
  for (const tab of tabs) {
    if (typeof tab.id === 'number' && isInjectableUrl(tab.url)) {
      chrome.tabs.sendMessage(tab.id, { type: MSG.SETTINGS_UPDATED, settings }).catch(() => {});
    }
  }
}

async function handleMessage(message, sender) {
  if (!message || !message.type) return { ok: false, error: 'Empty message' };

  switch (message.type) {
    case MSG.GET_SETTINGS: {
      const settings = await getSettings();
      return { ok: true, settings };
    }

    case MSG.SAVE_SETTINGS: {
      const prev = await getSettings();
      const next = await saveSettings(message.settings || {});
      if (
        prev.provider !== next.provider ||
        prev.localLlmBackend !== next.localLlmBackend ||
        prev.localLlmUrl !== next.localLlmUrl ||
        prev.localLlmModel !== next.localLlmModel ||
        prev.localLlmContextPrompt !== next.localLlmContextPrompt ||
        prev.deeplApiKey !== next.deeplApiKey ||
        prev.libreUrl !== next.libreUrl ||
        prev.openaiModel !== next.openaiModel
      ) {
        clearTranslationCache();
      }
      await broadcastSettings(next);
      return { ok: true, settings: next };
    }

    case MSG.LIST_LOCAL_MODELS: {
      const current = await getSettings();
      const merged = message.settings ? { ...current, ...message.settings } : current;
      const models = await listLocalModels(merged);
      return { ok: true, models };
    }

    case MSG.BROWSER_AI_STATUS: {
      const res = await callOffscreenAi({
        type: MSG.OFFSCREEN_CHECK_AI,
        sourceLang: message.sourceLang || 'en',
        targetLang: message.targetLang || 'ru'
      });
      return { ok: true, status: res.status };
    }

    case MSG.TRANSLATE_TEXT: {
      const settings = await getSettings();
      const res = await translateText(
        {
          text: message.text,
          sourceLang: message.sourceLang ?? settings.sourceLang,
          targetLang: message.targetLang ?? settings.targetLang,
          includeDict: Boolean(message.includeDict && settings.selectionShowDictionary)
        },
        settings,
        fetch,
        settings.provider === PROVIDERS.BROWSER_AI ? browserAiBridge : {}
      );

      if (message.recordHistory && settings.saveHistory) {
        await addHistoryItem(
          {
            sourceText: message.text,
            translatedText: res.translatedText,
            sourceLang: res.detectedSourceLang || message.sourceLang || 'auto',
            targetLang: message.targetLang ?? settings.targetLang,
            origin: message.origin || 'popup'
          },
          settings.maxHistoryItems
        );
      }

      return { ok: true, result: res };
    }

    case MSG.TRANSLATE_BATCH: {
      const settings = await getSettings();
      const results = await translateBatch(
        {
          texts: message.texts || [],
          sourceLang: message.sourceLang ?? settings.sourceLang,
          targetLang: message.targetLang ?? settings.targetLang
        },
        settings,
        fetch,
        settings.provider === PROVIDERS.BROWSER_AI ? browserAiBridge : {}
      );
      return { ok: true, results };
    }

    case MSG.GET_HISTORY: {
      const history = await getHistory();
      return { ok: true, history };
    }

    case MSG.CLEAR_HISTORY: {
      await clearHistory();
      return { ok: true };
    }

    case 'WT_SET_BADGE': {
      const tabId = sender?.tab?.id;
      if (typeof tabId === 'number') {
        const active = Boolean(message.active);
        await chrome.action.setBadgeText({ tabId, text: active ? 'П' : '' });
        if (active) {
          await chrome.action.setBadgeBackgroundColor({ tabId, color: '#4F46E5' });
          await chrome.action.setBadgeTextColor?.({ tabId, color: '#FFFFFF' });
        }
      }
      return { ok: true };
    }

    case 'WT_ENSURE_AND_SEND': {
      if (typeof message.tabId !== 'number' || !message.payload) {
        return { ok: false, error: 'Invalid tab message' };
      }
      return await sendToTab(message.tabId, message.payload);
    }

    default:
      return { ok: false, error: `Unknown message type: ${message.type}` };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Ignore messages routed specifically to the offscreen AI worker
  if (message && message.target === 'offscreen') return false;
  handleMessage(message, sender)
    .then((res) => sendResponse(res))
    .catch((err) => {
      sendResponse({ ok: false, error: err?.message || 'Ошибка перевода' });
    });
  return true;
});
