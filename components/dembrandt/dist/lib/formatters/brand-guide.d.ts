/**
 * Brand Guide HTML builder
 *
 * Pure, dependency-light renderer that turns extraction/token data into a
 * standalone A4-print HTML document. No browser dependency — safe to import
 * in any runtime (Vercel, edge, browser). PDF rendering lives in pdf.ts.
 */
export declare function buildHTML(data: any, options?: {
    version?: string;
}): string;
export declare function getLogoImageUrl(data: any): any;
