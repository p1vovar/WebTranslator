import {
  PROVIDERS,
  LOCAL_LLM_PRESETS,
  normalizeLangCode,
  getLanguageInfo
} from '../shared/constants.js';

const MAX_CACHE_ENTRIES = 2000;
const translationCache = new Map();

function makeCacheKey(provider, sourceLang, targetLang, text, includeDict) {
  return `${provider}|${sourceLang}|${targetLang}|${includeDict ? '1' : '0'}|${text}`;
}

function getCached(key) {
  if (!translationCache.has(key)) return null;
  const val = translationCache.get(key);
  // Refresh LRU recency
  translationCache.delete(key);
  translationCache.set(key, val);
  return val;
}

function setCached(key, val) {
  if (translationCache.has(key)) {
    translationCache.delete(key);
  }
  translationCache.set(key, val);
  if (translationCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = translationCache.keys().next().value;
    translationCache.delete(oldestKey);
  }
}

export function clearTranslationCache() {
  translationCache.clear();
}

function splitLongText(text, maxChars = 4200) {
  if (text.length <= maxChars) return [text];
  const chunks = [];
  let remaining = text;
  while (remaining.length > maxChars) {
    let cut = remaining.lastIndexOf('\n\n', maxChars);
    if (cut < maxChars * 0.4) cut = remaining.lastIndexOf('\n', maxChars);
    if (cut < maxChars * 0.4) cut = remaining.lastIndexOf('. ', maxChars);
    if (cut < maxChars * 0.4) cut = remaining.lastIndexOf(' ', maxChars);
    if (cut <= 0) cut = maxChars;
    else cut += 1;
    chunks.push(remaining.slice(0, cut));
    remaining = remaining.slice(cut);
  }
  if (remaining.length > 0) chunks.push(remaining);
  return chunks;
}

function chunkBatchItems(items, maxItems = 24, maxTotalChars = 3000) {
  const batches = [];
  let current = [];
  let currentChars = 0;

  for (const item of items) {
    const len = item.text.length;
    if (
      current.length > 0 &&
      (current.length >= maxItems || currentChars + len > maxTotalChars)
    ) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(item);
    currentChars += len;
  }

  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}

async function fetchWithRetry(fetchFn, url, options, retries = 1) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetchFn(url, options);
      if (response.ok) return response;
      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      const errText = await response.text().catch(() => '');
      throw new Error(`HTTP ${response.status}${errText ? `: ${errText.slice(0, 180)}` : ''}`);
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

/* ==================== Google Translate (Free) ==================== */

function parseGoogleSingleResponse(data, fallbackSourceLang = 'auto') {
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error('Некорректный ответ Google Translate');
  }

  const translatedParts = [];
  let sourcePhonetic = '';
  let targetPhonetic = '';

  for (const seg of data[0]) {
    if (!Array.isArray(seg)) continue;
    if (typeof seg[0] === 'string') {
      translatedParts.push(seg[0]);
    } else if (seg[0] === null && seg[1] === null) {
      if (typeof seg[2] === 'string' && seg[2]) targetPhonetic = seg[2];
      if (typeof seg[3] === 'string' && seg[3]) sourcePhonetic = seg[3];
    }
  }

  const detectedSourceLang =
    typeof data[2] === 'string' && data[2] ? data[2] : fallbackSourceLang;

  const dictionary = [];
  if (Array.isArray(data[1])) {
    for (const entry of data[1].slice(0, 4)) {
      if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !Array.isArray(entry[1])) {
        continue;
      }
      const terms = entry[1].filter((t) => typeof t === 'string').slice(0, 6);
      if (terms.length > 0) {
        dictionary.push({
          pos: translatePos(entry[0]),
          terms
        });
      }
    }
  }

  return {
    translatedText: translatedParts.join(''),
    detectedSourceLang: normalizeLangCode(detectedSourceLang),
    sourcePhonetic,
    targetPhonetic,
    dictionary
  };
}

