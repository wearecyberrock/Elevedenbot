import type { Page } from 'playwright';
/**
 * Try the main document first, then every child frame. Returns a label for the
 * dismissal that succeeded, or null if no banner was found. Never throws: a
 * click can navigate the page and destroy the execution context, which is a
 * successful dismissal, not a failure.
 */
export declare function dismissConsent(page: Page): Promise<string | null>;
