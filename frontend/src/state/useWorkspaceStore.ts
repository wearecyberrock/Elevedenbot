import { create } from 'zustand';

export type Mode = 'CMD' | 'AI';
export type ViewTab = 'investigate' | 'evidence' | 'graph' | 'map';

export interface CaseItem {
  id: string;
  title: string;
  purpose?: string;
  permission?: string;
  targets?: Array<{ kind?: string; value: string }>;
  revokedAt?: string | null;
}

export interface CatalogTool {
  num: number;
  key: string;
  name: string;
  title: string;
  category: string;
  desc: string;
  repo: string;
  url: string;
  installCmd?: string;
  runCmd?: string;
  adapterId: string;
  targetType: string;
  mode: string;
  installed?: boolean;
}

export interface DataTablePayload {
  columns: string[];
  rows: string[][];
}

export interface NodeGraphPayload {
  nodes: Array<{ id: string; label: string; kind?: string }>;
  edges: Array<{ source: string; target: string; relation?: string }>;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  source?: string;
  timestamp: string;
  dataTable?: DataTablePayload;
  nodeGraph?: NodeGraphPayload;
}

interface WorkspaceState {
  mode: Mode;
  setMode: (mode: Mode) => void;
  toggleMode: () => void;

  activeTab: ViewTab;
  setActiveTab: (tab: ViewTab) => void;

  inspectorOpen: boolean;
  setInspectorOpen: (open: boolean) => void;
  toggleInspector: () => void;

  toolDrawerOpen: boolean;
  setToolDrawerOpen: (open: boolean) => void;
  toggleToolDrawer: () => void;

  activeCaseId: string;
  setActiveCaseId: (id: string) => void;
  cases: CaseItem[];
  setCases: (cases: CaseItem[]) => void;

  selectedTool: string;
  setSelectedTool: (tool: string) => void;

  terminalBuffer: string[];
  appendTerminalLine: (line: string) => void;
  clearTerminalBuffer: () => void;

  omnibarValue: string;
  setOmnibarValue: (val: string) => void;

  aiMessages: AiMessage[];
  addAiMessage: (msg: AiMessage) => void;

  isAiLoading: boolean;
  setIsAiLoading: (loading: boolean) => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  mode: 'CMD',
  setMode: (mode) => set({ mode }),
  toggleMode: () => set((state) => ({ mode: state.mode === 'CMD' ? 'AI' : 'CMD' })),

  activeTab: 'investigate',
  setActiveTab: (activeTab) => set({ activeTab }),

  inspectorOpen: false,
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  toggleInspector: () => set((state) => ({ inspectorOpen: !state.inspectorOpen })),

  toolDrawerOpen: false,
  setToolDrawerOpen: (toolDrawerOpen) => set({ toolDrawerOpen }),
  toggleToolDrawer: () => set((state) => ({ toolDrawerOpen: !state.toolDrawerOpen })),

  activeCaseId: '',
  setActiveCaseId: (activeCaseId) => set({ activeCaseId }),
  cases: [],
  setCases: (cases) => set({ cases }),

  selectedTool: 'nose',
  setSelectedTool: (selectedTool) => set({ selectedTool }),

  terminalBuffer: [
    '╔══════════════════════════════════════════════════════════════════════════════════╗',
    '║  CHAPPA GOD’S RED EYE — DUAL-MODE TERMINAL CANVAS ONLINE                         ║',
    '║  219 Z4nzu/HackingTool modules loaded · Tab: Toggle [CMD]/[AI] · Ctrl+B: Canvas   ║',
    '╚══════════════════════════════════════════════════════════════════════════════════╝'
  ],
  appendTerminalLine: (line) =>
    set((state) => ({
      terminalBuffer: [...state.terminalBuffer.slice(-200), line]
    })),
  clearTerminalBuffer: () => set({ terminalBuffer: [] }),

  omnibarValue: '',
  setOmnibarValue: (omnibarValue) => set({ omnibarValue }),

  aiMessages: [],
  addAiMessage: (msg) =>
    set((state) => ({
      aiMessages: [...state.aiMessages, msg]
    })),

  isAiLoading: false,
  setIsAiLoading: (isAiLoading) => set({ isAiLoading })
}));
