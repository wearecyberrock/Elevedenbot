const { spawn } = require('child_process');
const { validateField } = require('./validators');
const crypto = require('crypto');
const runtime = require('./runtime');
const fs = require('fs');
const { Buffer } = require('buffer');

/**
 * Builds an argument array safely by substituting placeholder values.
 * Placeholders are specified as "{field_name}".
 */
function buildArgArray(argsTemplate, fields, fieldValues) {
  const result = [];

  // Map fields by name for quick reference
  const fieldMap = new Map();
  (fields || []).forEach(f => fieldMap.set(f.name, f));

  for (const token of argsTemplate) {
    // Check if token contains a placeholder like {target}
    const match = token.match(/^\{([a-zA-Z0-9_-]+)\}$/);
    if (match) {
      const fieldName = match[1];
      const fieldDef = fieldMap.get(fieldName);
      const val = fieldValues[fieldName];

      if (fieldDef && fieldDef.type === 'checkbox') {
        // If checkbox is checked (truthy), include the flag or value
        if (val) {
          result.push(token);
        }
      } else if (fieldDef && fieldDef.type === 'multiselect') {
        if (Array.isArray(val)) {
          val.forEach(item => result.push(String(item)));
        }
      } else {
        if (val !== undefined && val !== null && val !== '') {
          result.push(String(val));
        }
      }
    } else {
      // Check for partial inline placeholder like --port={port}
      if (token.includes('{') && token.includes('}')) {
        let replaced = token;
        token.replace(/\{([a-zA-Z0-9_-]+)\}/g, (fullMatch, fieldName) => {
          const val = fieldValues[fieldName] !== undefined ? fieldValues[fieldName] : '';
          replaced = replaced.replace(fullMatch, String(val));
        });
        result.push(replaced);
      } else {
        result.push(token);
      }
    }
  }

  return result;
}

/**
 * Executes a tool command safely in WSL / Linux environment with argument array (subprocess shell=False).
 */
class CommandRunner {
  constructor(toolLoader, historyDb, io) {
    this.toolLoader = toolLoader;
    this.historyDb = historyDb;
    this.io = io;
    this.homeDir = process.platform === 'win32' ? runtime.wsl().home : runtime.root();
    this.activeProcesses = new Map(); // runId -> childProcess
  }

