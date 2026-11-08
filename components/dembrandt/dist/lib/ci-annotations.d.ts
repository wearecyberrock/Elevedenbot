/**
 * GitHub Actions workflow-command annotations for the drift gate (DEM-83).
 *
 * When `dembrandt --compare` runs inside GitHub Actions and detects drift, emit
 * `::error::`/`::warning::` workflow commands so the failure renders inline on
 * the PR's Checks tab instead of being buried in log text. The status check
 * (pass/fail) is already carried by the process exit code (EXIT.DRIFT), so this
 * module only adds the inline annotations.
 *
 * Severity maps from the drift change kind: a baseline token that drifted
 * (`changed`) or vanished (`removed`) is a violation against the brand baseline
 * -> error; a token that newly appeared (`added`) is review-worthy but not
 * itself a breach -> warning. This mirrors the example in the ticket ("color is
 * off-palette" -> error, "new colours appeared" -> warning).
 *
 * Not yet wired: `file=`/`line=` source locations (needs the drift source-scan,
 * DEM-33) and assertion-driven severity (DEM-81). Both become extra inputs here
 * without changing the command syntax below.
 */
import type { DriftReport } from "./drift.js";
import type { ConformanceReport } from "./token-conformance.js";
/** GitHub Actions sets GITHUB_ACTIONS=true on every step. Only there do workflow
 * commands render; emitting them anywhere else is noise. */
export declare function isGitHubActions(env?: NodeJS.ProcessEnv): boolean;
/**
 * Build the workflow-command lines for a failing drift report. Pure: returns the
 * lines; the caller prints them to stdout (workflow commands are read from
 * stdout). Returns an empty array for a stable report.
 */
export declare function driftAnnotations(report: DriftReport, system?: CiSystem): string[];
/**
 * Emit drift annotations to stdout when running under GitHub Actions. No-op
 * otherwise (plain CLI output already covers local runs). `log`/`env` are
 * injectable for tests.
 */
export declare function emitDriftAnnotations(report: DriftReport, log?: (line: string) => void, env?: NodeJS.ProcessEnv, system?: CiSystem | null): void;
export type CiSystem = "github" | "azure";
/** GitHub Actions sets GITHUB_ACTIONS, Azure Pipelines sets TF_BUILD. */
export declare function detectCiSystem(env?: NodeJS.ProcessEnv): CiSystem | null;
/**
 * One line per off-token value, plus a headline when the run is over its limit.
 * Pure: the caller prints to stdout, which is where both runners read commands.
 */
export declare function conformanceAnnotations(report: ConformanceReport, system: CiSystem, maxOffToken?: number): string[];
