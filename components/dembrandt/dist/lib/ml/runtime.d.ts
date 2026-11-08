export function modelMeta(): any;
/** Score every palette candidate. Returns them sorted best-first. */
export function scorePalette(extraction: any, opts?: {}): Promise<{
    score: any;
    hex: string;
    features: number[];
    count: number;
    sources: string[];
    rank: number;
}[]>;
/** All candidates the model considers brand colors (score >= min), best-first. */
export function brandColors(extraction: any, opts?: {}): Promise<{
    score: any;
    hex: string;
    features: number[];
    count: number;
    sources: string[];
    rank: number;
}[]>;
/** Convenience: the single best candidate hex, or null if palette is empty. */
export function predictPrimary(extraction: any, opts?: {}): Promise<{
    hex: string;
    score: any;
}>;
