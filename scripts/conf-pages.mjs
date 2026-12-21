#!/usr/bin/env node
// Builds the config editor and the plain text references of a guide from the
// conf spec JSON that the app writes from its own source.
//
//   node scripts/conf-pages.mjs <path to spec json>
//
// Writes docs/config.html, docs/<app>.conf.txt, docs/<app>-conf.json, docs/llms.txt.
// The page frame (head links, skip link, header, footer) comes from docs/index.html.
// An optional scripts/conf-lab.html (a <style> block, a <section> and a <script>)
// is placed above the editor.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const docs = path.join(root, 'docs');
const specArg = process.argv[2];
if (!specArg) { console.error('usage: node scripts/conf-pages.mjs <path to spec json>'); process.exit(2); }
const raw = fs.readFileSync(specArg, 'utf8');
const spec = JSON.parse(raw);
for (const f of ['app', 'file', 'version', 'format', 'sections', 'options', 'lines']) {
  if (!(f in spec)) throw new Error('spec has no ' + f);
}
const APP = spec.app;
const FILE = spec.file;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const read = (p) => fs.readFileSync(p, 'utf8');

// ---------- the page frame, taken from index.html ----------
const index = read(path.join(docs, 'index.html'));
const grab = (re, what) => { const m = re.exec(index); if (!m) throw new Error('index.html has no ' + what); return m; };
const siteTitle = grab(/<title>([^<]*)<\/title>/, 'title')[1];
const themeColor = grab(/<meta name="theme-color" content="([^"]*)"/, 'theme-color')[1];
const ogImage = (/<meta property="og:image" content="([^"]*)"/.exec(index) || [])[1] || '';
const iconHref = (/<link rel="icon"[^>]*>/.exec(index) || [''])[0];
const bodyStart = index.indexOf('<a class="skip"');
const mainAt = index.indexOf('<main id="main">');
const mainEnd = index.lastIndexOf('</main>');
if (bodyStart < 0 || mainAt < 0 || mainEnd < 0) throw new Error('index.html frame not as expected');
let prefix = index.slice(bodyStart, mainAt);
let suffix = index.slice(mainEnd + '</main>'.length, index.indexOf('</body>'));
if (/<script/.test(prefix + suffix)) throw new Error('frame has a script');
prefix = prefix.replace(/ aria-current="page"/g, '');
if (!/<a href="config\.html"/.test(prefix)) throw new Error('nav has no config link: add it to every page first');
prefix = prefix.replace(/<a href="config\.html">/, '<a href="config.html" aria-current="page">');
const siteUrl = (() => {
  const files = [path.join(root, 'README.md'), ...fs.readdirSync(docs).filter((f) => f.endsWith('.html')).map((f) => path.join(docs, f))];
  for (const f of files) {
    const m = /https:\/\/zanoshky\.github\.io\/([a-z0-9-]+)\//.exec(read(f));
    if (m) return 'https://zanoshky.github.io/' + m[1] + '/';
  }
  throw new Error('no site url found in README.md or docs');
})();
const css = read(path.join(docs, 'style.css'));
const hasTile = /\.tile\s*\{/.test(css);
const card = hasTile ? 'ce-card tile' : 'ce-card';
const pageUrl = siteUrl + 'config.html';
const appName = APP.charAt(0).toUpperCase() + APP.slice(1);

// ---------- optional look lab ----------
let labStyle = '', labBody = '';
const labPath = path.join(here, 'conf-lab.html');
if (fs.existsSync(labPath)) {
  const lab = read(labPath);
  const sm = /<style>[\s\S]*?<\/style>/.exec(lab);
  labStyle = sm ? sm[0] : '';
  labBody = lab.replace(/<style>[\s\S]*?<\/style>/, '').trim();
}

// optional text about the file that the spec cannot say, placed after the how to use tile
const introPath = path.join(here, 'conf-intro.html');
const intro = fs.existsSync(introPath) ? read(introPath).trim() : '';

// ---------- spec helpers ----------
const slug = (s) => (s === '' ? 'top' : s.replace(/[^a-z0-9]+/gi, '-'));
const kindWord = { bool: 'on or off', int: 'whole number', float: 'number', word: 'one of the words', color: 'colour', list: 'list', text: 'text' };
const rangeText = (o) => {
  if (o.kind === 'int' || o.kind === 'float') {
    if (o.min != null && o.max != null) return o.min + ' to ' + o.max;
    if (o.min != null) return o.min + ' or more';
    if (o.max != null) return o.max + ' or less';
  }
  if (o.kind === 'word' && o.values) return o.values.join(', ');
  if (o.kind === 'list' && o.values) return 'words such as ' + o.values.join(', ');
  return '';
};
const defText = (o) => (o.default == null ? '(unset)' : o.default === '' ? '(empty)' : o.default);
const bySection = new Map(spec.sections.map((s) => [s.name, []]));
spec.options.forEach((o, i) => {
  if (!bySection.has(o.section)) throw new Error('option in unknown section ' + o.section);
  bySection.get(o.section).push(i);
});
const linesBySection = new Map();
for (const l of spec.lines) {
  if (!bySection.has(l.section)) throw new Error('line in unknown section ' + l.section);
  (linesBySection.get(l.section) || linesBySection.set(l.section, []).get(l.section)).push(l);
}
// which keys a free form textarea accepts when a conf is pasted
const freeKeys = {};
for (const [s, ls] of linesBySection) {
  const keys = ls.map((l) => l.pattern.split(/\s*=/)[0].trim());
  freeKeys[s] = keys.some((k) => k.startsWith('<')) ? '*' : keys;
}

// ---------- plain text reference ----------
const blockTitle = (n) => (n === '' ? 'Top of the file' : n.split('.').map((p) => p + ' {').join(' ') + ' ' + Array(n.split('.').length).fill('}').join(' '));
const wrapText = (s, w) => { const rows = []; let cur = ''; for (const x of String(s).split(/\s+/)) { if (cur && (cur + ' ' + x).length > w) { rows.push(cur); cur = x; } else cur = cur ? cur + ' ' + x : x; } if (cur) rows.push(cur); return rows; };
function referenceText() {
  const out = [];
  out.push('# ' + FILE + ' reference for ' + appName + ' ' + spec.version);
  out.push('# ' + spec.format + '.');
  out.push('# Every option is shown as key = default, with its kind, range and meaning above it.');
  out.push('# An option that is not in your file keeps its default. An option marked unset has no default value.');
  out.push('# Live editor: ' + pageUrl);
  out.push('');
  for (const s of spec.sections) {
    const parts = s.name === '' ? [] : s.name.split('.');
    const pad = '    '.repeat(parts.length);
    const cmt = (text) => wrapText(text, 100 - pad.length).map((r) => pad + '# ' + r);
    out.push('# ===== ' + blockTitle(s.name) + ' =====');
    out.push(...wrapText(s.about, 98).map((r) => '# ' + r));
    parts.forEach((p, i) => out.push('    '.repeat(i) + p + ' {'));
    let group = '';
    for (const i of bySection.get(s.name)) {
      const o = spec.options[i];
      if ((o.group || '') !== group) { group = o.group || ''; if (group) out.push(pad + '# ---- ' + group + ' ----'); }
      const r = rangeText(o);
      out.push(...cmt(kindWord[o.kind] + (r ? ', ' + r : '') + '. ' + o.about));
      out.push(pad + (o.default == null ? '# ' + o.key + ' = (unset)' : (o.key + ' = ' + o.default).trimEnd()));
    }
    const lines = linesBySection.get(s.name) || [];
    if (lines.length) {
      out.push(pad + '# Free form lines of this section:');
      for (const l of lines) { out.push(...cmt(l.about)); out.push(pad + l.pattern); }
    }
    parts.forEach((p, i) => out.push('    '.repeat(parts.length - 1 - i) + '}'));
    out.push('');
  }
  return out.join('\n');
}

// ---------- llms.txt ----------
function llmsText() {
  const nestedSections = spec.sections.some((x) => x.name.includes('.'));
  const hasColor = spec.options.some((o) => o.kind === 'color');
  const sample = [];
  const top = spec.options.find((o) => o.section === '' && o.default != null);
  if (top) sample.push(top.key + ' = ' + top.default);
  const plain = spec.options.find((o) => o.section !== '' && !o.section.includes('.') && o.default != null);
  if (plain) sample.push('', plain.section + ' {', '    ' + plain.key + ' = ' + plain.default, '}');
  const nested = spec.options.find((o) => o.section.includes('.') && o.default != null);
  if (nested) {
    const p = nested.section.split('.');
    sample.push('', p[0] + ' {', '    ' + p[1] + ' {', '        ' + nested.key + ' = ' + nested.default, '    }', '}');
  }
  while (sample[0] === '') sample.shift();
  const guide = [];
  for (const [f, label] of [['index.html', 'Home'], ['guide.html', 'User guide'], ['cookbook.html', 'Cookbook of short recipes'], ['runbook.html', 'Runbook: what to do when something breaks'], ['faq.html', 'FAQ']]) {
    if (fs.existsSync(path.join(docs, f))) guide.push('- [' + label + '](' + siteUrl + (f === 'index.html' ? '' : f) + ')');
  }
  return [
    '# ' + appName + ' conf',
    '',
    '> ' + FILE + ' is the settings file of ' + appName + ' ' + spec.version + ', an Android launcher. It has ' + spec.options.length + ' options in ' + spec.sections.length + ' sections. This index lists the full reference in forms that scripts and AI can read.',
    '',
    '## Config',
    '',
    '- [Config editor and reference](' + pageUrl + '): pick values, see the file change, copy or download it',
    '- [' + APP + '.conf.txt](' + siteUrl + APP + '.conf.txt): every option with its default, range and meaning, as plain text',
    '- [' + APP + '-conf.json](' + siteUrl + APP + '-conf.json): the same data as JSON (sections, options, free form lines)',
    '',
    '## Guide',
    '',
    ...guide,
    '',
    '## How to write a conf',
    '',
    '- ' + spec.format + '.',
    '- A line is `key = value`. A section starts with `name {` and ends with `}`.' + (nestedSections ? ' Sections can nest.' : ''),
    '- A line that starts with `#` is a comment.',
    '- An option that is not in the file keeps its default. A bad value or an unknown key is skipped and listed as a note.',
    '- A number must be inside its range. A word option takes only the listed words.' + (hasColor ? ' A colour is `rgba(rrggbbaa)`, `rgb(rrggbb)` or `0xaarrggbb`.' : ''),
    ...(nestedSections ? ['- In the JSON, an option of section `a.b` is written as `a { b { key = value } }`.'] : []),
    '',
    'Example:',
    '',
    '```',
    ...sample,
    '```',
    '',
    'Paste the text into the app and save. The app reloads at once.',
    '',
  ].join('\n');
}


// ---------- the editor page ----------
const dataJson = JSON.stringify({
  file: FILE,
  url: pageUrl,
  sections: spec.sections.map((s) => s.name),
  free: freeKeys,
  opts: spec.options.map((o) => {
    const r = { s: o.section, k: o.key, t: o.kind, d: o.default == null ? null : String(o.default) };
    if (o.min != null) r.min = o.min;
    if (o.max != null) r.max = o.max;
    if (o.values && (o.kind === 'word')) r.v = o.values;
    return r;
  }),
}).replace(/</g, '\\u003c');

function optionHtml(o, i) {
  const id = 'f' + i;
  const meta = [kindWord[o.kind] || o.kind];
  const r = rangeText(o);
  if (r && o.kind !== 'word') meta.push(r);
  const hint = o.kind === 'word' ? '<p class="ce-meta">Words: ' + o.values.map((v) => '<code>' + esc(v) + '</code>').join(' ') + '</p>' : '';
  const dflt = '<span>default <code>' + esc(defText(o)) + '</code></span>';
  let ctl;
  const d = o.default == null ? '' : String(o.default);
  const desc = 'a' + i + ' e' + i;
  if (o.kind === 'bool') {
    const on = ['true', '1', 'yes', 'on'].includes(d.toLowerCase());
    ctl = '<label class="ce-sw" for="' + id + '"><input type="checkbox" role="switch" id="' + id + '"' + (on ? ' checked' : '') + ' aria-describedby="' + desc + '"><span class="ce-track" aria-hidden="true"></span><code>' + esc(o.key) + '</code><span class="ce-st" aria-hidden="true"></span></label>';
  } else {
    const label = '<label class="ce-l" for="' + id + '"><code>' + esc(o.key) + '</code></label>';
    let field;
    if (o.kind === 'int' || o.kind === 'float') {
      field = '<input class="ce-in" type="number" id="' + id + '" inputmode="' + (o.kind === 'int' ? 'numeric' : 'decimal') + '"' + (o.min != null ? ' min="' + o.min + '"' : '') + (o.max != null ? ' max="' + o.max + '"' : '') + ' step="' + (o.kind === 'int' ? '1' : 'any') + '" value="' + esc(d) + '" aria-describedby="' + desc + '">';
    } else if (o.kind === 'word') {
      const vals = o.values.includes(d) || d === '' ? o.values : [d, ...o.values];
      field = '<select class="ce-in" id="' + id + '" aria-describedby="' + desc + '">' + vals.map((v) => '<option' + (v === d ? ' selected' : '') + '>' + esc(v) + '</option>').join('') + '</select>';
    } else if (o.kind === 'color') {
      field = '<span class="ce-pair"><input class="ce-in" type="text" id="' + id + '" value="' + esc(d) + '" spellcheck="false" autocomplete="off" aria-describedby="' + desc + '"><input class="ce-pick" type="color" id="' + id + 'p" aria-label="Pick a colour for ' + esc(o.key) + '"></span>';
    } else {
      field = '<input class="ce-in" type="text" id="' + id + '" value="' + esc(d) + '"' + (o.default == null ? ' placeholder="(unset)"' : '') + ' spellcheck="false" autocomplete="off" aria-describedby="' + desc + '">';
    }
    ctl = label + field;
  }
  const hintList = o.kind === 'list' && o.values ? '<p class="ce-meta">Words such as: ' + o.values.map((v) => '<code>' + esc(v) + '</code>').join(' ') + '</p>' : '';
  return '<div class="ce-opt" data-i="' + i + '" id="k-' + slug(o.section) + '-' + esc(o.key.replace(/[^a-z0-9_.-]/gi, '_')) + '">' +
    '<div class="ce-top">' + ctl + '<button type="button" class="ce-undo" hidden aria-label="Set ' + esc(o.key) + ' back to its default">default</button></div>' +
    '<p class="ce-meta">' + esc(meta.join(', ')) + ' · ' + dflt + '</p>' + hint + hintList +
    '<p class="ce-about" id="a' + i + '">' + esc(o.about) + '</p>' +
    '<p class="ce-err" id="e' + i + '" role="alert" hidden></p></div>';
}

function sectionHtml(s) {
  const idx = bySection.get(s.name);
  const groups = new Map();
  const loose = [];
  for (const i of idx) {
    const g = spec.options[i].group || '';
    if (g) (groups.get(g) || groups.set(g, []).get(g)).push(i); else loose.push(i);
  }
  let body = loose.map((i) => optionHtml(spec.options[i], i)).join('');
  for (const [g, list] of groups) {
    body += '<details class="ce-grp" data-g="' + esc(g.toLowerCase()) + '"><summary>' + esc(g) + '<span class="ce-count">' + list.length + ' option' + (list.length === 1 ? '' : 's') + '</span></summary><div>' + list.map((i) => optionHtml(spec.options[i], i)).join('') + '</div></details>';
  }
  const lines = linesBySection.get(s.name) || [];
  let free = '';
  if (lines.length) {
    free = '<h3>Free form lines</h3><p>These lines have no fixed key list. Copy an example, change it, and put your own lines in the box. The box goes into the file as it is.</p>' +
      lines.map((l, n) => '<div class="ce-ex"><pre tabindex="0" id="x' + slug(s.name) + n + '">' + esc(l.pattern) + '</pre><button type="button" class="ce-btn ce-cp" data-for="x' + slug(s.name) + n + '" aria-label="Copy the example ' + esc(l.pattern.split(/\s*=/)[0]) + '">Copy</button><p>' + esc(l.about) + '</p></div>').join('') +
      '<label class="ce-l" for="free-' + slug(s.name) + '">Your own free form lines' + (s.name ? ' in ' + esc(s.name) : '') + ', one per line</label><textarea class="ce-in ce-free" id="free-' + slug(s.name) + '" data-s="' + esc(s.name) + '" rows="3" spellcheck="false" autocomplete="off"></textarea>';
  }
  const n = idx.length;
  const title = blockTitle(s.name);
  return '<section class="' + card + ' ce-sec" id="s-' + slug(s.name) + '" data-s="' + esc(s.name) + '" aria-labelledby="h-' + slug(s.name) + '"><h2 id="h-' + slug(s.name) + '">' + esc(title) + '</h2><p>' + esc(s.about) + '</p>' +
    (n ? '<p class="ce-meta">' + n + ' option' + (n === 1 ? '' : 's') + '</p>' : '') + body + free + '</section>';
}

const toc = spec.sections.map((s) => '<li><a href="#s-' + slug(s.name) + '">' + esc(s.name === '' ? 'Top of the file' : s.name.replace(/\./g, ' › ') + ' { }') + '</a></li>').join('');

const editorCss = `
.ce { --ce-field: var(--bg, #000); --ce-line: var(--line-hi, var(--violet, #8b5cff)); --ce-hi: var(--bright, #fff); --ce-on: var(--link, #7fe9ff); --ce-err: var(--warn, #ffb3a8); }
.ce [hidden] { display: none !important; }
.ce-card { border: 1px solid var(--ce-line); border-radius: 12px; background: var(--panel, var(--tile, transparent)); padding: 16px 18px 10px; margin: 0 0 16px; min-width: 0; }
.ce-card h2 { margin-top: 0; overflow-wrap: anywhere; }
.ce-card h3 { margin: 18px 0 8px; }
.ce-layout { display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); }
@media (min-width: 1000px) {
  .ce-layout { grid-template-columns: minmax(0, 1fr) minmax(0, 27rem); align-items: start; }
  .ce-side { grid-column: 2; grid-row: 1; position: sticky; top: 12px; max-height: calc(100vh - 24px); overflow: auto; }
  .ce-main { grid-column: 1; grid-row: 1; }
}
.ce-side, .ce-main { min-width: 0; }
.ce-in, .ce-pick, .ce-btn, .ce-undo, .ce-search { font: inherit; color: var(--ce-hi); background: var(--ce-field); border: 2px solid var(--ce-line); border-radius: 10px; min-height: 48px; }
.ce-in, .ce-search { width: 100%; padding: 6px 12px; }
textarea.ce-in { min-height: 96px; font-family: var(--mono, monospace); }
.ce-pick { width: 56px; padding: 2px; cursor: pointer; flex: none; }
.ce-pair { display: flex; gap: 8px; }
.ce-btn, .ce-undo { cursor: pointer; padding: 0 18px; font-weight: 700; min-width: 48px; }
.ce-btn.ce-main-btn { background: var(--ce-on); color: #000; border-color: var(--ce-on); }
.ce-btn:hover, .ce-undo:hover { border-color: var(--ce-on); }
.ce-undo { margin-left: auto; flex: none; padding: 0 12px; }
.ce :focus-visible { outline: 3px solid var(--ce-on); outline-offset: 3px; }
.ce-in:focus-visible, .ce-search:focus-visible { outline-color: var(--ce-on); }
.ce-actions { display: flex; flex-wrap: wrap; gap: 10px; margin: 10px 0; }
.ce-out { margin: 0 0 10px; padding: 12px 14px; max-height: 24rem; overflow: auto; white-space: pre; font: 14px/1.5 var(--mono, monospace); color: var(--ce-hi); background: var(--ce-field); border: 2px solid var(--ce-line); border-radius: 10px; }
.ce-ex pre { margin: 0 0 6px; padding: 10px 12px; overflow-x: auto; white-space: pre; font: 14px/1.5 var(--mono, monospace); background: var(--ce-field); border: 1px solid var(--ce-line); border-radius: 8px; }
.ce-ex { margin: 0 0 14px; }
.ce-ex p { margin: 6px 0 0; }
.ce-opt { padding: 10px 0 10px 12px; margin: 0 0 6px; border-top: 1px solid rgba(128, 128, 160, 0.3); border-left: 4px solid transparent; min-width: 0; }
.ce-opt[data-changed] { border-left-color: var(--ce-on); }
.ce-opt[data-bad] { border-left-color: var(--ce-err); }
.ce-top { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ce-top > .ce-l { flex: 0 0 100%; }
.ce-l { display: flex; align-items: center; min-height: 32px; font-weight: 700; }
.ce-meta { margin: 4px 0; font-size: 14px; color: var(--dim); overflow-wrap: anywhere; }
.ce-about { margin: 4px 0 0; overflow-wrap: anywhere; }
.ce-err { margin: 6px 0 0; color: var(--ce-err); font-weight: 700; }
.ce-opt code, .ce-meta code { white-space: normal; overflow-wrap: anywhere; }
.ce-sw { display: flex; align-items: center; gap: 12px; min-height: 48px; cursor: pointer; flex: 1 1 auto; min-width: 0; }
.ce-sw input { position: absolute; opacity: 0; width: 48px; height: 48px; margin: 0; cursor: pointer; }
.ce-track { position: relative; flex: none; width: 52px; height: 30px; border-radius: 15px; border: 2px solid var(--ce-line); background: var(--ce-field); }
.ce-track::after { content: ""; position: absolute; left: 3px; top: 3px; width: 20px; height: 20px; border-radius: 50%; background: var(--dim); transition: transform 0.2s; }
.ce-sw input:checked + .ce-track { background: var(--ce-on); border-color: var(--ce-on); }
.ce-sw input:checked + .ce-track::after { transform: translateX(22px); background: #000; }
.ce-sw input:focus-visible + .ce-track { outline: 3px solid var(--ce-on); outline-offset: 3px; }
.ce-st::after { content: "off"; color: var(--dim); font-size: 14px; }
.ce-sw input:checked ~ .ce-st::after { content: "on"; }
.ce-grp { border: 1px solid var(--ce-line); border-radius: 10px; margin: 10px 0; background: transparent; }
.ce-grp > summary { cursor: pointer; }
.ce-grp > div { padding: 0 12px 6px; }
.ce-count { margin-left: auto; font-weight: 400; color: var(--dim); font-size: 14px; }
.ce-notes { margin: 8px 0; padding-left: 20px; }
.ce-notes li { margin-bottom: 4px; overflow-wrap: anywhere; }
.ce-toc ol { list-style: none; margin: 0; padding: 0; columns: 2 14rem; column-gap: 24px; }
.ce-toc a { display: flex; align-items: center; min-height: 48px; }
.ce-tog { display: flex; align-items: center; gap: 12px; min-height: 48px; cursor: pointer; }
.ce-tog input { position: absolute; opacity: 0; width: 48px; height: 48px; margin: 0; }
.ce-tog input:checked + .ce-track { background: var(--ce-on); border-color: var(--ce-on); }
.ce-tog input:checked + .ce-track::after { transform: translateX(22px); background: #000; }
.ce-tog input:focus-visible + .ce-track { outline: 3px solid var(--ce-on); outline-offset: 3px; }
.ce-filebtn { position: relative; display: inline-flex; align-items: center; }
.ce-filebtn input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.ce-filebtn:focus-within { outline: 3px solid var(--ce-on); outline-offset: 3px; }
.ce-top > .ce-in, .ce-top > .ce-pair { flex: 1 1 12rem; min-width: 0; }
.ce-fade { animation: ce-fade 0.35s ease-out; }
@keyframes ce-fade { from { opacity: 0.35; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .ce-fade { animation: none; } .ce-track::after { transition: none; } }
`;

const editorJs = String.raw`
(function () {
  'use strict';
  var D = JSON.parse(document.getElementById('ce-data').textContent);
  var O = D.opts, rows = [], bySK = {}, i;
  var out = document.getElementById('ce-out'), status = document.getElementById('ce-status');
  var full = document.getElementById('ce-full');
  var COLOR = /^(rgba\([0-9a-f]{8}\)|rgb\([0-9a-f]{6}\)|0x[0-9a-f]{8}|#[0-9a-f]{6})$/i;
  var TRUE = ['true', '1', 'yes', 'on'];
  function isTrue(v) { return TRUE.indexOf(String(v).toLowerCase()) >= 0; }
  function boolWords(o) { var d = (o.d || '').toLowerCase(); return (d === 'on' || d === 'off') ? ['on', 'off'] : ['true', 'false']; }
  function num(s) { return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN; }
  function say(msg) { status.textContent = msg; }

  // check one value against the kind, the range and the words of an option
  function check(o, v) {
    v = String(v).trim();
    if (o.t === 'bool') { var w = v.toLowerCase(); if (TRUE.indexOf(w) >= 0) { return { v: boolWords(o)[0] }; } if (['false', '0', 'no', 'off'].indexOf(w) >= 0) { return { v: boolWords(o)[1] }; } return { err: 'Use true or false.' }; }
    if (o.t === 'int' || o.t === 'float') {
      var n = num(v);
      if (v === '' || isNaN(n)) { return { err: 'Type a ' + (o.t === 'int' ? 'whole number' : 'number') + '.' }; }
      if (o.t === 'int' && n % 1 !== 0) { return { err: 'Type a whole number.' }; }
      if (o.min !== undefined && n < o.min) { return { err: 'The lowest value is ' + o.min + '.' }; }
      if (o.max !== undefined && n > o.max) { return { err: 'The highest value is ' + o.max + '.' }; }
      return { v: String(n) };
    }
    if (o.t === 'word') {
      var hit = o.v.filter(function (x) { return x.toLowerCase() === v.toLowerCase(); })[0];
      return hit === undefined ? { err: 'Use one of: ' + o.v.join(', ') + '.' } : { v: hit };
    }
    if (o.t === 'color') { return COLOR.test(v) ? { v: v } : { err: 'Use rgba(rrggbbaa), rgb(rrggbb), 0xaarrggbb or #rrggbb.' }; }
    if (/[\r\n]/.test(v)) { return { err: 'Use one line.' }; }
    return { v: v };
  }
  function same(o, v) {
    if (o.d === null) { return v === ''; }
    if (o.t === 'int' || o.t === 'float') { return Number(v) === Number(o.d); }
    if (o.t === 'bool') { return isTrue(v) === isTrue(o.d); }
    return v === o.d;
  }

  // bind every row
  var rowEls = document.querySelectorAll('.ce-opt');
  for (i = 0; i < rowEls.length; i++) {
    var el = rowEls[i], idx = +el.getAttribute('data-i'), o = O[idx];
    var r = { o: o, el: el, inp: document.getElementById('f' + idx), pick: document.getElementById('f' + idx + 'p'), err: document.getElementById('e' + idx), undo: el.querySelector('.ce-undo'), val: o.d, bad: false, find: null };
    rows[idx] = r; bySK[o.s + '\u0000' + o.k] = r;
  }
  function raw(r) { return r.o.t === 'bool' ? (r.inp.checked ? 'true' : 'false') : r.inp.value; }
  function toPick(r) {
    if (!r.pick) { return; }
    var m = /^(?:rgba\(([0-9a-f]{6})[0-9a-f]{2}\)|rgb\(([0-9a-f]{6})\)|0x[0-9a-f]{2}([0-9a-f]{6})|#([0-9a-f]{6}))$/i.exec(r.inp.value.trim());
    if (m) { r.pick.value = '#' + (m[1] || m[2] || m[3] || m[4]).toLowerCase(); }
  }
  function update(r) {
    var o = r.o, text = raw(r), res;
    r.bad = false;
    if (r.inp.validity && r.inp.validity.badInput) { res = { err: 'Type a number.' }; }
    else if (o.t !== 'bool' && text.trim() === '') { res = { v: o.d === null ? '' : o.d }; }
    else { res = check(o, text); }
    if (res.err) { r.bad = true; r.val = o.d === null ? '' : o.d; r.err.textContent = res.err + ' This line stays at its default.'; r.err.hidden = false; r.inp.setAttribute('aria-invalid', 'true'); }
    else { r.val = res.v; r.err.hidden = true; r.err.textContent = ''; r.inp.removeAttribute('aria-invalid'); }
    var changed = !r.bad && !same(o, r.val);
    r.el.toggleAttribute('data-changed', changed); r.el.toggleAttribute('data-bad', r.bad);
    r.undo.hidden = !(changed || r.bad);
  }
  function setRaw(r, v) {
    if (r.o.t === 'bool') { r.inp.checked = isTrue(v); } else { r.inp.value = v; }
    toPick(r); update(r);
  }
  function resetAll() {
    for (var k = 0; k < rows.length; k++) { setRaw(rows[k], rows[k].o.d === null ? '' : rows[k].o.d); }
    var fr = document.querySelectorAll('.ce-free'); for (var f = 0; f < fr.length; f++) { fr[f].value = ''; }
  }

  // build the conf text
  function freeLines(s) {
    var ta = document.querySelector('.ce-free[data-s="' + s + '"]');
    return ta ? ta.value.split(/\r?\n/).map(function (x) { return x.replace(/\s+$/, ''); }).filter(function (x) { return x !== ''; }) : [];
  }
  function build() {
    var root = { keys: [], free: freeLines(''), kids: {}, order: [] }, any = false, k;
    function node(s) {
      var n = root, parts = s === '' ? [] : s.split('.');
      parts.forEach(function (p) { if (!n.kids[p]) { n.kids[p] = { keys: [], free: [], kids: {}, order: [] }; n.order.push(p); } n = n.kids[p]; });
      return n;
    }
    D.sections.forEach(function (s) { if (s !== '') { var fl = freeLines(s); if (fl.length) { node(s).free = fl; any = true; } } });
    if (root.free.length) { any = true; }
    for (k = 0; k < rows.length; k++) {
      var r = rows[k], o = r.o, v = r.val;
      if (o.d === null && v === '') { continue; }
      if (!full.checked && same(o, v)) { continue; }
      node(o.s).keys.push(o.k + ' = ' + v); any = true;
    }
    var L = ['# ' + D.file + ' from ' + D.url, ''];
    function emit(n, ind) {
      n.keys.forEach(function (x) { L.push(ind + x); });
      n.free.forEach(function (x) { L.push(ind + x); });
      n.order.forEach(function (p) {
        if (ind === '' && L[L.length - 1] !== '') { L.push(''); }
        L.push(ind + p + ' {'); emit(n.kids[p], ind + '    '); L.push(ind + '}');
      });
    }
    emit(root, '');
    if (!any) { L.push('# Every value is the default. Change a control and the line shows here.'); }
    return L.join('\n') + '\n';
  }
  var text = '';
  function refresh() { text = build(); out.textContent = text; }
  function changedCount() { var c = 0; rows.forEach(function (r) { if (!r.bad && !same(r.o, r.val)) { c++; } }); return c; }

  // events on the controls
  document.getElementById('ce-rows').addEventListener('input', function (e) {
    var t = e.target, row = t.closest && t.closest('.ce-opt');
    if (t.classList && t.classList.contains('ce-free')) { refresh(); return; }
    if (!row) { return; }
    var r = rows[+row.getAttribute('data-i')];
    if (t === r.pick) {
      var cur = /^(?:rgba\([0-9a-f]{6}([0-9a-f]{2})\)|0x([0-9a-f]{2})[0-9a-f]{6})$/i.exec(r.inp.value.trim());
      r.inp.value = 'rgba(' + r.pick.value.slice(1) + (cur ? (cur[1] || cur[2]) : 'ff') + ')';
    } else { toPick(r); }
    update(r); refresh();
  });
  document.getElementById('ce-rows').addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button'); if (!b) { return; }
    if (b.classList.contains('ce-undo')) { var r = rows[+b.closest('.ce-opt').getAttribute('data-i')]; setRaw(r, r.o.d === null ? '' : r.o.d); refresh(); r.inp.focus(); }
    if (b.classList.contains('ce-cp')) { copyText(document.getElementById(b.getAttribute('data-for')).textContent, 'Copied the example.'); }
  });
  full.addEventListener('change', refresh);

  // copy, download, reset
  function copyText(t, msg) {
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (x) { ok = false; }
      document.body.removeChild(ta); say(ok ? msg : 'Copy did not work. Select the text and copy it.');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).then(function () { say(msg); }, fallback); } else { fallback(); }
  }
  document.getElementById('ce-copy').addEventListener('click', function () { copyText(text, 'Copied ' + D.file + '.'); });
  document.getElementById('ce-save').addEventListener('click', function () {
    var a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.href = u; a.download = D.file; document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(u); }, 1000); say('Saved ' + D.file + '.');
  });
  document.getElementById('ce-reset').addEventListener('click', function () { resetAll(); refresh(); notes([]); say('Every value is back to its default.'); });

  // read a conf
  var notesEl = document.getElementById('ce-notes');
  function notes(list) {
    notesEl.textContent = '';
    list.forEach(function (n) { var li = document.createElement('li'); li.textContent = n; notesEl.appendChild(li); });
    notesEl.hidden = list.length === 0;
  }
  function freeAccepts(s, key) { var f = D.free[s]; return f === '*' || (f && f.indexOf(key) >= 0); }
  function parse(src) {
    var lines = src.split(/\r?\n/), stack = [], list = [], free = {}, set = {}, n = 0, bad = 0, m, ln;
    resetAll();
    for (ln = 0; ln < lines.length; ln++) {
      var t = lines[ln].trim();
      if (t === '' || t.charAt(0) === '#') { continue; }
      if (t === '}') { if (stack.length) { stack.pop(); } else { list.push('Line ' + (ln + 1) + ': a } with no section.'); } continue; }
      if ((m = /^([^={}\s][^={}]*?)\s*\{$/.exec(t))) { stack.push(m[1].trim()); continue; }
      if (!(m = /^([^=]+?)\s*=\s*(.*)$/.exec(t))) { list.push('Line ' + (ln + 1) + ': not a key = value line: ' + t); bad++; continue; }
      var key = m[1].trim(), val = m[2].trim(), sec = stack.join('.'), r = bySK[sec + '\u0000' + key];
      if (!r && key.indexOf(':') > 0) { var p = key.split(':'), k2 = p.pop(), s2 = (sec ? sec + '.' : '') + p.join('.'); r = bySK[s2 + '\u0000' + k2]; }
      if (r) {
        var res = check(r.o, val);
        if (res.err) { list.push('Line ' + (ln + 1) + ': ' + key + ' = ' + val + ': ' + res.err); bad++; continue; }
        setRaw(r, res.v); set[key] = 1; n++; continue;
      }
      if (freeAccepts(sec, key)) { (free[sec] = free[sec] || []).push(t); n++; continue; }
      list.push('Line ' + (ln + 1) + ': unknown key ' + key + (sec ? ' in ' + sec : ' at the top') + '.'); bad++;
    }
    if (stack.length) { list.push('The text ends inside ' + stack.join(' { ') + ' {. A } is missing.'); }
    Object.keys(free).forEach(function (s) { var ta = document.querySelector('.ce-free[data-s="' + s + '"]'); if (ta) { ta.value = free[s].join('\n'); } });
    refresh(); notes(list);
    say('Read ' + n + ' line' + (n === 1 ? '' : 's') + '. ' + changedCount() + ' value' + (changedCount() === 1 ? ' differs' : 's differ') + ' from the default.' + (bad ? ' ' + bad + ' line' + (bad === 1 ? ' was' : 's were') + ' skipped. See the notes.' : ''));
  }
  document.getElementById('ce-read').addEventListener('click', function () { parse(document.getElementById('ce-paste').value); });
  document.getElementById('ce-file').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0]; if (!f) { return; }
    var fr = new FileReader();
    fr.onload = function () { document.getElementById('ce-paste').value = String(fr.result); parse(String(fr.result)); };
    fr.onerror = function () { say('Could not read that file.'); };
    fr.readAsText(f); e.target.value = '';
  });

  // find
  var search = document.getElementById('ce-search'), count = document.getElementById('ce-count');
  var secs = document.querySelectorAll('.ce-sec'), grps = document.querySelectorAll('.ce-grp');
  var wasQ = false;
  function find() {
    var q = search.value.trim().toLowerCase(), shown = 0, w = q.split(/\s+/).filter(Boolean);
    rows.forEach(function (r) {
      if (r.find === null) { r.find = (r.o.s + ' ' + r.o.k + ' ' + r.el.textContent).toLowerCase(); }
      var gn = r.el.closest('.ce-grp'), hay = r.find + (gn ? ' ' + gn.getAttribute('data-g') : '');
      var ok = w.every(function (x) { return hay.indexOf(x) >= 0; });
      r.el.hidden = !ok; if (ok) { shown++; }
    });
    Array.prototype.forEach.call(grps, function (g) {
      var any = !!g.querySelector('.ce-opt:not([hidden])'); g.hidden = !any;
      if (q) { g.open = any; } else if (wasQ) { g.open = false; }
    });
    Array.prototype.forEach.call(secs, function (s) { s.hidden = !!q && !s.querySelector('.ce-opt:not([hidden])'); });
    wasQ = !!q;
    count.textContent = q ? shown + ' of ' + rows.length + ' options match.' : rows.length + ' options.';
  }
  search.addEventListener('input', find);

  resetAll(); refresh(); find();
})();
`;

function pageHtml() {
  const desc = 'Edit ' + FILE + ' online. Pick a value for every option, see the file change, copy it or download it. ' + spec.options.length + ' options of ' + appName + ' ' + spec.version + '.';
  // where the app takes the text: the rows are named in the app
  const HOW = {
    hyprtile: {
      paste: 'In ' + appName + ', open the menu, then <code>text and json editor</code>, and open <code>' + FILE + '</code>. Paste the text and save. ' + appName + ' reloads the file at once.',
      file: 'Move the file to your phone. In the same editor, tap <code>open from phone</code>, pick the file and save.',
    },
    phosphor: {
      paste: 'To add a few settings, press <code>Copy</code>. In ' + appName + ', open <code>Settings</code>, then <code>config file</code>, then <code>paste settings</code>. The app changes only the settings that are in the text. To replace your whole setup, turn on <code>Show every line</code>, press <code>Copy</code>, open <code>' + FILE + '</code> in the same place, paste the text and save. A setting with no line then goes back to its default.',
      file: 'Move the file to your phone. Open <code>' + FILE + '</code> in <code>Settings</code>, <code>config file</code>. In the editor tap <code>open from phone</code>, pick the file and save. Save the full file (with every line) to replace your whole setup.',
    },
  }[APP] || { paste: 'Paste the text into ' + appName + ' and save.', file: 'Move the file to your phone and open it in the app.' };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Config editor and reference · ${esc(siteTitle)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="theme-color" content="${esc(themeColor)}">
<meta property="og:title" content="Config editor and reference · ${esc(siteTitle)}">
<meta property="og:url" content="${esc(pageUrl)}">
<link rel="canonical" href="${esc(pageUrl)}">
<meta property="og:description" content="${esc(desc)}">
${ogImage ? '<meta property="og:image" content="' + esc(ogImage) + '">\n' : ''}${iconHref}
<link rel="stylesheet" href="style.css">
<style>${editorCss}</style>
${labStyle}
</head>
<body>
${prefix}<main id="main" class="ce ce-fade">

${/\.eyebrow\s*\{/.test(css) ? '<div class="eyebrow">~/config</div>\n' : ''}<h1>Config editor and reference</h1>${/\.underline\s*\{/.test(css) ? '\n<div class="underline" aria-hidden="true"></div>' : ''}
<p class="lede">Every setting of <code>${esc(FILE)}</code> in one page. Pick values, watch the file change, then copy it into ${esc(appName)}. The page works offline once it has loaded.</p>

<section class="${card}" aria-labelledby="how-h"><h2 id="how-h">How to use it</h2>
<ol>
<li>Pick values in the controls below. Only the lines that differ from the default go into the file. Turn on <code>show every line</code> to see the whole file.</li>
<li>Check the text in the box <em>Your ${esc(FILE)}</em>. It changes as you type. A bad value shows a message and stays at its default.</li>
<li>${APP === 'phosphor' ? '' : 'Press <strong>Copy</strong>. '}${HOW.paste}</li>
<li>Or press <strong>Download</strong>. ${HOW.file}</li>
<li>To change a file you already have, paste it in <em>Read an existing file</em>, or open it from your computer. The controls then show your values.</li>
</ol>
<p>The same data is here as plain text for scripts and AI: <a href="${esc(APP)}.conf.txt">${esc(APP)}.conf.txt</a>, <a href="${esc(APP)}-conf.json">${esc(APP)}-conf.json</a> and <a href="llms.txt">llms.txt</a>.</p>
<p>More help: ${['cookbook', 'runbook', 'faq'].filter((f) => fs.existsSync(path.join(docs, f + '.html'))).map((f) => '<a href="' + f + '.html">' + f + '</a>').join(', ')}.</p>
<p class="ce-meta">${esc(spec.format)}. Version ${esc(spec.version)}.</p></section>
${intro}
${labBody}
<div class="ce-layout">
<div class="ce-side">
<section class="${card}" aria-labelledby="out-h"><h2 id="out-h">Your ${esc(FILE)}</h2>
<label class="ce-tog" for="ce-full"><input type="checkbox" role="switch" id="ce-full"><span class="ce-track" aria-hidden="true"></span>Show every line</label>
<pre class="ce-out" id="ce-out" tabindex="0" role="region" aria-label="The text of ${esc(FILE)}"></pre>
<div class="ce-actions"><button type="button" class="ce-btn ce-main-btn" id="ce-copy">Copy</button><button type="button" class="ce-btn" id="ce-save">Download as ${esc(FILE)}</button><button type="button" class="ce-btn" id="ce-reset">Reset</button></div>
<p class="ce-meta" id="ce-status" role="status" aria-live="polite"></p>
<h3>Read an existing file</h3>
<label class="ce-l" for="ce-paste">Paste your ${esc(FILE)} here</label>
<textarea class="ce-in" id="ce-paste" rows="5" spellcheck="false" autocomplete="off"></textarea>
<div class="ce-actions"><button type="button" class="ce-btn" id="ce-read">Read the text</button><label class="ce-btn ce-filebtn" for="ce-file">Open a file<input type="file" id="ce-file" accept=".conf,.txt,text/plain"></label></div>
<ul class="ce-notes" id="ce-notes" aria-live="polite" hidden></ul>
</section>
</div>
<div class="ce-main" id="ce-rows">
<section class="${card}" aria-labelledby="find-h"><h2 id="find-h">Find an option</h2>
<label class="ce-l" for="ce-search">Search by key, section or words in the help text</label>
<input class="ce-search" type="search" id="ce-search" autocomplete="off" placeholder="clock, glow, gaps">
<p class="ce-meta" id="ce-count" role="status" aria-live="polite"></p>
</section>
<nav class="${card} ce-toc" aria-labelledby="toc-h"><h2 id="toc-h">Jump to a section</h2><ol>${toc}</ol></nav>
${spec.sections.map(sectionHtml).join('\n')}
</div>
</div>

</main>${suffix}
<script type="application/json" id="ce-data">${dataJson}</script>
<script>${editorJs}</script>
${labBody ? '' : ''}</body>
</html>
`;
}

// the lab brings its own script: split it out of labBody and keep it after the editor script
let page = pageHtml();
const labScript = /<script>[\s\S]*<\/script>/.exec(labBody);
if (labScript) {
  page = page.replace(labScript[0], '');
  page = page.replace('</body>', labScript[0] + '\n</body>');
}

fs.writeFileSync(path.join(docs, 'config.html'), page);
fs.writeFileSync(path.join(docs, APP + '-conf.json'), raw.endsWith('\n') ? raw : raw + '\n');
fs.writeFileSync(path.join(docs, APP + '.conf.txt'), referenceText());
fs.writeFileSync(path.join(docs, 'llms.txt'), llmsText());
console.log('wrote config.html, ' + APP + '.conf.txt, ' + APP + '-conf.json, llms.txt (' + spec.options.length + ' options)');
