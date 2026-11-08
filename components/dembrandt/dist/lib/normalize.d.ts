/**
 * Ingest helpers for consumers that STORE or DIFF extractions (drift engine,
 * dembrandt-next). The CLI output type is deliberately loose where it has to be
 * (a flag-driven producer), but that looseness is toxic downstream: a weight
 * that is sometimes a string and sometimes a number breaks diff math.
 *
 * Rule of thumb: keep the loose type at the input boundary, run it through here
 * once at ingest, and store the tight, canonical form. The CLI itself does not
 * need these — they live in core so every consumer shares one implementation
 * instead of each repo re-deriving it.
 */
import type { BrandingResult } from './types.js';
/**
 * Remove internal crawl/merge fields that must never be persisted, even if a raw
 * crawl object is fed in. Returns a shallow copy; the input is untouched.
 * `colors._raw` is the same category one level down.
 */
export declare function stripTransient<T extends BrandingResult>(result: T): T;
/**
 * Canonicalize the loose unions to a single shape so the engine and UI never see
 * variants. Conservative: only touches the documented offenders, leaves the rest
 * untouched, and never throws. Run after stripTransient() at ingest.
 *
 *  - typography weight       : string | number  -> number
 *  - spacing px              : number | string  -> number
 *  - spacing display         : guaranteed "Npx" string (backfilled if absent)
 *  - typography adobeFonts   : string[] | bool  -> string[]
 *  - components inputs/badges : array | object  -> array
 */
export declare function normalizeExtraction<T extends BrandingResult>(result: T): T;
/**
 * Base grid in px from a spacing scaleType, 0 when none was detected.
 * The extractor writes "8px"/"4px"; normalized payloads carry "base-8"/"base-4".
 * Both name the same rhythm, and reading only one of them silently disables
 * every off-grid check downstream.
 */
export declare function spacingBase(scaleType: unknown): number;
/**
 * Whether a parsed object is a dembrandt extraction at all.
 *
 * Deliberately shallow: `colors` is the one block every extraction has carried
 * since the first release, and a deeper check would reject an older contract
 * this build can still read. The point is to tell an extraction from some other
 * JSON file, not to validate it.
 *
 * It lives here because both sides need the same answer. The App had its own
 * copy, and the CLI had none, so `--compare` against a JSON file that was not an
 * extraction read every token as added and reported total drift.
 */
export declare function isExtraction(value: unknown): value is BrandingResult;
