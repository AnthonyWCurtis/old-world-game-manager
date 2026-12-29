// V8.00.6 army-list parser (standalone; no V7 code).
// Objective: from a pasted Old World Builder army list, return unit
// names, quantities, explicitly imported points, the original army
// section and retained subordinate selection lines for each unit,
// in original paste order, plus declared army and section totals
// where reliably identifiable. Duplicate occurrences stay as
// independent entries, selections included.
// Points are retained exactly as supplied (digit strings, commas
// stripped). They are never multiplied, calculated or verified.
// Missing or malformed points are represented as null (unknown),
// never as zero. A supplied zero is retained as "0".

const RECOGNISED_SECTIONS = new Set([
  "characters",
  "core units",
  "special units",
  "rare units"
]);

// Split a trailing "[...]" bracket from a line.
// Returns { points, hasBracket, text } where points is a plain digit
// string for a well-formed value (including "0"), or null when the
// bracket is present but malformed, or when there is no bracket.
function splitTrailingBracket(line) {
  const match = line.match(/^(.*?)\s*\[([^\]]*)\]\s*$/);
  if (!match) {
    return { points: null, hasBracket: false, text: line };
  }
  const inner = match[2].trim();
  const digits = inner.match(/^([\d,]+)\s*(?:pts?|points?)?$/i);
  let points = null;
  if (digits) {
    const cleaned = digits[1].replace(/,/g, "");
    points = cleaned.length > 0 ? cleaned : null;
  }
  return { points, hasBracket: true, text: match[1].trim() };
}

// Trailing "[N]" or "[N pts|points]" bracket (whitespace tolerant).
// Returns the digit string with commas stripped, or null when the line
// does not end with a valid points bracket.
function trailingBracketDigits(line) {
  return splitTrailingBracket(line).points;
}

// Leading quantity: "10 ", "1,000 ", "10x " or "10 x " prefix on a name.
function splitLeadingQuantity(name) {
  const match = name.match(/^([\d][\d,]*)(?:\s*x)?\s+(.+)$/i);
  if (!match) return { quantity: null, name: name };
  return { quantity: match[1].replace(/,/g, ""), name: match[2].trim() };
}

function isSectionHeading(line) {
  return /^\+/.test(line);
}

function isSelectionBullet(line) {
  return /^-+\s/.test(line) || /^\*(\s+|$)/.test(line);
}

function isRuleSeparator(line) {
  return /^={3,}$/.test(line) || /^_{3,}$/.test(line) || /^-{3,}$/.test(line);
}

function isFooterLine(line) {
  return /^(?:army\s+)?(?:grand\s+)?total\b/i.test(line)
    || /^(?:exported|generated|created|made)\s+(?:by|with|from)\b/i.test(line)
    || /^old\s+world\s+builder\b/i.test(line)
    || /^https?:\/\/\S+$/i.test(line)
    || /^\[\s*https?:\/\/\S+\s*\]$/i.test(line);
}

function isExplicitTotalLine(line) {
  return /^(?:army\s+)?(?:grand\s+)?total\b/i.test(line);
}

// Points value declared by an explicit total line, in bracket form
// ("Grand Total [200 pts]") or after a colon ("Total: 200 pts") or
// as a trailing amount ("Army Total 200 pts"). Null when malformed
// or absent.
function declaredTotalPoints(line) {
  const bracketPoints = trailingBracketDigits(line);
  if (bracketPoints !== null) return bracketPoints;
  const match = line.match(/[:\s]([\d,]+)\s*(?:pts?|points?)?\s*$/i);
  if (!match) return null;
  const cleaned = match[1].replace(/,/g, "");
  return cleaned.length > 0 ? cleaned : null;
}

function parseArmyList(input) {
  const entries = [];
  const sectionTotals = [];
  let armyPoints = null;
  if (typeof input !== "string") {
    return { entries, armyPoints, sectionTotals };
  }

  let inSection = false;
  let currentSection = null;
  let lastEntry = null;
  for (const rawLine of input.split(/\r\n|\n|\r/)) {
    const line = rawLine.trim();
    if (!line) continue;

    if (isSectionHeading(line)) {
      // "++ Characters [1000 pts] ++" opens a section; any other
      // heading-like line closes the current one.
      const headingText = line.replace(/^\++/, "").replace(/\++\s*$/, "").trim();
      const heading = splitTrailingBracket(headingText);
      const name = heading.text.replace(/\[[\d,]+\s*(?:pts?|points?)?\s*\]\s*$/i, "").trim();
      inSection = RECOGNISED_SECTIONS.has(name.toLowerCase());
      currentSection = inSection ? name : null;
      lastEntry = null;
      if (inSection) {
        sectionTotals.push({ section: name, points: heading.points });
      }
      continue;
    }

    if (isExplicitTotalLine(line)) {
      // A labelled total is the most reliable army total. A valid
      // declared value replaces an earlier header-derived value.
      const declared = declaredTotalPoints(line);
      if (declared !== null) armyPoints = declared;
      lastEntry = null;
      continue;
    }

    if (!inSection) {
      // Before the first recognised section, a bracketed header line
      // (for example "Twin Star of Avelorn [1995 pts]") declares the
      // army total. It is not a unit entry.
      if (armyPoints === null) {
        const headerPoints = trailingBracketDigits(line);
        if (headerPoints !== null && !isRuleSeparator(line)) {
          armyPoints = headerPoints;
        }
      }
      continue;
    }
    if (isRuleSeparator(line)) {
      lastEntry = null;
      continue;
    }
    if (isSelectionBullet(line)) {
      // Retain the selection verbatim (marker stripped only) under
      // the most recent unit in this section. Orphan bullets with
      // no owning unit are dropped, never attached elsewhere.
      const text = line.replace(/^(?:-+\s+|\*\s+)/, "").trim();
      if (lastEntry !== null && text) {
        lastEntry.selections.push(text);
      }
      continue;
    }
    if (isFooterLine(line)) {
      lastEntry = null;
      continue;
    }

    // Unit lines inside a recognised section: a trailing bracket
    // supplies imported points (null when malformed); a line with
    // no bracket has unknown points. Lines without a bracket are
    // only taken as units under the same exclusions above.
    const bracket = splitTrailingBracket(line);
    const withoutBracket = bracket.hasBracket ? bracket.text : line;
    const { quantity, name } = splitLeadingQuantity(withoutBracket);
    if (!name) continue;

    const entry = { name, section: currentSection, selections: [] };
    if (quantity !== null) entry.quantity = quantity;
    entry.points = bracket.points;
    entries.push(entry);
    lastEntry = entry;
  }
  return { entries, armyPoints, sectionTotals };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { parseArmyList };
}
