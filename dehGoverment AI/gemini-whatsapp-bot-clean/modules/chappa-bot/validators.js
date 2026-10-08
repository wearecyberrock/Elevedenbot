/**
 * Input validators to reject malicious or invalid data before reaching command arguments.
 */
const VALIDATORS = {
  hostname_or_ip: (val) => {
    if (!val || typeof val !== 'string') return false;
    const trimmed = val.trim();
    // Valid hostname or IPv4 or IPv6 (no shell metacharacters: ; | & ` $ < > \n \r etc)
    const hostRegex = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-_]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,6}$|^localhost$/;
    const ipv4Regex = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
    const ipv6Regex = /^[a-fA-F0-9:]+$/;
    return hostRegex.test(trimmed) || ipv4Regex.test(trimmed) || ipv6Regex.test(trimmed);
  },

  port_list: (val) => {
    if (!val || typeof val !== 'string') return false;
    const parts = val.split(',');
    return parts.every(p => {
      const trimmed = p.trim();
      if (/^\d+$/.test(trimmed)) {
        const port = parseInt(trimmed, 10);
        return port >= 1 && port <= 65535;
      }
      if (/^\d+-\d+$/.test(trimmed)) {
        const [start, end] = trimmed.split('-').map(Number);
        return start >= 1 && end <= 65535 && start <= end;
      }
      return false;
    });
  },

  existing_path: (val) => {
    if (typeof val !== 'string') return false;
    const trimmed = val.trim();
    if (!trimmed) return false;
    // Reject shell meta characters and newline injections
    if (/[;&|`$<>\r\n]/.test(trimmed)) return false;
    return true;
  },

  safe_filename: (val) => {
    if (!val || typeof val !== 'string') return false;
    // Standard alphanumeric, underscore, dot, hyphen, plus glob wildcards * and ?
    return /^[a-zA-Z0-9._\-*?]+$/.test(val.trim());
  },

  integer: (val) => {
    if (val === undefined || val === null || val === '') return false;
    const num = Number(val);
    return Number.isInteger(num);
  },

  safe_pattern: (val) => {
    if (!val || typeof val !== 'string') return false;
    // Disallow null bytes or newline control sequences
    return !/[\x00\r\n]/.test(val);
  },

  email: (val) => {
    if (!val || typeof val !== 'string') return false;
    const trimmed = val.trim();
    return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmed);
  }
};

function validateField(ruleName, value) {
  if (!ruleName) return true; // If no rule specified, passes standard baseline
  const validator = VALIDATORS[ruleName];
  if (!validator) {
    console.warn(`[Validator] Unknown validator rule: "${ruleName}", falling back to safe string check`);
    return typeof value === 'string' && !/[;&|`<>]/.test(value);
  }
  return validator(value);
}

module.exports = {
  VALIDATORS,
  validateField
};
