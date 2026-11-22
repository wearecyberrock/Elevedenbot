// GENERATED from components/omniroute/open-sse/services/compression/types.ts (https://github.com/cheaper-inference/OmniRoute at 5b6c0af52deb, MIT (original LICENSE and THIRD_PARTY_NOTICES.md preserved unchanged))
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
/**
 * Compression Pipeline Types — Lite, Caveman, Aggressive, Ultra, RTK, and Stacked modes.
 *
 * Shared type definitions for the compression pipeline.
 * Phase 1: 'off' and 'lite' modes.
 * Phase 2: 'standard' mode (caveman engine).
 * Phase 3: 'aggressive' mode (summarization + tool compression + aging).
 * Phase 4: 'ultra' mode (heuristic token pruning + optional SLM tier).
 * Phase 5: 'rtk', 'codex-responses', and 'stacked' modes (tool-output filters + multi-engine pipeline).
 */

import { ENGINE_IDS } from "./engineCatalog.mjs";








// Re-export so consumers that already import from this module (e.g. src/lib/db/compression.ts)
// can get ENGINE_IDS without a second bare `@omniroute/open-sse/...engineCatalog.ts` specifier.
// That bare alias resolves under tsc/tsx but NOT under vitest (Vite externalizes a brand-new
// open-sse module to Node, which then can't load the `.ts` subpath), whereas this module is
// already in Vite's graph and its relative `./engineCatalog.ts` import resolves in-pipeline.
export { ENGINE_IDS };

































































































/** Conservative, lossless-first Responses tool-output compression controls. */

























/**
 * Provider-delegated compression (Anthropic "Context Editing", beta
 * `context-management-2025-06-27`). Claude/Anthropic only — the provider clears
 * old tool-use blocks server-side. This config only carries the on/off flag; the
 * request-time header/body injection is a separate slice.
 */




/** Cache-aligned compression: freeze a previously transformed prefix and process only new items. */




/** Perfil semântico do OmniGlyph (pacote 1.4.0+). */


/**
 * Política do OmniGlyph escolhida pelo operador.
 *
 * O perfil é um TETO: `mergeCompressionProfileOptions` do pacote não deixa um
 * override reabrir uma lane que o perfil fechou. Trocar de `aggressive` para
 * `coding-safe` mantém system, schemas de tools e tool results nativos, ao custo
 * medido de a engine não fazer nada até a sessão acumular histórico
 * (`minCompressChars` vai ao máximo). Por isso o default é `aggressive`.
 */




/** Lite detail settings for proactive request-time transformations. */


















/** T05/C5 — system-prompt preservation intent (see `CompressionConfig.preserveSystemPromptMode`). */


































































































































































































export const DEFAULT_CODEX_RESPONSES_CONFIG                       = {
  enabled: false,
  minBytes: 512,
  maxOutputBytes: 2 * 1024 * 1024,
  maxCandidateBytes: 512 * 1024,
  maxLines: 160,
  minSearchMatches: 8,
  minLogLines: 24,
  preserveToolNames: [
    "Read",
    "Glob",
    "Grep",
    "Write",
    "Edit",
    "WebSearch",
    "WebFetch",
    "read",
    "glob",
    "grep",
    "write",
    "edit",
    "web_search",
    "web_fetch",
  ],
};

export const DEFAULT_COMPRESSION_CONFIG                    = {
  enabled: false,
  defaultMode: "off",
  autoTriggerMode: "lite",
  autoTriggerTokens: 0,
  cacheMinutes: 5,
  preserveSystemPrompt: true,
  preserveSystemPromptMode: "always",
  mcpDescriptionCompressionEnabled: true,
  comboOverrides: {},
  compressionComboId: null,
  stackedPipeline: [
    { engine: "rtk", intensity: "standard" },
    { engine: "caveman", intensity: "full" },
  ],
  engines: Object.fromEntries(ENGINE_IDS.map((id) => [id, { enabled: false }])),
  activeComboId: null,
  ultraEngine: "heuristic",
  ultraSlmPrewarm: false,
  liveZone: { enabled: false },
  lite: { compressToolResults: true },
  codexResponsesConfig: { ...DEFAULT_CODEX_RESPONSES_CONFIG },
};

