import React, { useState } from 'react';
import { NodeGraphPayload, useWorkspaceStore } from '../../state/useWorkspaceStore';

interface GraphRendererProps {
  data: NodeGraphPayload;
  title?: string;
}

export const GraphRenderer: React.FC<GraphRendererProps> = ({ data, title = 'Entity Connection Graph' }) => {
  const { setOmnibarValue } = useWorkspaceStore();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const cx = 190, cy = 130;
  const nodes = data.nodes || [];
  const edges = data.edges || [];

  // Simple radial node positioning
  const nodePositions = new Map<string, { x: number; y: number }>();
  if (nodes.length > 0) {
    nodePositions.set(nodes[0].id, { x: cx, y: cy });
    const outerNodes = nodes.slice(1);
    outerNodes.forEach((n, idx) => {
      const angle = (idx / Math.max(1, outerNodes.length)) * Math.PI * 2 - Math.PI / 2;
      const radius = 95;
      nodePositions.set(n.id, {
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius
      });
    });
  }

  const handleNodeClick = (node: { id: string; label: string }) => {
    setSelectedNodeId(node.id);
    // Inject node's value directly into Omnibar!
    setOmnibarValue(node.label);
  };

  return (
    <div className="graph-renderer-card" data-testid="graph-renderer">
      <div className="graph-renderer-head">
        <span style={{ fontSize: '11px', fontWeight: 600, color: '#e2e8f0' }}>{title}</span>
        <span style={{ fontSize: '10px', color: '#64748b' }}>
          Click node to paste into Omnibar
        </span>
      </div>

      <svg className="graph-svg-canvas" viewBox="0 0 380 260" aria-label="Entity Relationship Graph">
        {/* Draw Edges */}
        {edges.map((edge, idx) => {
          const p1 = nodePositions.get(edge.source);
          const p2 = nodePositions.get(edge.target);
          if (!p1 || !p2) return null;
          const isSelected = selectedNodeId && (edge.source === selectedNodeId || edge.target === selectedNodeId);
          return (
            <line
              key={idx}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={isSelected ? '#e74c63' : '#334155'}
              strokeWidth={isSelected ? 2 : 1.2}
            />
          );
        })}

        {/* Draw Nodes */}
        {nodes.map((node) => {
          const pos = nodePositions.get(node.id);
          if (!pos) return null;
          const isSelected = selectedNodeId === node.id;
          const isRoot = node.id === nodes[0]?.id;
          return (
            <g
              key={node.id}
              onClick={() => handleNodeClick(node)}
              style={{ cursor: 'pointer' }}
              className="graph-node-group"
            >
              <circle
                cx={pos.x}
                cy={pos.y}
                r={isRoot ? 14 : 10}
                fill={isRoot ? '#e74c63' : isSelected ? '#38c6f4' : '#1e293b'}
                stroke={isSelected ? '#ffffff' : '#475569'}
                strokeWidth={isSelected ? 2.5 : 1.5}
              />
              <text
                x={pos.x}
                y={pos.y + 20}
                textAnchor="middle"
                fill="#f1f5f9"
                fontSize="10"
                fontFamily="sans-serif"
              >
                {node.label.length > 18 ? node.label.slice(0, 16) + '…' : node.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