function translatePos(pos) {
  const map = {
    noun: 'сущ.',
    verb: 'гл.',
    adjective: 'прил.',
    adverb: 'нареч.',
    pronoun: 'мест.',
    preposition: 'предл.',
    conjunction: 'союз',
    interjection: 'межд.',
    abbreviation: 'сокр.',
    article: 'арт.'
  };
  return map[pos.toLowerCase()] || pos;
}

async function translateSingleGoogle(text, sourceLang, targetLang, includeDict, fetchFn) {
  const sl = normalizeLangCode(sourceLang || 'auto');
  const tl = normalizeLangCode(targetLang || 'ru');
  const chunks = splitLongText(text, 4200);

  if (chunks.length === 1) {
    const dtParams = includeDict && text.trim().length <= 80
      ? '&dt=t&dt=bd&dt=rm'
      : '&dt=t&dt=rm';
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}${dtParams}`;
    const res = await fetchWithRetry(fetchFn, url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: new URLSearchParams({ q: text }).toString()
    });
    const data = await res.json();
    return parseGoogleSingleResponse(data, sl);
  }

  const results = [];
  let detected = sl;
  for (const chunk of chunks) {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t`;
    const res = await fetchWithRetry(fetchFn, url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: new URLSearchParams({ q: chunk }).toString()
    });
    const data = await res.json();
    const parsed = parseGoogleSingleResponse(data, sl);
    results.push(parsed.translatedText);
    if (detected === 'auto' && parsed.detectedSourceLang && parsed.detectedSourceLang !== 'auto') {
      detected = parsed.detectedSourceLang;
    }
  }

  return {
    translatedText: results.join(''),
    detectedSourceLang: detected,
    sourcePhonetic: '',
    targetPhonetic: '',
    dictionary: []
  };
}

function parseGoogleBatchResponse(data, expectedCount, fallbackSourceLang = 'auto') {
  if (!Array.isArray(data) || data.length !== expectedCount) {
    return null;
  }
  return data.map((item) => {
    if (Array.isArray(item) && typeof item[0] === 'string') {
      return {
        translatedText: item[0],
        detectedSourceLang: normalizeLangCode(item[1] || fallbackSourceLang)
      };
    }
    if (typeof item === 'string') {
      return {
        translatedText: item,
        detectedSourceLang: normalizeLangCode(fallbackSourceLang)
      };
    }
    return null;
  });
}

async function translateBatchGoogle(texts, sourceLang, targetLang, fetchFn) {
  const sl = normalizeLangCode(sourceLang || 'auto');
  const tl = normalizeLangCode(targetLang || 'ru');
  const params = new URLSearchParams();
  for (const t of texts) {
    params.append('q', t);
  }

  try {
    const url = `https://translate.googleapis.com/translate_a/t?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}`;
    const res = await fetchWithRetry(fetchFn, url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: params.toString()
    });
    const data = await res.json();
    const parsed = parseGoogleBatchResponse(data, texts.length, sl);
    if (parsed && parsed.every(Boolean)) {
      return parsed;
    }
  } catch {
    // Fall back to individual requests below
  }

  // Fallback: individual requests with small concurrency
  return mapWithConcurrency(texts, 3, async (text) => {
    const single = await translateSingleGoogle(text, sl, tl, false, fetchFn);
    return {
      translatedText: single.translatedText,
      detectedSourceLang: single.detectedSourceLang
    };
  });
}

/* ==================== DeepL API ==================== */

function toDeepLLang(code, isTarget = false) {
  const norm = normalizeLangCode(code);
  if (norm === 'auto') return undefined;
  const upper = norm.toUpperCase();
  if (upper === 'ZH-CN') return isTarget ? 'ZH-HANS' : 'ZH';
  if (upper === 'ZH-TW') return isTarget ? 'ZH-HANT' : 'ZH';
  if (upper === 'PT' && isTarget) return 'PT-PT';
  return upper.split('-')[0];
}

