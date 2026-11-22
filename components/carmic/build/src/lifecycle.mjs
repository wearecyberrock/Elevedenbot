// Pure lifecycle coordinator. Capture at enqueue, never when a queued task runs.
export function createLifecycle({write, assertAlive = () => {}, deadlineMs = 15000, sliceMs = 1000, debounceMs = 400, onError = () => {}, onSaved = () => {}, timers = globalThis}) {
  let revision = 0, saved = 0, tail = Promise.resolve(), pending = null, timer, late = null, failure = null, busy = null;
  const report = e => { failure = e; onError(e); return e; };
  const check = () => { assertAlive(); if (late) throw late; };
  const capture = (project, scene) => ({project, scene: structuredClone(scene), revision});
  const keep = item => { if (!pending || pending.revision < item.revision) pending = item; };
  // The one place a save is called good: the caller's "Saved" (onSaved) is never shown while saving is paused.
  const accepted = item => { saved = Math.max(saved, item.revision); failure = null; onSaved(); };
  function arm() { timer = timers.setTimeout(() => { timer = undefined; if (late || !pending) return; const item = pending; pending = null; enqueue(item).catch(() => {}); }, debounceMs); }
  function cancelTimer() { timers.clearTimeout(timer); timer = undefined; }
  // A write past its deadline is still in flight, and a second write could land before it, so saving is paused (every
  // call throws this error) until that write settles. Then saving opens again: the save is accepted if it landed, its
  // own error is reported if it failed, and what was changed in the meantime is saved.
  function overdue(item, writing) {
    const e = late = Error('Save deadline exceeded: saving is paused until that save lands. If it does not, reopen the editor.');
    writing.then(() => { assertAlive(); late = null; accepted(item); })
      .catch(err => { if (late === e) late = null; report(err); })
      .finally(() => { if (pending && timer === undefined) arm(); });
    return e;
  }
  // The deadline is counted in slices, so time the page itself was blocked (a slow renderer) costs one slice, not all of it.
  const bounded = (item, writing) => new Promise((resolve, reject) => {
    let left = typeof deadlineMs === 'function' ? deadlineMs() : deadlineMs, id;
    const next = () => { const step = Math.min(left, sliceMs); left -= step; id = timers.setTimeout(() => { if (left > 0) next(); else reject(overdue(item, writing)); }, step); };
    next();
    writing.then(resolve, reject).finally(() => timers.clearTimeout(id));
  });
  function enqueue(item) {
    const result = tail.then(async () => {
      assertAlive();
      if (late) { keep(item); throw late; } // queued behind the overdue write: kept, and saved once it settles
      await bounded(item, (async () => write(item.project, item.scene))());
      check(); accepted(item);
    });
    tail = result.catch(report); // Keep ordering after a failure.
    return result;
  }
  return {
    changed(project, scene) { assertAlive(); revision++; pending = capture(project, scene); cancelTimer(); if (late) throw late; arm(); },
    save(project, scene) { assertAlive(); revision++; cancelTimer(); const item = capture(project, scene); if (late) { pending = item; throw late; } pending = null; return enqueue(item); },
    async flush() { check(); cancelTimer(); if (pending) { const item = pending; pending = null; enqueue(item).catch(() => {}); } await tail; check(); if (failure) throw failure; },
    async exclusive(name, fn) { check(); if (busy) throw Error('Editor busy: ' + busy); busy = name; try { return await fn(); } catch (e) { report(e); throw e; } finally { busy = null; } },
    get dirty() { return saved < revision; },
    get busy() { return busy; },
    get revision() { return revision; },
    get error() { return failure; },
    get paused() { return !!late; },
  };
}
