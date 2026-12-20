import { normalizeLangCode } from '../shared/constants.js';

const translatorCache = new Map();
let detectorPromise = null;

function toBrowserAiLang(code) {
  const norm = normalizeLangCode(code);
  if (norm === 'auto') return 'auto';
  if (norm === 'zh-CN') return 'zh';
  if (norm === 'zh-TW') return 'zh-Hant';
  return norm.split('-')[0];
}

function fallbackDetectScript(text) {
  if (!text) return 'en';
  const sample = text.slice(0, 600);
  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(sample)) return 'ja';
  if (/[\uAC00-\uD7AF\u1100-\u11FF]/.test(sample)) return 'ko';
  if (/[\u4E00-\u9FFF]/.test(sample)) return 'zh';
  if (/[\u0600-\u06FF]/.test(sample)) return 'ar';
  if (/[\u0590-\u05FF]/.test(sample)) return 'he';
  if (/[\u0370-\u03FF]/.test(sample)) return 'el';
  if (/[\u0900-\u097F]/.test(sample)) return 'hi';
  if (/[\u0E00-\u0E7F]/.test(sample)) return 'th';
  if (/[\u0400-\u04FF]/.test(sample)) {
    if (/[іїєґІЇЄҐ]/.test(sample)) return 'uk';
    return 'ru';
  }
  return 'en';
}

function getTranslatorApi(env = globalThis) {
  if (
    env &&
    env.Translator &&
    (typeof env.Translator === 'function' || typeof env.Translator === 'object') &&
    typeof env.Translator.create === 'function'
  ) {
    return env.Translator;
  }
  if (env?.ai?.translator && typeof env.ai.translator.create === 'function') {
    return env.ai.translator;
  }
  return null;
}

function getDetectorApi(env = globalThis) {
  if (
    env &&
    env.LanguageDetector &&
    (typeof env.LanguageDetector === 'function' || typeof env.LanguageDetector === 'object') &&
    typeof env.LanguageDetector.create === 'function'
  ) {
    return env.LanguageDetector;
  }
  if (env?.ai?.languageDetector && typeof env.ai.languageDetector.create === 'function') {
    return env.ai.languageDetector;
  }
  return null;
}

async function detectLanguageWithBrowserAi(text, env = globalThis) {
  const api = getDetectorApi(env);
  if (api) {
    try {
      if (!detectorPromise) {
        const avail =
          typeof api.availability === 'function' ? await api.availability() : 'available';
        if (avail !== 'unavailable' && avail !== 'no') {
          detectorPromise = api.create();
        }
      }
      if (detectorPromise) {
        const detector = await detectorPromise;
        const results = await detector.detect(text.slice(0, 1000));
        const top = Array.isArray(results) ? results[0] : null;
        if (top && top.detectedLanguage && top.detectedLanguage !== 'und' && (top.confidence ?? 1) >= 0.25) {
          return toBrowserAiLang(top.detectedLanguage);
        }
      }
    } catch {
      detectorPromise = null;
    }
  }
  return fallbackDetectScript(text);
}

async function getOrCreateTranslator(sourceLanguage, targetLanguage, onDownloadProgress, env = globalThis) {
  const api = getTranslatorApi(env);
  if (!api) {
    throw new Error(
      'Встроенная нейросеть браузера (Chrome Translator API) недоступна в этом браузере. Используйте Chrome 138+ или выберите провайдер «Локальная нейросеть (Ollama / LM Studio)».'
    );
  }

  const key = `${sourceLanguage}->${targetLanguage}`;
  if (translatorCache.has(key)) {
    return translatorCache.get(key);
  }

  if (typeof api.availability === 'function') {
    const avail = await api.availability({ sourceLanguage, targetLanguage });
    if (avail === 'unavailable' || avail === 'no') {
      throw new Error(
        `Встроенная нейросеть браузера не поддерживает языковую пару ${sourceLanguage} → ${targetLanguage}.`
      );
    }
  }

  try {
    const createOpts = { sourceLanguage, targetLanguage };
    if (typeof onDownloadProgress === 'function') {
      createOpts.monitor = (m) => {
        m.addEventListener?.('downloadprogress', (e) => {
          const pct =
            typeof e.loaded === 'number' && typeof e.total === 'number' && e.total > 0
              ? Math.round((e.loaded / e.total) * 100)
              : typeof e.loaded === 'number' && e.loaded <= 1
                ? Math.round(e.loaded * 100)
                : 0;
          onDownloadProgress(pct);
        });
      };
    }
    const instance = await api.create(createOpts);
    translatorCache.set(key, instance);
    return instance;
  } catch (err) {
    const msg = err?.message || String(err || '');
    if (/user activation|gesture|NotAllowedError/i.test(msg)) {
      throw new Error(
        `Языковой пакет (${sourceLanguage} → ${targetLanguage}) ещё не загружен. Откройте «Настройки» и нажмите «Проверить / загрузить модель» для первичной загрузки.`
      );
    }
    throw new Error(`Ошибка встроенной нейросети браузера: ${msg}`);
  }
}

export function clearBrowserAiCache() {
  for (const instance of translatorCache.values()) {
    try {
      instance?.destroy?.();
    } catch {
      // Ignore
    }
  }
  translatorCache.clear();
  detectorPromise = null;
}

export async function checkBrowserAiStatus({ sourceLang = 'en', targetLang = 'ru' } = {}, env = globalThis) {
  const api = getTranslatorApi(env);
  if (!api) {
    return {
      supported: false,
      availability: 'unsupported',
      detectorSupported: false,
      message:
        'Встроенный AI Translator API не обнаружен в этом браузере. Требуется Chrome 138+ (или включите флаг chrome://flags/#translation-api) либо выберите локальный сервер Ollama / LM Studio.'
    };
  }

  const sl = toBrowserAiLang(sourceLang === 'auto' ? (targetLang === 'en' ? 'ru' : 'en') : sourceLang);
  const tl = toBrowserAiLang(targetLang);

  let availability = 'unknown';
  try {
    if (typeof api.availability === 'function') {
      availability = await api.availability({ sourceLanguage: sl, targetLanguage: tl });
    } else if (typeof api.capabilities === 'function') {
      const caps = await api.capabilities();
      availability = caps?.languagePairAvailable?.(sl, tl) || 'unknown';
    }
  } catch {
    availability = 'unavailable';
  }

  return {
    supported: true,
    availability,
    detectorSupported: Boolean(getDetectorApi(env)),
    pair: `${sl} → ${tl}`
  };
}

export async function translateWithBrowserAi(
  { text, texts, sourceLang = 'auto', targetLang = 'ru', onDownloadProgress },
  env = globalThis
) {
  if (Array.isArray(texts)) {
    const results = [];
    for (const item of texts) {
      results.push(
        await translateWithBrowserAi({ text: item, sourceLang, targetLang, onDownloadProgress }, env)
      );
    }
    return results;
  }

  if (!text || !text.trim()) {
    return { translatedText: text || '', detectedSourceLang: normalizeLangCode(sourceLang) };
  }

  const tl = toBrowserAiLang(targetLang);
  let sl = toBrowserAiLang(sourceLang);
  if (sl === 'auto') {
    sl = await detectLanguageWithBrowserAi(text, env);
  }

  if (sl === tl) {
    return {
      translatedText: text,
      detectedSourceLang: normalizeLangCode(sl)
    };
  }

  const translator = await getOrCreateTranslator(sl, tl, onDownloadProgress, env);
  const translatedText = await translator.translate(text);

  return {
    translatedText: String(translatedText ?? ''),
    detectedSourceLang: normalizeLangCode(sl)
  };
}
