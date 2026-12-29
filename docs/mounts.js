// V8.00.8 selected-mount resolution (standalone; no matching by name
// beyond exact source-backed display labels scoped to one parent).
// Pure helpers shared by the browser UI and the Node tests.

(function () {
  "use strict";

  function characteristicsEqual(a, b) {
    const left = a || {};
    const right = b || {};
    const keys = {};
    Object.keys(left).forEach((key) => { keys[key] = true; });
    Object.keys(right).forEach((key) => { keys[key] = true; });
    return Object.keys(keys).every((key) => left[key] === right[key]);
  }

  function profilesIdentical(a, b) {
    return a.name === b.name && characteristicsEqual(a.characteristics, b.characteristics);
  }

  // Resolve imported selection texts against one parent's extracted
  // general mount options, by exact display label only. Returns
  // { status: "resolved", mountId } only when exactly one distinct
  // mount ID is matched across all selections; "multiple" when more
  // than one distinct mount matches (unsupported: never choose);
  // "none" when nothing matches exactly.
  function resolveSelectedMount(selections, options) {
    const mountIds = [];
    (selections || []).forEach((selection) => {
      (options || []).forEach((option) => {
        if (option.label === selection && mountIds.indexOf(option.mountId) === -1) {
          mountIds.push(option.mountId);
        }
      });
    });
    if (mountIds.length === 1) return { status: "resolved", mountId: mountIds[0], mountIds };
    if (mountIds.length > 1) return { status: "multiple", mountId: null, mountIds };
    return { status: "none", mountId: null, mountIds };
  }

  // Filter mount profiles against the parent unit's embedded profiles.
  // Exact duplicates (same name and every characteristic value) are
  // dropped. Same-name profiles with differing values are kept and
  // reported by name in `conflicts`; neither profile is altered.
  function filterDuplicateProfiles(parentProfiles, mountProfiles) {
    const parents = parentProfiles || [];
    const profiles = [];
    const conflicts = [];
    (mountProfiles || []).forEach((mountProfile) => {
      const identical = parents.some((parent) => profilesIdentical(parent, mountProfile));
      if (identical) return;
      profiles.push(mountProfile);
      const sameName = parents.some((parent) => parent.name === mountProfile.name);
      if (sameName && conflicts.indexOf(mountProfile.name) === -1) {
        conflicts.push(mountProfile.name);
      }
    });
    return { profiles, conflicts };
  }

  const api = { resolveSelectedMount, filterDuplicateProfiles, profilesIdentical };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (typeof window !== "undefined") {
    window.V8Mounts = api;
  }
})();
