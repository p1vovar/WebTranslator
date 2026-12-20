import { DEFAULT_SETTINGS } from '../shared/constants.js';

const SETTINGS_KEY = 'wt_settings_v1';
const HISTORY_KEY = 'wt_history_v1';

function hasChromeStorage() {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage && chrome.storage.local);
}

export async function getSettings() {
  if (!hasChromeStorage()) {
    return { ...DEFAULT_SETTINGS };
  }
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  const stored = result[SETTINGS_KEY] || {};
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    excludedDomains: Array.isArray(stored.excludedDomains)
      ? stored.excludedDomains
      : [...DEFAULT_SETTINGS.excludedDomains]
  };
}

export async function saveSettings(partial) {
  const current = await getSettings();
  const next = {
    ...current,
    ...partial
  };
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  }
  return next;
}

export async function getHistory() {
  if (!hasChromeStorage()) return [];
  const result = await chrome.storage.local.get(HISTORY_KEY);
  return Array.isArray(result[HISTORY_KEY]) ? result[HISTORY_KEY] : [];
}

export async function addHistoryItem(entry, maxItems = 50) {
  if (!hasChromeStorage()) return [];
  if (!entry || !entry.sourceText || !entry.translatedText) return getHistory();
  const trimmedSource = entry.sourceText.trim();
  const trimmedTarget = entry.translatedText.trim();
  if (!trimmedSource || !trimmedTarget || trimmedSource === trimmedTarget) {
    return getHistory();
  }

  const history = await getHistory();
  const deduped = history.filter(
    (item) => !(item.sourceText === trimmedSource && item.targetLang === entry.targetLang)
  );
  const next = [
    {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sourceText: trimmedSource.slice(0, 1000),
      translatedText: trimmedTarget.slice(0, 1000),
      sourceLang: entry.sourceLang || 'auto',
      targetLang: entry.targetLang || 'ru',
      origin: entry.origin || 'popup',
      timestamp: Date.now()
    },
    ...deduped
  ].slice(0, Math.max(1, maxItems));

  await chrome.storage.local.set({ [HISTORY_KEY]: next });
  return next;
}

export async function clearHistory() {
  if (!hasChromeStorage()) return;
  await chrome.storage.local.set({ [HISTORY_KEY]: [] });
}
