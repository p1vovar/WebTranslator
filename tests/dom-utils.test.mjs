import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function loadContentSandbox() {
  const sharedCode = fs.readFileSync(path.join(rootDir, 'src/content/shared-state.js'), 'utf8');
  const domCode = fs.readFileSync(path.join(rootDir, 'src/content/dom-utils.js'), 'utf8');
  const sandbox = {
    globalThis: {},
    window: { innerHeight: 800 },
    document: {},
    location: { hostname: 'example.com' },
    NodeFilter: { SHOW_TEXT: 4, FILTER_REJECT: 2, FILTER_ACCEPT: 1 }
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(sharedCode, sandbox);
  vm.runInNewContext(domCode, sandbox);
  return sandbox.__WebTranslator;
}

const WT = loadContentSandbox();
const domUtils = WT.domUtils;

test('shared-state isDomainExcluded matches exact domains and subdomains cleanly', () => {
  WT.applySettings({ excludedDomains: ['github.com', 'https://example.com/path'] });
  assert.equal(WT.isDomainExcluded('github.com'), true);
  assert.equal(WT.isDomainExcluded('docs.github.com'), true);
  assert.equal(WT.isDomainExcluded('www.example.com'), true);
  assert.equal(WT.isDomainExcluded('notgithub.com'), false);
  WT.applySettings({ excludedDomains: [] });
  assert.equal(WT.isDomainExcluded('example.com'), false);
});

test('isTranslatableText filters real text vs symbols/numbers/URLs', () => {
  assert.equal(domUtils.isTranslatableText('Hello world'), true);
  assert.equal(domUtils.isTranslatableText('Привет, как дела?'), true);
  assert.equal(domUtils.isTranslatableText('こんにちは'), true);
  assert.equal(domUtils.isTranslatableText('OK'), true);

  assert.equal(domUtils.isTranslatableText(''), false);
  assert.equal(domUtils.isTranslatableText('   \n\t  '), false);
  assert.equal(domUtils.isTranslatableText('a'), false);
  assert.equal(domUtils.isTranslatableText('12345.67'), false);
  assert.equal(domUtils.isTranslatableText('$99.00 / €45'), false);
  assert.equal(domUtils.isTranslatableText('--- === ***'), false);
  assert.equal(domUtils.isTranslatableText('https://example.com/test'), false);
  assert.equal(domUtils.isTranslatableText('user@example.com'), false);
});

test('preserveWhitespace keeps leading and trailing spaces intact', () => {
  assert.equal(domUtils.preserveWhitespace('  Hello world  ', 'Привет мир'), '  Привет мир  ');
  assert.equal(domUtils.preserveWhitespace('\n\tClick here ', ' Нажмите здесь\n'), '\n\tНажмите здесь ');
  assert.equal(domUtils.preserveWhitespace('Submit', 'Отправить'), 'Отправить');
});

test('isSupportedInputElement accepts safe inputs and blocks passwords/sensitive/code editors', () => {
  const makeEl = ({
    tagName = 'INPUT',
    type = 'text',
    disabled = false,
    readOnly = false,
    autocomplete = '',
    name = '',
    id = '',
    isContentEditable = false,
    closestMatch = null
  } = {}) => ({
    nodeType: 1,
    tagName,
    disabled,
    readOnly,
    name,
    id,
    isContentEditable,
    parentElement: null,
    getAttribute(attr) {
      if (attr === 'type') return type;
      if (attr === 'autocomplete') return autocomplete;
      return null;
    },
    hasAttribute() {
      return false;
    },
    closest(selector) {
      if (closestMatch && selector.includes(closestMatch)) return {};
      return null;
    }
  });

  // Allowed
  assert.equal(domUtils.isSupportedInputElement(makeEl({ tagName: 'INPUT', type: 'text' })), true);
  assert.equal(domUtils.isSupportedInputElement(makeEl({ tagName: 'INPUT', type: 'search' })), true);
  assert.equal(domUtils.isSupportedInputElement(makeEl({ tagName: 'INPUT', type: '' })), true);
  assert.equal(domUtils.isSupportedInputElement(makeEl({ tagName: 'TEXTAREA' })), true);
  assert.equal(
    domUtils.isSupportedInputElement(makeEl({ tagName: 'DIV', isContentEditable: true })),
    true
  );

  // Blocked
  assert.equal(domUtils.isSupportedInputElement(makeEl({ type: 'password' })), false);
  assert.equal(domUtils.isSupportedInputElement(makeEl({ type: 'email' })), false);
  assert.equal(domUtils.isSupportedInputElement(makeEl({ type: 'number' })), false);
  assert.equal(domUtils.isSupportedInputElement(makeEl({ type: 'url' })), false);
  assert.equal(domUtils.isSupportedInputElement(makeEl({ disabled: true })), false);
  assert.equal(domUtils.isSupportedInputElement(makeEl({ readOnly: true })), false);
  assert.equal(domUtils.isSupportedInputElement(makeEl({ autocomplete: 'cc-number' })), false);
  assert.equal(domUtils.isSupportedInputElement(makeEl({ name: 'user_otp_code' })), false);
  assert.equal(
    domUtils.isSupportedInputElement(
      makeEl({ tagName: 'DIV', isContentEditable: true, closestMatch: '.monaco-editor' })
    ),
    false
  );
  assert.equal(
    domUtils.isSupportedInputElement(makeEl({ closestMatch: '#wt-extension-host' })),
    false
  );
});

test('manifest.json is valid MV3 and all referenced assets exist', () => {
  const manifestPath = path.join(rootDir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.background?.service_worker);
  assert.ok(manifest.action?.default_popup);
  assert.ok(manifest.options_page);

  const filesToCheck = [
    manifest.background.service_worker,
    manifest.action.default_popup,
    manifest.options_page,
    ...Object.values(manifest.icons || {}),
    ...Object.values(manifest.action.default_icon || {}),
    ...(manifest.content_scripts || []).flatMap((cs) => [...(cs.js || []), ...(cs.css || [])])
  ];

  for (const rel of filesToCheck) {
    const full = path.join(rootDir, rel);
    assert.ok(fs.existsSync(full), `Missing file referenced in manifest.json: ${rel}`);
  }
});
