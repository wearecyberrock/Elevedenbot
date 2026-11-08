import { codePatterns, detectTech, probes } from './model.js';
import { BUILDER_RULES } from './rules/builders.js';
import { CSS_RULES } from './rules/css.js';
import { ERA_RULES } from './rules/era.js';
import { ICON_RULES } from './rules/icons.js';
import { JS_RULES } from './rules/js.js';
import { UI_RULES } from './rules/ui.js';
import { WEB_COMPONENT_RULES } from './rules/web-components.js';
import { META_RULES } from './rules/meta.js';
import { collectTechSignals } from './signals.js';
import { sourceFacts, watchSources } from './sources.js';
export const TECH_RULES = [...JS_RULES, ...META_RULES, ...BUILDER_RULES, ...CSS_RULES, ...UI_RULES, ...WEB_COMPONENT_RULES, ...ERA_RULES, ...ICON_RULES];
export const PROBES = {
    ...probes(),
    roots: TECH_RULES.filter((rule) => rule.mount).map((rule) => ({ key: rule.name, props: rule.mount?.props ?? [], selector: rule.mount?.selector })),
};
export const CODE_PATTERNS = codePatterns();
export const detectAll = (signals) => detectTech(signals, TECH_RULES);
function toFrameworks(detected) {
    return detected
        .filter((tech) => tech.category !== 'icon-set')
        .map(({ name, confidence, evidence, category, version, coverage }) => ({
        name, confidence, evidence, category, ...(version ? { version } : {}), ...(coverage !== undefined ? { coverage } : {}),
    }));
}
function toIconSystems(detected) {
    return detected
        .filter((tech) => tech.category === 'icon-set')
        .map(({ name, iconType, version }) => ({ name, type: iconType ?? 'svg', ...(version ? { version } : {}) }));
}
const perPage = new WeakMap();
/** Call before navigation so the files the page loads can be read for banners and version constants. */
export const watchTechSources = (page) => watchSources(page, CODE_PATTERNS);
export async function readTechSignals(page) {
    const [signals, facts] = await Promise.all([collectTechSignals(page, PROBES), sourceFacts(page, CODE_PATTERNS)]);
    return { ...signals, ...facts };
}
function detectOnPage(page) {
    let detected = perPage.get(page);
    if (!detected) {
        detected = readTechSignals(page).then(detectAll);
        perPage.set(page, detected);
    }
    return detected;
}
export const detectFrameworks = async (page) => toFrameworks(await detectOnPage(page));
export const detectIconSystem = async (page) => toIconSystems(await detectOnPage(page));
export { collectTechSignals };
//# sourceMappingURL=index.js.map