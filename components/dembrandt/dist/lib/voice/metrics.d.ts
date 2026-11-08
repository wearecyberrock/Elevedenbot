import type { VoiceFragment, VoiceMetrics, VoicePageType } from '../types.js';
/** Below this, emit nothing. Calibrated on English pages; Finnish yields ~40% fewer words. */
export declare const WORD_FLOOR = 150;
/** Below this, sentence statistics are noisy and metrics carry `lowSample`. */
export declare const LOW_SAMPLE_WORDS = 300;
/** Guard against a pathological page rather than a tuned budget. */
export declare const WORD_CAP = 800;
export declare const PAGE_TYPE_CAP: Record<VoicePageType, number>;
export declare const countWords: (text: string) => number;
export declare const totalWords: (fragments: VoiceFragment[]) => number;
export declare function applyBudget(fragments: VoiceFragment[], pageType: VoicePageType): VoiceFragment[];
/** Vowel-group heuristic, approximate; used only for ratios. */
export declare function countSyllables(word: string): number;
export declare function computeMetrics(fragments: VoiceFragment[], lang: string): VoiceMetrics;