async function translateDeepL(texts, sourceLang, targetLang, settings, fetchFn) {
  const apiKey = (settings.deeplApiKey || '').trim();
  if (!apiKey) {
    throw new Error('Не указан API-ключ DeepL. Добавьте его в настройках расширения.');
  }
  const isFree = settings.deeplFreeApi || apiKey.endsWith(':fx');
  const endpoint = isFree
    ? 'https://api-free.deepl.com/v2/translate'
    : 'https://api.deepl.com/v2/translate';

  const payload = {
    text: texts,
    target_lang: toDeepLLang(targetLang, true)
  };
  const src = toDeepLLang(sourceLang, false);
  if (src) payload.source_lang = src;

  const res = await fetchWithRetry(fetchFn, endpoint, {
    method: 'POST',
    headers: {
      Authorization: `DeepL-Auth-Key ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const data = await res.json();
  if (!data || !Array.isArray(data.translations)) {
    throw new Error('Некорректный ответ DeepL API');
  }
  return data.translations.map((tr) => ({
    translatedText: tr.text || '',
    detectedSourceLang: normalizeLangCode(tr.detected_source_language || sourceLang || 'auto')
  }));
}

/* ==================== LibreTranslate ==================== */

function toLibreLang(code) {
  const norm = normalizeLangCode(code);
  if (norm === 'auto') return 'auto';
  if (norm === 'zh-CN' || norm === 'zh-TW') return 'zh';
  return norm.split('-')[0];
}

async function translateLibreSingle(text, sourceLang, targetLang, settings, fetchFn) {
  const endpoint = (settings.libreUrl || 'https://libretranslate.com/translate').trim();
  const body = {
    q: text,
    source: toLibreLang(sourceLang),
    target: toLibreLang(targetLang),
    format: 'text'
  };
  if (settings.libreApiKey && settings.libreApiKey.trim()) {
    body.api_key = settings.libreApiKey.trim();
  }

  const res = await fetchWithRetry(fetchFn, endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  const data = await res.json();
  if (!data || typeof data.translatedText !== 'string') {
    throw new Error(data?.error || 'Некорректный ответ LibreTranslate');
  }
  return {
    translatedText: data.translatedText,
    detectedSourceLang: normalizeLangCode(data.detectedLanguage?.language || sourceLang || 'auto')
  };
}

/* ==================== OpenAI-Compatible API ==================== */

async function translateOpenAISingle(text, sourceLang, targetLang, settings, fetchFn) {
  const apiKey = (settings.openaiApiKey || '').trim();
  if (!apiKey) {
    throw new Error('Не указан API-ключ для OpenAI-совместимого провайдера.');
  }
  const endpoint = (settings.openaiUrl || 'https://api.openai.com/v1/chat/completions').trim();
  const model = (settings.openaiModel || 'gpt-4o-mini').trim();
  const targetName = getLanguageInfo(targetLang).name;
  const sourceHint =
    sourceLang && sourceLang !== 'auto'
      ? `from ${getLanguageInfo(sourceLang).name} (${sourceLang})`
      : 'from its detected language';

  const res = await fetchWithRetry(fetchFn, endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      messages: [
        {
          role: 'system',
          content: `You are a professional translator. Translate the user's text ${sourceHint} into ${targetName} (${targetLang}). Return ONLY the translated text without explanations, quotes, or markdown wrappers. Preserve line breaks and formatting.`
        },
        {
          role: 'user',
          content: text
        }
      ]
    })
  });

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') {
    throw new Error(data?.error?.message || 'Некорректный ответ LLM API');
  }
  return {
    translatedText: content.trim(),
    detectedSourceLang: normalizeLangCode(sourceLang || 'auto')
  };
}

async function translateOpenAIBatch(texts, sourceLang, targetLang, settings, fetchFn) {
  if (texts.length === 1) {
    return [await translateOpenAISingle(texts[0], sourceLang, targetLang, settings, fetchFn)];
  }
  const apiKey = (settings.openaiApiKey || '').trim();
  if (!apiKey) {
    throw new Error('Не указан API-ключ для OpenAI-совместимого провайдера.');
  }
  const endpoint = (settings.openaiUrl || 'https://api.openai.com/v1/chat/completions').trim();
  const model = (settings.openaiModel || 'gpt-4o-mini').trim();
  const targetName = getLanguageInfo(targetLang).name;

  try {
    const res = await fetchWithRetry(fetchFn, endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [
          {
            role: 'system',
            content: `Translate each string in the input JSON array into ${targetName} (${targetLang}). Return ONLY a valid JSON array of strings of the exact same length and order. No markdown fences or commentary.`
          },
          {
            role: 'user',
            content: JSON.stringify(texts)
          }
        ]
      })
    });
    const data = await res.json();
    let content = data?.choices?.[0]?.message?.content || '';
    content = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    const parsed = JSON.parse(content);
    if (Array.isArray(parsed) && parsed.length === texts.length) {
      return parsed.map((t) => ({
        translatedText: String(t ?? ''),
        detectedSourceLang: normalizeLangCode(sourceLang || 'auto')
      }));
    }
  } catch {
    // Fall back to individual translation below
  }

  return mapWithConcurrency(texts, 3, (t) =>
    translateOpenAISingle(t, sourceLang, targetLang, settings, fetchFn)
  );
}

