(() => {
  if (globalThis.__WebTranslator && globalThis.__WebTranslator._coreLoaded) {
    return;
  }

  const WT = (globalThis.__WebTranslator = globalThis.__WebTranslator || {});
  WT._coreLoaded = true;

  WT.LANGUAGES = [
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

  WT.TARGET_LANGUAGES = WT.LANGUAGES.filter((l) => l.code !== 'auto');

  WT.MSG = {
    PING: 'WT_PING',
    TRANSLATE_TEXT: 'WT_TRANSLATE_TEXT',
    TRANSLATE_BATCH: 'WT_TRANSLATE_BATCH',
    GET_SETTINGS: 'WT_GET_SETTINGS',
    SAVE_SETTINGS: 'WT_SAVE_SETTINGS',
    GET_HISTORY: 'WT_GET_HISTORY',
    CLEAR_HISTORY: 'WT_CLEAR_HISTORY',
    PAGE_TRANSLATE: 'WT_PAGE_TRANSLATE',
    PAGE_RESTORE: 'WT_PAGE_RESTORE',
    PAGE_TOGGLE: 'WT_PAGE_TOGGLE',
    PAGE_SET_MODE: 'WT_PAGE_SET_MODE',
    PAGE_GET_STATUS: 'WT_PAGE_GET_STATUS',
    SELECTION_TRANSLATE_NOW: 'WT_SELECTION_TRANSLATE_NOW',
    INPUT_TRANSLATE_NOW: 'WT_INPUT_TRANSLATE_NOW',
    SETTINGS_UPDATED: 'WT_SETTINGS_UPDATED'
  };

  WT.settings = {
    sourceLang: 'auto',
    targetLang: 'ru',
    inputTargetLang: 'en',
    theme: 'auto',
    provider: 'google_free',
    pageMode: 'replace',
    translateTitle: true,
    observeDynamicContent: true,
    showPageFloatingBar: true,
    selectionEnabled: true,
    selectionTrigger: 'button',
    selectionShowDictionary: true,
    inputEnabled: true,
    inputMode: 'live',
    inputTripleSpace: true,
    inputSmartFlip: true,
    inputDebounceMs: 450,
    excludedDomains: [],
    saveHistory: true
  };

  const listeners = new Set();

  WT.onSettingsChange = (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  };

  WT.applySettings = (next) => {
    if (!next || typeof next !== 'object') return;
    WT.settings = { ...WT.settings, ...next };
    for (const fn of listeners) {
      try {
        fn(WT.settings);
      } catch {
        // Ignore listener error
      }
    }
  };

  WT.sendMessage = (message) =>
    new Promise((resolve) => {
      try {
        if (!chrome?.runtime?.id) {
          resolve({ ok: false, error: 'Расширение обновлено — обновите страницу.' });
          return;
        }
        chrome.runtime.sendMessage(message, (response) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message || 'Ошибка связи' });
            return;
          }
          resolve(response || { ok: false, error: 'Пустой ответ' });
        });
      } catch (err) {
        resolve({ ok: false, error: err?.message || 'Ошибка отправки сообщения' });
      }
    });

  WT.loadSettings = async () => {
    const res = await WT.sendMessage({ type: WT.MSG.GET_SETTINGS });
    if (res && res.ok && res.settings) {
      WT.applySettings(res.settings);
    }
    return WT.settings;
  };

  WT.saveSettings = async (partial) => {
    WT.applySettings(partial);
    const res = await WT.sendMessage({ type: WT.MSG.SAVE_SETTINGS, settings: partial });
    if (res && res.ok && res.settings) {
      WT.applySettings(res.settings);
    }
    return WT.settings;
  };

  WT.normalizeLangCode = (code) => {
    if (!code) return 'auto';
    const c = String(code).trim();
    if (c.toLowerCase() === 'zh' || c.toLowerCase() === 'zh-cn') return 'zh-CN';
    if (c.toLowerCase() === 'zh-tw' || c.toLowerCase() === 'zh-hk') return 'zh-TW';
    return c.toLowerCase();
  };

  WT.getLanguageName = (code) => {
    if (!code) return 'Авто';
    const norm = code.toLowerCase();
    const exact = WT.LANGUAGES.find((l) => l.code.toLowerCase() === norm);
    if (exact) return exact.name;
    const base = norm.split('-')[0];
    const partial = WT.LANGUAGES.find((l) => l.code.toLowerCase().split('-')[0] === base);
    return partial ? partial.name : code.toUpperCase();
  };

  WT.getLanguageShort = (code) => {
    if (!code) return 'Авто';
    const norm = code.toLowerCase();
    const exact = WT.LANGUAGES.find((l) => l.code.toLowerCase() === norm);
    if (exact) return exact.short;
    return code.toUpperCase();
  };

  WT.getTtsLocale = (code) => {
    if (!code || code === 'auto') return 'en-US';
    const norm = code.toLowerCase();
    const exact = WT.LANGUAGES.find((l) => l.code.toLowerCase() === norm);
    if (exact && exact.tts) return exact.tts;
    const base = norm.split('-')[0];
    const partial = WT.LANGUAGES.find((l) => l.code.toLowerCase().split('-')[0] === base);
    return (partial && partial.tts) || code;
  };

  WT.isDomainExcluded = (hostname = location.hostname) => {
    const list = WT.settings.excludedDomains;
    if (!hostname || !Array.isArray(list) || list.length === 0) return false;
    const host = hostname.toLowerCase().replace(/^www\./, '');
    return list.some((raw) => {
      const pattern = String(raw || '')
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/\/.*$/, '')
        .replace(/^www\./, '');
      if (!pattern) return false;
      return host === pattern || host.endsWith('.' + pattern);
    });
  };

  WT.copyToClipboard = async (text) => {
    if (!text) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  };

  let activeUtterance = null;
  WT.speakText = (text, langCode, onEnd) => {
    if (!('speechSynthesis' in window) || !text) {
      if (onEnd) onEnd();
      return false;
    }
    window.speechSynthesis.cancel();
    if (activeUtterance && activeUtterance._wtText === text) {
      activeUtterance = null;
      if (onEnd) onEnd();
      return false;
    }
    const utter = new SpeechSynthesisUtterance(text);
    utter._wtText = text;
    const locale = WT.getTtsLocale(langCode);
    utter.lang = locale;
    const voices = window.speechSynthesis.getVoices();
    const base = locale.toLowerCase().split('-')[0];
    const match =
      voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(base));
    if (match) utter.voice = match;
    utter.onend = () => {
      activeUtterance = null;
      if (onEnd) onEnd();
    };
    utter.onerror = () => {
      activeUtterance = null;
      if (onEnd) onEnd();
    };
    activeUtterance = utter;
    window.speechSynthesis.speak(utter);
    return true;
  };

  WT.stopSpeech = () => {
    activeUtterance = null;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };
})();
