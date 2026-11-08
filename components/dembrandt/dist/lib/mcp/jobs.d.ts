/**
 * The MCP job queue. Extraction takes tens of seconds, far longer than a client
 * will wait on a tool call, so tools enqueue and return a job_id.
 */
export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
export interface JobResult<T> {
    ok: boolean;
    data?: T;
    error?: string;
}
export interface Job<T> {
    status: JobStatus;
    url: string;
    createdAt: number;
    startedAt?: number;
    completedAt?: number;
    /** The slice the requesting tool asked for. */
    result?: unknown;
    /** The whole extraction, so later tools can read it back by job_id. */
    full?: T;
    error?: string;
}
export interface JobSummary {
    job_id: string;
    status: JobStatus;
    url: string;
    createdAt: number;
    completedAt?: number;
}
export interface JobQueueOptions<T> {
    run: (url: string, options: unknown) => Promise<JobResult<T>>;
    maxConcurrent?: number;
    /** How long a finished job stays readable. */
    ttlMs?: number;
    now?: () => number;
}
/** Completed jobs stay readable for an hour so later tools can cite their id. */
export declare const DEFAULT_JOB_TTL_MS = 3600000;
export declare class JobQueue<T = unknown> {
    #private;
    constructor({ run, maxConcurrent, ttlMs, now }: JobQueueOptions<T>);
    enqueue(url: string, opts: unknown, pick: (data: T) => unknown): string;
    get(id: string): Job<T> | null;
    list(): JobSummary[];
    /** Only a job that has not started can be cancelled; a running browser is left alone. */
    cancel(id: string): boolean;
    /** Resolves when every queued and running job has settled. */
    idle(): Promise<void>;
    /** Drop finished jobs past the TTL so a long-lived server does not grow without bound. */
    cleanup(): void;
}
export type Resolved<T> = {
    ok: true;
    value: T;
    error?: undefined;
} | {
    ok: false;
    value?: undefined;
    error: string;
};
/**
 * Pure tools accept either an inline extraction or the job_id of a completed
 * one. The job path exists because an inline extraction has to travel back
 * through the model as a tool argument, which is prohibitively large.
 */
export declare function resolveExtraction<T>(inline: T | undefined, jobId: string | undefined, label: string, queue: Pick<JobQueue<T>, 'get'>): Resolved<T>;