/* ==================== Local Neural Network (Ollama / LM Studio / llama.cpp) ==================== */

function detectScriptLanguage(text) {
  if (!text || typeof text !== 'string') return 'auto';
  const sample = text.slice(0, 600);
  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(sample)) return 'ja';
  if (/[\uAC00-\uD7AF\u1100-\u11FF]/.test(sample)) return 'ko';
  if (/[\u4E00-\u9FFF]/.test(sample)) return 'zh-CN';
  if (/[\u0600-\u06FF]/.test(sample)) return 'ar';
  if (/[\u0590-\u05FF]/.test(sample)) return 'he';
  if (/[\u0370-\u03FF]/.test(sample)) return 'el';
  if (/[\u0900-\u097F]/.test(sample)) return 'hi';
  if (/[\u0E00-\u0E7F]/.test(sample)) return 'th';
  if (/[\u10A0-\u10FF]/.test(sample)) return 'ka';
  if (/[\u0530-\u058F]/.test(sample)) return 'hy';
  if (/[\u0400-\u04FF]/.test(sample)) {
    if (/[іїєґІЇЄҐ]/.test(sample)) return 'uk';
    if (/[ўЎ]/.test(sample)) return 'be';
    if (/[әғқңөұүһіӘҒҚҢӨҰҮҺІ]/.test(sample)) return 'kk';
    return 'ru';
  }
  if (/[A-Za-z]/.test(sample)) return 'en';
  return 'auto';
}

function cleanLlmTranslation(raw, originalText = '') {
  if (typeof raw !== 'string') return '';
  let out = raw;
  // Strip reasoning blocks emitted by local reasoning models (DeepSeek-R1, Qwen3, etc.)
  out = out.replace(/<think>[\s\S]*?<\/think>/gi, '');
  if (/<think>/i.test(out)) {
    out = out.replace(/<think>[\s\S]*$/i, '');
  }
  out = out.trim();
  // Unwrap accidental markdown fences
  const fenceMatch = out.match(/^```(?:\w+)?\s*\n?([\s\S]*?)\n?```$/);
  if (fenceMatch) {
    out = fenceMatch[1].trim();
  }
  // Unwrap accidental surrounding quotes when the input wasn't quoted
  const origTrimmed = String(originalText || '').trim();
  if (
    out.length >= 2 &&
    ((out.startsWith('"') && out.endsWith('"') && !origTrimmed.startsWith('"')) ||
      (out.startsWith('«') && out.endsWith('»') && !origTrimmed.startsWith('«')))
  ) {
    out = out.slice(1, -1).trim();
  }
  return out;
}

