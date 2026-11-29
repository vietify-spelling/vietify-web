// Port of vietify/repair.py: Vietnamese phonotactic repair (GEN-006).

import { INVENTORY } from "../rules/generated.js";

export const VIETNAMESE_CODAS = new Set(INVENTORY.NATIVE_CODAS.map(([symbol]) => symbol));

export const RULE_TITLES = {
  "VN-001": "offglide (j/w part of a diphthong) and a final consonant never co-occur",
  "VN-002": "a final consonant must be one of p t k m n ng ch",
  "VN-003": "the only medial glide is /w/ (j and ɥ are foreign)",
  "VN-004": "the medial /w/ does not occur after /n/",
};

const POLICIES = {
  "VN-001": ["keep", "drop_offglide", "split_coda"],
  "VN-002": ["keep", "split_coda"],
  "VN-003": ["keep"],
  "VN-004": ["keep"],
};
const DEFAULT_POLICY = Object.fromEntries(Object.keys(RULE_TITLES).map((rule) => [rule, "keep"]));

// parsed as vowel + offglide but spelled as medial + vowel: French huit /ɥit/
const NOT_AN_OFFGLIDE = new Set(["y\ti"]);

export function findViolations(ast) {
  const found = [];
  ast.forEach((syl, index) => {
    const { vowel, coda, offglide, medial } = syl;
    if (!vowel) return;
    if (offglide && coda && !NOT_AN_OFFGLIDE.has(`${vowel}\t${offglide}`)) {
      found.push({ rule: "VN-001", index, symbols: `${vowel}${offglide}+${coda}` });
    }
    if (coda && !VIETNAMESE_CODAS.has(coda)) found.push({ rule: "VN-002", index, symbols: coda });
    if (medial === "j" || medial === "ɥ") found.push({ rule: "VN-003", index, symbols: medial + vowel });
    if (medial === "w" && syl.onset === "n") found.push({ rule: "VN-004", index, symbols: "nw" + vowel });
  });
  return found;
}

function splitCoda(syl) {
  // the final becomes the onset of a syllable of its own; the trace follows the same piece
  const pc = syl.pc ?? null;
  return [
    { ...syl, coda: null, ...(pc ? { pc: { ...pc, coda: null } } : {}) },
    {
      stress: null, onset: syl.coda, medial: null, vowel: null, offglide: null, coda: null, long: false,
      ...(pc ? { pc: { onset: pc.coda, nucleus: null, coda: null } } : {}),
    },
  ];
}

/** Returns { syllables, violations }. `policy` maps rule id -> policy name. */
export function repair(ast, policy = {}, splitCodas = new Set(), silentCodas = new Set()) {
  if (silentCodas.size) {
    ast = ast.map((syl) => (silentCodas.has(syl.coda) ? { ...syl, coda: null } : syl));
  }
  policy = { ...DEFAULT_POLICY, ...policy };
  for (const [rule, name] of Object.entries(policy)) {
    if (!POLICIES[rule]) throw new Error(`unknown repair rule ${rule}`);
    if (!POLICIES[rule].includes(name)) throw new Error(`repair rule ${rule} has no policy ${name}`);
  }
  const violations = findViolations(ast);
  const bySyllable = new Map();
  for (const v of violations) {
    if (!bySyllable.has(v.index)) bySyllable.set(v.index, new Set());
    bySyllable.get(v.index).add(v.rule);
  }
  const repaired = [];
  ast.forEach((syl, index) => {
    const rules = bySyllable.get(index) ?? new Set();
    let pieces = [{ ...syl }];
    if (rules.has("VN-001") && policy["VN-001"] === "drop_offglide") {
      pieces[0].offglide = null;
    } else if (
      (rules.has("VN-001") && policy["VN-001"] === "split_coda")
      || (rules.has("VN-002") && policy["VN-002"] === "split_coda")
      || splitCodas.has(syl.coda)
    ) {
      pieces = splitCoda(pieces[0]);
    }
    repaired.push(...pieces);
  });
  return { syllables: repaired, violations };
}
