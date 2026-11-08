/**
 * Install the Playwright browser revision matching the bundled playwright-core.
 *
 * dembrandt drives browsers with playwright-core, which deliberately ships no
 * binaries. A browser installed for a *different* Playwright version is not
 * found ("Executable doesn't exist"), which is the single most common first-run
 * failure. Deriving the version from the playwright-core resolved next to this
 * file keeps the two in lockstep by construction — including in a global
 * install, where a bare `npx playwright-core install` would otherwise fetch an
 * unrelated latest version from the registry.
 *
 * Exposed as `dembrandt install-browser` so the fix ships inside the published
 * package; the repo-only `tools/install-browser.mjs` cannot help an npm user.
 */
/** Version of the playwright-core this build actually drives. */
export declare function bundledPlaywrightVersion(): string;
/**
 * Runs the bundled playwright-core installer. Returns a process exit code:
 * 0 on success, 1 on failure (with the manual command echoed for recovery).
 *
 * Invoked as `node <resolved cli.js>` rather than through npx: the resolved
 * CLI *is* the bundled playwright-core, so the version matches by construction
 * with no registry fetch — and npx is npx.cmd on Windows, which execFileSync
 * will not spawn without a shell.
 */
export declare function installBrowsers(argv: string[]): number;
