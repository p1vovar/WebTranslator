import { MSG } from '../shared/constants.js';
import {
  checkBrowserAiStatus,
  translateWithBrowserAi
} from './browser-ai.js';

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.target !== 'offscreen') return false;

  (async () => {
    switch (message.type) {
      case MSG.OFFSCREEN_CHECK_AI: {
        const status = await checkBrowserAiStatus({
          sourceLang: message.sourceLang,
          targetLang: message.targetLang
        });
        return { ok: true, status };
      }

      case MSG.OFFSCREEN_TRANSLATE: {
        const result = await translateWithBrowserAi({
          text: message.text,
          sourceLang: message.sourceLang,
          targetLang: message.targetLang
        });
        return { ok: true, result };
      }

      case MSG.OFFSCREEN_TRANSLATE_BATCH: {
        const results = await translateWithBrowserAi({
          texts: message.texts || [],
          sourceLang: message.sourceLang,
          targetLang: message.targetLang
        });
        return { ok: true, results };
      }

      default:
        return { ok: false, error: 'Unknown offscreen message' };
    }
  })()
    .then((res) => sendResponse(res))
    .catch((err) => {
      sendResponse({ ok: false, error: err?.message || 'Ошибка встроенной нейросети' });
    });

  return true;
});
