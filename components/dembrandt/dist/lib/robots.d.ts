/** The name a site addresses us by. Only applies when we send it (see `agent`). */
export declare const ROBOTS_AGENT = "Dembrandt";
interface RobotsRule {
    type: "allow" | "disallow";
    value: string;
}
export type RobotsResult = {
    status: "absent";
    robotsUrl: string;
} | {
    status: "unavailable";
    robotsUrl: string;
} | {
    status: "ok";
    robotsUrl: string;
    allowed: boolean;
    rule: string | null;
};
export type RobotsRules = {
    status: "absent";
} | {
    status: "unavailable";
} | {
    status: "ok";
    robotsUrl: string;
    rules: RobotsRule[];
    sitemaps: string[];
};
/**
 * Fetch and parse robots.txt for the target's origin once, so a multi-page
 * crawl can check every discovered URL against it without one request per page.
 */
export declare function fetchRobotsRules(targetUrl: string, { timeoutMs, agent }?: {
    timeoutMs?: number;
    agent?: string;
}): Promise<RobotsRules>;
export type RobotsVerdict = {
    action: 'proceed';
} | {
    action: 'warn';
    reason: string;
    rule: string | null;
} | {
    action: 'refuse';
    reason: string;
};
/**
 * What a run should do with a robots result. Enforcing runs refuse a disallow
 * and an unreadable robots.txt; a user-driven run is warned and proceeds,
 * because it is the user, not the tool, who knows what they may fetch.
 */
export declare function robotsVerdict(robots: RobotsResult, { enforce }: {
    enforce: boolean;
}): RobotsVerdict;
/** A run that names itself can be allowed or refused by name in robots.txt. */
export declare function robotsAgentFor(userAgent: string | undefined): string;
export declare function evaluatePath(rules: RobotsRule[], path: string): {
    allowed: boolean;
    rule: string | null;
};
/** Evaluate a target against rules already fetched for its origin. */
export declare function checkAgainstRules(targetUrl: string, rules: RobotsRules): RobotsResult;
export declare function checkRobotsTxt(targetUrl: string, opts?: {
    timeoutMs?: number;
    agent?: string;
}): Promise<RobotsResult>;
/**
 * Split discovered crawl URLs into those robots.txt allows and those it
 * doesn't, using an already-fetched rule set. Follows the same truth table as
 * robotsVerdict: an unreadable robots.txt allows everything through unless the
 * run enforces, and an absent one always does.
 */
export declare function filterAllowedUrls(urls: string[], robotsRules: RobotsRules, { enforce }?: {
    enforce?: boolean;
}): {
    allowed: string[];
    disallowed: {
        url: string;
        rule: string | null;
    }[];
};
export {};
