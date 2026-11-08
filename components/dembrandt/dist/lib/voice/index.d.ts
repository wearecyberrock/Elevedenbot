import type { Page } from 'playwright';
import type { Voice, VoiceSkipReason } from '../types.js';
export interface VoiceResult {
    voice: Voice | null;
    voiceSkipped?: VoiceSkipReason;
}
export interface CollectVoiceOptions {
    probe404?: boolean;
    probeTimeout?: number;
}
export declare function collectVoice(page: Page, url: string, options?: CollectVoiceOptions): Promise<VoiceResult>;
