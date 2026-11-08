import { DEFAULT_VOICE_CONFIG, extractVoice } from '../extractors/voice.js';
import { applyBudget, computeMetrics, totalWords, WORD_FLOOR } from './metrics.js';
import { classifyPageType } from './page-type.js';
/** Fixed and unroutable: a random path would churn on 404s that echo it back. */
const PROBE_PATH = '/dembrandt-voice-probe-404-2f8a1c';
async function readSignals(page) {
    return await page.evaluate(() => ({
        url: window.location.href,
        headingCount: document.querySelectorAll('h1, h2').length,
        formCount: document.querySelectorAll('form').length,
        hasArticle: document.querySelector('article') !== null,
        lang: document.documentElement.getAttribute('lang') ?? '',
    }));
}
/** Non-fatal: on failure the main page's fragments still stand. */
async function probeErrorPage(page, url, timeout) {
    // A separate page: navigating the caller's would drop its hydration state.
    let probe = null;
    try {
        const { origin } = new URL(url);
        probe = await page.context().newPage();
        await probe.goto(`${origin}${PROBE_PATH}`, { waitUntil: 'domcontentloaded', timeout });
        return await extractVoice(probe, { ...DEFAULT_VOICE_CONFIG, errorPageOnly: true });
    }
    catch {
        return [];
    }
    finally {
        await probe?.close().catch(() => { });
    }
}
export async function collectVoice(page, url, options = {}) {
    const { probe404 = true, probeTimeout = 15000 } = options;
    const signals = await readSignals(page);
    const pageType = classifyPageType(signals);
    const fragments = await extractVoice(page);
    if (fragments.length === 0)
        return { voice: null, voiceSkipped: 'no-text' };
    const errorFragments = probe404 ? await probeErrorPage(page, url, probeTimeout) : [];
    const all = [...fragments, ...errorFragments];
    const belowWordFloor = totalWords(all) < WORD_FLOOR;
    const budgeted = applyBudget(all, pageType);
    return {
        voice: {
            fragments: budgeted,
            metrics: computeMetrics(budgeted, signals.lang),
            pageType,
            ...(belowWordFloor ? { belowWordFloor: true } : {}),
        },
    };
}
//# sourceMappingURL=index.js.map