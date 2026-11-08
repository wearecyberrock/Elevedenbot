import type { Colors } from '../types.js';
export declare const SHADCN_SLOTS: readonly ["background", "foreground", "card", "card-foreground", "popover", "popover-foreground", "primary", "primary-foreground", "secondary", "secondary-foreground", "muted", "muted-foreground", "accent", "accent-foreground", "destructive", "border", "input", "ring"];
export type ShadcnSlot = (typeof SHADCN_SLOTS)[number];
export interface ShadcnInput {
    url?: string;
    colors?: Colors;
    borders?: {
        combinations?: {
            color?: string;
            count?: number;
        }[];
    };
    borderRadius?: {
        values?: {
            value?: string;
            confidence?: string;
            count?: number;
        }[];
    };
    components?: {
        badges?: {
            all?: {
                backgroundColor?: string;
                color?: string;
            }[];
        };
        inputs?: Record<string, {
            states?: {
                default?: Record<string, string>;
                focus?: Record<string, string>;
            };
        }[]>;
    };
    meta?: {
        darkMode?: boolean;
    };
}
export interface ShadcnOptions {
    version?: string;
    dark?: boolean;
    format?: 'oklch' | 'hex' | 'rgb';
}
export declare function collectShadcnSlots(input: ShadcnInput): Partial<Record<ShadcnSlot, string>>;
export declare function generateShadcnTheme(input: ShadcnInput, options?: ShadcnOptions): string;
