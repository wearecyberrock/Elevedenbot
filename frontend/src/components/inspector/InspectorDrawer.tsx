import React, { useMemo } from 'react';
import { useWorkspaceStore, DataTablePayload, NodeGraphPayload } from '../../state/useWorkspaceStore';
import { TableRenderer } from './TableRenderer';
import { GraphRenderer } from './GraphRenderer';

export const InspectorDrawer: React.FC = () => {
  const { inspectorOpen, toggleInspector, aiMessages, isAiLoading } = useWorkspaceStore();

  // Custom block parser for datatable & nodegraph fenced code blocks
  const parsedTurns = useMemo(() => {
    return aiMessages.map((msg) => {
      let content = msg.content;
      let table: DataTablePayload | null = null;
      let graph: NodeGraphPayload | null = null;

      // Check for ```datatable JSON ```
      const tableMatch = content.match(/```datatable\s*([\s\S]*?)```/);
      if (tableMatch) {
        try {
          table = JSON.parse(tableMatch[1].trim());
          content = content.replace(tableMatch[0], '').trim();
        } catch {
          // ignore parsing error
        }
      }

      // Check for ```nodegraph JSON ```
      const graphMatch = content.match(/```nodegraph\s*([\s\S]*?)```/);
      if (graphMatch) {
        try {
          graph = JSON.parse(graphMatch[1].trim());
          content = content.replace(graphMatch[0], '').trim();
        } catch {
          // ignore parsing error
        }
      }

      return {
        ...msg,
        cleanContent: content,
        extractedTable: table || msg.dataTable,
        extractedGraph: graph || msg.nodeGraph
      };
    });
  }, [aiMessages]);

  return (
    <aside
      className={`inspector-drawer ${inspectorOpen ? 'open' : 'closed'}`}
      data-testid="inspector-drawer"
      aria-label="Visual Canvas / Inspector"
    >
      <div className="inspector-header">
        <span className="inspector-title">Visual Canvas & Inspector (45%)</span>
        <button
          type="button"
          className="inspector-close-btn"
          onClick={toggleInspector}
          title="Close Inspector (Esc or Ctrl+B)"
        >
          ✕
        </button>
      </div>

      <div className="inspector-body" data-assimilis-chat-panel="">
        {isAiLoading && (
          <div style={{ color: '#38c6f4', fontSize: '12px', padding: '10px 0' }}>
            ⚡ Assimilis AI is correlating findings and synthesizing telemetry...
          </div>
        )}

        {parsedTurns.length === 0 ? (
          <div style={{ color: '#64748b', fontSize: '12px', marginTop: '20px' }}>
            <p><strong>Visual Inspector is ready.</strong></p>
            <p style={{ marginTop: '8px', lineHeight: 1.5 }}>
              When you ask Assimilis AI to correlate targets, extract findings, or generate tables and graphs, interactive visualizations will stream directly into this canvas.
            </p>
          </div>
        ) : (
          parsedTurns.map((turn) => (
            <div key={turn.id} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#94a3b8' }}>
                <strong>{turn.role === 'user' ? 'Query' : 'Assimilis AI Insights'}</strong>
                <span>{turn.timestamp}</span>
              </div>

              {turn.cleanContent && (
                <div style={{ fontSize: '12.5px', lineHeight: 1.5, color: '#f1f5f9', whiteSpace: 'pre-wrap' }}>
                  {turn.cleanContent}
                </div>
              )}

              {turn.extractedTable && (
                <TableRenderer data={turn.extractedTable} />
              )}

              {turn.extractedGraph && (
                <GraphRenderer data={turn.extractedGraph} />
              )}
            </div>
          ))
        )}
      </div>
    </aside>
  );
};
