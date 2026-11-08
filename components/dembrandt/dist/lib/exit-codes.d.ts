/**
 * CI exit-code contract. A pipeline branches on these to tell apart "design
 * drifted" (review the diff) from "extraction broke" (retry / investigate):
 *   0  success / stable      1  drift detected (--compare)
 *   2  extraction failure    3  cloud sync failed (--key; extraction itself is fine)
 *   4  skipped: robots.txt refused the target (DEMBRANDT_ENFORCE_ROBOTS=1)
 *   67 navigation/connection timeout (retryable, try --slow)
 *
 * Kept in its own module (not index.ts, which runs the CLI on import) so the
 * classifier is importable and unit-testable without spawning a subprocess.
 * Consumers (dembrandt-next/.github/workflows/drift.yml) depend on these values;
 * changing one is a breaking change to the gate.
 */
export declare const EXIT: {
    readonly OK: 0;
    readonly DRIFT: 1;
    readonly RUNTIME: 2;
    readonly SYNC_FAILED: 3;
    readonly ROBOTS_DENIED: 4;
    readonly TIMEOUT: 67;
};
/** Stable failure code surfaced to CI alongside the numeric exit. */
export type ErrorCode = "NAVIGATION_TIMEOUT" | "EXTRACTION_FAILED";
/**
 * Classify an extraction failure into a stable {code, exit} for CI consumers.
 * Network/DNS/timeout errors map to the retryable TIMEOUT exit; everything else
 * is a generic RUNTIME failure. Reads only `err.message`, so a bare string or a
 * malformed error never throws.
 */
export declare function classifyError(err: unknown): {
    code: ErrorCode;
    exit: number;
};
