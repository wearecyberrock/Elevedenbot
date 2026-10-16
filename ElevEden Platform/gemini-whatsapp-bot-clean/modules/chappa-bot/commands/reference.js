'use strict';

const path = require('path');
const curated = require('./catalog.json');
const scriptsDirectory = path.resolve(__dirname, '..', 'scripts');
const placeholderPattern = /\{([a-zA-Z0-9_-]+)\}/g;

// These functions format references only. They never inspect or start a shell.
function shellQuote(value) {
  const text = String(value);
  return text && /^[a-zA-Z0-9_@%+=:,./-]+$/.test(text) ? text : "'" + text.replace(/'/g, "'\\''") + "'";
}

function toShellPath(value, platform) {
  const text = String(value);
  if (platform !== 'win32') return text;
  if (/^[a-z]:[\\/]/i.test(text)) return '/mnt/' + text[0].toLowerCase() + '/' + text.slice(3).replace(/\\/g, '/');
  const wsl = text.match(/^\\\\wsl(?:\.localhost|\$)\\[^\\]+(\\.*)?$/i);
  if (wsl) return (wsl[1] || '/').replace(/\\/g, '/');
  // An arbitrary Windows network share is not necessarily mounted inside WSL.
  return text.startsWith('\\\\') ? null : text;
}

function availability(tool, runtimeInfo) {
  const known = (runtimeInfo.tools || []).find(candidate => candidate.id === tool.id) ||
    (runtimeInfo.tools || []).find(candidate => candidate.binary === tool.binary);
  const record = tool.availability || known || {};
  const state = (typeof record === 'string' ? record : record.state) || tool.binaryAvailability || tool.state || known?.state || 'unknown';
  return {
    state,
    reason: (typeof record === 'object' && record.reason) || tool.availabilityReason || known?.reason ||
      (state === 'installed' ? 'Installed on this host.' : state === 'missing' ? 'The definition is present, but its executable is missing on this host.' : 'Executable availability has not been checked on this host.'),
  };
}

function buildReference(tools = [], runtimeInfo = {}) {
  const native = runtimeInfo.platform === 'win32' ? 'wsl' : runtimeInfo.platform === 'linux' ? 'linux' : null;
  const entries = structuredClone(curated.entries).map(entry => ({ ...entry, source: 'intent' }));
  const ids = new Set(entries.map(entry => entry.id));
  for (const tool of tools) {
    if (!tool || tool.isCustomChain || tool.binary === 'chain' || String(tool.id || '').startsWith('chain_') ||
      tool.id === 'gods_eye_view' || (tool.id === 'cd' && tool.binary !== 'cd') || !tool.binary) continue;
    for (const command of tool.commands || []) {
      if (!command?.id || !Array.isArray(command.args_template) || command.args_template.some(token => typeof token !== 'string')) continue;
      const id = 'tool:' + tool.id + ':' + command.id;
      if (ids.has(id)) continue;
      ids.add(id);
      const notes = [], replacements = new Set(), fields = new Map();
      const workspace = toShellPath(runtimeInfo.commandWorkspace || runtimeInfo.workspace || '', runtimeInfo.platform);
      function fieldValue(name) {
        if (fields.has(name)) return fields.get(name).exampleValue;
        const source = (command.fields || []).find(field => field.name === name) || { name, required: true };
        const sensitive = /token|password|secret|credential|api[_-]?key/i.test(name);
        let value = !sensitive && source.default !== undefined && source.default !== null && source.default !== '' ? source.default : '<' + name + '>';
        // Checkbox and multiselect fields without a scalar value need an explicit operator choice.
        if (typeof value === 'boolean' || Array.isArray(value)) value = '<' + name + '>';
        const needsReplacement = value === '<' + name + '>';
        if (needsReplacement) replacements.add(name);
        if (typeof value === 'string' && (value === '~' || value.startsWith('~/'))) {
          value = workspace ? workspace + value.slice(1) : '<' + name + '>';
          if (!workspace) replacements.add(name);
        }
        if (typeof value === 'string' && (source.type === 'path' || /path|folder|directory|script/i.test(name))) {
          value = toShellPath(value, runtimeInfo.platform) || '<' + name + '>';
          if (value === '<' + name + '>') replacements.add(name);
        }
        const field = {
          name, label: source.label || name, type: source.type || 'text', required: !!source.required,
          placeholder: source.placeholder || '', exampleValue: String(value), needsReplacement: replacements.has(name),
        };
        if (!sensitive && source.default !== undefined) field.default = source.default;
        fields.set(name, field);
        return String(value);
      }
      const arguments_ = command.args_template.map(token => {
        const normalized = token.replace(/\\/g, '/');
        const script = normalized.match(/^(?:modules\/chappa-bot\/)?scripts\/(.+)$/);
        if (script && !script[1].split('/').includes('..')) {
          const absolute = toShellPath(path.resolve(scriptsDirectory, script[1]), runtimeInfo.platform);
          if (absolute) return absolute;
          replacements.add('script_path');
          notes.push('The bundled script needs a reachable path inside WSL.');
          return '<script_path>';
        }
        return token.replace(placeholderPattern, (_, name) => fieldValue(name));
      });
      const requiresSudo = !!(command.requires_sudo ?? tool.requires_sudo);
      const danger = command.danger_level || tool.danger_level || 'unknown';
      const flags = [...new Set(command.args_template.filter(token => token.startsWith('-')).map(token => token.split('=')[0]))];
      if (replacements.size) notes.push('Replace ' + [...replacements].map(name => '<' + name + '>').join(', ') + ' before running. Placeholder hints are guidance, not literal arguments.');
      if (flags.length) notes.push('Flags: ' + flags.join(', ') + '.');
      const summary = tool.id === 'clear' ? 'Clear visible terminal output; execution history is retained.' : command.description || tool.description || command.label || command.id;
      const example = [...(requiresSudo ? ['sudo', '-n'] : []), tool.binary, ...arguments_].map(shellQuote).join(' ');
      entries.push({
        id, source: 'tool', toolId: tool.id, commandId: command.id, binary: tool.binary,
        title: (tool.name || tool.id) + ' · ' + (command.label || command.id), summary,
        intents: [tool.id, tool.name, tool.category, tool.binary, command.id.replace(/_/g, ' '), command.label,
          ...[...fields.values()].flatMap(field => [field.name.replace(/_/g, ' '), field.label, field.placeholder])].filter(value => typeof value === 'string'),
        examples: native ? { [native]: example } : {},
        effects: summary + ' Declared risk: ' + danger + '. ' + notes.join(' '),
        privilege: requiresSudo ? 'Administrator / sudo required' : 'Runs as the command process account',
        requiresSudo, danger, flags, fields: [...fields.values()], notes,
        requiresReplacement: replacements.size > 0,
        availability: availability(tool, runtimeInfo),
      });
    }
  }
  return { version: curated.version, environments: structuredClone(curated.environments), entries, runtime: { ...runtimeInfo } };
}

module.exports = { buildReference, shellQuote, toShellPath };