function resolveLocalLlmEndpoints(backend = 'ollama', rawUrl = '') {
  const preset = LOCAL_LLM_PRESETS[backend] || LOCAL_LLM_PRESETS.ollama;
  let url = String(rawUrl || preset.defaultUrl).trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(url)) {
    url = `http://${url}`;
  }

  const isOllamaProtocol =
    backend === 'ollama' || /\/api\/(chat|generate|tags)$/i.test(url);

  if (isOllamaProtocol) {
    const base = url
      .replace(/\/api\/(chat|generate|tags)$/i, '')
      .replace(/\/v1\/(chat\/completions|models)$/i, '')
      .replace(/\/v1$/i, '')
      .replace(/\/+$/, '');
    return {
      protocol: 'ollama',
      baseUrl: base,
      chatUrl: `${base}/api/chat`,
      modelsUrl: `${base}/api/tags`
    };
  }

  if (/\/chat\/completions$/i.test(url)) {
    return {
      protocol: 'openai',
      baseUrl: url.replace(/\/chat\/completions$/i, ''),
      chatUrl: url,
      modelsUrl: url.replace(/\/chat\/completions$/i, '/models')
    };
  }

  if (/\/v1$/i.test(url)) {
    return {
      protocol: 'openai',
      baseUrl: url,
      chatUrl: `${url}/chat/completions`,
      modelsUrl: `${url}/models`
    };
  }

  return {
    protocol: 'openai',
    baseUrl: url,
    chatUrl: `${url}/v1/chat/completions`,
    modelsUrl: `${url}/v1/models`
  };
}

async function fetchWithTimeout(fetchFn, url, options, timeoutMs = 60000) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer = null;
  if (controller && timeoutMs > 0) {
    timer = setTimeout(() => controller.abort(), timeoutMs);
  }
  try {
    return await fetchFn(url, controller ? { ...options, signal: controller.signal } : options);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function formatLocalLlmError(err, status, bodyText, endpoints, model, timeoutMs) {
  if (err && (err.name === 'AbortError' || /abort/i.test(err.message || ''))) {
    const sec = Math.round((timeoutMs || 60000) / 1000);
    return new Error(
      `Превышено время ожидания ответа от локальной нейросети (${sec} с). Попробуйте более лёгкую модель или увеличьте таймаут в настройках.`
    );
  }
  if (status === 403 && endpoints.protocol === 'ollama') {
    return new Error(
      'Ollama отклонила запрос (403 Forbidden). Разрешите доступ расширениям браузера: выполните в PowerShell `setx OLLAMA_ORIGINS "*"` и перезапустите Ollama.'
    );
  }
  if (status === 404 && endpoints.protocol === 'ollama') {
    return new Error(
      `Модель «${model}» не найдена в Ollama. Скачайте её командой «ollama pull ${model}» или выберите установленную модель в настройках.`
    );
  }
  if (status) {
    const snippet = bodyText ? `: ${bodyText.slice(0, 180)}` : '';
    return new Error(`Локальный сервер вернул ошибку HTTP ${status}${snippet}`);
  }
  return new Error(
    `Не удалось подключиться к локальной нейросети (${endpoints.baseUrl}). Убедитесь, что сервер (Ollama / LM Studio / llama.cpp) запущен.`
  );
}

export async function listLocalModels(settings, fetchFn = fetch) {
  const backend = settings.localLlmBackend || 'ollama';
  const endpoints = resolveLocalLlmEndpoints(backend, settings.localLlmUrl);
  const headers = {};
  if (settings.localLlmApiKey && settings.localLlmApiKey.trim()) {
    headers.Authorization = `Bearer ${settings.localLlmApiKey.trim()}`;
  }

  let res;
  try {
    res = await fetchWithTimeout(fetchFn, endpoints.modelsUrl, { method: 'GET', headers }, 6000);
  } catch (err) {
    throw formatLocalLlmError(err, 0, '', endpoints, settings.localLlmModel, 6000);
  }

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    throw formatLocalLlmError(null, res.status, bodyText, endpoints, settings.localLlmModel, 6000);
  }

  const data = await res.json();
  if (endpoints.protocol === 'ollama' && Array.isArray(data?.models)) {
    return data.models.map((m) => {
      const gb = typeof m.size === 'number' ? ` (${(m.size / 1e9).toFixed(1)} ГБ)` : '';
      return { id: m.name, label: `${m.name}${gb}` };
    });
  }

  if (Array.isArray(data?.data)) {
    return data.data
      .filter((m) => m && typeof m.id === 'string')
      .map((m) => ({ id: m.id, label: m.id }));
  }

  if (Array.isArray(data?.models)) {
    return data.models
      .map((m) => (typeof m === 'string' ? { id: m, label: m } : { id: m.id || m.name, label: m.id || m.name }))
      .filter((m) => m.id);
  }

  return [];
}

