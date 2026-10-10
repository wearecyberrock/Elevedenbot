const { spawn } = require('child_process');

// Whitelisted diagnostic / in-house utilities
const ALLOWED_COMMANDS = new Set([
  'ping',
  'traceroute',
  'df',
  'uptime',
  'whoami',
  'python3'
]);

/**
 * Execute an in-house utility directly via WSL or Windows CLI without LLM intervention.
 * Enforces strict argument validation to eliminate command injection.
 */
function runDiagnosticTool(command, args = [], useWsl = false) {
  return new Promise((resolve) => {
    // 1. Validation
    if (!ALLOWED_COMMANDS.has(command)) {
      return resolve({
        success: false,
        exitCode: -1,
        stdout: '',
        stderr: `Command "${command}" is not permitted under security policy.`
      });
    }

    // 2. Argument sanitization: only allow alphanumeric, dot, hyphen, underscore
    const safeArgs = args.filter(a => typeof a === 'string' && /^[a-zA-Z0-9._-]+$/.test(a));

    const binary = useWsl ? 'wsl.exe' : command;
    const finalArgs = useWsl ? [command, ...safeArgs] : safeArgs;

    let stdout = '';
    let stderr = '';

    const proc = spawn(binary, finalArgs, { shell: false });

    proc.stdout.on('data', (d) => { stdout += d.toString(); });
    proc.stderr.on('data', (d) => { stderr += d.toString(); });

    proc.on('error', (err) => {
      resolve({
        success: false,
        exitCode: -1,
        stdout: '',
        stderr: err.message
      });
    });

    proc.on('close', (code) => {
      resolve({
        success: code === 0,
        exitCode: code,
        stdout: stdout.trim(),
        stderr: stderr.trim()
      });
    });
  });
}

module.exports = { runDiagnosticTool, ALLOWED_COMMANDS };
