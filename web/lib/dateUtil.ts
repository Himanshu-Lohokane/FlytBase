// The scenario's authored timestamps ("2026-12-09T22:35:00") are wall-clock
// strings with no real timezone - they're fictional, not a real UTC instant.
// `Date.parse` on a string with no timezone designator is interpreted as
// LOCAL time by the JS engine, while `.toISOString()` always emits UTC - so
// round-tripping a naive string through `new Date(...).toISOString()`
// silently shifts it by the host machine's UTC offset. Force UTC
// interpretation on the way in and strip it back off symmetrically on the
// way out, so arithmetic never depends on what timezone the pipeline runs in.
export function parseNaiveAsUtcMs(isoLike: string): number {
  return Date.parse(isoLike.endsWith("Z") ? isoLike : `${isoLike}Z`);
}

export function formatUtcMsAsNaiveIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19);
}
