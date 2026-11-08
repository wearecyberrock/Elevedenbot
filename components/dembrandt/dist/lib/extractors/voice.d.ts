import type { Page } from 'playwright';
import type { VoiceFragment, VoiceRole } from '../types.js';
export interface VoiceExtractionConfig {
    roleLimits: Record<VoiceRole, number>;
    bodyTruncateWords: number;
    minProseWords: number;
    errorPageOnly: boolean;
    /** Emit selectorHint. Off by default: it is debug weight nothing consumes. */
    debug: boolean;
}
export declare const DEFAULT_VOICE_CONFIG: VoiceExtractionConfig;
export declare function extractVoice(page: Page, config?: VoiceExtractionConfig): Promise<VoiceFragment[]>;
