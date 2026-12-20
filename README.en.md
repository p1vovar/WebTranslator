# WebTranslator

**English** | [Русский](README.md)

[![CI](https://github.com/p1vovar/WebTranslator/actions/workflows/ci.yml/badge.svg)](https://github.com/p1vovar/WebTranslator/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-indigo.svg)](LICENSE)
[![Manifest V3](https://img.shields.io/badge/Chrome%20Extension-Manifest%20V3-0ea5e9.svg)](manifest.json)
[![Architecture: deslop-please](https://img.shields.io/badge/deslop--please-ok-10b981.svg)](https://github.com/deterministic-machines/deslop-please)

A Manifest V3 browser extension for translating **full web pages**, **cursor-selected text**, and **typed text in input fields** — supporting zero-config Google Translate, **local neural networks (Ollama, LM Studio, llama.cpp)**, and **Chrome's built-in on-device AI Translator**.

## Features

1. **Full-Page Translation**
   - Two display modes: **in-place replacement** (preserves inline spacing and layout) and **bilingual mode** (shows original text with translation directly beneath each paragraph).
   - Viewport-first batch translation and automatic translation of dynamically loaded content (`MutationObserver`).
   - Optional tab title translation (`document.title`).
   - Floating control bar rendered in an isolated Shadow DOM: toggle Original / Translated, switch language, switch mode, or restore cleanly.
   - Trigger via popup, context menu, or `Alt + Shift + P`.

2. **Selected Text Translation**
   - Three activation modes: floating button next to selection (default), instant popover on selection, or only while holding `Alt`.
   - Isolated Shadow DOM popover with automatic language detection, dictionary variants and phonetic transcription for single words, text-to-speech (TTS), one-click copy, and quick target language switching.
   - Also accessible via context menu or `Alt + Shift + S`.

3. **Typed / Input Text Translation**
   - **Inside web page inputs** (`<input>`, `<textarea>`, `contenteditable` — chats, comments, emails, forms):
     - Live translation preview bar below the active field with a one-click **Replace** button (compatible with React/Vue controlled inputs and `contenteditable`, with instant **Undo** toast / `Ctrl+Z`).
     - Quick in-place translation via **triple space (`3 × Space`)** or `Alt + Shift + I`.
     - Independent target language for typing (defaults to English) with smart direction flipping.
     - Automatically skips passwords, credit card fields, OTP inputs, and code editors.
   - **Manual translator in the extension popup**: real-time debounced translation as you type, language swap, TTS playback, and copy.

4. **Translation Engines (including Local AI)**
   - **Local Neural Network (Ollama / LM Studio / llama.cpp / LocalAI / vLLM)** — 100% private on-machine translation with no API key or cloud calls: automatic local model discovery, automatic `<think>...</think>` stripping for reasoning models (Qwen3, DeepSeek-R1), configurable temperature, timeout, and custom style instructions.
   - **Browser Built-in AI (Chrome Translator API)** — 100% offline on-device translation inside Chrome 138+ without external servers.
   - **Google Translate** — works immediately out of the box with no API key.
   - **DeepL API** (Free & Pro), **LibreTranslate** (including self-hosted), and **OpenAI-compatible LLM APIs** — optionally configurable in Settings.
   - Quick engine switcher right in the popup header.

## Installation

Works in Chrome, Edge, Brave, Opera, and other Chromium-based browsers (no build step required):

1. Clone the repository or download it as a ZIP archive:
   ```bash
   git clone https://github.com/p1vovar/WebTranslator.git
   ```
2. Open your browser's extensions page (`chrome://extensions` or `edge://extensions`).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `WebTranslator` folder.

## Setting Up a Local Neural Network (Ollama)

1. Install [Ollama](https://ollama.com) and pull a model suitable for translation, for example:
   ```bash
   ollama pull qwen2.5:7b
   ```
   (lighter alternatives: `gemma3:4b`, `qwen2.5:3b`, `llama3.2:3b`).
2. Allow requests from browser extensions (to prevent `403 Forbidden`):
   - **Windows (PowerShell)**:
     ```powershell
     setx OLLAMA_ORIGINS "*"
     ```
   - **macOS / Linux**: set `OLLAMA_ORIGINS="*"` in your Ollama service environment.
   - Restart Ollama.
3. Open extension **Settings** → choose **Local neural network (Ollama / LM Studio / llama.cpp)** → click **Find models** → **Test connection** → **Save**.

## Default Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Alt + Shift + P` | Translate full page / restore original |
| `Alt + Shift + S` | Translate selected text |
| `Alt + Shift + I` | Translate and replace text in the active input field |
| `3 × Space` | Quick translate and replace inside input fields (configurable) |

Shortcuts can be customized at `chrome://extensions/shortcuts`.

## Development & Verification

```bash
# Run unit tests (Node.js 20+)
node --test tests/*.test.mjs

# Run architectural linter (deep modules, narrow interfaces)
deslop-please --lang js
```

## Community & Governance

- [Contributing Guide (CONTRIBUTING.md)](CONTRIBUTING.md)
- [Code of Conduct (CODE_OF_CONDUCT.md)](CODE_OF_CONDUCT.md)
- [Security Policy (SECURITY.md)](SECURITY.md)
- [Changelog (CHANGELOG.md)](CHANGELOG.md)
- [Support (SUPPORT.md)](SUPPORT.md)
- [MIT License (LICENSE)](LICENSE)
