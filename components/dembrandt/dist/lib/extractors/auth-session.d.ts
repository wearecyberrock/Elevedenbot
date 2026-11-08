import type { Readable, Writable } from 'node:stream';
export interface SessionCookie {
    name: string;
    value: string;
    url?: string;
    domain?: string;
    path?: string;
    expires?: number;
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: 'Strict' | 'Lax' | 'None';
}
export interface LocalStorageEntry {
    name: string;
    value: string;
}
export interface StorageOrigin {
    origin: string;
    localStorage: LocalStorageEntry[];
}
export interface StorageState {
    cookies: SessionCookie[];
    origins: StorageOrigin[];
}
export interface SessionStorageOrigin {
    origin: string;
    sessionStorage: LocalStorageEntry[];
}
export interface AuthSession {
    cookies: SessionCookie[];
    /** Set when the file was Playwright storageState; null for cookies-only. */
    storageState: StorageState | null;
    /** Our extension of storageState: sign-in tokens many single-page apps keep per tab. */
    sessionStorage: SessionStorageOrigin[];
}
export interface HttpCredentials {
    username: string;
    password: string;
}
export type FileReader = (path: string) => string;
/** Netscape cookies.txt. `#HttpOnly_<domain>` is a real cookie, not a comment. */
export declare function parseNetscapeCookies(text: string, targetUrl: string): SessionCookie[];
export declare function normalizeSessionCookie(raw: Record<string, unknown>, targetUrl: string): SessionCookie | null;
/** Cookie array or `{ cookies, origins }` storageState. */
export declare function parseCookieFileJson(text: string, targetUrl: string): AuthSession;
export declare function parseCookieFileText(text: string, targetUrl: string): AuthSession;
/** Playwright's storageState plus our sessionStorage block, as the file --save-storage-state writes. */
export declare function serializeStorageState(state: StorageState, sessionStorage: SessionStorageOrigin[]): string;
/** Runs in the page: the tab's sessionStorage as name/value rows. */
export declare function readSessionStorage(): LocalStorageEntry[];
/**
 * Init script that seeds a tab's sessionStorage for its origin before any
 * page script runs. Existing keys win, so an app that has already refreshed
 * its tokens is never rolled back to the saved ones.
 */
export declare function sessionStorageInitScript(origins: readonly SessionStorageOrigin[]): string;
/** A saved session whose dated cookies have all lapsed will only reach the sign-in page again. */
export declare function expiredSessionWarning(session: AuthSession, now?: number): string | null;
/** A run that carried a session but landed on another host was sent back to sign in. */
export declare function sessionRedirectWarning(finalUrl: string, targetUrl: string, hasSession: boolean): string | null;
/** True when the browser has left the host the run was asked for, as it does mid sign-in. */
export declare function isOffTarget(currentUrl: string, targetUrl: string): boolean;
export declare function loadAuthSession(filePath: string, targetUrl: string, read?: FileReader): AuthSession;
/** Later entries win on name+domain (or name+url). */
export declare function mergeSessionCookies(earlier: readonly SessionCookie[], later: readonly SessionCookie[]): SessionCookie[];
/** First colon splits user from password (password may contain colons). */
export declare function parseBasicAuth(value: string | undefined): HttpCredentials | null;
export declare function waitForEnter(stdin?: Readable & {
    isTTY?: boolean;
}, stderr?: Writable, message?: string): Promise<void>;
export declare function emptyAuthSession(): AuthSession;
