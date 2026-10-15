// Turns Eden's plain-text answers into readable output: headings, lists, tables, code blocks, bold and inline code.
// Built with DOM nodes only (never innerHTML), so text from the AI or a tool cannot inject markup.
(() => {
  'use strict';
  const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
  function inline(parent, text) {
    // **bold** and `code`; everything else stays plain text.
    const re = /(\*\*[^*]+\*\*|`[^`]+`)/g; let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) parent.append(text.slice(last, m.index));
      const t = m[0]; const node = el(t[0] === '`' ? 'code' : 'strong'); node.textContent = t[0] === '`' ? t.slice(1, -1) : t.slice(2, -2); parent.append(node);
      last = m.index + t.length;
    }
    if (last < text.length) parent.append(text.slice(last));
    return parent;
  }
  const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  function render(text) {
    const out = document.createDocumentFragment();
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    for (let i = 0; i < lines.length;) {
      const line = lines[i];
      if (/^```/.test(line)) { // code block
        const pre = el('pre', 'eo-code'), code = el('code'); const body = [];
        for (i++; i < lines.length && !/^```/.test(lines[i]); i++) body.push(lines[i]);
        i++; code.textContent = body.join('\n'); pre.append(code); out.append(pre); continue;
      }
      if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || '')) { // table
        const wrap = el('div', 'eo-table'), table = el('table'), head = el('tr');
        for (const c of cells(line)) head.append(inline(el('th'), c));
        const thead = el('thead'); thead.append(head); table.append(thead);
        const tbody = el('tbody');
        for (i += 2; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) { const tr = el('tr'); for (const c of cells(lines[i])) tr.append(inline(el('td'), c)); tbody.append(tr); }
        table.append(tbody); wrap.append(table); out.append(wrap); continue;
      }
      const h = line.match(/^(#{1,3})\s+(.*)/);
      if (h) { out.append(inline(el('h' + (h[1].length + 2), 'eo-h'), h[2])); i++; continue; }
      if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) { // list
        const ordered = /^\s*\d/.test(line), list = el(ordered ? 'ol' : 'ul', 'eo-list');
        for (; i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i]); i++) list.append(inline(el('li'), lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, '')));
        out.append(list); continue;
      }
      if (!line.trim()) { i++; continue; }
      const p = el('p', 'eo-p'); const para = [];
      for (; i < lines.length && lines[i].trim() && !/^(```|#{1,3}\s|\s*([-*•]|\d+[.)])\s|\s*\|.*\|\s*$)/.test(lines[i]); i++) para.push(lines[i]);
      if (!para.length) { para.push(line); i++; }
      out.append(inline(p, para.join('\n')));
    }
    return out;
  }
  window.EdenRender = render;
})();
