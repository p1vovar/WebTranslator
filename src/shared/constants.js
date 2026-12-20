export const LANGUAGES = [
  { code: 'auto', name: 'Определить автоматически', short: 'Авто', tts: '' },
  { code: 'ru', name: 'Русский', short: 'RU', tts: 'ru-RU' },
  { code: 'en', name: 'Английский', short: 'EN', tts: 'en-US' },
  { code: 'de', name: 'Немецкий', short: 'DE', tts: 'de-DE' },
  { code: 'fr', name: 'Французский', short: 'FR', tts: 'fr-FR' },
  { code: 'es', name: 'Испанский', short: 'ES', tts: 'es-ES' },
  { code: 'it', name: 'Итальянский', short: 'IT', tts: 'it-IT' },
  { code: 'pt', name: 'Португальский', short: 'PT', tts: 'pt-PT' },
  { code: 'zh-CN', name: 'Китайский (упр.)', short: 'ZH', tts: 'zh-CN' },
  { code: 'zh-TW', name: 'Китайский (трад.)', short: 'ZH-TW', tts: 'zh-TW' },
  { code: 'ja', name: 'Японский', short: 'JA', tts: 'ja-JP' },
  { code: 'ko', name: 'Корейский', short: 'KO', tts: 'ko-KR' },
  { code: 'uk', name: 'Украинский', short: 'UK', tts: 'uk-UA' },
  { code: 'be', name: 'Белорусский', short: 'BE', tts: 'be-BY' },
  { code: 'kk', name: 'Казахский', short: 'KK', tts: 'kk-KZ' },
  { code: 'pl', name: 'Польский', short: 'PL', tts: 'pl-PL' },
  { code: 'cs', name: 'Чешский', short: 'CS', tts: 'cs-CZ' },
  { code: 'tr', name: 'Турецкий', short: 'TR', tts: 'tr-TR' },
  { code: 'ar', name: 'Арабский', short: 'AR', tts: 'ar-SA' },
  { code: 'he', name: 'Иврит', short: 'HE', tts: 'he-IL' },
  { code: 'hi', name: 'Хинди', short: 'HI', tts: 'hi-IN' },
  { code: 'nl', name: 'Нидерландский', short: 'NL', tts: 'nl-NL' },
  { code: 'sv', name: 'Шведский', short: 'SV', tts: 'sv-SE' },
  { code: 'fi', name: 'Финский', short: 'FI', tts: 'fi-FI' },
  { code: 'no', name: 'Норвежский', short: 'NO', tts: 'nb-NO' },
  { code: 'da', name: 'Датский', short: 'DA', tts: 'da-DK' },
  { code: 'el', name: 'Греческий', short: 'EL', tts: 'el-GR' },
  { code: 'vi', name: 'Вьетнамский', short: 'VI', tts: 'vi-VN' },
  { code: 'th', name: 'Тайский', short: 'TH', tts: 'th-TH' },
  { code: 'id', name: 'Индонезийский', short: 'ID', tts: 'id-ID' },
  { code: 'ro', name: 'Румынский', short: 'RO', tts: 'ro-RO' },
  { code: 'hu', name: 'Венгерский', short: 'HU', tts: 'hu-HU' },
  { code: 'bg', name: 'Болгарский', short: 'BG', tts: 'bg-BG' },
  { code: 'sr', name: 'Сербский', short: 'SR', tts: 'sr-RS' },
  { code: 'ka', name: 'Грузинский', short: 'KA', tts: 'ka-GE' },
  { code: 'hy', name: 'Армянский', short: 'HY', tts: 'hy-AM' }
];

export const TARGET_LANGUAGES = LANGUAGES.filter((l) => l.code !== 'auto');

export const PROVIDERS = {
  GOOGLE_FREE: 'google_free',
  LOCAL_LLM: 'local_llm',
  BROWSER_AI: 'browser_ai',
  DEEPL: 'deepl',
  LIBRE: 'libretranslate',
  OPENAI: 'openai'
};

export const LOCAL_LLM_PRESETS = {
  ollama: {
    id: 'ollama',
    name: 'Ollama',
    defaultUrl: 'http://localhost:11434',
    defaultModel: 'qwen2.5:7b',
    protocol: 'ollama'
  },
  lmstudio: {
    id: 'lmstudio',
    name: 'LM Studio',
    defaultUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model',
    protocol: 'openai'
  },
  llamacpp: {
    id: 'llamacpp',
    name: 'llama.cpp / LocalAI / vLLM',
    defaultUrl: 'http://localhost:8080/v1',
    defaultModel: 'local-model',
    protocol: 'openai'
  },
  custom: {
    id: 'custom',
    name: 'Другой OpenAI-совместимый сервер',
    defaultUrl: 'http://127.0.0.1:8000/v1',
    defaultModel: 'local-model',
    protocol: 'openai'
  }
};

