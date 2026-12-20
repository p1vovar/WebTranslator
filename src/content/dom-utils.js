(() => {
  const WT = (globalThis.__WebTranslator = globalThis.__WebTranslator || {});
  if (WT._domUtilsLoaded) return;
  WT._domUtilsLoaded = true;

  const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'TEMPLATE',
    'TEXTAREA',
    'INPUT',
    'SELECT',
    'OPTION',
    'CODE',
    'PRE',
    'KBD',
    'SAMP',
    'VAR',
    'SVG',
    'MATH',
    'CANVAS',
    'IFRAME',
    'OBJECT',
    'EMBED',
    'AUDIO',
    'VIDEO',
    'HEAD',
    'TITLE',
    'META',
    'LINK'
  ]);

  const BILINGUAL_BLOCK_TAGS = new Set([
    'P',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
    'LI',
    'BLOCKQUOTE',
    'TD',
    'TH',
    'FIGCAPTION',
    'DT',
    'DD',
    'SUMMARY'
  ]);

  const DISALLOWED_INPUT_TYPES = new Set([
    'password',
    'email',
    'number',
    'tel',
    'url',
    'date',
    'datetime-local',
    'month',
    'week',
    'time',
    'color',
    'file',
    'hidden',
    'checkbox',
    'radio',
    'range',
    'submit',
    'button',
    'reset',
    'image'
  ]);

  const SENSITIVE_AUTOCOMPLETE = new Set([
    'current-password',
    'new-password',
    'one-time-code',
    'cc-number',
    'cc-csc',
    'cc-exp',
    'cc-exp-month',
    'cc-exp-year',
    'email',
    'tel',
    'username'
  ]);

  const CODE_EDITOR_SELECTOR =
    '.monaco-editor, .CodeMirror, .cm-editor, .cm-content, .ace_editor, .ace_text-input';

  const NON_TEXT_RE =
    /^[\d\s.,:%$€£₽¥₴₿+\-*/=<>()[\]{}|\\/@#!?~`^&;:'"–—•·…©®™°№]+$/u;
  const URL_OR_EMAIL_RE =
    /^(?:https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,})$/i;

  function isTranslatableText(str) {
    if (typeof str !== 'string') return false;
    const trimmed = str.trim();
    if (!trimmed) return false;
    if (trimmed.length === 1 && /^[\x00-\x7F]$/.test(trimmed)) return false;
    if (NON_TEXT_RE.test(trimmed)) return false;
    if (URL_OR_EMAIL_RE.test(trimmed)) return false;
    // Must contain at least one letter (Unicode L)
    if (!/\p{L}/u.test(trimmed)) return false;
    return true;
  }

  function preserveWhitespace(original, translated) {
    if (typeof original !== 'string' || typeof translated !== 'string') {
      return translated || '';
    }
    const leadMatch = original.match(/^(\s*)/);
    const trailMatch = original.match(/(\s*)$/);
    const leading = leadMatch ? leadMatch[1] : '';
    const trailing = trailMatch ? trailMatch[1] : '';
    return `${leading}${translated.trim()}${trailing}`;
  }

  function isElementIgnored(el) {
    let curr = el;
    while (curr && curr.nodeType === 1) {
      if (curr.id === 'wt-extension-host') return true;
      if (SKIP_TAGS.has(curr.tagName)) return true;
      if (curr.hasAttribute('data-wt-ignore') || curr.hasAttribute('data-wt-bilingual')) {
        return true;
      }
      if (curr.getAttribute('translate') === 'no') return true;
      if (curr.classList && curr.classList.contains('notranslate')) return true;
      const ce = curr.getAttribute('contenteditable');
      if (ce === '' || ce === 'true' || ce === 'plaintext-only') return true;
      curr = curr.parentElement;
    }
    return false;
  }

  function isNodeIgnored(node) {
    if (!node) return true;
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el) return true;
    return isElementIgnored(el);
  }

  function viewportDistanceScore(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return 999999;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return 500000;
    const vh = window.innerHeight || 800;
    if (rect.bottom >= 0 && rect.top <= vh) {
      return Math.max(0, rect.top);
    }
    if (rect.top > vh) {
      return vh + (rect.top - vh);
    }
    return vh + Math.abs(rect.bottom) + 10000;
  }

  function collectTranslatableTextNodes(root = document.body) {
    if (!root) return [];
    const nodes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!isTranslatableText(node.nodeValue)) return NodeFilter.FILTER_REJECT;
        if (isNodeIgnored(node)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    let current;
    while ((current = walker.nextNode())) {
      nodes.push(current);
    }

    // Prioritize visible viewport nodes so translation feels instant
    const scored = nodes.map((node, index) => ({
      node,
      index,
      score: viewportDistanceScore(node.parentElement)
    }));
    scored.sort((a, b) => a.score - b.score || a.index - b.index);
    return scored.map((s) => s.node);
  }

  function collectBilingualBlocks(root = document.body) {
    if (!root) return [];
    const candidates = [];
    const all = root.querySelectorAll(Array.from(BILINGUAL_BLOCK_TAGS).join(','));

    for (const el of all) {
      if (isElementIgnored(el)) continue;
      if (el.querySelector('[data-wt-bilingual="true"]')) continue;
      // Skip container blocks that have nested bilingual blocks with substantial text
      const nestedBlock = el.querySelector('p, h1, h2, h3, h4, h5, h6, li, blockquote');
      if (nestedBlock) continue;

      const text = (el.innerText || el.textContent || '').trim();
      if (!isTranslatableText(text)) continue;
      if (text.length < 3 || text.length > 3500) continue;
      candidates.push({ el, text, score: viewportDistanceScore(el) });
    }

    candidates.sort((a, b) => a.score - b.score);
    return candidates.map((c) => c.el);
  }

  function isSupportedInputElement(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest && el.closest('#wt-extension-host')) return false;
    if (el.hasAttribute && el.hasAttribute('data-wt-ignore')) return false;
    if (el.closest && el.closest(CODE_EDITOR_SELECTOR)) return false;

    const tag = el.tagName;
    if (tag === 'TEXTAREA') {
      return !el.disabled && !el.readOnly;
    }

    if (tag === 'INPUT') {
      if (el.disabled || el.readOnly) return false;
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (DISALLOWED_INPUT_TYPES.has(type)) return false;
      const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
      if (ac && SENSITIVE_AUTOCOMPLETE.has(ac)) return false;
      const nameAndId = `${el.name || ''} ${el.id || ''}`.toLowerCase();
      if (/passw|pin\b|cvv|cvc|otp|token|secret|card.?num/.test(nameAndId)) return false;
      return true;
    }

    if (el.isContentEditable) {
      // Find the top-most contenteditable root
      const root = getContentEditableRoot(el);
      if (root && root.closest && root.closest(CODE_EDITOR_SELECTOR)) return false;
      return true;
    }

    return false;
  }

  function getContentEditableRoot(el) {
    if (!el || !el.isContentEditable) return null;
    let curr = el;
    while (curr.parentElement && curr.parentElement.isContentEditable) {
      curr = curr.parentElement;
    }
    return curr;
  }

  function resolveEditableTarget(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      return isSupportedInputElement(el) ? el : null;
    }
    if (el.isContentEditable) {
      const root = getContentEditableRoot(el);
      return isSupportedInputElement(root) ? root : null;
    }
    return null;
  }

  function getInputValue(el) {
    if (!el) return '';
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      return el.value || '';
    }
    if (el.isContentEditable) {
      return (el.innerText ?? el.textContent ?? '').replace(/\u00A0/g, ' ');
    }
    return '';
  }

  function setInputValue(el, newValue) {
    if (!el) return false;
    const value = String(newValue ?? '');

    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      el.focus();
      try {
        el.setSelectionRange(0, el.value.length);
        const inserted = document.execCommand('insertText', false, value);
        if (inserted && el.value === value) {
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }
      } catch {
        // Fallback to native setter below
      }

      const proto =
        el.tagName === 'TEXTAREA'
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
      if (descriptor && descriptor.set) {
        descriptor.set.call(el, value);
      } else {
        el.value = value;
      }
      el.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          cancelable: false,
          inputType: 'insertReplacementText',
          data: value
        })
      );
      el.dispatchEvent(new Event('change', { bubbles: true }));
      try {
        el.setSelectionRange(value.length, value.length);
      } catch {
        // Ignore for input types that disallow selectionRange
      }
      return true;
    }

    if (el.isContentEditable) {
      el.focus();
      try {
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(el);
        sel.removeAllRanges();
        sel.addRange(range);
        const inserted = document.execCommand('insertText', false, value);
        if (inserted) {
          return true;
        }
      } catch {
        // Fallback below
      }
      el.textContent = value;
      el.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          cancelable: false,
          inputType: 'insertReplacementText',
          data: value
        })
      );
      return true;
    }

    return false;
  }

  WT.domUtils = {
    SKIP_TAGS,
    BILINGUAL_BLOCK_TAGS,
    isTranslatableText,
    preserveWhitespace,
    isElementIgnored,
    isNodeIgnored,
    collectTranslatableTextNodes,
    collectBilingualBlocks,
    isSupportedInputElement,
    getContentEditableRoot,
    resolveEditableTarget,
    getInputValue,
    setInputValue
  };
})();
