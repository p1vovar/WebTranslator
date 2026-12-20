(() => {
  const WT = (globalThis.__WebTranslator = globalThis.__WebTranslator || {});
  if (WT._uiHostLoaded) return;
  WT._uiHostLoaded = true;

  const ICONS = {
    translate: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>`,
    copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`,
    check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`,
    volume: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
    close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
    swap: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 16-4-4 4-4"/><path d="M3 12h18"/><path d="m17 8 4 4-4 4"/></svg>`,
    undo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>`,
    replace: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
    globe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>`
  };

  const SHADOW_STYLES = `
    :host {
      all: initial;
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      pointer-events: none;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Arial, sans-serif;
      color-scheme: light dark;
    }

    .wt-root {
      --wt-bg: rgba(255, 255, 255, 0.96);
      --wt-bg-subtle: #f4f6fb;
      --wt-border: rgba(15, 23, 42, 0.12);
      --wt-text: #0f172a;
      --wt-text-muted: #64748b;
      --wt-accent: #4f46e5;
      --wt-accent-hover: #4338ca;
      --wt-accent-soft: rgba(79, 70, 229, 0.11);
      --wt-success: #059669;
      --wt-danger: #dc2626;
      --wt-shadow: 0 14px 36px -6px rgba(15, 23, 42, 0.2), 0 4px 12px -2px rgba(15, 23, 42, 0.1);
      --wt-shadow-sm: 0 6px 18px -4px rgba(15, 23, 42, 0.18), 0 2px 6px -1px rgba(15, 23, 42, 0.08);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Arial, sans-serif;
      font-size: 14px;
      line-height: 1.45;
      color: var(--wt-text);
      -webkit-font-smoothing: antialiased;
    }

    .wt-root[data-theme="dark"] {
      --wt-bg: rgba(19, 23, 36, 0.96);
      --wt-bg-subtle: rgba(255, 255, 255, 0.06);
      --wt-border: rgba(255, 255, 255, 0.14);
      --wt-text: #f1f5f9;
      --wt-text-muted: #94a3b8;
      --wt-accent: #6366f1;
      --wt-accent-hover: #818cf8;
      --wt-accent-soft: rgba(99, 102, 241, 0.2);
      --wt-success: #10b981;
      --wt-danger: #f87171;
      --wt-shadow: 0 18px 42px -6px rgba(0, 0, 0, 0.55), 0 4px 14px -2px rgba(0, 0, 0, 0.35);
      --wt-shadow-sm: 0 8px 22px -4px rgba(0, 0, 0, 0.45);
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    .wt-interactive {
      pointer-events: auto;
    }

    /* Floating Selection / Input Trigger Button */
    .wt-fab {
      position: fixed;
      width: 32px;
      height: 32px;
      border-radius: 10px;
      border: 1px solid var(--wt-border);
      background: linear-gradient(135deg, #4f46e5, #0ea5e9);
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: var(--wt-shadow-sm);
      padding: 0;
      transition: transform 0.14s ease, box-shadow 0.14s ease, opacity 0.14s ease;
      animation: wtPopIn 0.14s cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    .wt-fab:hover {
      transform: translateY(-1px) scale(1.06);
      box-shadow: 0 10px 24px -4px rgba(79, 70, 229, 0.5);
    }

    .wt-fab svg {
      width: 17px;
      height: 17px;
    }

    /* Selection Translation Popover */
    .wt-popover {
      position: fixed;
      width: 360px;
      max-width: calc(100vw - 20px);
      max-height: min(460px, calc(100vh - 24px));
      background: var(--wt-bg);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid var(--wt-border);
      border-radius: 14px;
      box-shadow: var(--wt-shadow);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      animation: wtSlideIn 0.16s cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    .wt-popover-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 12px;
      border-bottom: 1px solid var(--wt-border);
      background: var(--wt-bg-subtle);
    }

    .wt-lang-row {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 1;
    }

    .wt-lang-badge {
      font-size: 12px;
      font-weight: 600;
      color: var(--wt-text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 105px;
    }

    .wt-arrow {
      color: var(--wt-text-muted);
      font-size: 12px;
      flex-shrink: 0;
    }

    .wt-select {
      appearance: none;
      -webkit-appearance: none;
      background: var(--wt-bg);
      color: var(--wt-text);
      border: 1px solid var(--wt-border);
      border-radius: 8px;
      padding: 3px 22px 3px 8px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      max-width: 150px;
      outline: none;
      background-image: linear-gradient(45deg, transparent 50%, var(--wt-text-muted) 50%),
                        linear-gradient(135deg, var(--wt-text-muted) 50%, transparent 50%);
      background-position: calc(100% - 11px) 50%, calc(100% - 6px) 50%;
      background-size: 5px 5px, 5px 5px;
      background-repeat: no-repeat;
    }

    .wt-select:focus {
      border-color: var(--wt-accent);
    }

    .wt-icon-btn {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--wt-text-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0;
      flex-shrink: 0;
      transition: background 0.14s ease, color 0.14s ease;
    }

    .wt-icon-btn:hover {
      background: var(--wt-bg-subtle);
      color: var(--wt-text);
    }

    .wt-icon-btn.wt-active {
      color: var(--wt-accent);
      background: var(--wt-accent-soft);
    }

    .wt-icon-btn.wt-success {
      color: var(--wt-success);
    }

    .wt-icon-btn svg {
      width: 15px;
      height: 15px;
    }

    .wt-popover-body {
      padding: 12px 14px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .wt-source-preview {
      font-size: 12.5px;
      color: var(--wt-text-muted);
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 6px;
      padding-bottom: 8px;
      border-bottom: 1px dashed var(--wt-border);
    }

    .wt-source-text {
      word-break: break-word;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .wt-phonetic {
      font-size: 11.5px;
      color: var(--wt-accent);
      margin-top: 2px;
      font-style: italic;
    }

    .wt-translated-text {
      font-size: 15px;
      line-height: 1.5;
      color: var(--wt-text);
      white-space: pre-wrap;
      word-break: break-word;
      user-select: text;
    }

    .wt-error {
      color: var(--wt-danger);
      font-size: 13px;
      padding: 6px 8px;
      background: rgba(220, 38, 38, 0.08);
      border-radius: 8px;
    }

    .wt-dict {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-top: 8px;
      border-top: 1px solid var(--wt-border);
    }

    .wt-dict-row {
      display: flex;
      align-items: baseline;
      gap: 8px;
      font-size: 12.5px;
    }

    .wt-dict-pos {
      font-size: 11px;
      font-weight: 700;
      color: var(--wt-accent);
      background: var(--wt-accent-soft);
      padding: 1px 6px;
      border-radius: 6px;
      flex-shrink: 0;
    }

    .wt-dict-terms {
      color: var(--wt-text-muted);
      line-height: 1.4;
    }

    .wt-popover-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 10px;
      border-top: 1px solid var(--wt-border);
      background: var(--wt-bg-subtle);
    }

    .wt-footer-actions {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .wt-brand-mini {
      font-size: 11px;
      color: var(--wt-text-muted);
      font-weight: 500;
      display: flex;
      align-items: center;
      gap: 4px;
    }

    /* Loading shimmer */
    .wt-shimmer {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .wt-shimmer-line {
      height: 14px;
      border-radius: 6px;
      background: linear-gradient(90deg, var(--wt-bg-subtle) 25%, var(--wt-border) 50%, var(--wt-bg-subtle) 75%);
      background-size: 200% 100%;
      animation: wtShimmer 1.2s infinite linear;
    }

    /* Full-Page Floating Control Bar */
    .wt-page-bar {
      position: fixed;
      top: 16px;
      right: 16px;
      background: var(--wt-bg);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid var(--wt-border);
      border-radius: 14px;
      box-shadow: var(--wt-shadow);
      padding: 8px 12px;
      display: flex;
      align-items: center;
      gap: 8px;
      max-width: calc(100vw - 32px);
      animation: wtSlideIn 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    .wt-page-bar-brand {
      width: 26px;
      height: 26px;
      border-radius: 8px;
      background: linear-gradient(135deg, #4f46e5, #0ea5e9);
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .wt-page-bar-brand svg {
      width: 15px;
      height: 15px;
    }

    .wt-page-bar-status {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--wt-text);
      white-space: nowrap;
    }

    .wt-pill-btn {
      border: 1px solid var(--wt-border);
      background: var(--wt-bg-subtle);
      color: var(--wt-text);
      border-radius: 8px;
      padding: 5px 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      white-space: nowrap;
      transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }

    .wt-pill-btn:hover {
      border-color: var(--wt-accent);
      color: var(--wt-accent);
    }

    .wt-pill-btn.wt-primary {
      background: var(--wt-accent);
      border-color: var(--wt-accent);
      color: #fff;
    }

    .wt-pill-btn.wt-primary:hover {
      background: var(--wt-accent-hover);
      color: #fff;
    }

    .wt-pill-btn svg {
      width: 13px;
      height: 13px;
    }

    /* Input Live Translation Bar */
    .wt-input-bar {
      position: fixed;
      min-width: 240px;
      max-width: min(460px, calc(100vw - 20px));
      background: var(--wt-bg);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid var(--wt-border);
      border-radius: 12px;
      box-shadow: var(--wt-shadow);
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 7px;
      animation: wtSlideIn 0.14s ease-out;
    }

    .wt-input-bar-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .wt-input-bar-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--wt-text-muted);
    }

    .wt-input-bar-text {
      font-size: 13.5px;
      color: var(--wt-text);
      line-height: 1.45;
      max-height: 120px;
      overflow-y: auto;
      white-space: pre-wrap;
      word-break: break-word;
      user-select: text;
    }

    .wt-input-bar-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
    }

    /* Toast */
    .wt-toast {
      position: fixed;
      bottom: 22px;
      left: 50%;
      transform: translateX(-50%);
      background: var(--wt-bg);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid var(--wt-border);
      border-radius: 12px;
      box-shadow: var(--wt-shadow);
      padding: 9px 14px;
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 13px;
      font-weight: 500;
      color: var(--wt-text);
      animation: wtToastIn 0.18s ease-out;
      max-width: calc(100vw - 32px);
    }

    .wt-toast.wt-toast-error {
      border-color: rgba(220, 38, 38, 0.45);
    }

    @keyframes wtPopIn {
      from { opacity: 0; transform: scale(0.84); }
      to { opacity: 1; transform: scale(1); }
    }

    @keyframes wtSlideIn {
      from { opacity: 0; transform: translateY(4px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @keyframes wtToastIn {
      from { opacity: 0; transform: translate(-50%, 8px); }
      to { opacity: 1; transform: translate(-50%, 0); }
    }

    @keyframes wtShimmer {
      from { background-position: 200% 0; }
      to { background-position: -200% 0; }
    }
  `;

  let hostEl = null;
  let shadowRoot = null;
  let rootContainer = null;
  let toastEl = null;
  let toastTimer = null;

  function resolveTheme() {
    const mode = WT.settings?.theme || 'auto';
    if (mode === 'dark' || mode === 'light') return mode;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function applyTheme() {
    if (rootContainer) {
      rootContainer.setAttribute('data-theme', resolveTheme());
    }
  }

  function ensureHost() {
    if (hostEl && document.documentElement.contains(hostEl) && rootContainer) {
      applyTheme();
      return { host: hostEl, shadow: shadowRoot, root: rootContainer };
    }

    hostEl = document.getElementById('wt-extension-host');
    if (hostEl) hostEl.remove();

    hostEl = document.createElement('div');
    hostEl.id = 'wt-extension-host';
    hostEl.setAttribute('data-wt-ignore', 'true');
    shadowRoot = hostEl.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = SHADOW_STYLES;
    shadowRoot.appendChild(style);

    rootContainer = document.createElement('div');
    rootContainer.className = 'wt-root';
    shadowRoot.appendChild(rootContainer);

    (document.documentElement || document.body).appendChild(hostEl);
    applyTheme();

    return { host: hostEl, shadow: shadowRoot, root: rootContainer };
  }

  function isEventInsideHost(event) {
    if (!event || !hostEl) return false;
    if (typeof event.composedPath === 'function') {
      return event.composedPath().includes(hostEl);
    }
    return event.target === hostEl;
  }

  function positionFloating(el, anchorRect, opts = {}) {
    const margin = opts.margin ?? 10;
    const gap = opts.gap ?? 8;
    const preferTop = Boolean(opts.preferTop);
    const align = opts.align || 'left'; // 'left' | 'right' | 'center'

    // Measure element size
    const rect = el.getBoundingClientRect();
    const width = rect.width || opts.fallbackWidth || 320;
    const height = rect.height || opts.fallbackHeight || 160;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left;
    if (align === 'right') {
      left = anchorRect.right - width;
    } else if (align === 'center') {
      left = anchorRect.left + (anchorRect.width - width) / 2;
    } else {
      left = anchorRect.left;
    }
    left = Math.max(margin, Math.min(left, vw - width - margin));

    const spaceBelow = vh - anchorRect.bottom - gap - margin;
    const spaceAbove = anchorRect.top - gap - margin;

    let top;
    if (preferTop) {
      top = spaceAbove >= height || spaceAbove >= spaceBelow
        ? anchorRect.top - height - gap
        : anchorRect.bottom + gap;
    } else {
      top = spaceBelow >= height || spaceBelow >= spaceAbove
        ? anchorRect.bottom + gap
        : anchorRect.top - height - gap;
    }
    top = Math.max(margin, Math.min(top, vh - height - margin));

    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  function showToast(message, opts = {}) {
    const { root } = ensureHost();
    if (toastEl) {
      toastEl.remove();
      toastEl = null;
    }
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }

    const el = document.createElement('div');
    el.className = `wt-toast wt-interactive${opts.variant === 'error' ? ' wt-toast-error' : ''}`;

    const textSpan = document.createElement('span');
    textSpan.textContent = message;
    el.appendChild(textSpan);

    if (opts.actionLabel && typeof opts.onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wt-pill-btn wt-primary';
      btn.textContent = opts.actionLabel;
      btn.addEventListener('click', () => {
        opts.onAction();
        el.remove();
        toastEl = null;
      });
      el.appendChild(btn);
    }

    root.appendChild(el);
    toastEl = el;

    const duration = opts.durationMs ?? 3800;
    toastTimer = setTimeout(() => {
      if (toastEl === el) {
        el.remove();
        toastEl = null;
      }
    }, duration);
  }

  function buildLanguageSelect(selectedCode, onChange) {
    const select = document.createElement('select');
    select.className = 'wt-select';
    select.setAttribute('aria-label', 'Язык перевода');
    for (const lang of WT.TARGET_LANGUAGES) {
      const opt = document.createElement('option');
      opt.value = lang.code;
      opt.textContent = lang.name;
      if (lang.code.toLowerCase() === String(selectedCode || 'ru').toLowerCase()) {
        opt.selected = true;
      }
      select.appendChild(opt);
    }
    select.addEventListener('change', () => onChange(select.value));
    return select;
  }

  function createIconButton(iconKey, title, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wt-icon-btn';
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.innerHTML = ICONS[iconKey] || '';
    if (onClick) btn.addEventListener('click', onClick);
    return btn;
  }

  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  }
  WT.onSettingsChange(applyTheme);

  WT.ui = {
    ICONS,
    ensureHost,
    applyTheme,
    isEventInsideHost,
    positionFloating,
    showToast,
    buildLanguageSelect,
    createIconButton
  };
})();
