import type { Confidence, TechCategory } from '../types.js';
import type { ExpandoProbe, TechSignals } from './signals.js';
import type { CodePattern } from './sources.js';
/** Returns what it matched, worded for the evidence line, or null. */
export type Sign = (signals: TechSignals) => string | null;
export type VersionProbe = (signals: TechSignals) => string | undefined;
/**
 * One strong sign is proof on its own; weak signs are shapes other tools also
 * produce, so two are needed and the result is reported as medium.
 */
export interface TechRule {
    name: string;
    category: TechCategory;
    strong?: Sign[];
    weak?: Sign[];
    /** Tried in order; put the most precise source first. */
    version?: VersionProbe[];
    /** Names of technologies that must also be present. */
    requires?: string[];
    /** Dropped when any of these is present: a fork or superset that leaves the same marks. */
    yieldsTo?: string[];
    iconType?: IconType | ((signals: TechSignals) => IconType);
    /** Where the framework attaches to the page: expando names on the mount element, or a selector for it. */
    mount?: {
        props?: string[];
        selector?: string;
    };
}
export type IconType = 'icon-font' | 'svg';
export interface DetectedTech {
    name: string;
    category: TechCategory;
    confidence: Confidence;
    evidence: string;
    version?: string;
    iconType?: IconType;
    /** Share of the page's elements under this framework's mount points, 0 to 1. */
    coverage?: number;
}
type Pattern = RegExp | string;
export declare const probes: () => {
    classes: string[];
    vars: string[];
    paths: string[];
    expandos: ExpandoProbe[];
};
export declare const codePatterns: () => CodePattern[];
export declare const cls: (pattern: Pattern, min?: number) => Sign;
export declare const attr: (pattern: Pattern, min?: number) => Sign;
export declare const tag: (pattern: Pattern, min?: number) => Sign;
export declare const svg: (pattern: Pattern, min?: number) => Sign;
export declare const attrValue: (name: string, pattern: Pattern) => Sign;
export declare const id: (pattern: Pattern) => Sign;
export declare const prop: (pattern: Pattern) => Sign;
export declare const comment: (pattern: Pattern) => Sign;
export declare const script: (pattern: Pattern) => Sign;
export declare const generator: (pattern: RegExp) => Sign;
export declare const resource: (pattern: RegExp) => Sign;
/**
 * A library's own file or package in a URL: `/bootstrap.min.css`, `/npm/bootstrap@5.3.8/`, `/ajax/libs/bootstrap/5.3.8/`.
 * Anchored to a whole path segment so `the-react-foundation.json` is not Foundation.
 */
export declare const asset: (file: string, ext?: string, pkg?: string) => Sign;
export declare const glob: (pattern: Pattern) => Sign;
export declare const versioned: (name: string) => Sign;
export declare const cssVar: (prefix: string, min?: number) => Sign;
export declare const cssVarNamed: (name: string) => Sign;
export declare const layer: (...names: string[]) => Sign;
export declare const font: (pattern: RegExp) => Sign;
export declare const sheet: (...classNames: string[]) => Sign;
/** Quotes the name and version only: the rest of a banner line is free text written by the page. */
export declare const banner: (pattern: RegExp) => Sign;
export declare const any: (...signs: Sign[]) => Sign;
export declare const all: (...signs: Sign[]) => Sign;
export declare const not: (sign: Sign) => Sign;
export declare const globalVersion: (name: string) => VersionProbe;
export declare const attrVersion: (name: string) => VersionProbe;
export declare const generatorVersion: (pattern: RegExp) => VersionProbe;
/** Matches `name@1.2.3/`, `/name/1.2.3/`, `name-1.2.3.min.js` and `name.min.js?ver=1.2.3`; `name` is a regex source for the package segment. */
export declare const urlVersion: (name: string) => VersionProbe;
export declare const pathVersion: (path: string) => VersionProbe;
export declare const classVersion: (pattern: RegExp) => VersionProbe;
export declare const propVersion: (pattern: RegExp) => VersionProbe;
export declare const bannerVersion: (pattern: RegExp) => VersionProbe;
/** A version constant that survives minification; `pattern` captures it from the file text. */
export declare const codeVersion: (key: string, pattern: RegExp) => VersionProbe;
/** A version reachable from a framework's own object on its mount element. */
export declare const expandoVersion: (key: string, prop: string, path: string) => VersionProbe;
export declare const resourceVersion: (pattern: RegExp) => VersionProbe;
export declare const when: (sign: Sign, version: string) => VersionProbe;
export declare function detectTech(signals: TechSignals, rules: TechRule[]): DetectedTech[];
export {};
