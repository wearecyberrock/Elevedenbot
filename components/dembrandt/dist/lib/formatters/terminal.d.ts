import type { BrandingResult } from '../types.js';
import type { ColorFormat } from '../colors.js';
/**
 * Creates a clickable terminal link using ANSI escape codes
 * Supported in iTerm2, VSCode terminal, GNOME Terminal, Windows Terminal
 * @param {string} url - The URL to link to
 * @param {string} text - The text to display (defaults to url)
 * @returns {string} ANSI-formatted clickable link
 */
export declare function terminalLink(url: any, text?: any): string;
/**
 * Main display function - outputs formatted extraction results to terminal
 * @param {Object} data - Extraction results from extractBranding()
 */
export declare function displayResults(data: BrandingResult, options?: {
    colorFormat?: ColorFormat;
}): void;
