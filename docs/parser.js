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
  while (i < inner.length && (inner[i] === " " || inner[i] === "\t")) i += 1;
  const rest = inner.slice(i);
  if (rest === "" || rest === "pt" || rest === "pts" || rest === "point" || rest === "points") {
    return text.slice(0, open).trim();
  }
  return text.trim();
}

// Strict thousands-grouping validation for the raw numeric run
// (V7.11.1 hardening): ungrouped digits ("1995") OR 1-3 leading digits then
// one or more ",###" groups ("1,995", "12,345,678") are valid; anything
// else ("1,99,5", ",100", "100,", "1,,000", "1234,567") is malformed.
function hasValidCommaGrouping(raw) {
  if (!raw.includes(",")) {
    return raw.length > 0;
  }
  const groups = raw.split(",");
  if (groups[0].length < 1 || groups[0].length > 3) {
    return false;
  }
  for (let g = 1; g < groups.length; g += 1) {
    if (groups[g].length !== 3) {
      return false;
    }
  }
  return true;
}

// Linear trailing-points extraction (Stage A): returns the comma-stripped
// digit STRING from a trailing "[<digits>]" / "[<digits> pts|...]" bracket,
// or null. Integer-only: a '.' anywhere in the numeric part invalidates
// (stripPointsBracket still strips dotted brackets for name-cleaning, but
// they yield NO points). No regex, no Number() — zero-padding preserved.
function extractTrailingPoints(text) {
  let end = text.length;
  while (end > 0 && (text[end - 1] === " " || text[end - 1] === "\t")) end -= 1;
  if (end === 0 || text[end - 1] !== "]") {
    return null;
  }
  let open = end - 2;
  while (open >= 0 && text[open] !== "[") open -= 1;
  if (open < 0) {
    return null;
  }
  const inner = text.slice(open + 1, end - 1).trim().toLowerCase();
  // Numeric run: digits/commas only, validated as EITHER ungrouped digits
  // OR strict thousands grouping (1-3 digits, then ",###" groups of 3).
  // Malformed grouping ("1,99,5", ",100", "100,") yields null (absent,
  // never zero-guessed). Linear scan — still no regex on user input.
  let i = 0;
  let digits = "";
  let rawNumeric = "";
  while (i < inner.length && ((inner[i] >= "0" && inner[i] <= "9") || inner[i] === ",")) {
    rawNumeric += inner[i];
    if (inner[i] !== ",") digits += inner[i];
    i += 1;
  }
  if (digits.length === 0 || !hasValidCommaGrouping(rawNumeric)) {
    return null;
  }
  while (i < inner.length && (inner[i] === " " || inner[i] === "\t")) i += 1;
  const rest = inner.slice(i);
  if (rest === "" || rest === "pt" || rest === "pts" || rest === "point" || rest === "points") {
    return digits;
  }
  return null;
}

function parseSectionHeading(line) {
  const trimmedLine = line.trim();
  if (!trimmedLine) {
    return undefined;
  }

  let start = 0;
  while (start < trimmedLine.length && trimmedLine[start] === "+") start += 1;
  const hasHeadingMarkers = start > 0;

  let sectionName;
  let points = null;
  if (hasHeadingMarkers) {
    let nameEnd = start;
    while (nameEnd < trimmedLine.length && trimmedLine[nameEnd] !== "+") nameEnd += 1;
    const nameSlice = trimmedLine.slice(start, nameEnd).trim();
    sectionName = stripPointsBracket(nameSlice);
    // Points come from the heading-name slice only — never text after
    // the closing '+' markers.
    points = extractTrailingPoints(nameSlice);
  } else {
    sectionName = stripPointsBracket(trimmedLine);
  }

  if (recognisedArmySections.has(sectionName.toLowerCase())) {
    return { section: sectionName, points };
  }

  return hasHeadingMarkers ? null : undefined;
}

function getArmySectionHeading(line) {
  const parsed = parseSectionHeading(line);
  if (parsed === undefined || parsed === null) {
    return parsed;
  }
  return parsed.section;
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
    return { entries: [], skippedHeadingLines: 0, armyTotal: null, sectionPoints: [] };
  }

  const entries = [];
  let currentSection = null;
  let activeEntry = null;
  let skippedHeadingLines = 0;
  let armyTotal = null;
  const sectionPoints = [];
  // Army total is captured ONLY from pre-first-heading title lines; the
  // first heading-like line (recognised or not) stops capture forever.
  // In-section/footer "Total" lines are never army totals.
  let seenAnyHeading = false;

  for (const rawLine of input.split(/\r\n|\n|\r/)) {
    const parsedHeading = parseSectionHeading(rawLine);
    if (parsedHeading !== undefined) {
      seenAnyHeading = true;
      // Unrecognised heading-like lines (null) are counted; following
      // content lines drop silently per existing semantics.
      if (parsedHeading === null) {
        skippedHeadingLines += 1;
        currentSection = null;
      } else {
        currentSection = parsedHeading.section;
        if (parsedHeading.points !== null) {
          sectionPoints.push({ section: parsedHeading.section, points: parsedHeading.points });
        }
      }
      activeEntry = null;
      continue;
    }

    if (!seenAnyHeading && armyTotal === null) {
      const titlePoints = extractTrailingPoints(rawLine.trim());
      if (titlePoints !== null) {
        armyTotal = titlePoints;
      }
    }

    if (!currentSection) {
      continue;
    }

    const line = rawLine.trim();
    if (!line || /^(?:={3,}|_{3,})$/.test(line)) {
      continue;
    }

    // Subordinate-selection bullets (both OWB representations): canonical
    // hyphen runs AND asterisk bullets. An asterisk bullet requires the
    // marker to LEAD the trimmed line followed by whitespace or EOL —
    // inline asterisks in names ("Dragon *Star*") and glued forms
    // ("*StarNoSpace") are never selections. Parent/child association is
    // identical for both (activeEntry + same section), as before.
    const selectionMatch = line.match(/^-+\s*(.*)$/) || line.match(/^\*(?:\s+(.*)|\s*)$/);
    if (selectionMatch) {
      if (activeEntry && activeEntry.section === currentSection) {
        const selection = (selectionMatch[1] || "").trim();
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
    // Points from the ORIGINAL line (unit-line total); selection lines
    // never reach here, so bracket attachments are never read as points.
    const points = extractTrailingPoints(line);

    if (name) {
      const entry = { name, section: currentSection };
      if (quantity) {
        entry.quantity = quantity;
      }
      if (points !== null) {
        // raw trailing bracket as imported (unit-line total), never divided by quantity
        entry.points = points;
      }
      entries.push(entry);
      activeEntry = entry;
    }
  }

  return { entries, skippedHeadingLines, armyTotal, sectionPoints };
}

function parseArmyList(input) {
  // Compat shape: plain entries array (Node deepStrictEqual compares
  // own enumerable props on arrays, so NO property may be attached).
  return parseArmyListWithDiagnostics(input).entries;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { parseArmyList, parseArmyListWithDiagnostics, getArmySectionHeading, extractTrailingPoints };
}
