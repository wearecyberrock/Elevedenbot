import React, { useState, useRef, useEffect } from 'react';
import { useWorkspaceStore, Mode } from '../../state/useWorkspaceStore';

interface OmnibarProps {
  onSendCommand?: (cmd: string) => void;
  onSendAIQuery?: (query: string, contextSnapshot: string) => void;
  getTerminalScrollback?: () => string;
}

export const Omnibar: React.FC<OmnibarProps> = ({
  onSendCommand,
  onSendAIQuery,
  getTerminalScrollback
}) => {
  const {
    mode,
    setMode,
    toggleMode,
    toggleInspector,
    setInspectorOpen,
    omnibarValue,
    setOmnibarValue
  } = useWorkspaceStore();

  const [inputVal, setInputVal] = useState(omnibarValue || '');
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync state if omnibarValue changes externally (e.g. clicking graph node)
  useEffect(() => {
    if (omnibarValue !== undefined && omnibarValue !== inputVal) {
      setInputVal(omnibarValue);
      inputRef.current?.focus();
    }
  }, [omnibarValue]);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Ctrl+Space or Cmd+K: Focus prompt
      if ((e.ctrlKey && e.code === 'Space') || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        inputRef.current?.focus();
      }
      // Ctrl+B: Toggle inspector
      if (e.ctrlKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleInspector();
      }
      // Esc: Close inspector or blur
      if (e.key === 'Escape') {
        setInspectorOpen(false);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [toggleInspector, setInspectorOpen]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Tab toggles mode if prompt is empty
    if (e.key === 'Tab' && inputVal.trim() === '') {
      e.preventDefault();
      toggleMode();
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const val = inputVal.trim();
      if (!val) return;

      if (mode === 'CMD') {
        if (onSendCommand) {
          onSendCommand(val);
        }
      } else {
        // Collect active buffer context for AI analysis
        const terminalSnapshot = getTerminalScrollback ? getTerminalScrollback() : '';
        if (onSendAIQuery) {
          onSendAIQuery(val, terminalSnapshot);
        }
      }
      setInputVal('');
      setOmnibarValue('');
    }
  };

  return (
    <div
      className={`omnibar-container ${mode.toLowerCase()}-active`}
      data-testid="omnibar-container"
    >
      <button
        type="button"
        className="mode-toggle-badge"
        onClick={() => setMode(mode === 'CMD' ? 'AI' : 'CMD')}
        title="Click or press Tab to switch mode"
        data-input-mode-badge=""
        data-mode={mode.toLowerCase()}
      >
        {mode === 'CMD' ? '⚡ CMD' : '✨ ASSIMILIS AI'}
      </button>

      <input
        ref={inputRef}
        type="text"
        className="omnibar-input"
        value={inputVal}
        onChange={(e) => {
          setInputVal(e.target.value);
          setOmnibarValue(e.target.value);
        }}
        onKeyDown={handleKeyDown}
        placeholder={
          mode === 'CMD'
            ? 'Enter bash command or tool argument... (Tab to switch to AI)'
            : 'Ask AI to extract tables, correlate targets, or explain findings...'
        }
        data-fuse-target=""
        data-omnibar-input=""
        aria-label="Unified command and AI input"
      />

      <div className="omnibar-meta">
        <kbd className="kbd-badge">{mode === 'CMD' ? 'Enter ↵' : 'Send ↵'}</kbd>
      </div>
    </div>
  );
};
