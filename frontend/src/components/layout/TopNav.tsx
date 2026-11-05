import React from 'react';
import { useWorkspaceStore, ViewTab } from '../../state/useWorkspaceStore';

export const TopNav: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    inspectorOpen,
    toggleInspector,
    toggleToolDrawer,
    activeCaseId,
    setActiveCaseId,
    cases,
    mode,
    toggleMode
  } = useWorkspaceStore();

  const tabs: Array<{ id: ViewTab; label: string }> = [
    { id: 'investigate', label: 'Investigate' },
    { id: 'evidence', label: 'Evidence' },
    { id: 'graph', label: 'Relationships' },
    { id: 'map', label: 'God’s Eye' }
  ];

  return (
    <header className="top-nav" data-testid="top-nav">
      <div className="top-nav-left">
        <div className="brand-badge">
          <span className="glyph">◈</span>
          <span>GOD'S RED EYE</span>
        </div>

        <button
          type="button"
          className="drawer-trigger-btn"
          onClick={toggleToolDrawer}
          title="Open HackingTool TUI Catalog (219 tools)"
          data-testid="tool-drawer-trigger"
        >
          <span>⚡ Tools (219)</span>
        </button>

        <select
          className="case-selector"
          value={activeCaseId}
          onChange={(e) => setActiveCaseId(e.target.value)}
          data-case-select=""
          aria-label="Active case selector"
        >
          {cases.length === 0 ? (
            <option value="">Default Case (Owned Target)</option>
          ) : (
            cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))
          )}
        </select>
      </div>

      <nav className="top-nav-center" aria-label="Views">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`nav-tab-btn ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
            data-gre-tab={tab.id}
            aria-selected={activeTab === tab.id}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <div className="top-nav-right">
        <button
          type="button"
          className="drawer-trigger-btn"
          onClick={toggleMode}
          title="Press Tab in prompt to toggle mode"
        >
          <span>{mode === 'CMD' ? '⚡ CMD' : '✨ AI'}</span>
          <span className="kbd-badge">Tab</span>
        </button>

        <button
          type="button"
          className={`inspector-toggle-btn ${inspectorOpen ? 'active' : ''}`}
          onClick={toggleInspector}
          title="Toggle Visual Inspector (Ctrl+B)"
          data-testid="inspector-toggle"
        >
          <span>Visual Inspector</span>
          <span className="kbd-badge">Ctrl+B</span>
        </button>
      </div>
    </header>
  );
};
