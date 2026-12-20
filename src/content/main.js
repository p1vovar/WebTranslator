(() => {
  const WT = (globalThis.__WebTranslator = globalThis.__WebTranslator || {});
  if (WT._mainLoaded) return;
  WT._mainLoaded = true;

  const isTopFrame = (() => {
    try {
      return window === window.top;
    } catch {
      return false;
    }
  })();

  WT.loadSettings().then(() => {
    WT.selectionTranslator.init();
    WT.inputTranslator.init();
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;

    switch (message.type) {
      case WT.MSG.PING:
        if (!isTopFrame) return false;
        sendResponse({ ok: true });
        return false;

      case WT.MSG.SETTINGS_UPDATED:
        if (message.settings) {
          WT.applySettings(message.settings);
        }
        if (isTopFrame) sendResponse({ ok: true });
        return false;

      case WT.MSG.PAGE_TRANSLATE: {
        WT.pageTranslator.translatePage(message.options || {});
        if (isTopFrame) {
          sendResponse({ ok: true, status: WT.pageTranslator.getStatus() });
        }
        return false;
      }

      case WT.MSG.PAGE_RESTORE: {
        const status = WT.pageTranslator.restorePage();
        if (isTopFrame) sendResponse({ ok: true, status });
        return false;
      }

      case WT.MSG.PAGE_TOGGLE: {
        WT.pageTranslator.togglePage();
        if (isTopFrame) {
          sendResponse({ ok: true, status: WT.pageTranslator.getStatus() });
        }
        return false;
      }

      case WT.MSG.PAGE_SET_MODE: {
        WT.pageTranslator.setMode(message.mode);
        if (isTopFrame) {
          sendResponse({ ok: true, status: WT.pageTranslator.getStatus() });
        }
        return false;
      }

      case WT.MSG.PAGE_GET_STATUS:
        if (!isTopFrame) return false;
        sendResponse({ ok: true, status: WT.pageTranslator.getStatus() });
        return false;

      case WT.MSG.SELECTION_TRANSLATE_NOW: {
        const handled = WT.selectionTranslator.translateSelectionNow(
          isTopFrame ? message.text : ''
        );
        if (handled || isTopFrame) {
          sendResponse({ ok: handled });
        }
        return false;
      }

      case WT.MSG.INPUT_TRANSLATE_NOW: {
        const hasEditable = Boolean(WT.domUtils.resolveEditableTarget(document.activeElement));
        if (!hasEditable && !document.hasFocus()) {
          if (isTopFrame) sendResponse({ ok: false, error: 'Поле ввода не в фокусе' });
          return false;
        }
        WT.inputTranslator
          .translateInputNow()
          .then((ok) => sendResponse({ ok }))
          .catch((err) => sendResponse({ ok: false, error: err?.message || 'Ошибка' }));
        return true;
      }

      default:
        return false;
    }
  });
})();
