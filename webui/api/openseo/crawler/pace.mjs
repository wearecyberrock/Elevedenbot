// GENERATED from components/openseo/packages/crawler/src/pace.ts (https://github.com/duckduckdeploy/openseo at 12b525400539, MIT)
// by webui/scripts/gen_openseo.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
/** Median of a non-empty list. */
const median = (values          )         => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

/**
 * How many pages are fetched at once, adjusted to how the site copes: one more after every `window`
 * healthy responses while response times stay near the site's own baseline, half as many after a
 * 429, a 5xx, a timeout or a clear slowdown. A semaphore whose size changes while the crawl runs.
 */
export class Pace {
  limit        ;
  /** The most pages fetched at once during the crawl. */
  peak        ;
  /** Times the limit was cut because the site struggled. */
  slowdowns = 0;
          active = 0;
          waiting                 = [];
          samples           = [];
          baseline                = null;

  constructor(
    start        ,
    max        ,
    window = 10,
  ) { this.max = max; this.window = window;
    this.max = Math.max(1, max);
    this.limit = Math.max(1, Math.min(start, this.max));
    this.peak = this.limit;
  }

  async acquire()                {
    while (this.active >= this.limit) await new Promise      ((resolve) => this.waiting.push(resolve));
    this.active++;
  }

  release()       {
    this.active = Math.max(0, this.active - 1);
    this.wake();
  }

  /** Never more than `max` at once from now on (a robots.txt Crawl-delay, for example). */
  cap(max        )       {
    this.max = Math.max(1, Math.min(this.max, max));
    this.limit = Math.min(this.limit, this.max);
  }

  /** One page response: its time to first byte, and whether the site showed trouble (429, 5xx, timeout). */
  record(responseTimeMs               , trouble         )       {
    if (trouble) return this.slowDown();
    if (responseTimeMs === null) return;
    this.samples.push(responseTimeMs);
    if (this.samples.length < this.window) return;
    const current = median(this.samples);
    this.samples = [];
    if (this.baseline === null) {
      this.baseline = current;
      return;
    }
    if (current > Math.max(this.baseline * 2, this.baseline + 1000)) this.slowDown();
    else if (current <= Math.max(this.baseline * 1.5, this.baseline + 300) && this.limit < this.max) {
      this.limit++;
      this.peak = Math.max(this.peak, this.limit);
      this.wake();
    }
  }

          slowDown()       {
    const next = Math.max(1, Math.floor(this.limit / 2));
    if (next < this.limit) this.slowdowns++;
    this.limit = next;
    this.samples = [];
  }

          wake()       {
    const waiting = this.waiting;
    this.waiting = [];
    for (const resolve of waiting) resolve();
  }
}