  startCommand({ toolId, commandId, fieldValues, cwd = '~', userAccount = 'local-operator', runId = crypto.randomUUID() }, onComplete = () => {}) {
    if (!/^[a-f0-9-]{36}$/i.test(runId) || this.activeProcesses.has(runId)) throw new Error('Choose a unique run ID.');
    const startTime = Date.now();

    // 1. Verify Tool exists
    const tool = this.toolLoader.get(toolId);
    if (!tool) {
      throw new Error(`Tool "${toolId}" not found in loaded definitions.`);
    }

    // 2. Allowlist Check
    if (!this.toolLoader.isBinaryAllowed(tool.binary)) {
      throw new Error(`Binary "${tool.binary}" is not in the system allowlist.`);
    }

    if(process.platform!=='win32'&&runtime.toolState(tool).state!=='installed')throw new Error(runtime.toolState(tool).reason);

    // 3. Verify Command exists
    const cmd = tool.commands.find(c => c.id === commandId);
    if (!cmd) {
      throw new Error(`Command "${commandId}" not found for tool "${toolId}".`);
    }

    // 4. Validate fields against declared validators
    const fields = cmd.fields || [];
    for (const field of fields) {
      const val = fieldValues ? fieldValues[field.name] : undefined;

      if (field.required && (val === undefined || val === null || val === '')) {
        throw new Error(`Field "${field.label || field.name}" is required.`);
      }

      if (val !== undefined && val !== null && val !== '') {
        if (field.validate) {
          const isValid = validateField(field.validate, val);
          if (!isValid) {
            throw new Error(`Field "${field.label || field.name}" failed validation (${field.validate}): invalid value "${val}"`);
          }
        }
      }
    }

    // 5. Build Safe Argument Array
    // Automatically expand ~ or relative path appropriately for Ubuntu user home
    const sanitizedFieldValues = { ...(fieldValues || {}) };
    for (const key of Object.keys(sanitizedFieldValues)) {
      if (typeof sanitizedFieldValues[key] === 'string') {
        let v = sanitizedFieldValues[key].trim();
        if (v === '~' || v.startsWith('~/')) {
          sanitizedFieldValues[key] = v.replace(/^~/, this.homeDir);
        }
      }
    }

    if(process.platform==='win32')for(const field of fields){const v=sanitizedFieldValues[field.name];if(typeof v==='string'&&/^[a-z]:[\\/]|^\\\\wsl/i.test(v)&&(field.type==='path'||/path|folder|directory/i.test(field.name)))sanitizedFieldValues[field.name]=require('./desktop').toWsl(v,runtime.wsl());}
    const argArray = buildArgArray(cmd.args_template, fields, sanitizedFieldValues);

    // Normalize execution working directory (cwd)
    let executionCwd = cwd ? cwd.trim() : '~';
    if (executionCwd === '~' || executionCwd.startsWith('~/')) {
      executionCwd = executionCwd.replace(/^~/, this.homeDir);
    } else if (!executionCwd.startsWith('/') && !executionCwd.startsWith('\\') && !/^[a-zA-Z]:[\\/]/.test(executionCwd)) {
      // Relative paths belong to the configured execution workspace.
      executionCwd = `${this.homeDir}/${executionCwd}`;
    }

    if(process.platform!=='win32'&&(!fs.existsSync(executionCwd)||!fs.statSync(executionCwd).isDirectory()))throw new Error('The selected server directory does not exist. Choose an existing workspace directory.');

    // Full terminal representation for display/logging
    if(process.platform==='win32')executionCwd=require('./desktop').toWsl(cwd,runtime.wsl());
    const promptDisplay = executionCwd.startsWith(this.homeDir) ? executionCwd.replace(this.homeDir, '~') : executionCwd;
    const fullCmdStr = `${tool.requires_sudo ? 'sudo ' : ''}${tool.binary} ${argArray.map(a => a.includes(' ') ? `"${a}"` : a).join(' ')}`.trim();

    // 6. Record run in SQLite
    this.historyDb.insertRun({
      id: runId,
      tool_id: tool.id,
      command_id: cmd.id,
      command_label: cmd.label,
      binary: tool.binary,
      args: argArray,
      field_values: fieldValues || {},
      full_command_str: fullCmdStr,
      danger_level: tool.danger_level || 'low',
      requires_sudo: tool.requires_sudo,
      start_time: startTime,
      user_account: userAccount
    });

    // Notify clients that run started
    this.io.emit('run_started', {
      runId,
      toolId: tool.id,
      commandId: cmd.id,
      commandLabel: cmd.label,
      fullCommandStr: fullCmdStr,
      argArray,
      outputParser: cmd.output_parser || 'raw',
      dangerLevel: tool.danger_level,
      requiresSudo: tool.requires_sudo,
      cwd: promptDisplay,
      startTime
    });

    // 7. Execute using WSL directly in the selected working directory
    const spawnBinary = process.platform === 'win32' ? 'wsl' : (tool.requires_sudo ? 'sudo' : tool.binary);
    const wslPathEnv = 'PATH='+(process.env.CHAPPA_WSL_PATH||`${this.homeDir}/my_osint_env/bin:${this.homeDir}/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`);
    const spawnArgs = process.platform !== 'win32' ? (tool.requires_sudo ? ['-n', tool.binary, ...argArray] : argArray) : tool.requires_sudo
      ? ['--distribution',runtime.wsl().distro,'--cd', executionCwd, '-e', 'sudo', 'env', wslPathEnv, tool.binary, ...argArray]
      : ['--distribution',runtime.wsl().distro,'--cd', executionCwd, '-e', 'env', wslPathEnv, tool.binary, ...argArray];

    let stdoutAcc = '';
    let stderrAcc = '';
    const outputLimit = Math.min(2 * 1024 * 1024, Math.max(1024, tool.max_output_bytes || 2 * 1024 * 1024));
    let outputBytes = 0, outputTruncated = false, settled = false;
    const timeoutMs = (tool.timeout_seconds || 30) * 1000;
    // Socket.IO broadcasts are not internal EventEmitter notifications.
    const complete = (result) => {
      onComplete(result);
      this.io.emit('run_completed', result);
    };

    // Send instant terminal prompt echo
    const initialPrompt = `shell:${promptDisplay}$ ${fullCmdStr}\n`;
    this.io.emit('run_output', { runId, stream: 'stdout', chunk: initialPrompt });

    let killedDueToTimeout = false;
    const child = spawn(spawnBinary, spawnArgs, {
      shell: false, // CRITICAL: NEVER EXECUTE IN SHELL
      windowsHide: true,
      cwd: process.platform === 'win32' ? undefined : executionCwd
    });

    this.activeProcesses.set(runId, child);

    // Handle Timeout
    const timer = setTimeout(() => {
      killedDueToTimeout = true;
      this.io.emit('run_output', { runId, stream: 'stderr', chunk: `\n[TIMEOUT] Process exceeded timeout limit of ${tool.timeout_seconds || 30}s. Terminating.` });
      try {
        child.kill('SIGKILL');
      } catch (e) {}
      // A failed kill or broken child stream must not leave an awaited run pending.
      finish(null);
    }, timeoutMs);

    child.stdout.on('data', (data) => {
      if (settled || outputTruncated) return;
      const remaining = Math.max(0, outputLimit - outputBytes);
      const chunk = Buffer.from(data);
      let text = chunk.subarray(0, remaining).toString('utf8');
      while (Buffer.byteLength(text) > remaining) text = text.slice(0, -1);
      outputBytes += Math.max(chunk.length, Buffer.byteLength(text));
      stdoutAcc += text;
      this.io.emit('run_output', { runId, stream: 'stdout', chunk: text });
      if (outputBytes > outputLimit) { outputTruncated = true; child.kill('SIGKILL'); }
    });

    child.stderr.on('data', (data) => {
      if (settled || outputTruncated) return;
      const remaining = Math.max(0, outputLimit - outputBytes);
      const chunk = Buffer.from(data);
      let text = chunk.subarray(0, remaining).toString('utf8');
      while (Buffer.byteLength(text) > remaining) text = text.slice(0, -1);
      outputBytes += Math.max(chunk.length, Buffer.byteLength(text));
      stderrAcc += text;
      this.io.emit('run_output', { runId, stream: 'stderr', chunk: text });
      if (outputBytes > outputLimit) { outputTruncated = true; child.kill('SIGKILL'); }
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      this.activeProcesses.delete(runId);
      const endTime = Date.now();
      const durationMs = endTime - startTime;
      stderrAcc += `\nFailed to start process: ${err.message}`;

      this.historyDb.updateRun(runId, {
        exit_code: -1,
        stdout: stdoutAcc,
        stderr: stderrAcc,
        end_time: endTime,
        duration_ms: durationMs
      });

      complete({
        runId,
        exitCode: -1,
        stdout: stdoutAcc,
        stderr: stderrAcc,
        durationMs,
        error: err.message
      });
    });

    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      this.activeProcesses.delete(runId);
      const endTime = Date.now();
      const durationMs = endTime - startTime;

      this.historyDb.updateRun(runId, {
        exit_code: code,
        stdout: stdoutAcc,
        stderr: stderrAcc,
        end_time: endTime,
        duration_ms: durationMs
      });

      complete({
        runId,
        exitCode: code,
        stdout: stdoutAcc,
        stderr: stderrAcc,
        durationMs,
        timedOut: killedDueToTimeout,
        outputTruncated
      });
    };
    child.on('close', finish);

