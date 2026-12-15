const recognisedArmySections = new Set([
  "characters",
  "core units",
  "special units",
  "rare units"
]);

// Linear heading scan (Stage B): index walks only — NO backtracking-
// prone regex on user input. 1+ leading '+' markers make a line
// heading-like; the name is the text up to the matching '+' run (or
// end of line); trailing text after closing markers is ignored.
function stripPointsBracket(text) {
  // Linear trailing-bracket strip: optional "[<number>]" or
  // "[<number> pts|points]" at end (whitespace tolerant).
  let end = text.length;
  while (end > 0 && (text[end - 1] === " " || text[end - 1] === "\t")) end -= 1;
  if (end === 0 || text[end - 1] !== "]") {
    return text.trim();
  }
  let open = end - 2;
  while (open >= 0 && text[open] !== "[") open -= 1;
  if (open < 0) {
    return text.trim();
  }
  const inner = text.slice(open + 1, end - 1).trim().toLowerCase();
  // Validate inner shape linearly: digits/commas/dot, optional pts.
  let i = 0;
  let digits = 0;
  while (i < inner.length && ((inner[i] >= "0" && inner[i] <= "9") || inner[i] === "," || inner[i] === ".")) {
    if (inner[i] >= "0" && inner[i] <= "9") digits += 1;
    i += 1;
  }
  if (digits === 0) {
    return text.trim();
  }
  while (i < inner.length && inner[i] === " ") i += 1;
  const rest = inner.slice(i);
  if (rest === "" || rest === "pt" || rest === "pts" || rest === "point" || rest === "points") {
    return text.slice(0, open).trim();
  }
  return text.trim();
}

function getArmySectionHeading(line) {
  const trimmedLine = line.trim();
  if (!trimmedLine) {
    return undefined;
  }

  let start = 0;
  while (start < trimmedLine.length && trimmedLine[start] === "+") start += 1;
  const hasHeadingMarkers = start > 0;

  let sectionName;
  if (hasHeadingMarkers) {
    let nameEnd = start;
    while (nameEnd < trimmedLine.length && trimmedLine[nameEnd] !== "+") nameEnd += 1;
    sectionName = stripPointsBracket(trimmedLine.slice(start, nameEnd).trim());
  } else {
    sectionName = stripPointsBracket(trimmedLine);
  }

  if (recognisedArmySections.has(sectionName.toLowerCase())) {
    return sectionName;
  }

  return hasHeadingMarkers ? null : undefined;
}

function isArmyTotalOrFooter(line) {
  return /^(?:(?:army\s+)?(?:grand\s+)?total|total\s+(?:points?|pts?)|(?:points?|pts?)\s+total)\b/i.test(line)
    || /^\d[\d,]*\s*(?:pts?|points?)$/i.test(line)
    || /^(?:exported|generated|created|made)\s+(?:by|with|from)\b/i.test(line)
    || /^old\s+world\s+builder\b/i.test(line)
    || /^www\.oldworldbuilder\b/i.test(line)
    || /^(?:https?:\/\/|www\.)\S+$/i.test(line)
    || /^\[\s*(?:https?:\/\/|www\.)[^\]]+\s*\]$/i.test(line)
    || /^\[[^\]]+\]\(\s*(?:https?:\/\/|www\.)[^)]+\s*\)$/i.test(line);
}

function parseArmyListWithDiagnostics(input) {
  if (typeof input !== "string" || input.trim().length === 0) {
    return { entries: [], skippedHeadingLines: 0 };
  }

  const entries = [];
  let currentSection = null;
  let activeEntry = null;
  let skippedHeadingLines = 0;

  for (const rawLine of input.split(/\r\n|\n|\r/)) {
    const sectionHeading = getArmySectionHeading(rawLine);
    if (sectionHeading !== undefined) {
      // Unrecognised heading-like lines (null) are counted; following
      // content lines drop silently per existing semantics.
      if (sectionHeading === null) {
        skippedHeadingLines += 1;
      }
      currentSection = sectionHeading;
      activeEntry = null;
      continue;
    }

    if (!currentSection) {
      continue;
    }

    const line = rawLine.trim();
    if (!line || /^(?:={3,}|_{3,})$/.test(line)) {
      continue;
    }

    if (/^-/.test(line)) {
      if (activeEntry && activeEntry.section === currentSection) {
        const selection = line.replace(/^-+\s*/, "").trim();
        if (selection) {
          if (!activeEntry.selections) {
            activeEntry.selections = [];
          }
          activeEntry.selections.push(selection);
        }
      }
      continue;
    }

    if (isArmyTotalOrFooter(line)) {
      continue;
    }

    const withoutPoints = stripPointsBracket(line);
    const quantityMatch = withoutPoints.match(/^(\d[\d,]*)(?:\s*x)?\s+(.+)$/i);
    const name = (quantityMatch ? quantityMatch[2] : withoutPoints).trim();
    const quantity = quantityMatch ? quantityMatch[1].replace(/,/g, "") : undefined;

    if (name) {
      const entry = { name, section: currentSection };
      if (quantity) {
        entry.quantity = quantity;
      }
      entries.push(entry);
      activeEntry = entry;
    }
  }

  return { entries, skippedHeadingLines };
}

function parseArmyList(input) {
  // Compat shape: plain entries array (Node deepStrictEqual compares
  // own enumerable props on arrays, so NO property may be attached).
  return parseArmyListWithDiagnostics(input).entries;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { parseArmyList, parseArmyListWithDiagnostics, getArmySectionHeading };
}
