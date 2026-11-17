// cheerio, as far as OpenSEO's extract.ts uses it (copy-first, 2026-11-17).
//
// The original (cheeriojs/cheerio, MIT) stands on about fifteen npm packages, and installing npm packages on this Mac
// isn't approved, so this stand-in gives extract.ts the same calls over the tree dom.py reads with Python's own HTML
// parser: load(html) returns $; $(selector) and $(element) give a selection with first, attr, filter, closest, each,
// text, find, html, get and length; elements have type, name, tagName, attribs, children and parent, as cheerio's do.
// Selectors: tag names, *, #id, .class, [attr], [attr=value] with =, ~=, ^=, $=, *= and |=, a list split by commas,
// and the descendant combinator (a space). Attribute values compare without case for the attributes css-select treats
// that way in HTML (rel among them). Anything else in a selector throws, so a new use in extract.ts shows up at once.
import { readWithPython } from './python.mjs';

const CASE_INSENSITIVE = new Set(['accept', 'accept-charset', 'align', 'alink', 'axis', 'bgcolor', 'charset', 'checked',
  'clear', 'codetype', 'color', 'compact', 'declare', 'defer', 'dir', 'direction', 'disabled', 'enctype', 'face',
  'frame', 'hreflang', 'http-equiv', 'lang', 'language', 'link', 'media', 'method', 'multiple', 'nohref', 'noresize',
  'noshade', 'nowrap', 'readonly', 'rel', 'rev', 'rules', 'scope', 'scrolling', 'selected', 'shape', 'target', 'text',
  'type', 'valign', 'valuetype', 'vlink']);
const RAW_TEXT = new Set(['script', 'style', 'noscript', 'xmp', 'iframe', 'noembed', 'noframes', 'plaintext']);
const VOID = new Set(['area', 'base', 'basefont', 'bgsound', 'br', 'col', 'embed', 'frame', 'hr', 'img', 'input', 'keygen',
  'link', 'meta', 'param', 'source', 'track', 'wbr']);

function link(root) {
  const todo = [[root, null]];
  while (todo.length > 0) {
    const [node, parent] = todo.pop();
    Object.defineProperty(node, 'parent', { value: parent, writable: true, enumerable: false });
    if (node.type === 'tag') Object.defineProperty(node, 'tagName', { value: node.name, writable: true, enumerable: false });
    for (const child of node.children ?? []) todo.push([child, node]);
  }
}

// --- Selectors ---

/** Splits on `test` characters that are outside brackets and quotes. */
function splitOutside(text, test) {
  const parts = [];
  let depth = 0;
  let quote = '';
  let current = '';
  for (const ch of text) {
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '[') depth++;
    else if (ch === ']') depth--;
    else if (depth === 0 && test(ch)) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  parts.push(current);
  return parts.map((p) => p.trim()).filter((p) => p !== '');
}

