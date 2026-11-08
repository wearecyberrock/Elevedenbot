/**
 * Facts read from the files a page loaded, not from the traces they leave in
 * the DOM: licence banners, and version constants that survive minification.
 */
export interface SourceFacts {
    banners: string[];
    code: Record<string, string>;
}
export interface CodePattern {
    key: string;
    pattern: RegExp;
}
interface SourceResponse {
    url(): string;
    status(): number;
    headers(): Record<string, string>;
    request(): {
        resourceType(): string;
    };
    body(): Promise<Buffer>;
}
interface SourcePage {
    on(event: 'response', listener: (response: SourceResponse) => void): unknown;
    addInitScript(script: string): Promise<unknown>;
    content(): Promise<string>;
}
export declare const emptyFacts: () => SourceFacts;
/** A banner is one line of a licence comment that names something and its version; bundlers stack many in one comment. */
export declare function scanSource(text: string, patterns: CodePattern[], facts: SourceFacts): void;
export declare function watchSources(page: SourcePage, patterns: CodePattern[]): Promise<void>;
/** Facts from every file seen so far plus the document's inline scripts and styles. Empty when the page was never watched. */
export declare function sourceFacts(page: SourcePage, patterns: CodePattern[]): Promise<SourceFacts>;
export {};
