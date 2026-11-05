import React, { useState, useMemo } from 'react';
import { useWorkspaceStore } from '../../state/useWorkspaceStore';

// Representative list of key OSINT and security categories
const CATEGORIES = [
  'All',
  'Information Gathering',
  'Web Attack',
  'Forensics',
  'Wireless Attack',
  'SQL Injection',
  'Wordlist Generator',
  'Post Exploitation'
];

export const ToolDrawer: React.FC = () => {
  const { toolDrawerOpen, toggleToolDrawer, setSelectedTool, appendTerminalLine, setOmnibarValue } = useWorkspaceStore();
  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('All');

  // Core sample of HackingTool catalog items
  const tools = useMemo(() => {
    return [
      { num: 1, key: 'information_gathering.Subfinder', name: 'Subfinder', cat: 'Information Gathering', desc: 'Fast passive subdomain enumeration using CT logs' },
      { num: 2, key: 'information_gathering.NMAP', name: 'Nmap', cat: 'Information Gathering', desc: 'Network exploration tool and security / port scanner' },
      { num: 3, key: 'information_gathering.TheHarvester', name: 'theHarvester', cat: 'Information Gathering', desc: 'Gather emails, subdomains, IPs and names from public sources' },
      { num: 4, key: 'information_gathering.Holehe', name: 'Holehe', cat: 'Information Gathering', desc: 'Check if an email is registered across 120+ platforms' },
      { num: 5, key: 'information_gathering.Maigret', name: 'Maigret', cat: 'Information Gathering', desc: 'Username OSINT across 3000+ social and developer sites' },
      { num: 6, key: 'information_gathering.RustScan', name: 'RustScan', cat: 'Information Gathering', desc: 'Fast modern port scanner that pipes into Nmap' },
      { num: 7, key: 'web_attack.Nuclei', name: 'Nuclei', cat: 'Web Attack', desc: 'Fast template-based vulnerability and misconfig scanner' },
      { num: 8, key: 'web_attack.Ffuf', name: 'ffuf', cat: 'Web Attack', desc: 'Fast web fuzzer for directory and parameter discovery' },
      { num: 9, key: 'web_attack.Nikto', name: 'Nikto', cat: 'Web Attack', desc: 'Web server scanner for dangerous files and outdated software' },
      { num: 10, key: 'forensics.Volatility3', name: 'Volatility 3', cat: 'Forensics', desc: 'Advanced memory forensics framework' },
      { num: 11, key: 'forensics.ExifTool', name: 'ExifTool', cat: 'Forensics', desc: 'Read and extract GPS / EXIF metadata from photo evidence' },
      { num: 12, key: 'sql_injection.Sqlmap', name: 'Sqlmap', cat: 'SQL Injection', desc: 'Automatic SQL injection detection and exploitation engine' }
    ];
  }, []);

  const filteredTools = useMemo(() => {
    return tools.filter((t) => {
      const matchCat = selectedCat === 'All' || t.cat === selectedCat;
      const matchQ = search === '' || t.name.toLowerCase().includes(search.toLowerCase()) || t.desc.toLowerCase().includes(search.toLowerCase());
      return matchCat && matchQ;
    });
  }, [tools, search, selectedCat]);

  if (!toolDrawerOpen) return null;

  const handleSelect = (t: typeof tools[0]) => {
    setSelectedTool(t.name.toLowerCase());
    appendTerminalLine(`[TUI Catalog] Selected #${t.num} ${t.name} (${t.cat}) · Ready to run`);
    setOmnibarValue(`cmd: ${t.name.toLowerCase()} `);
    toggleToolDrawer();
  };

  return (
    <div className="tool-drawer-backdrop" onClick={toggleToolDrawer} data-testid="tool-drawer-backdrop">
      <div className="tool-drawer-content" onClick={(e) => e.stopPropagation()} data-testid="tool-drawer">
        <div className="tool-drawer-header">
          <div>
            <strong style={{ fontSize: '13px', color: '#fff' }}>HackingTool TUI Launcher</strong>
            <div style={{ fontSize: '11px', color: '#64748b' }}>219 tools across 22 categories</div>
          </div>
          <button type="button" className="inspector-close-btn" onClick={toggleToolDrawer}>
            ✕
          </button>
        </div>

        <div className="tool-drawer-search-wrap">
          <input
            type="search"
            className="tool-search-input"
            placeholder="Search 219 HackingTool utilities..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-tool-search=""
            autoFocus
          />
        </div>

        <div className="tool-categories-strip">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`tool-cat-chip ${selectedCat === cat ? 'active' : ''}`}
              onClick={() => setSelectedCat(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="tool-catalog-list" data-tool-list="">
          {filteredTools.map((t) => (
            <div
              key={t.key}
              className="tool-item-card"
              onClick={() => handleSelect(t)}
              data-catalog-tool={t.key}
              data-tool-id={t.name.toLowerCase()}
            >
              <div className="tool-item-title-row">
                <span className="tool-item-title">{t.name}</span>
                <span className="tool-item-num">#{t.num}</span>
              </div>
              <div className="tool-item-desc">{t.desc}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
