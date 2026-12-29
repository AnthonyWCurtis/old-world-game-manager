// V8.00.2 unit-name lookup (standalone; no V7 matching code).
// Matches imported unit occurrences against the read-only snapshot
// data/unit-names.json. Exact name match only:
//   - one record  -> matched (sourceId + army provenance preserved)
//   - several     -> ambiguous (never guessed; all candidates listed)
//   - none        -> unmatched
// Duplicate occurrences stay independent: each occurrence is matched
// on its own, with no cross-entry state.

(function () {
  "use strict";

  function buildIndex(records) {
    // One record = one distinct source record (sourceId). The same source
    // record can be listed under several army files; that is one record
    // with multiple army provenances, not an ambiguity.
    const index = new Map();
    for (const record of records) {
      if (!index.has(record.name)) index.set(record.name, new Map());
      const byId = index.get(record.name);
      if (!byId.has(record.sourceId)) {
        byId.set(record.sourceId, { sourceId: record.sourceId, name: record.name, armies: [] });
      }
      const merged = byId.get(record.sourceId);
      if (!merged.armies.includes(record.army)) merged.armies.push(record.army);
    }
    // Finalise: collapse army lists into a deterministic single value.
    const result = new Map();
    for (const [name, byId] of index) {
      result.set(name, [...byId.values()].map((rec) => ({
        sourceId: rec.sourceId,
        name: rec.name,
        armies: rec.armies.slice().sort()
      })));
    }
    return result;
  }

  function lookupName(index, name) {
    const candidates = index.get(name);
    if (!candidates || candidates.length === 0) {
      return { status: "unmatched", candidates: [] };
    }
    if (candidates.length === 1) {
      return { status: "matched", candidates: candidates.slice() };
    }
    return { status: "ambiguous", candidates: candidates.slice() };
  }

  function matchOccurrences(index, entries) {
    return entries.map((entry) => {
      const result = lookupName(index, entry.name);
      return { entry, ...result };
    });
  }

  const api = { buildIndex, lookupName, matchOccurrences };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (typeof window !== "undefined") {
    window.V8Lookup = api;
  }
})();