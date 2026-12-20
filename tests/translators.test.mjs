import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PROVIDERS,
  normalizeLangCode,
  getLanguageInfo
} from '../src/shared/constants.js';
import {
  translateText,
  translateBatch,
  clearTranslationCache
} from '../src/background/translators.js';

test('constants helpers normalize language codes and return metadata', () => {
  assert.equal(normalizeLangCode('zh'), 'zh-CN');
  assert.equal(normalizeLangCode('zh-HK'), 'zh-TW');
  assert.equal(normalizeLangCode('EN'), 'en');
  assert.equal(getLanguageInfo('ru').name, 'Русский');
  assert.equal(getLanguageInfo('ru').short, 'RU');
  assert.equal(getLanguageInfo('en').tts, 'en-US');
  assert.equal(getLanguageInfo('auto').name, 'Авто');
});

test('Google Free parses multi-segment translation, phonetics, and dictionary via translateText', async () => {
  clearTranslationCache();
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => [
      [
        ['Привет, ', 'Hello, ', null, null, 1],
        ['мир', 'world', null, null, 1],
        [null, null, 'Privet, mir', 'həˈloʊ wɜːrld']
      ],
      [
        ['noun', ['мир', 'свет', 'вселенная']],
        ['verb', ['приветствовать']]
      ],
      'en'
    ]
  });

  const res = await translateText(
    { text: 'Hello, world', sourceLang: 'auto', targetLang: 'ru', includeDict: true },
    { provider: PROVIDERS.GOOGLE_FREE },
    mockFetch
  );
  assert.equal(res.translatedText, 'Привет, мир');
  assert.equal(res.detectedSourceLang, 'en');
  assert.equal(res.sourcePhonetic, 'həˈloʊ wɜːrld');
  assert.equal(res.targetPhonetic, 'Privet, mir');
  assert.equal(res.dictionary.length, 2);
  assert.equal(res.dictionary[0].pos, 'сущ.');
  assert.deepEqual(res.dictionary[0].terms, ['мир', 'свет', 'вселенная']);
});

test('Google Free splits very long texts cleanly across multiple chunks', async () => {
  clearTranslationCache();
  let calls = 0;
  const paragraph = 'This is a long sentence for chunk splitting. '.repeat(60);
  const longText = `${paragraph}\n\n${paragraph}`;

  const res = await translateText(
    { text: longText, sourceLang: 'en', targetLang: 'ru' },
    { provider: PROVIDERS.GOOGLE_FREE },
    async (_url, opts) => {
      calls++;
      const q = new URLSearchParams(opts.body).get('q');
      assert.ok(q.length <= 4201);
      return {
        ok: true,
        status: 200,
        json: async () => [[[q, q]], null, 'en']
      };
    }
  );
  assert.ok(calls >= 2);
  assert.equal(res.translatedText, longText);
});

test('translateText & translateBatch with Google Free cache, deduplicate, and handle explicit/fallback formats', async () => {
  clearTranslationCache();
  let fetchCalls = 0;

  const mockFetch = async (url, opts) => {
    fetchCalls++;
    if (url.includes('/translate_a/single')) {
      const q = new URLSearchParams(opts.body).get('q');
      return {
        ok: true,
        status: 200,
        json: async () => [[[`[S:${q}]`, q]], null, 'en']
      };
    }
    if (url.includes('/translate_a/t')) {
      const params = new URLSearchParams(opts.body);
      const qs = params.getAll('q');
      if (url.includes('sl=en')) {
        return {
          ok: true,
          status: 200,
          json: async () => qs.map((q) => `[EN:${q}]`)
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => qs.map((q) => [`[RU:${q}]`, 'en'])
      };
    }
    throw new Error('Unexpected URL ' + url);
  };

  const settings = { provider: PROVIDERS.GOOGLE_FREE };

  // Single call + cached repeat
  const r1 = await translateText({ text: 'Hello', sourceLang: 'auto', targetLang: 'ru' }, settings, mockFetch);
  const r2 = await translateText({ text: 'Hello', sourceLang: 'auto', targetLang: 'ru' }, settings, mockFetch);
  assert.equal(r1.translatedText, '[S:Hello]');
  assert.equal(r2.translatedText, '[S:Hello]');
  assert.equal(fetchCalls, 1);

  // Batch with duplicates & previously cached 'Hello'
  const batchRes = await translateBatch(
    { texts: ['Hello', 'World', 'World', '   ', 'Settings'], sourceLang: 'auto', targetLang: 'ru' },
    settings,
    mockFetch
  );
  assert.equal(fetchCalls, 2);
  assert.equal(batchRes[0].translatedText, '[S:Hello]');
  assert.equal(batchRes[1].translatedText, '[RU:World]');
  assert.equal(batchRes[2].translatedText, '[RU:World]');
  assert.equal(batchRes[3].translatedText, '   ');
  assert.equal(batchRes[4].translatedText, '[RU:Settings]');

  // Explicit source language flat array response
  const explicitBatch = await translateBatch(
    { texts: ['Home', 'About'], sourceLang: 'en', targetLang: 'ru' },
    settings,
    mockFetch
  );
  assert.deepEqual(explicitBatch, [
    { translatedText: '[EN:Home]', detectedSourceLang: 'en' },
    { translatedText: '[EN:About]', detectedSourceLang: 'en' }
  ]);
});

test('DeepL, LibreTranslate, and OpenAI providers work with mock fetch', async () => {
  clearTranslationCache();

  await assert.rejects(
    () => translateText({ text: 'Hi', targetLang: 'ru' }, { provider: PROVIDERS.DEEPL, deeplApiKey: '' }),
    /API-ключ DeepL/
  );

  let seenUrl = '';
  const deeplRes = await translateText(
    { text: 'Good morning', sourceLang: 'auto', targetLang: 'ru' },
    { provider: PROVIDERS.DEEPL, deeplApiKey: 'test-key:fx', deeplFreeApi: true },
    async (url) => {
      seenUrl = url;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          translations: [{ text: 'Доброе утро', detected_source_language: 'EN' }]
        })
      };
    }
  );
  assert.equal(seenUrl, 'https://api-free.deepl.com/v2/translate');
  assert.equal(deeplRes.translatedText, 'Доброе утро');
  assert.equal(deeplRes.detectedSourceLang, 'en');

  const libreRes = await translateText(
    { text: 'Thanks', sourceLang: 'en', targetLang: 'ru' },
    { provider: PROVIDERS.LIBRE, libreUrl: 'https://libre.local/translate' },
    async () => ({
      ok: true,
      status: 200,
      json: async () => ({ translatedText: 'Спасибо' })
    })
  );
  assert.equal(libreRes.translatedText, 'Спасибо');

  const openaiBatch = await translateBatch(
    { texts: ['One', 'Two'], sourceLang: 'auto', targetLang: 'ru' },
    {
      provider: PROVIDERS.OPENAI,
      openaiApiKey: 'sk-test',
      openaiUrl: 'https://api.openai.com/v1/chat/completions',
      openaiModel: 'gpt-4o-mini'
    },
    async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '```json\n["Один", "Два"]\n```' } }]
      })
    })
  );
  assert.deepEqual(
    openaiBatch.map((x) => x.translatedText),
    ['Один', 'Два']
  );
});
