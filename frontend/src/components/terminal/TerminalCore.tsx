import React, { useRef, useEffect } from 'react';
import { useWorkspaceStore } from '../../state/useWorkspaceStore';

export const TerminalCore: React.FC = () => {
  const { terminalBuffer } = useWorkspaceStore();
  const terminalRef = useRef<HTMLDivElement>(null);

  // Auto-scroll on new output
  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [terminalBuffer]);

  return (
    <div
      ref={terminalRef}
      className="terminal-viewport"
      data-terminal-screen=""
      data-testid="terminal-viewport"
      aria-label="Interactive pseudoterminal output"
    >
      {terminalBuffer.map((line, idx) => {
        let cls = 'terminal-line';
        if (line.startsWith('❯') || line.startsWith('$') || line.startsWith('[CMD]')) {
          cls += ' cmd';
        } else if (line.includes('Error') || line.includes('ERR') || line.includes('fail')) {
          cls += ' err';
        } else if (line.includes('✔') || line.includes('completed') || line.includes('OPEN')) {
          cls += ' success';
        } else if (line.startsWith('[') || line.includes('info')) {
          cls += ' info';
        }
        return (
          <div key={idx} className={cls}>
            {line}
          </div>
        );
      })}
    </div>
  );
};
