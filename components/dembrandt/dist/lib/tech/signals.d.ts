export interface TechSignals {
    classes: Record<string, number>;
    attrs: Record<string, number>;
    attrValues: Record<string, string[]>;
    tags: Record<string, number>;
    /** Inline SVG shapes as `viewBox|stroke-width|fill|stroke`, plus `class~icon` for SVGs classed as icons. */
    svgs: Record<string, number>;
    ids: string[];
    props: string[];
    comments: string[];
    scripts: string[];
    generators: string[];
    resources: string[];
    globals: Record<string, string>;
    cssVars: Record<string, number>;
    cssClasses: string[];
    cssVarNames: string[];
    cssLayers: string[];
    fontFaces: string[];
    /** Share of the page's elements under each framework's mount points, 0 to 1. */
    roots: Record<string, number>;
    shadowRoots: number;
    /** Licence banners and version constants read from the loaded files; filled outside the page. */
    banners: string[];
    code: Record<string, string>;
}
export declare function emptySignals(): TechSignals;
interface Evaluator {
    evaluate<R, A>(fn: (arg: A) => R, arg: A): Promise<R>;
}
export interface RootProbe {
    key: string;
    props: string[];
    selector?: string;
}
export interface ExpandoProbe {
    key: string;
    prop: string;
    path: string;
}
/** Things only worth reading when a rule asks for them. */
export interface Probes {
    classes: string[];
    vars: string[];
    paths: string[];
    roots: RootProbe[];
    expandos: ExpandoProbe[];
}
export declare function collectTechSignals(page: Evaluator, probeList: Probes): Promise<TechSignals>;
export {};