async function callLocalLlmChat(messages, settings, fetchFn) {
  const backend = settings.localLlmBackend || 'ollama';
  const endpoints = resolveLocalLlmEndpoints(backend, settings.localLlmUrl);
  const model = (settings.localLlmModel || LOCAL_LLM_PRESETS[backend]?.defaultModel || 'qwen2.5:7b').trim();
  const temperature = Number.isFinite(Number(settings.localLlmTemperature))
    ? Number(settings.localLlmTemperature)
    : 0.1;
  const timeoutMs = Math.max(5000, Number(settings.localLlmTimeoutMs) || 60000);

  const headers = { 'Content-Type': 'application/json' };
  if (settings.localLlmApiKey && settings.localLlmApiKey.trim()) {
    headers.Authorization = `Bearer ${settings.localLlmApiKey.trim()}`;
  }

  const body =
    endpoints.protocol === 'ollama'
      ? {
          model,
          stream: false,
          options: { temperature },
          messages
        }
      : {
          model,
          temperature,
          stream: false,
          messages
        };

  let res;
  try {
    res = await fetchWithTimeout(
      fetchFn,
      endpoints.chatUrl,
      { method: 'POST', headers, body: JSON.stringify(body) },
      timeoutMs
    );
  } catch (err) {
    throw formatLocalLlmError(err, 0, '', endpoints, model, timeoutMs);
  }

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    throw formatLocalLlmError(null, res.status, bodyText, endpoints, model, timeoutMs);
  }

  const data = await res.json();
  const content =
    endpoints.protocol === 'ollama'
      ? data?.message?.content ?? data?.response
      : data?.choices?.[0]?.message?.content;

  if (typeof content !== 'string') {
    throw new Error(data?.error?.message || data?.error || 'Локальная нейросеть вернула пустой ответ');
  }
  return content;
}

async function translateLocalLlmSingle(text, sourceLang, targetLang, settings, fetchFn) {
  const targetName = getLanguageInfo(targetLang).name;
  const sourceHint =
    sourceLang && sourceLang !== 'auto'
      ? `from ${getLanguageInfo(sourceLang).name} (${sourceLang})`
      : 'from its detected language';
  const extraContext = (settings.localLlmContextPrompt || '').trim();
  const extraLine = extraContext ? ` Additional instructions: ${extraContext}` : '';

  const chunks = splitLongText(text, 2800);
  const translatedParts = [];

  for (const chunk of chunks) {
    const raw = await callLocalLlmChat(
      [
        {
          role: 'system',
          content: `You are a precise translator. Translate the user's text ${sourceHint} into ${targetName} (${targetLang}). Output ONLY the translated text with no explanations, prefixes, or markdown fences. Preserve line breaks and punctuation.${extraLine}`
        },
        {
          role: 'user',
          content: chunk
        }
      ],
      settings,
      fetchFn
    );
    translatedParts.push(cleanLlmTranslation(raw, chunk));
  }

  const detected =
    sourceLang && sourceLang !== 'auto'
      ? normalizeLangCode(sourceLang)
      : detectScriptLanguage(text);

  return {
    translatedText: translatedParts.join(''),
    detectedSourceLang: detected
  };
}

function extractJsonArrayFromLlm(raw) {
  const cleaned = cleanLlmTranslation(raw);
  try {
    const direct = JSON.parse(cleaned);
    if (Array.isArray(direct)) return direct;
  } catch {
    // Try extracting the outermost [...] slice
  }
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(cleaned.slice(start, end + 1));
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return null;
    }
  }
  return null;
}

