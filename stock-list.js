// Turns a pasted stock list into clean rows for the Live Stock page.
// Pure functions only, no database access.

const SECTIONS = [
  [/^GRADE A\/A-$/i, "A/A-"],
  [/^GRADE AB$/i, "AB"],
  [/^(CD GRADE|GRADE CD)$/i, "CD"]
];
const ROW = /^(.+?)\s+([\d,]+)(\+?)\s*x?\s+\$\s*([\d,]+)$/i;
const COLORS = /\d+%/;

export const GRADE_ORDER = ["A/A-", "AB", "CD"];

// "14 PM 128-L" -> { model: "iPhone 14 Pro Max", storage: "128GB", locked: true }
export function parseModel(raw) {
  let s = raw.replace(/\s+/g, " ").trim();
  let locked = false, wifi = false;
  if (/-L\b/i.test(s)) { locked = true; s = s.replace(/-L\b/i, ""); }
  if (/-WIFI\b/i.test(s)) { wifi = true; s = s.replace(/-WIFI\b/i, ""); }
  const m = s.match(/^(.*?)\s+(\d+)\s*(TB|GB)?$/i);
  if (!m || !m[1]) return null;
  const storage = m[2] + (m[3] ? m[3].toUpperCase() : "GB");
  let name = m[1].trim();
  const psim = /\(PSIM\)/i.test(name);
  name = name.replace(/\(PSIM\)/i, "").replace(/\s+/g, " ").trim();
  if (/^(X|XR|XS|SE|DUO|\d+E?)\b/i.test(name)) {
    name = "iPhone " + name
      .replace(/\bPM\b/i, "Pro Max").replace(/\bMAX\b/i, "Max").replace(/\bPRO\b/i, "Pro")
      .replace(/\bPLUS\b/i, "Plus").replace(/\bMINI\b/i, "mini").replace(/\bAIR\b/i, "Air")
      .replace(/^(\d+)E\b/i, "$1e").replace(/^DUO\b/i, "Duo");
  } else {
    name = name.replace(/\bAIR\b/i, "Air").replace(/\bPRO\b/i, "Pro").replace(/\bMINI\b/i, "mini");
  }
  return { model: name + (wifi ? " Wi-Fi" : ""), storage, locked, psim };
}

// Reads the list and adds the markup to every price. Only the three graded sections are used;
// anything else is counted in `skipped` so nothing is silently mislabelled.
export function parseList(text, markup) {
  if (!Number.isFinite(markup) || markup < 0) throw new Error("Set a valid markup first.");
  const lines = String(text)
    .replace(/[\u00a0\u200b\u200e\u200f]/g, " ").replace(/\*/g, "")
    .replace(/(\$\s*[\d,]+)(?=[A-Za-z])/g, "$1\n")   // heading glued to the previous price
    .split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  const items = [], problems = [], seen = new Set();
  let grade = null, skipped = 0, listDate = "";
  for (const line of lines) {
    const date = line.match(/READY TO SHIP.*?\b([A-Z][a-z]+ \d{1,2})(?:st|nd|rd|th)\b/i);
    if (date && !listDate) listDate = date[1];
    const row = line.match(ROW);
    if (!row) {
      if (line.includes("$")) { problems.push(line); continue; }
      if (/^Model/i.test(line) || /^-(L|WIFI)\b/i.test(line) || COLORS.test(line) || /[%]/.test(line)) continue;
      const hit = SECTIONS.find(([re]) => re.test(line));
      // Any other heading ends the current section, so its rows are never published under the wrong grade.
      grade = hit ? hit[1] : null;
      continue;
    }
    if (!grade) { skipped++; continue; }
    const parsed = parseModel(row[1]);
    const cost = parseInt(row[4].replace(/,/g, ""), 10);
    if (!parsed || !(cost > 0)) { problems.push(line); continue; }
    const key = [grade, parsed.model, parsed.storage, parsed.locked, parsed.psim].join("|");
    if (seen.has(key)) { problems.push("Listed twice: " + line); continue; }
    seen.add(key);
    items.push({
      grade, ...parsed,
      qty: parseInt(row[2].replace(/,/g, ""), 10), more: row[3] === "+",
      price: cost + markup
    });
  }
  const counts = Object.fromEntries(GRADE_ORDER.map(g => [g, items.filter(i => i.grade === g).length]));
  const missing = GRADE_ORDER.filter(g => !counts[g]);
  return { items, problems, skipped, listDate, counts, missing };
}
