// Pure lifecycle coordinator. Capture at enqueue, never when a queued task runs.
export function createLifecycle({write, assertAlive = () => {}, deadlineMs = 15000, debounceMs = 400, onError = () => {}, timers = globalThis}) {
  let revision = 0, saved = 0, tail = Promise.resolve(), pending = null, timer, fatal = null, failure = null, busy = null;
  const report = e => { failure = e; onError(e); return e; };
  const check = () => { assertAlive(); if (fatal) throw fatal; };
  const capture = (project, scene) => ({project, scene: structuredClone(scene), revision});
  const bounded = promise => new Promise((resolve, reject) => {
    const id = timers.setTimeout(() => { fatal = Error('Save deadline exceeded; reopen editor before retrying.'); reject(fatal); }, typeof deadlineMs === 'function' ? deadlineMs() : deadlineMs);
    Promise.resolve(promise).then(resolve, reject).finally(() => timers.clearTimeout(id));
  });
  function enqueue(item) {
    const result = tail.then(async () => { check(); await bounded(write(item.project, item.scene)); check(); saved = Math.max(saved, item.revision); failure = null; });
    tail = result.catch(report); // Keep ordering after a normal failure; timeout poisons future writes.
    return result;
  }
  function cancelTimer() { timers.clearTimeout(timer); timer = undefined; }
  return {
    changed(project, scene) { check(); revision++; pending = capture(project, scene); cancelTimer(); timer = timers.setTimeout(() => { const item = pending; pending = null; timer = undefined; if (item) enqueue(item).catch(() => {}); }, debounceMs); },
    save(project, scene) { check(); revision++; cancelTimer(); pending = null; return enqueue(capture(project, scene)); },
    async flush() { check(); cancelTimer(); if (pending) { const item = pending; pending = null; enqueue(item).catch(() => {}); } await tail; check(); if (failure) throw failure; },
    async exclusive(name, fn) { check(); if (busy) throw Error('Editor busy: ' + busy); busy = name; try { return await fn(); } catch (e) { report(e); throw e; } finally { busy = null; } },
    get dirty() { return saved < revision; },
    get busy() { return busy; },
    get revision() { return revision; },
    get error() { return failure; },
  };
}