async function translateLocalLlmBatch(texts, sourceLang, targetLang, settings, fetchFn) {
  if (texts.length === 1) {
    return [await translateLocalLlmSingle(texts[0], sourceLang, targetLang, settings, fetchFn)];
  }

  const targetName = getLanguageInfo(targetLang).name;
  const extraContext = (settings.localLlmContextPrompt || '').trim();
  const extraLine = extraContext ? ` Additional instructions: ${extraContext}` : '';

  try {
    const raw = await callLocalLlmChat(
      [
        {
          role: 'system',
          content: `Translate each string in the provided JSON array into ${targetName} (${targetLang}). Return ONLY a valid JSON array of translated strings with the exact same length and order. No commentary or markdown.${extraLine}`
        },
        {
          role: 'user',
          content: JSON.stringify(texts)
        }
      ],
      settings,
      fetchFn
    );
    const parsed = extractJsonArrayFromLlm(raw);
    if (Array.isArray(parsed) && parsed.length === texts.length) {
      return parsed.map((t, idx) => ({
        translatedText: String(t ?? ''),
        detectedSourceLang:
          sourceLang && sourceLang !== 'auto'
            ? normalizeLangCode(sourceLang)
            : detectScriptLanguage(texts[idx])
      }));
    }
  } catch (err) {
    // Re-throw fatal connection / auth / model-not-found errors immediately instead of retrying each item
    if (/403|404|Не удалось подключиться|Превышено время ожидания/.test(err?.message || '')) {
      throw err;
    }
  }

  // Fallback: translate sequentially (local models process 1 request at a time)
  const results = [];
  for (const t of texts) {
    results.push(await translateLocalLlmSingle(t, sourceLang, targetLang, settings, fetchFn));
  }
  return results;
}

/* ==================== Helpers & Public API ==================== */

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = [];
  for (let i = 0; i < Math.min(limit, items.length); i++) {
    workers.push(runWorker());
  }
  await Promise.all(workers);
  return results;
}

export async function translateText(
  { text, sourceLang = 'auto', targetLang = 'ru', includeDict = false },
  settings,
  fetchFn = fetch,
  extra = {}
) {
  if (!text || !text.trim()) {
    return {
      translatedText: text || '',
      detectedSourceLang: normalizeLangCode(sourceLang),
      sourcePhonetic: '',
      targetPhonetic: '',
      dictionary: []
    };
  }

  const provider = settings.provider || PROVIDERS.GOOGLE_FREE;
  const sl = normalizeLangCode(sourceLang);
  const tl = normalizeLangCode(targetLang);

  if (sl !== 'auto' && sl === tl) {
    return {
      translatedText: text,
      detectedSourceLang: sl,
      sourcePhonetic: '',
      targetPhonetic: '',
      dictionary: []
    };
  }

  const cacheKey = makeCacheKey(provider, sl, tl, text, includeDict);
  const cached = getCached(cacheKey);
  if (cached) return cached;

  let result;
  switch (provider) {
    case PROVIDERS.LOCAL_LLM: {
      const item = await translateLocalLlmSingle(text, sl, tl, settings, fetchFn);
      result = { ...item, sourcePhonetic: '', targetPhonetic: '', dictionary: [] };
      break;
    }
    case PROVIDERS.BROWSER_AI: {
      if (typeof extra.browserAiTranslate !== 'function') {
        throw new Error('Встроенная нейросеть браузера недоступна в текущем контексте.');
      }
      const item = await extra.browserAiTranslate({ text, sourceLang: sl, targetLang: tl });
      result = { ...item, sourcePhonetic: '', targetPhonetic: '', dictionary: [] };
      break;
    }
    case PROVIDERS.DEEPL: {
      const [item] = await translateDeepL([text], sl, tl, settings, fetchFn);
      result = { ...item, sourcePhonetic: '', targetPhonetic: '', dictionary: [] };
      break;
    }
    case PROVIDERS.LIBRE: {
      const item = await translateLibreSingle(text, sl, tl, settings, fetchFn);
      result = { ...item, sourcePhonetic: '', targetPhonetic: '', dictionary: [] };
      break;
    }
    case PROVIDERS.OPENAI: {
      const item = await translateOpenAISingle(text, sl, tl, settings, fetchFn);
      const detected =
        item.detectedSourceLang && item.detectedSourceLang !== 'auto'
          ? item.detectedSourceLang
          : detectScriptLanguage(text);
      result = {
        ...item,
        translatedText: cleanLlmTranslation(item.translatedText, text),
        detectedSourceLang: detected,
        sourcePhonetic: '',
        targetPhonetic: '',
        dictionary: []
      };
      break;
    }
    case PROVIDERS.GOOGLE_FREE:
    default: {
      result = await translateSingleGoogle(text, sl, tl, includeDict, fetchFn);
      break;
    }
  }

  setCached(cacheKey, result);
  return result;
}

