import type { Framework, IconSystem } from '../types.js';
import { type DetectedTech, type TechRule } from './model.js';
import { collectTechSignals, type Probes, type TechSignals } from './signals.js';
import { sourceFacts } from './sources.js';
export declare const TECH_RULES: TechRule[];
export declare const PROBES: Probes;
export declare const CODE_PATTERNS: import("./sources.js").CodePattern[];
export declare const detectAll: (signals: TechSignals) => DetectedTech[];
type TechPage = Parameters<typeof collectTechSignals>[0] & Parameters<typeof sourceFacts>[0];
/** Call before navigation so the files the page loads can be read for banners and version constants. */
export declare const watchTechSources: (page: TechPage) => Promise<void>;
export declare function readTechSignals(page: TechPage): Promise<TechSignals>;
export declare const detectFrameworks: (page: TechPage) => Promise<Framework[]>;
export declare const detectIconSystem: (page: TechPage) => Promise<IconSystem[]>;
export { collectTechSignals };
