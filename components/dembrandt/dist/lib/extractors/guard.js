export async function guardExtractor(stage, run, fallback, sink) {
    try {
        return await run;
    }
    catch (err) {
        sink.push({ stage, reason: err instanceof Error ? err.message : String(err) });
        return fallback;
    }
}
//# sourceMappingURL=guard.js.map