export async function translateBatch(
  { texts, sourceLang = 'auto', targetLang = 'ru' },
  settings,
  fetchFn = fetch,
  extra = {}
) {
  if (!Array.isArray(texts) || texts.length === 0) {
    return [];
  }

  const provider = settings.provider || PROVIDERS.GOOGLE_FREE;
  const sl = normalizeLangCode(sourceLang);
  const tl = normalizeLangCode(targetLang);

  if (sl !== 'auto' && sl === tl) {
    return texts.map((text) => ({ translatedText: text, detectedSourceLang: sl }));
  }

  const results = new Array(texts.length);
  const uniqueMissingMap = new Map(); // text -> list of original indices

  for (let i = 0; i < texts.length; i++) {
    const raw = texts[i];
    if (!raw || !raw.trim()) {
      results[i] = { translatedText: raw || '', detectedSourceLang: sl };
      continue;
    }
    const key = makeCacheKey(provider, sl, tl, raw, false);
    const cached = getCached(key);
    if (cached) {
      results[i] = {
        translatedText: cached.translatedText,
        detectedSourceLang: cached.detectedSourceLang
      };
      continue;
    }
    if (!uniqueMissingMap.has(raw)) {
      uniqueMissingMap.set(raw, []);
    }
    uniqueMissingMap.get(raw).push(i);
  }

  const missingEntries = Array.from(uniqueMissingMap.entries()).map(([text, indices]) => ({
    text,
    indices
  }));

  if (missingEntries.length === 0) {
    return results;
  }

  const maxItems =
    provider === PROVIDERS.LOCAL_LLM
      ? 8
      : provider === PROVIDERS.OPENAI
        ? 12
        : 24;
  const maxChars =
    provider === PROVIDERS.LOCAL_LLM
      ? 1400
      : provider === PROVIDERS.OPENAI
        ? 2400
        : 3000;
  const concurrency =
    provider === PROVIDERS.LOCAL_LLM || provider === PROVIDERS.BROWSER_AI ? 1 : 3;
  const batches = chunkBatchItems(missingEntries, maxItems, maxChars);

  await mapWithConcurrency(batches, concurrency, async (batch) => {
    const batchTexts = batch.map((b) => b.text);
    let translatedList;

    switch (provider) {
      case PROVIDERS.LOCAL_LLM:
        translatedList = await translateLocalLlmBatch(batchTexts, sl, tl, settings, fetchFn);
        break;
      case PROVIDERS.BROWSER_AI:
        if (typeof extra.browserAiTranslateBatch !== 'function') {
          throw new Error('Встроенная нейросеть браузера недоступна в текущем контексте.');
        }
        translatedList = await extra.browserAiTranslateBatch({
          texts: batchTexts,
          sourceLang: sl,
          targetLang: tl
        });
        break;
      case PROVIDERS.DEEPL:
        translatedList = await translateDeepL(batchTexts, sl, tl, settings, fetchFn);
        break;
      case PROVIDERS.LIBRE:
        translatedList = await mapWithConcurrency(batchTexts, 3, (t) =>
          translateLibreSingle(t, sl, tl, settings, fetchFn)
        );
        break;
      case PROVIDERS.OPENAI:
        translatedList = await translateOpenAIBatch(batchTexts, sl, tl, settings, fetchFn);
        break;
      case PROVIDERS.GOOGLE_FREE:
      default:
        translatedList = await translateBatchGoogle(batchTexts, sl, tl, fetchFn);
        break;
    }

    batch.forEach((entry, idx) => {
      const translated = translatedList[idx] || {
        translatedText: entry.text,
        detectedSourceLang: sl
      };
      const key = makeCacheKey(provider, sl, tl, entry.text, false);
      setCached(key, {
        ...translated,
        sourcePhonetic: '',
        targetPhonetic: '',
        dictionary: []
      });
      for (const origIdx of entry.indices) {
        results[origIdx] = translated;
      }
    });
  });

  return results;
}