const TOKEN = /^(?:([a-zA-Z][\w-]*|\*)|#([\w-]+)|\.([\w-]+)|\[\s*([^\s~|^$*=\]]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+))\s*(i)?\s*)?\])/;

function parseCompound(text, whole) {
  const compound = { tag: null, id: null, classes: [], attrs: [] };
  let rest = text;
  while (rest !== '') {
    const m = TOKEN.exec(rest);
    if (!m) throw new Error(`cheerio stand-in: unsupported selector "${whole}"`);
    if (m[1]) compound.tag = m[1].toLowerCase();
    else if (m[2]) compound.id = m[2];
    else if (m[3]) compound.classes.push(m[3]);
    else compound.attrs.push({ name: m[4].toLowerCase(), op: m[5], value: m[6] ?? m[7] ?? m[8] ?? '', flag: m[9] });
    rest = rest.slice(m[0].length);
  }
  return compound;
}

const parsed = new Map();
function parseList(selector) {
  let list = parsed.get(selector);
  if (!list) {
    list = splitOutside(selector, (ch) => ch === ',').map((complex) =>
      splitOutside(complex, (ch) => /\s/.test(ch)).map((part) => parseCompound(part, selector)));
    if (list.length === 0) throw new Error(`cheerio stand-in: empty selector "${selector}"`);
    parsed.set(selector, list);
  }
  return list;
}

function matchesCompound(el, c) {
  if (!el || el.type !== 'tag') return false;
  if (c.tag && c.tag !== '*' && el.name !== c.tag) return false;
  if (c.id !== null && el.attribs.id !== c.id) return false;
  for (const cls of c.classes) if (!(el.attribs.class ?? '').split(/[ \t\n\r\f]+/).includes(cls)) return false;
  for (const a of c.attrs) {
    const value = el.attribs[a.name];
    if (value === undefined) return false;
    if (!a.op) continue;
    const fold = a.flag === 'i' || CASE_INSENSITIVE.has(a.name);
    const have = fold ? value.toLowerCase() : value;
    const want = fold ? a.value.toLowerCase() : a.value;
    const ok = {
      '=': () => have === want,
      '~=': () => want !== '' && !/[ \t\n\r\f]/.test(want) && have.split(/[ \t\n\r\f]+/).includes(want),
      '^=': () => want !== '' && have.startsWith(want),
      '$=': () => want !== '' && have.endsWith(want),
      '*=': () => want !== '' && have.includes(want),
      '|=': () => have === want || have.startsWith(`${want}-`),
    }[a.op]();
    if (!ok) return false;
  }
  return true;
}

/** Descendant combinators only, so the nearest matching ancestor for each step is enough. */
function matchesComplex(el, compounds) {
  let i = compounds.length - 1;
  if (!matchesCompound(el, compounds[i])) return false;
  for (let node = el.parent; node && i > 0; node = node.parent) {
    if (matchesCompound(node, compounds[i - 1])) i--;
  }
  return i === 0;
}

const matches = (el, list) => list.some((compounds) => matchesComplex(el, compounds));

/** Elements under `roots` (not the roots themselves) matching `list`, in document order, each once. */
function select(roots, list) {
  const out = [];
  const seen = new Set();
  for (const root of roots) {
    const todo = [...(root.children ?? [])].reverse();
    while (todo.length > 0) {
      const node = todo.pop();
      if (node.type !== 'tag') continue;
      if (!seen.has(node) && matches(node, list)) {
        seen.add(node);
        out.push(node);
      }
      for (let i = (node.children?.length ?? 0) - 1; i >= 0; i--) todo.push(node.children[i]);
    }
  }
  return out;
}

// --- Text and HTML ---

function textContent(node) {
  if (node.type === 'text') return node.data ?? '';
  if (node.type !== 'tag' && node.type !== 'root') return '';
  let out = '';
  for (const child of node.children ?? []) out += textContent(child);
  return out;
}

const escapeText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

function outerHtml(node, parentName) {
  if (node.type === 'text') return RAW_TEXT.has(parentName) ? node.data : escapeText(node.data);
  if (node.type !== 'tag') return '';
  const attrs = Object.entries(node.attribs).map(([k, v]) => ` ${k}="${escapeAttr(v)}"`).join('');
  if (VOID.has(node.name)) return `<${node.name}${attrs}>`;
  return `<${node.name}${attrs}>${innerHtml(node)}</${node.name}>`;
}

const innerHtml = (node) => (node.children ?? []).map((child) => outerHtml(child, node.name)).join('');

// --- Selections ---

class Selection {
  constructor(nodes) {
    this.nodes = nodes;
    this.length = nodes.length;
    nodes.forEach((node, i) => { this[i] = node; });
  }

  first() {
    return new Selection(this.nodes.slice(0, 1));
  }

  attr(name) {
    const el = this.nodes[0];
    if (!el || el.type !== 'tag') return undefined;
    return Object.prototype.hasOwnProperty.call(el.attribs, name) ? el.attribs[name] : undefined;
  }

  filter(test) {
    if (typeof test === 'string') {
      const list = parseList(test);
      return new Selection(this.nodes.filter((el) => matches(el, list)));
    }
    return new Selection(this.nodes.filter((el, i) => test.call(el, i, el)));
  }

  closest(selector) {
    const list = parseList(selector);
    const out = [];
    for (const el of this.nodes) {
      for (let node = el; node && node.type === 'tag'; node = node.parent) {
        if (matches(node, list)) {
          if (!out.includes(node)) out.push(node);
          break;
        }
      }
    }
    return new Selection(out);
  }

  each(fn) {
    for (let i = 0; i < this.nodes.length; i++) if (fn.call(this.nodes[i], i, this.nodes[i]) === false) break;
    return this;
  }

  text() {
    return this.nodes.map(textContent).join('');
  }

  find(selector) {
    return new Selection(select(this.nodes, parseList(selector)));
  }

  html() {
    const el = this.nodes[0];
    return el ? innerHtml(el) : null;
  }

  get(index) {
    if (index === undefined) return this.nodes.slice();
    return this.nodes[index < 0 ? this.nodes.length + index : index];
  }
}

export function load(html) {
  const root = readWithPython('html', html);
  link(root);
  const $ = (selector) => {
    if (typeof selector === 'string') return new Selection(select([root], parseList(selector)));
    if (selector && typeof selector === 'object') return new Selection(Array.isArray(selector) ? selector : [selector]);
    return new Selection([]);
  };
  $.root = () => new Selection([root]);
  return $;
}

export default { load };
