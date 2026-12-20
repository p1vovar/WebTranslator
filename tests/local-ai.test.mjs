import test from 'node:test';
import assert from 'node:assert/strict';

import { PROVIDERS } from '../src/shared/constants.js';
import {
  listLocalModels,
  translateText,
  translateBatch,
  clearTranslationCache
} from '../src/background/translators.js';
import {
  checkBrowserAiStatus,
  translateWithBrowserAi,
  clearBrowserAiCache
} from '../src/offscreen/browser-ai.js';

test('listLocalModels normalizes URLs and parses Ollama, LM Studio, and llama.cpp models', async () => {
  const ollamaModels = await listLocalModels(
    { localLlmBackend: 'ollama', localLlmUrl: 'localhost:11434/api/chat' },
    async (url) => {
      assert.equal(url, 'http://localhost:11434/api/tags');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          models: [
            { name: 'qwen2.5:7b', size: 4700000000 },
            { name: 'gemma3:4b', size: 3300000000 }
          ]
        })
      };
    }
  );
  assert.equal(ollamaModels.length, 2);
  assert.equal(ollamaModels[0].id, 'qwen2.5:7b');
  assert.match(ollamaModels[0].label, /4\.7 ГБ/);

  const lmsModels = await listLocalModels(
    { localLlmBackend: 'lmstudio', localLlmUrl: 'http://localhost:1234/v1' },
    async (url) => {
      assert.equal(url, 'http://localhost:1234/v1/models');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: [{ id: 'qwen2.5-7b-instruct' }]
        })
      };
    }
  );
  assert.deepEqual(lmsModels, [{ id: 'qwen2.5-7b-instruct', label: 'qwen2.5-7b-instruct' }]);

  const llamaModels = await listLocalModels(
    { localLlmBackend: 'llamacpp', localLlmUrl: 'http://127.0.0.1:8080' },
    async (url) => {
      assert.equal(url, 'http://127.0.0.1:8080/v1/models');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: [{ id: 'llama-3.2-3b' }]
        })
      };
    }
  );
  assert.deepEqual(llamaModels, [{ id: 'llama-3.2-3b', label: 'llama-3.2-3b' }]);
});

test('LOCAL_LLM cleans <think>/fences/quotes, detects script language, and translates batches', async () => {
  clearTranslationCache();
  const ollamaSettings = {
    provider: PROVIDERS.LOCAL_LLM,
    localLlmBackend: 'ollama',
    localLlmUrl: 'http://localhost:11434/',
    localLlmModel: 'qwen2.5:7b',
    localLlmTemperature: 0.1,
    localLlmContextPrompt: 'Технический стиль'
  };

  let capturedBody = null;
  const singleRes = await translateText(
    { text: 'Deploy to production', sourceLang: 'auto', targetLang: 'ru' },
    ollamaSettings,
    async (url, opts) => {
      assert.equal(url, 'http://localhost:11434/api/chat');
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          message: { content: '<think>reasoning</think>\n"Развернуть в продакшн"' }
        })
      };
    }
  );
  assert.equal(singleRes.translatedText, 'Развернуть в продакшн');
  assert.equal(singleRes.detectedSourceLang, 'en');
  assert.equal(capturedBody.model, 'qwen2.5:7b');
  assert.equal(capturedBody.stream, false);
  assert.match(capturedBody.messages[0].content, /Технический стиль/);

  // Batch via LM Studio with reasoning + fenced JSON array + script detection
  const lmsSettings = {
    provider: PROVIDERS.LOCAL_LLM,
    localLlmBackend: 'lmstudio',
    localLlmUrl: 'http://localhost:1234',
    localLlmModel: 'gemma-3-4b'
  };
  const batchRes = await translateBatch(
    { texts: ['Привет', 'Привіт', 'こんにちは'], sourceLang: 'auto', targetLang: 'en' },
    lmsSettings,
    async (url) => {
      assert.equal(url, 'http://localhost:1234/v1/chat/completions');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: '<think>ok</think>\n```json\n["Hello", "Hi", "Hello"]\n```'
              }
            }
          ]
        })
      };
    }
  );
  assert.deepEqual(batchRes, [
    { translatedText: 'Hello', detectedSourceLang: 'ru' },
    { translatedText: 'Hi', detectedSourceLang: 'uk' },
    { translatedText: 'Hello', detectedSourceLang: 'ja' }
  ]);
});

test('LOCAL_LLM provides actionable Russian error messages on Ollama 403/404', async () => {
  clearTranslationCache();
  const ollamaSettings = {
    provider: PROVIDERS.LOCAL_LLM,
    localLlmBackend: 'ollama',
    localLlmUrl: 'http://localhost:11434',
    localLlmModel: 'qwen2.5:7b'
  };

  await assert.rejects(
    () =>
      translateText(
        { text: 'Test 403', targetLang: 'ru' },
        ollamaSettings,
        async () => ({ ok: false, status: 403, text: async () => 'Forbidden' })
      ),
    /OLLAMA_ORIGINS/
  );

  await assert.rejects(
    () =>
      translateText(
        { text: 'Test 404', targetLang: 'ru' },
        ollamaSettings,
        async () => ({ ok: false, status: 404, text: async () => 'model not found' })
      ),
    /ollama pull qwen2\.5:7b/
  );
});

test('BROWSER_AI (Chrome Built-in Translator API) works with mock on-device APIs', async () => {
  clearBrowserAiCache();

  const unsupported = await checkBrowserAiStatus({ sourceLang: 'en', targetLang: 'ru' }, {});
  assert.equal(unsupported.supported, false);

  let createCalls = 0;
  let progressPct = -1;
  const env = {
    LanguageDetector: {
      availability: async () => 'available',
      create: async () => ({
        detect: async (txt) => [
          { detectedLanguage: /[а-яё]/i.test(txt) ? 'ru' : 'en', confidence: 0.98 }
        ]
      })
    },
    Translator: {
      availability: async () => 'downloadable',
      create: async ({ sourceLanguage, targetLanguage, monitor }) => {
        createCalls++;
        if (monitor) {
          const listeners = {};
          monitor({
            addEventListener: (ev, cb) => {
              listeners[ev] = cb;
            }
          });
          listeners.downloadprogress?.({ loaded: 0.75 });
        }
        return {
          translate: async (text) => `[${sourceLanguage}->${targetLanguage}:${text}]`
        };
      }
    }
  };

  const status = await checkBrowserAiStatus({ sourceLang: 'en', targetLang: 'ru' }, env);
  assert.equal(status.supported, true);
  assert.equal(status.availability, 'downloadable');
  assert.equal(status.detectorSupported, true);

  const r1 = await translateWithBrowserAi(
    {
      text: 'Hello offline AI',
      sourceLang: 'auto',
      targetLang: 'ru',
      onDownloadProgress: (p) => {
        progressPct = p;
      }
    },
    env
  );
  assert.equal(r1.translatedText, '[en->ru:Hello offline AI]');
  assert.equal(r1.detectedSourceLang, 'en');
  assert.equal(progressPct, 75);

  // Batch translation reuses cached Translator instance
  const batch = await translateWithBrowserAi(
    { texts: ['One', 'Two'], sourceLang: 'en', targetLang: 'ru' },
    env
  );
  assert.equal(createCalls, 1);
  assert.deepEqual(batch, [
    { translatedText: '[en->ru:One]', detectedSourceLang: 'en' },
    { translatedText: '[en->ru:Two]', detectedSourceLang: 'en' }
  ]);
});