export const DEFAULT_CAVEMAN_CONFIG                = {
  enabled: false,
  compressRoles: ["user"],
  skipRules: [],
  minMessageLength: 50,
  // Protect code blocks, inline code, file paths, URLs, and error/stack lines
  // from caveman compression so signal-carrying content is never mangled.
  preservePatterns: [
    "```[\\s\\S]*?```",
    "`[^`\\n]+`",
    "\\b(https?://\\S+)",
    "(?:^|\\s)(\\.{0,2}/[\\w./\\-]+)",
    "^\\s*(Error|TypeError|RangeError|SyntaxError|ReferenceError):",
    "^\\s+at\\s",
  ],
  intensity: "lite",
};

export const DEFAULT_CAVEMAN_OUTPUT_MODE_CONFIG                          = {
  enabled: false,
  intensity: "lite",
  autoClarity: true,
};

export const DEFAULT_RTK_CONFIG            = {
  enabled: false,
  intensity: "minimal",
  applyToToolResults: true,
  applyToCodeBlocks: false,
  applyToAssistantMessages: false,
  enabledFilters: [],
  disabledFilters: [],
  maxLinesPerResult: 120,
  maxCharsPerResult: 12000,
  deduplicateThreshold: 3,
  customFiltersEnabled: true,
  trustProjectFilters: false,
  rawOutputRetention: "never",
  rawOutputMaxBytes: 1_048_576,
  rawOutputMaxFiles: 100_000,
  rawOutputMaxAgeDays: 30,
  enableGrouping: false,
  groupingThreshold: 3,
  stripCodeComments: false,
  preserveDocstrings: true,
  enableRenderers: false,
};

export const DEFAULT_COMPRESSION_LANGUAGE_CONFIG                            = {
  enabled: false,
  defaultLanguage: "en",
  autoDetect: true,
  enabledPacks: ["en"],
};

/**
 * `aggressive` é a política que os recibos publicados mediram. Medido nesta
 * base: com `coding-safe`/`balanced`, uma sessão sem histórico acumulado para em
 * `below_min_chars` e a engine não faz nada — como o OmniGlyph é opt-in, esse
 * default entregaria "ligado, 0% de ganho".
 */
export const DEFAULT_OMNIGLYPH_CONFIG                  = {
  profile: "aggressive",
};

export const DEFAULT_CONTEXT_EDITING_CONFIG                       = {
  enabled: false,
};

/** Aging thresholds for progressive message degradation (Phase 3) */







/** Tool result compression strategy toggles (Phase 3) */








/** Configuration for aggressive compression mode (Phase 3) */









/** Options for the Summarizer interface (Phase 3) */





/** Summarizer interface — rule-based default, LLM-ready for future drop-in (Phase 3) */




/** Default aggressive configuration (Phase 3) */
export const DEFAULT_AGGRESSIVE_CONFIG                   = {
  thresholds: { fullSummary: 5, moderate: 3, light: 2, verbatim: 2 },
  toolStrategies: {
    fileContent: true,
    grepSearch: true,
    shellOutput: true,
    json: true,
    errorMessage: true,
  },
  summarizerEnabled: true,
  maxTokensPerMessage: 2048,
  minSavingsThreshold: 0.05,
};

// ─── Phase 4: Ultra Compression ──────────────────────────────────────────────
































export const DEFAULT_ULTRA_CONFIG              = {
  enabled: false,
  compressionRate: 0.5,
  minScoreThreshold: 0.3,
  slmFallbackToAggressive: true,
  maxTokensPerMessage: 0,
};

// ─── Headroom SmartCrusher detail settings ───────────────────────────────────
// Persisted under compression settings key `headroom`. Engine apply reads
// minRows from stepConfig, which the stacked runner merges from this sub-object.

/** Configuration for the Headroom SmartCrusher engine detail page. */









export const DEFAULT_HEADROOM_CONFIG                 = {
  minRows: 8,
};

// ─── Session Dedup detail settings ───────────────────────────────────────────
// Persisted under compression settings key `sessionDedup` (#8388 — was previously
// rendered on the detail page but had no sub-object to save into).

/** Configuration for the Session Dedup engine detail page. */







export const DEFAULT_SESSION_DEDUP_CONFIG                     = {
  minBlockChars: 80,
  fuzzy: false,
};

// ─── CCR (context-cache-retrieval) detail settings ───────────────────────────
// Persisted under compression settings key `ccr` (#8388 — same gap as session-dedup).

/** Configuration for the CCR engine detail page. */







export const DEFAULT_CCR_CONFIG            = {
  minChars: 600,
  retrievalRampFactor: 2,
};


export {
  DEFAULT_MCP_ACCESSIBILITY_CONFIG,
  clampMcpAccessibilityConfig,
} from "./engines/mcpAccessibility/constants.mjs";
