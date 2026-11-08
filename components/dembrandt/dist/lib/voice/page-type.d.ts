/**
 * Coarse page classification. Sets the word budget and role weights only; it
 * never changes which roles are attempted.
 */
import type { VoicePageType } from '../types.js';
export interface PageTypeSignals {
    url: string;
    headingCount: number;
    formCount: number;
    hasArticle: boolean;
}
export declare function classifyPageType(signals: PageTypeSignals): VoicePageType;
