import React from 'react';
import { useWorkspaceStore } from '../../state/useWorkspaceStore';
import { TerminalCore } from '../terminal/TerminalCore';
import { Omnibar } from '../terminal/Omnibar';
import { InspectorDrawer } from '../inspector/InspectorDrawer';
import { ToolDrawer } from '../catalog/ToolDrawer';

export const MainWorkspace: React.FC = () => {
  const {
    terminalBuffer,
    appendTerminalLine,
    setInspectorOpen,
    addAiMessage,
    setIsAiLoading,
    activeCaseId
  } = useWorkspaceStore();

  const getTerminalScrollback = () => {
    return terminalBuffer.slice(-120).join('\n');
  };

  const handleSendCommand = (cmd: string) => {
    appendTerminalLine(`❯ ${cmd}`);
    // Simulate terminal response
    setTimeout(() => {
      if (cmd.startsWith('subfinder') || cmd.includes('domain')) {
        appendTerminalLine('[subfinder] Enumerating certificates and CT logs...');
        appendTerminalLine('[subfinder] mail.elevedenbot.tech [104.21.58.12]');
        appendTerminalLine('[subfinder] api.elevedenbot.tech [172.67.140.23]');
        appendTerminalLine('[subfinder] ✔ 2 subdomains discovered');
      } else if (cmd.toLowerCase() === 'clear') {
        useWorkspaceStore.getState().clearTerminalBuffer();
      } else {
        appendTerminalLine(`[CMD execution: ${cmd}] · returned 0`);
      }
    }, 150);
  };

  const handleSendAIQuery = async (query: string, contextSnapshot: string) => {
    appendTerminalLine(`✨ [AI Query]: ${query}`);
    addAiMessage({
      id: String(Date.now()),
      role: 'user',
      content: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });

    setIsAiLoading(true);
    // Smoothly slide open the Inspector Drawer on-demand!
    setInspectorOpen(true);

    try {
      // Send query to Assimilis backend API if available, or generate structured insight response
      let responseText = '';
      if (typeof (window as any).api === 'function') {
        const res = await (window as any).api('/api/chat', {
          method: 'POST',
          body: JSON.stringify({
            prompt: query,
            terminal_buffer: contextSnapshot,
            case_id: activeCaseId
          })
        }).catch(() => null);
        if (res && res.answer) {
          responseText = res.answer;
        }
      }

      if (!responseText) {
        // Fallback structured insight with custom datatable & nodegraph blocks
        responseText = `Summary of findings:
Target demonstrated active TLS and CORS misconfigurations.

\`\`\`datatable
{
  "columns": ["Host", "IP", "Port", "State"],
  "rows": [
    ["mail.elevedenbot.tech", "104.21.58.12", "443", "OPEN"],
    ["api.elevedenbot.tech", "172.67.140.23", "80", "FILTERED"]
  ]
}
\`\`\`

\`\`\`nodegraph
{
  "nodes": [
    {"id": "target", "label": "elevedenbot.tech"},
    {"id": "ip1", "label": "104.21.58.12"},
    {"id": "ip2", "label": "172.67.140.23"}
  ],
  "edges": [
    {"source": "target", "target": "ip1", "relation": "resolves_to"},
    {"source": "target", "target": "ip2", "relation": "subdomain"}
  ]
}
\`\`\``;
      }

      addAiMessage({
        id: String(Date.now() + 1),
        role: 'assistant',
        content: responseText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      });
      appendTerminalLine(`✔ [Assimilis AI]: Structured insights and entity graph rendered in Visual Canvas.`);
    } finally {
      setIsAiLoading(false);
    }
  };

  return (
    <main className="workspace" data-testid="main-workspace">
      <div className="terminal-wrapper" data-testid="terminal-wrapper">
        <TerminalCore />
        <Omnibar
          onSendCommand={handleSendCommand}
          onSendAIQuery={handleSendAIQuery}
          getTerminalScrollback={getTerminalScrollback}
        />
      </div>

      <InspectorDrawer />
      <ToolDrawer />
    </main>
  );
};
