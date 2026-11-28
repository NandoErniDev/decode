import { textStats } from '../core/inspect';
import { CATEGORIES, OPERATIONS, categoryLabel, getOperation, type Operation } from '../core/ops';
import { runPipeline } from '../core/pipeline';
import { DecodeError, type CodePointRow, type OpResult, type TextStats, type View } from '../core/types';
import { el, formatNumber, plural } from './dom';

type ThemeMode = 'auto' | 'light' | 'dark';

const THEME_KEY = 'decode.theme';
const DEFAULT_OP = 'base64-encode';
const GITHUB_URL = 'https://github.com/NandoErniDev/decode';

const state: {
  input: string;
  steps: string[];
  result: OpResult | null;
  error: string | null;
  search: string;
} = {
  input: '',
  steps: [DEFAULT_OP],
  result: null,
  error: null,
  search: '',
};

export function mountApp(root: HTMLElement): void {
  let theme: ThemeMode = readTheme();
  let processTimer: number | undefined;
  let processSeq = 0;
  let toastTimer: number | undefined;

  /* ---------------------------------------------------------------- theme */

  const themeBtn = el('button', {
    class: 'theme-btn',
    type: 'button',
    onclick: () => cycleTheme(),
  });

  function readTheme(): ThemeMode {
    try {
      const stored = localStorage.getItem(THEME_KEY);
      if (stored === 'light' || stored === 'dark' || stored === 'auto') return stored;
    } catch {
      /* storage can be blocked; auto still works */
    }
    return 'auto';
  }

  function applyTheme(mode: ThemeMode): void {
    theme = mode;
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const resolved = mode === 'auto' ? (prefersDark ? 'dark' : 'light') : mode;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themeMode = mode;
    themeBtn.textContent = mode === 'auto' ? 'Auto' : mode === 'light' ? 'Light' : 'Dark';
    themeBtn.setAttribute('aria-label', `Theme: ${mode}. Activate to change theme.`);
    themeBtn.title = `Theme: ${mode}`;
    try {
      localStorage.setItem(THEME_KEY, mode);
    } catch {
      /* ignore */
    }
  }

  function cycleTheme(): void {
    applyTheme(theme === 'auto' ? 'light' : theme === 'light' ? 'dark' : 'auto');
  }

  /* ------------------------------------------------------------- chrome */

  const nav = el(
    'header',
    { class: 'nav' },
    el(
      'div',
      { class: 'nav-inner' },
      el(
        'a',
        { class: 'brand', href: '#top', 'aria-label': 'DECODE — back to top' },
        el('span', { class: 'brand-mark', 'aria-hidden': 'true' }, 'D'),
        'DECODE',
      ),
      el(
        'nav',
        { class: 'nav-links', 'aria-label': 'Sections' },
        el('a', { class: 'nav-link', href: '#workspace' }, 'Workspace'),
        el('a', { class: 'nav-link', href: '#how' }, 'How it works'),
        el('a', { class: 'nav-link', href: '#privacy' }, 'Privacy'),
      ),
      el('span', { class: 'nav-spacer' }),
      el(
        'a',
        { class: 'nav-link nav-github', href: GITHUB_URL, target: '_blank', rel: 'noreferrer' },
        'GitHub',
      ),
      themeBtn,
    ),
  );

  const hero = el(
    'section',
    { class: 'hero' },
    el(
      'div',
      { class: 'hero-inner' },
      el('p', { class: 'eyebrow' }, el('span', { class: 'dot', 'aria-hidden': 'true' }), 'DECODE · encoding & inspection'),
      el('h1', null, 'Understand any encoded string.'),
      el(
        'p',
        { class: 'hero-lead' },
        'Base64, URL encoding, HTML entities, hex, binary, Unicode, JWTs, JSON escaping, SHA hashing, UUIDs and text statistics. Pick an operation, chain a few together, copy the result — computed on your device.',
      ),
      el(
        'ul',
        { class: 'hero-facts' },
        el('li', { class: 'chip' }, `${OPERATIONS.length} operations`),
        el('li', { class: 'chip' }, 'Runs in this tab'),
        el('li', { class: 'chip' }, 'No account'),
        el('li', { class: 'chip' }, 'No tracking'),
      ),
    ),
  );

  /* ------------------------------------------------------------- tools */

  const search = el('input', {
    class: 'tool-search',
    type: 'search',
    placeholder: 'Search tools',
    'aria-label': 'Search tools',
    autocomplete: 'off',
    spellcheck: 'false',
  });

  const toolGroups = el('div', { class: 'tool-groups' });
  const toolCount = el('span', { class: 'tools-count' });

  const tools = el(
    'aside',
    { class: 'tools', 'aria-label': 'Tool picker' },
    el('div', { class: 'tools-head' }, el('h2', null, 'Tools'), toolCount),
    el('div', { class: 'tools-search' }, search),
    toolGroups,
  );

  /* ------------------------------------------------------------ studio */

  const studioTitle = el('h2', { class: 'studio-title' });
  const studioSub = el('p', { class: 'studio-sub' });

  const stepsEl = el('div', { class: 'steps' });
  const addStep = el('select', {
    class: 'add-step',
    'aria-label': 'Add a step to the pipeline',
  });
  addStep.append(el('option', { value: '' }, '+ Add step'));
  for (const category of CATEGORIES) {
    const ops = OPERATIONS.filter((operation) => operation.category === category.id && !operation.noInput);
    if (!ops.length) continue;
    const group = el('optgroup', { label: category.label });
    for (const operation of ops) {
      group.append(el('option', { value: operation.id }, operation.name));
    }
    addStep.append(group);
  }

  const pipeline = el(
    'div',
    { class: 'pipeline' },
    el('span', { class: 'pipeline-label' }, 'Pipeline'),
    stepsEl,
    addStep,
  );

  const inputEl = el('textarea', {
    class: 'code-input',
    id: 'input',
    spellcheck: 'false',
    autocomplete: 'off',
    autocapitalize: 'off',
    placeholder: 'Paste or type text here…',
    'aria-label': 'Input',
  });
  inputEl.value = state.input;

  const inputMeta = el('span', { class: 'meta' });

  const sampleBtn = el(
    'button',
    { class: 'btn btn-ghost', type: 'button', onclick: () => useSample() },
    'Sample',
  );
  const swapBtn = el(
    'button',
    { class: 'btn btn-ghost', type: 'button', onclick: () => swap() },
    'Swap',
  );
  const clearBtn = el(
    'button',
    { class: 'btn btn-ghost', type: 'button', onclick: () => clearInput() },
    'Clear',
  );

  const inputPanel = el(
    'section',
    { class: 'panel' },
    el(
      'div',
      { class: 'panel-head' },
      el('div', { class: 'panel-title' }, 'Input', el('span', { class: 'panel-sub' }, 'UTF-8 text')),
      el('div', { class: 'panel-actions' }, sampleBtn, swapBtn, clearBtn),
    ),
    inputEl,
    el(
      'div',
      { class: 'panel-foot' },
      inputMeta,
      el('span', { class: 'panel-hint' }, 'Updates as you type'),
    ),
  );

  const outputBody = el('div', { class: 'output-body', id: 'output' });
  const outputFoot = el('div', { class: 'panel-foot' });

  const copyBtn = el(
    'button',
    { class: 'btn btn-copy', type: 'button', onclick: () => void copyOutput() },
    'Copy',
  );
  const generateBtn = el(
    'button',
    { class: 'btn btn-ghost', type: 'button', onclick: () => void runNow() },
    'Generate',
  );

  const outputPanel = el(
    'section',
    { class: 'panel' },
    el(
      'div',
      { class: 'panel-head' },
      el('div', { class: 'panel-title' }, 'Output', el('span', { class: 'panel-sub' }, 'Result')),
      el('div', { class: 'panel-actions' }, generateBtn, copyBtn),
    ),
    outputBody,
    outputFoot,
  );

  const explainEl = el('section', { class: 'explain', 'aria-live': 'polite' });

  const studio = el(
    'section',
    { class: 'studio', 'aria-label': 'Workspace' },
    el(
      'div',
      { class: 'studio-head' },
      el('div', null, studioTitle, studioSub),
      el(
        'span',
        { class: 'badge-local' },
        el('span', { class: 'dot', 'aria-hidden': 'true' }),
        'Processed locally',
      ),
    ),
    pipeline,
    el('div', { class: 'io' }, inputPanel, outputPanel),
    explainEl,
  );

  const workspace = el(
    'section',
    { class: 'workspace', id: 'workspace' },
    tools,
    studio,
  );

  /* ---------------------------------------------------------- content */

  const howStep = (number: string, title: string, body: string): HTMLElement =>
    el(
      'div',
      { class: 'how-step' },
      el('span', { class: 'how-num', 'aria-hidden': 'true' }, number),
      el('h3', null, title),
      el('p', null, body),
    );

  const how = el(
    'section',
    { class: 'section', id: 'how' },
    el('p', { class: 'eyebrow' }, 'How it works'),
    el('h2', null, 'Three steps, no ceremony.'),
    el(
      'div',
      { class: 'how-grid' },
      howStep(
        '01',
        'Pick an operation',
        'Encode, decode, inspect, hash or generate. Each tool explains in one paragraph what it does with your input.',
      ),
      howStep(
        '02',
        'Chain more steps',
        'Add another step and it receives the previous output. Swap reverses a reversible pipeline, so a round trip is one click.',
      ),
      howStep(
        '03',
        'Copy the result',
        'The result updates as you type. Copy it, swap it back into the input, or clear everything and start again.',
      ),
    ),
  );

  const privacyList = (items: Array<[string, string]>): HTMLElement =>
    el(
      'ul',
      { class: 'privacy-list' },
      ...items.map(([title, body]) =>
        el('li', null, el('strong', null, title), el('span', null, body)),
      ),
    );

  const privacy = el(
    'section',
    { class: 'section', id: 'privacy' },
    el('p', { class: 'eyebrow' }, 'Privacy'),
    el('h2', null, 'Nothing leaves this tab.'),
    el(
      'p',
      { class: 'section-lead' },
      'Every transformation on this page is plain JavaScript running locally. There is no API, no analytics, no logging and no third-party script.',
    ),
    el(
      'div',
      { class: 'privacy-grid' },
      el(
        'div',
        { class: 'privacy-card' },
        el('h3', null, 'Local by construction'),
        privacyList([
          [
            'No uploads. ',
            'Input never leaves the browser — open DevTools → Network and watch: apart from loading the page itself, DECODE makes no requests.',
          ],
          [
            'No storage of your data. ',
            'Only your theme choice is remembered, in localStorage. The text you paste is not saved anywhere.',
          ],
          [
            'No accounts, no cookies, no trackers. ',
            'There is nothing to sign into and nothing to count.',
          ],
        ]),
      ),
      el(
        'div',
        { class: 'privacy-card' },
        el('h3', null, 'Untrusted data stays data'),
        privacyList([
          [
            'Nothing is executed. ',
            'Output is written as text, never inserted as HTML, never evaluated and never opened. A decoded payload stays a string on the screen.',
          ],
          [
            'JWTs are decoded, not verified. ',
            'The signature is displayed for inspection and never checked against a key. Decoding does not prove authenticity.',
          ],
          [
            'Hashes are not encryption. ',
            'A digest cannot be reversed. It confirms that two inputs match; it does not protect the input.',
          ],
        ]),
      ),
    ),
  );

  const footer = el(
    'footer',
    { class: 'footer' },
    el(
      'div',
      { class: 'footer-inner' },
      el(
        'div',
        { class: 'footer-brand' },
        el('span', { class: 'brand-mark', 'aria-hidden': 'true' }, 'D'),
        el(
          'div',
          null,
          el('strong', null, 'DECODE'),
          el('p', { class: 'meta' }, 'Encoding, decoding and inspection — in the browser.'),
        ),
      ),
      el(
        'nav',
        { class: 'footer-links', 'aria-label': 'Elsewhere' },
        el('a', { href: GITHUB_URL, target: '_blank', rel: 'noreferrer' }, 'GitHub'),
        el('a', { href: 'https://index.naerdev.ch', target: '_blank', rel: 'noreferrer' }, 'All projects'),
        el('a', { href: 'https://naerdev.ch', target: '_blank', rel: 'noreferrer' }, 'naerdev.ch'),
        el('a', { href: 'mailto:hello@naerdev.ch' }, 'hello@naerdev.ch'),
      ),
    ),
    el('p', { class: 'footer-fine' }, 'Made in Switzerland. No cookies, no trackers, no uploads.'),
  );

  /* ----------------------------------------------------------- dialog */

  const modKey = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl';
  const shortcutRows: Array<[string, string]> = [
    [`${modKey} K`, 'Focus the tool search'],
    ['Alt C', 'Copy the output'],
    ['Alt X', 'Swap input and output'],
    ['Alt L', 'Clear the input and output'],
    ['Alt R', 'Reset the whole workspace'],
    [`${modKey} Enter`, 'Run the pipeline again'],
    ['?', 'Show this shortcut list'],
    ['Esc', 'Close this list'],
  ];

  const shortcutsDialog = el(
    'dialog',
    { class: 'sheet', 'aria-labelledby': 'shortcuts-title' },
    el(
      'div',
      { class: 'sheet-inner' },
      el(
        'div',
        { class: 'sheet-head' },
        el('h2', { id: 'shortcuts-title' }, 'Keyboard shortcuts'),
        el(
          'button',
          {
            class: 'btn btn-ghost',
            type: 'button',
            'aria-label': 'Close shortcut list',
            onclick: () => shortcutsDialog.close(),
          },
          'Close',
        ),
      ),
      el(
        'dl',
        { class: 'shortcut-list' },
        ...shortcutRows.flatMap(([keys, description]) => [
          el('dt', null, el('kbd', null, keys)),
          el('dd', null, description),
        ]),
      ),
    ),
  );

  shortcutsDialog.addEventListener('click', (event) => {
    if (event.target === shortcutsDialog) shortcutsDialog.close();
  });

  const toastEl = el('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
  toastEl.dataset.visible = 'false';

  /* ---------------------------------------------------------- helpers */

  function currentOp(): Operation | undefined {
    const id = state.steps[state.steps.length - 1];
    return id ? getOperation(id) : undefined;
  }

  function toast(message: string): void {
    toastEl.textContent = message;
    toastEl.dataset.visible = 'true';
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.dataset.visible = 'false';
    }, 2000);
  }

  async function copyText(value: string, message = 'Copied to clipboard'): Promise<void> {
    if (!value) {
      toast('Nothing to copy yet');
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      toast(message);
    } catch {
      const helper = document.createElement('textarea');
      helper.value = value;
      helper.setAttribute('readonly', '');
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.append(helper);
      helper.select();
      let copied = false;
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      helper.remove();
      toast(copied ? message : 'Copy failed — select the text and copy it manually');
    }
  }

  function copyPill(getValue: () => string, what: string): HTMLButtonElement {
    return el(
      'button',
      {
        class: 'copy-pill',
        type: 'button',
        'aria-label': `Copy ${what}`,
        onclick: () => void copyText(getValue(), `${what[0].toUpperCase()}${what.slice(1)} copied`),
      },
      'Copy',
    );
  }

  function swapTarget(): string[] | null {
    if (!state.steps.length) return null;
    const inverted: string[] = [];
    for (let index = state.steps.length - 1; index >= 0; index -= 1) {
      const operation = getOperation(state.steps[index]);
      if (!operation?.inverse) return null;
      inverted.push(operation.inverse);
    }
    return inverted;
  }

  /* ---------------------------------------------------------- actions */

  function selectOp(id: string): void {
    state.steps = [id];
    state.search = '';
    search.value = '';
    renderTools();
    renderPipeline();
    renderStudioHead();
    renderExplain();
    updateActions();
    void runNow();
  }

  function addStepToPipeline(id: string): void {
    if (!id) return;
    state.steps = [...state.steps, id];
    renderPipeline();
    renderStudioHead();
    renderExplain();
    updateActions();
    void runNow();
  }

  function removeStep(index: number): void {
    if (state.steps.length <= 1) return;
    state.steps = state.steps.filter((_, position) => position !== index);
    renderPipeline();
    renderStudioHead();
    renderExplain();
    updateActions();
    void runNow();
  }

  function useSample(): void {
    const operation = currentOp();
    if (!operation?.sample) return;
    state.input = operation.sample;
    inputEl.value = operation.sample;
    renderInputMeta();
    void runNow();
    toast('Sample loaded');
  }

  function clearInput(): void {
    window.clearTimeout(processTimer);
    processSeq += 1;
    state.input = '';
    inputEl.value = '';
    state.result = null;
    state.error = null;
    renderInputMeta();
    updateActions();
    renderOutput();
    toast('Input cleared');
  }

  function resetAll(): void {
    window.clearTimeout(processTimer);
    processSeq += 1;
    state.input = '';
    inputEl.value = '';
    state.steps = [DEFAULT_OP];
    state.search = '';
    search.value = '';
    state.result = null;
    state.error = null;
    renderTools();
    renderPipeline();
    renderStudioHead();
    renderExplain();
    renderInputMeta();
    updateActions();
    renderOutput();
    void runNow();
    toast('Workspace reset');
  }

  function swap(): void {
    const target = swapTarget();
    if (!target) {
      toast('This operation cannot be reversed');
      return;
    }
    const text = state.result?.text ?? '';
    if (!text) {
      toast('Nothing to swap yet');
      return;
    }
    state.input = text;
    inputEl.value = text;
    state.steps = target;
    renderPipeline();
    renderStudioHead();
    renderExplain();
    renderInputMeta();
    void runNow();
    toast('Input and output swapped');
  }

  function copyOutput(): void {
    void copyText(state.result?.text ?? '');
  }

  /* ------------------------------------------------------ processing */

  async function runNow(): Promise<void> {
    window.clearTimeout(processTimer);
    const seq = ++processSeq;

    if (!state.steps.length) {
      state.result = null;
      state.error = null;
      renderOutput();
      return;
    }

    try {
      const result = await runPipeline(state.input, state.steps);
      if (seq !== processSeq) return;
      state.result = result;
      state.error = null;
    } catch (error) {
      if (seq !== processSeq) return;
      state.result = null;
      state.error =
        error instanceof DecodeError ? error.message : `Unexpected error: ${String(error)}`;
    }
    renderOutput();
  }

  function scheduleProcess(): void {
    window.clearTimeout(processTimer);
    processTimer = window.setTimeout(() => void runNow(), 80);
  }

  /* ------------------------------------------------------- rendering */

  function renderTools(): void {
    const query = state.search.trim().toLowerCase();
    const activeId = currentOp()?.id;
    toolGroups.replaceChildren();
    let total = 0;

    for (const category of CATEGORIES) {
      const operations = OPERATIONS.filter((operation) => {
        if (operation.category !== category.id) return false;
        if (!query) return true;
        return `${operation.name} ${category.label} ${operation.description}`.toLowerCase().includes(query);
      });
      if (!operations.length) continue;
      total += operations.length;
      toolGroups.append(
        el(
          'div',
          { class: 'tool-group', role: 'group', 'aria-label': category.label },
          el('p', { class: 'tool-group-label' }, category.label),
          el(
            'div',
            { class: 'tool-items' },
            ...operations.map((operation) =>
              el(
                'button',
                {
                  class: `tool-item${operation.id === activeId ? ' is-active' : ''}`,
                  type: 'button',
                  'aria-current': operation.id === activeId ? 'true' : 'false',
                  onclick: () => selectOp(operation.id),
                },
                el('span', { class: 'tool-name' }, operation.name),
                el('span', { class: 'tool-go', 'aria-hidden': 'true' }, '→'),
              ),
            ),
          ),
        ),
      );
    }

    if (!total) {
      toolGroups.append(el('p', { class: 'empty-hint' }, 'No tool matches that search.'));
    }
    toolCount.textContent = query ? `${total} of ${OPERATIONS.length}` : `${OPERATIONS.length} tools`;
  }

  function renderPipeline(): void {
    stepsEl.replaceChildren();
    if (!state.steps.length) {
      stepsEl.append(el('span', { class: 'pipeline-empty' }, 'No step selected'));
      return;
    }
    state.steps.forEach((id, index) => {
      const operation = getOperation(id);
      const removable = state.steps.length > 1;
      stepsEl.append(
        el(
          'div',
          { class: 'step' },
          el('span', { class: 'step-num' }, String(index + 1)),
          el('span', { class: 'step-name' }, operation?.name ?? id),
          removable
            ? el(
                'button',
                {
                  class: 'step-remove',
                  type: 'button',
                  'aria-label': `Remove step ${index + 1}: ${operation?.name ?? id}`,
                  onclick: () => removeStep(index),
                },
                '×',
              )
            : null,
        ),
      );
      if (index < state.steps.length - 1) {
        stepsEl.append(el('span', { class: 'pipe-arrow', 'aria-hidden': 'true' }, '→'));
      }
    });
  }

  function renderStudioHead(): void {
    const operation = currentOp();
    if (!operation) {
      studioTitle.textContent = 'No tool selected';
      studioSub.textContent = 'Choose a tool from the list to begin.';
      return;
    }
    studioTitle.textContent = operation.name;
    const reversibility = operation.inverse ? 'reversible' : 'one-way';
    studioSub.textContent = `${categoryLabel(operation.category)} · ${reversibility}`;
  }

  function renderExplain(): void {
    const operation = currentOp();
    explainEl.replaceChildren();
    if (!operation) {
      explainEl.append(el('p', { class: 'empty-hint' }, 'Choose a tool to see what it does.'));
      return;
    }
    const reversible = operation.inverse
      ? 'Yes — Swap reverses it'
      : operation.category === 'hash'
        ? 'No — hashing is one-way'
        : operation.category === 'generate'
          ? 'No — the output is random'
          : 'No — inspection only';

    explainEl.append(
      el(
        'div',
        { class: 'explain-head' },
        el('h2', null, operation.name),
        el('span', { class: 'tag' }, categoryLabel(operation.category)),
      ),
      el('p', { class: 'explain-text' }, operation.description),
      el(
        'p',
        { class: 'explain-example' },
        el('span', { class: 'label' }, 'Example'),
        el('code', null, operation.example),
      ),
      el(
        'dl',
        { class: 'explain-facts' },
        el('div', null, el('dt', null, 'Category'), el('dd', null, categoryLabel(operation.category))),
        el('div', null, el('dt', null, 'Reversible'), el('dd', null, reversible)),
        el('div', null, el('dt', null, 'Runs'), el('dd', null, 'In this browser')),
      ),
    );
  }

  function renderInputMeta(): void {
    const stats = textStats(state.input);
    inputMeta.textContent = `${plural(stats.characters, 'character')} · ${plural(stats.words, 'word')} · ${plural(stats.bytes, 'byte')}`;
  }

  function updateActions(): void {
    const operation = currentOp();
    const hasOutput = Boolean(state.result?.text);
    const target = swapTarget();
    copyBtn.disabled = !hasOutput;
    swapBtn.disabled = !hasOutput || !target;
    swapBtn.title = target ? 'Swap input and output (Alt X)' : 'This operation cannot be reversed';
    sampleBtn.hidden = !operation?.sample;
    generateBtn.hidden = !operation?.noInput;
    inputEl.disabled = Boolean(operation?.noInput);
    inputPanel.classList.toggle('is-inactive', Boolean(operation?.noInput));
    inputEl.placeholder = operation?.noInput
      ? 'This tool creates its own output.'
      : 'Paste or type text here…';
  }

  function visibleChar(row: CodePointRow): string {
    if (row.code === 32) return '␠';
    if (row.code === 10) return '␊';
    if (row.code === 13) return '␍';
    if (row.code === 9) return '␉';
    if (row.code === 0xa0) return '⍽';
    if (row.category === 'Control' || row.category === 'Format') return '·';
    return row.char;
  }

  function statsGrid(stats: TextStats): HTMLElement {
    const cards: Array<{ label: string; value: number; note: string; main?: boolean }> = [
      { label: 'Characters', value: stats.characters, note: 'Unicode code points', main: true },
      { label: 'Words', value: stats.words, note: 'letter and number runs', main: true },
      { label: 'Bytes', value: stats.bytes, note: 'UTF-8 encoding', main: true },
      { label: 'Grapheme clusters', value: stats.graphemes, note: 'what you see as one character' },
      { label: 'Lines', value: stats.lines, note: 'separated by line breaks' },
      { label: 'Non-whitespace', value: stats.nonWhitespace, note: 'characters that print' },
    ];
    return el(
      'div',
      { class: 'stat-grid' },
      ...cards.map((card) =>
        el(
          'div',
          { class: `stat-card${card.main ? ' is-main' : ''}` },
          el('span', { class: 'stat-label' }, card.label),
          el('span', { class: 'stat-value' }, formatNumber(card.value)),
          el('span', { class: 'stat-note' }, card.note),
        ),
      ),
    );
  }

  function hashBlock(view: Extract<View, { type: 'hash' }>): HTMLElement {
    return el(
      'div',
      { class: 'view-stack' },
      el(
        'div',
        { class: 'view-head' },
        el('span', { class: 'tag' }, view.algorithm),
        el('span', { class: 'meta' }, `${view.bytes} bytes · ${view.bytes * 8} bits`),
      ),
      el(
        'div',
        { class: 'field' },
        el('div', { class: 'field-head' }, el('span', { class: 'field-label' }, 'Hex'), copyPill(() => view.hex, 'hex digest')),
        el('code', { class: 'field-value' }, view.hex),
      ),
      el(
        'div',
        { class: 'field' },
        el('div', { class: 'field-head' }, el('span', { class: 'field-label' }, 'Base64'), copyPill(() => view.base64, 'Base64 digest')),
        el('code', { class: 'field-value' }, view.base64),
      ),
    );
  }

  function claimTable(claims: Extract<View, { type: 'jwt' }>['claims']): HTMLElement {
    return el(
      'table',
      { class: 'data-table' },
      el(
        'thead',
        null,
        el('tr', null, el('th', { scope: 'col' }, 'Claim'), el('th', { scope: 'col' }, 'Value'), el('th', { scope: 'col' }, 'Meaning')),
      ),
      el(
        'tbody',
        null,
        ...claims.map((claim) =>
          el(
            'tr',
            null,
            el('td', null, el('code', null, claim.key)),
            el('td', { class: 'wrap' }, claim.value),
            el('td', { class: 'muted' }, claim.meaning || '—'),
          ),
        ),
      ),
    );
  }

  function jwtBlock(view: Extract<View, { type: 'jwt' }>): HTMLElement {
    const wrap = el(
      'div',
      { class: 'view-stack' },
      el(
        'div',
        { class: 'warn-box', role: 'note' },
        el('strong', null, 'Decoded, not verified'),
        el(
          'ul',
          null,
          ...view.warnings.map((warning) => el('li', null, warning)),
        ),
      ),
      el(
        'div',
        { class: 'fact-grid' },
        ...view.facts.map((fact) =>
          el(
            'div',
            { class: `fact${fact.tone ? ` ${fact.tone}` : ''}` },
            el('span', { class: 'fact-label' }, fact.label),
            el('span', { class: 'fact-value' }, fact.value),
          ),
        ),
      ),
    );

    for (const block of view.blocks) {
      wrap.append(
        el(
          'div',
          { class: 'block' },
          el(
            'div',
            { class: 'block-head' },
            el('span', { class: 'block-label' }, block.label),
            copyPill(() => block.text, block.label.toLowerCase()),
          ),
          el('pre', { class: 'block-pre' }, block.text),
        ),
      );
    }

    if (view.claims.length) {
      wrap.append(
        el(
          'div',
          { class: 'block' },
          el('div', { class: 'block-head' }, el('span', { class: 'block-label' }, 'Claims')),
          el('div', { class: 'table-scroll' }, claimTable(view.claims)),
        ),
      );
    }

    return wrap;
  }

  function codePointsBlock(view: Extract<View, { type: 'codepoints' }>): HTMLElement {
    return el(
      'div',
      { class: 'view-stack' },
      statsGrid(view.stats),
      el(
        'div',
        { class: 'table-scroll' },
        el(
          'table',
          { class: 'data-table' },
          el(
            'thead',
            null,
            el(
              'tr',
              null,
              ...['#', 'Char', 'Code point', 'UTF-8 bytes', 'UTF-16', 'Category'].map((heading) =>
                el('th', { scope: 'col' }, heading),
              ),
            ),
          ),
          el(
            'tbody',
            null,
            ...view.rows.map((row) =>
              el(
                'tr',
                null,
                el('td', { class: 'num' }, String(row.index + 1)),
                el(
                  'td',
                  null,
                  el('code', { class: 'glyph', title: row.note ?? row.hex }, visibleChar(row)),
                ),
                el('td', null, el('code', null, row.hex), el('span', { class: 'muted' }, ` · ${row.decimal}`)),
                el('td', null, el('code', null, row.utf8)),
                el('td', null, el('code', null, row.utf16)),
                el(
                  'td',
                  null,
                  row.category,
                  row.note ? el('span', { class: 'row-note' }, row.note) : null,
                ),
              ),
            ),
          ),
        ),
      ),
      view.hidden
        ? el(
            'p',
            { class: 'meta' },
            `Showing the first ${formatNumber(view.rows.length)} code points; ${formatNumber(view.hidden)} more are not displayed.`,
          )
        : null,
    );
  }

  function emptyOutput(): HTMLElement {
    const operation = currentOp();
    if (!state.steps.length) return el('p', { class: 'empty-hint' }, 'Choose a tool to start.');
    if (operation?.noInput) {
      return el('p', { class: 'empty-hint' }, 'Press Generate to create a new UUID.');
    }
    return el(
      'p',
      { class: 'empty-hint' },
      'Output appears here as you type. Nothing leaves this device.',
    );
  }

  function renderOutput(): void {
    outputBody.replaceChildren();
    outputFoot.replaceChildren();

    if (state.error) {
      outputBody.append(
        el(
          'div',
          { class: 'error-box', role: 'alert' },
          el('strong', null, 'This input cannot be processed'),
          el('p', null, state.error),
        ),
      );
      updateActions();
      return;
    }

    const result = state.result;
    if (!result) {
      outputBody.append(emptyOutput());
      updateActions();
      return;
    }

    const view: View = result.view ?? { type: 'text' };
    switch (view.type) {
      case 'text':
        if (!result.text) {
          outputBody.append(emptyOutput());
          break;
        }
        outputBody.append(el('pre', { class: 'code-output', tabindex: '0' }, result.text));
        break;
      case 'hash':
        outputBody.append(hashBlock(view));
        break;
      case 'jwt':
        outputBody.append(jwtBlock(view));
        break;
      case 'codepoints':
        outputBody.append(codePointsBlock(view));
        break;
      case 'stats':
        outputBody.append(statsGrid(view.stats));
        break;
    }

    if (result.note) {
      outputFoot.append(el('span', { class: 'meta' }, result.note));
    } else if (result.text) {
      const stats = textStats(result.text);
      outputFoot.append(
        el(
          'span',
          { class: 'meta' },
          `${plural(stats.characters, 'character')} · ${plural(stats.bytes, 'byte')}`,
        ),
      );
    }

    updateActions();
  }

  /* -------------------------------------------------------- listeners */

  search.addEventListener('input', () => {
    state.search = search.value;
    renderTools();
  });

  inputEl.addEventListener('input', () => {
    state.input = inputEl.value;
    renderInputMeta();
    scheduleProcess();
  });

  addStep.addEventListener('change', () => {
    const id = addStep.value;
    addStep.value = '';
    addStepToPipeline(id);
  });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (theme === 'auto') applyTheme('auto');
  });

  window.addEventListener('keydown', (event) => {
    const modifier = event.metaKey || event.ctrlKey;
    const typing =
      event.target instanceof HTMLElement &&
      (event.target.tagName === 'TEXTAREA' ||
        event.target.tagName === 'INPUT' ||
        event.target.isContentEditable);

    if (modifier && !event.shiftKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      search.focus();
      search.select();
      return;
    }
    if (modifier && event.key === 'Enter') {
      event.preventDefault();
      void runNow();
      return;
    }
    if (event.altKey && !modifier && event.code === 'KeyC') {
      event.preventDefault();
      copyOutput();
      return;
    }
    if (event.altKey && !modifier && event.code === 'KeyX') {
      event.preventDefault();
      swap();
      return;
    }
    if (event.altKey && !modifier && event.code === 'KeyL') {
      event.preventDefault();
      clearInput();
      return;
    }
    if (event.altKey && !modifier && event.code === 'KeyR') {
      event.preventDefault();
      resetAll();
      return;
    }
    if (event.key === '?' && !typing && !modifier) {
      event.preventDefault();
      if (!shortcutsDialog.open) shortcutsDialog.showModal();
      return;
    }
    if (event.key === 'Escape' && shortcutsDialog.open) {
      shortcutsDialog.close();
    }
  });

  /* ------------------------------------------------------------- mount */

  root.replaceChildren(
    nav,
    el('main', { id: 'top' }, hero, workspace, how, privacy),
    footer,
    shortcutsDialog,
  );
  document.body.append(toastEl);

  applyTheme(theme);
  renderTools();
  renderPipeline();
  renderStudioHead();
  renderExplain();
  renderInputMeta();
  renderOutput();
  void runNow();
}