export const PAGE_MODES = {
  REPLACE: 'replace',
  BILINGUAL: 'bilingual'
};

export const SELECTION_TRIGGERS = {
  BUTTON: 'button',
  INSTANT: 'instant',
  ALT_KEY: 'alt_key'
};

export const INPUT_MODES = {
  LIVE: 'live',
  BUTTON: 'button',
  HOTKEY_ONLY: 'hotkey_only'
};

export const DEFAULT_SETTINGS = {
  // General & Languages
  sourceLang: 'auto',
  targetLang: 'ru',
  inputTargetLang: 'en',
  theme: 'auto', // 'auto' | 'light' | 'dark'

  // Translation provider
  provider: PROVIDERS.GOOGLE_FREE,
  // Local neural network (Ollama / LM Studio / llama.cpp)
  localLlmBackend: 'ollama',
  localLlmUrl: 'http://localhost:11434',
  localLlmModel: 'qwen2.5:7b',
  localLlmApiKey: '',
  localLlmTemperature: 0.1,
  localLlmTimeoutMs: 60000,
  localLlmContextPrompt: '',
  // Cloud / external providers
  deeplApiKey: '',
  deeplFreeApi: true,
  libreUrl: 'https://libretranslate.com/translate',
  libreApiKey: '',
  openaiUrl: 'https://api.openai.com/v1/chat/completions',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',

  // Full-page translation
  pageMode: PAGE_MODES.REPLACE,
  translateTitle: true,
  observeDynamicContent: true,
  showPageFloatingBar: true,

  // Selection translation
  selectionEnabled: true,
  selectionTrigger: SELECTION_TRIGGERS.BUTTON,
  selectionShowDictionary: true,

  // Input (typed text) translation
  inputEnabled: true,
  inputMode: INPUT_MODES.LIVE,
  inputTripleSpace: true,
  inputSmartFlip: true,
  inputDebounceMs: 450,

  // Exclusions & History
  excludedDomains: [],
  saveHistory: true,
  maxHistoryItems: 50
};

export const MSG = {
  PING: 'WT_PING',
  TRANSLATE_TEXT: 'WT_TRANSLATE_TEXT',
  TRANSLATE_BATCH: 'WT_TRANSLATE_BATCH',
  GET_SETTINGS: 'WT_GET_SETTINGS',
  SAVE_SETTINGS: 'WT_SAVE_SETTINGS',
  GET_HISTORY: 'WT_GET_HISTORY',
  CLEAR_HISTORY: 'WT_CLEAR_HISTORY',
  LIST_LOCAL_MODELS: 'WT_LIST_LOCAL_MODELS',
  BROWSER_AI_STATUS: 'WT_BROWSER_AI_STATUS',
  OFFSCREEN_TRANSLATE: 'WT_OFFSCREEN_TRANSLATE',
  OFFSCREEN_TRANSLATE_BATCH: 'WT_OFFSCREEN_TRANSLATE_BATCH',
  OFFSCREEN_CHECK_AI: 'WT_OFFSCREEN_CHECK_AI',

  // Tab commands (background/popup -> content)
  PAGE_TRANSLATE: 'WT_PAGE_TRANSLATE',
  PAGE_RESTORE: 'WT_PAGE_RESTORE',
  PAGE_TOGGLE: 'WT_PAGE_TOGGLE',
  PAGE_SET_MODE: 'WT_PAGE_SET_MODE',
  PAGE_GET_STATUS: 'WT_PAGE_GET_STATUS',
  SELECTION_TRANSLATE_NOW: 'WT_SELECTION_TRANSLATE_NOW',
  INPUT_TRANSLATE_NOW: 'WT_INPUT_TRANSLATE_NOW',
  SETTINGS_UPDATED: 'WT_SETTINGS_UPDATED'
};

function findLanguage(code) {
  if (!code) return null;
  const normalized = String(code).toLowerCase();
  const exact = LANGUAGES.find((l) => l.code.toLowerCase() === normalized);
  if (exact) return exact;
  const base = normalized.split('-')[0];
  return LANGUAGES.find((l) => l.code.toLowerCase().split('-')[0] === base) || null;
}

export function getLanguageInfo(code) {
  if (!code || code === 'auto') {
    return { code: 'auto', name: 'Авто', short: 'Авто', tts: 'en-US' };
  }
  const match = findLanguage(code);
  if (match) {
    return {
      code: match.code,
      name: match.name,
      short: match.short,
      tts: match.tts || match.code
    };
  }
  const upper = String(code).toUpperCase();
  return { code, name: upper, short: upper, tts: code };
}

export function normalizeLangCode(code) {
  if (!code) return 'auto';
  const c = String(code).trim();
  if (c.toLowerCase() === 'zh' || c.toLowerCase() === 'zh-cn') return 'zh-CN';
  if (c.toLowerCase() === 'zh-tw' || c.toLowerCase() === 'zh-hk') return 'zh-TW';
  return c.toLowerCase();
}