    return {
      runId,
      fullCommandStr: fullCmdStr,
      status: 'running'
    };
  }

  runCommand(options) {
    return new Promise((resolve) => {
      this.startCommand(options, resolve);
    });
  }

  run(toolId, commandId, fieldValues = {}, cwd = '~') {
    return this.runCommand({ toolId, commandId, fieldValues, cwd });
  }

  startChainCommand({ chainId, chainName, compiledCommand, cwd = '~', userAccount = 'local-operator', maxOutputBytes = 2 * 1024 * 1024, timeoutMs = 120000 }) {
    if (!compiledCommand || typeof compiledCommand !== 'string' || !compiledCommand.trim()) {
      throw new Error('Missing or empty chained command string.');
    }

    const runId = crypto.randomUUID();
    const startTime = Date.now();

    let executionCwd = cwd ? cwd.trim() : '~';
    if (executionCwd === '~' || executionCwd.startsWith('~/')) {
      executionCwd = executionCwd.replace(/^~/, this.homeDir);
    } else if (!executionCwd.startsWith('/') && !executionCwd.startsWith('\\')) {
      executionCwd = `${this.homeDir}/${executionCwd}`;
    }

    if(process.platform==='win32')executionCwd=require('./desktop').toWsl(cwd,runtime.wsl());
    const promptDisplay = executionCwd.startsWith(this.homeDir) ? executionCwd.replace(this.homeDir, '~') : executionCwd;
    const fullCmdStr = compiledCommand.trim();

    // 1. Record run in SQLite
    this.historyDb.insertRun({
      id: runId,
      tool_id: 'custom_chain',
      command_id: chainId || 'chain_execution',
      command_label: chainName || 'Custom Command Chain',
      binary: 'chain',
      args: ['bash', '-c', fullCmdStr],
      field_values: {},
      full_command_str: fullCmdStr,
      danger_level: 'medium',
      requires_sudo: false,
      start_time: startTime,
      user_account: userAccount
    });

    // 2. Notify clients that run started
    this.io.emit('run_started', {
      runId,
      toolId: 'custom_chain',
      commandId: chainId || 'chain_execution',
      commandLabel: chainName || 'Custom Command Chain',
      fullCommandStr: fullCmdStr,
      argArray: ['bash', '-c', fullCmdStr],
      outputParser: 'raw',
      dangerLevel: 'medium',
      requiresSudo: false,
      cwd: promptDisplay,
      startTime
    });

    // 3. Normalize Windows UNC WSL paths for WSL bash
    let normalizedCmd = fullCmdStr
      .replace(/\\\\wsl\.localhost\\Ubuntu/gi, '')
      .replace(/\\\\wsl\$\\Ubuntu/gi, '')
      .replace(/\\\\wsl\.localhost/gi, '')
      .replace(/\\\\wsl\$/gi, '');
    
    // Normalize pushd / cd Windows path slashes
    normalizedCmd = normalizedCmd.replace(/(pushd|cd)\s+([^\s&]+)/gi, (m, op, targetPath) => {
      return `${op} ${targetPath.replace(/\\/g, '/')}`;
    });

    const wslPathEnv = 'PATH='+(process.env.CHAPPA_WSL_PATH||`${this.homeDir}/my_osint_env/bin:${this.homeDir}/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`);
    const spawnBinary = process.platform === 'win32' ? 'wsl' : 'bash';
    const spawnArgs = process.platform === 'win32' ? ['--distribution',runtime.wsl().distro,'--cd', executionCwd, '-e', 'env', wslPathEnv, 'bash', '-c', normalizedCmd] : ['-c', normalizedCmd];

    let stdoutAcc = '';
    let stderrAcc = '';
    const outputLimit = Math.min(2 * 1024 * 1024, Math.max(1024, Number(maxOutputBytes) || 2 * 1024 * 1024));
    let outputBytes = 0, outputTruncated = false, settled = false;
    timeoutMs = Math.min(120000, Math.max(1, Number(timeoutMs) || 120000));

    const initialPrompt = `shell:${promptDisplay}$ ${fullCmdStr}\n`;
    this.io.emit('run_output', { runId, stream: 'stdout', chunk: initialPrompt });

    let killedDueToTimeout = false;
    const child = spawn(spawnBinary, spawnArgs, {
      shell: false,
      windowsHide: true,
      cwd: process.platform === 'win32' ? undefined : executionCwd
    });

    this.activeProcesses.set(runId, child);

    const timer = setTimeout(() => {
      killedDueToTimeout = true;
      this.io.emit('run_output', { runId, stream: 'stderr', chunk: `\n[TIMEOUT] Custom Chain exceeded timeout limit of ${timeoutMs / 1000}s. Terminating.` });
      try { child.kill('SIGKILL'); } catch (e) {}
    }, timeoutMs);

    child.stdout.on('data', (data) => {
      if (settled || outputTruncated) return;
      const remaining = Math.max(0, outputLimit - outputBytes);
      const chunk = Buffer.from(data);
      let text = chunk.subarray(0, remaining).toString('utf8');
      while (Buffer.byteLength(text) > remaining) text = text.slice(0, -1);
      outputBytes += Math.max(chunk.length, Buffer.byteLength(text));
      stdoutAcc += text;
      this.io.emit('run_output', { runId, stream: 'stdout', chunk: text });
      if (outputBytes > outputLimit) { outputTruncated = true; child.kill('SIGKILL'); }
    });

    child.stderr.on('data', (data) => {
      if (settled || outputTruncated) return;
      const remaining = Math.max(0, outputLimit - outputBytes);
      const chunk = Buffer.from(data);
      let text = chunk.subarray(0, remaining).toString('utf8');
      while (Buffer.byteLength(text) > remaining) text = text.slice(0, -1);
      outputBytes += Math.max(chunk.length, Buffer.byteLength(text));
      stderrAcc += text;
      this.io.emit('run_output', { runId, stream: 'stderr', chunk: text });
      if (outputBytes > outputLimit) { outputTruncated = true; child.kill('SIGKILL'); }
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      this.activeProcesses.delete(runId);
      const endTime = Date.now();
      const durationMs = endTime - startTime;
      stderrAcc += `\nFailed to start chain process: ${err.message}`;

      this.historyDb.updateRun(runId, {
        exit_code: -1,
        stdout: stdoutAcc,
        stderr: stderrAcc,
        end_time: endTime,
        duration_ms: durationMs
      });

      this.io.emit('run_completed', {
        runId,
        exitCode: -1,
        stdout: stdoutAcc,
        stderr: stderrAcc,
        durationMs,
        error: err.message
      });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      this.activeProcesses.delete(runId);
      const endTime = Date.now();
      const durationMs = endTime - startTime;

      this.historyDb.updateRun(runId, {
        exit_code: code,
        stdout: stdoutAcc,
        stderr: stderrAcc,
        end_time: endTime,
        duration_ms: durationMs
      });

      this.io.emit('run_completed', {
        runId,
        exitCode: code,
        stdout: stdoutAcc,
        stderr: stderrAcc,
        durationMs,
        timedOut: killedDueToTimeout,
        outputTruncated
      });
    });

    return {
      runId,
      fullCommandStr: fullCmdStr,
      startTime
    };
  }

  sendInput(runId, text) {
    const child = this.activeProcesses.get(runId);
    if (child && child.stdin && child.stdin.writable) {
      child.stdin.write(text);
      return true;
    }
    return false;
  }

  cancelCommand(runId) {
    const child = this.activeProcesses.get(runId);
    if (child) {
      try {
        child.kill('SIGKILL');
        this.activeProcesses.delete(runId);
        this.io.emit('run_output', { runId, stream: 'stderr', chunk: '\n[CANCELLED] Process cancelled by user request.' });
        return true;
      } catch (e) {
        return false;
      }
    }
    return false;
  }
}

module.exports = {
  buildArgArray,
  CommandRunner
};
