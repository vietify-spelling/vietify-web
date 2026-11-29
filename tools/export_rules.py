"""Export the Python data tables of ../vietify to one JavaScript module.

Run from anywhere:  python tools/export_rules.py [path/to/vietify/src]

The tables (rule sets per language and mode, the IPA inventory, the pinyin,
Hepburn and Hangul sound tables, the options) are data; generating them avoids
transcription errors and keeps the web app in lock-step with the Python
reference. The logic that uses them is ported by hand in public/js/ (same folders as
vietify/src/vietify: core, engines, inputs, rules, espeak).
"""
import json
import sys
from collections.abc import Mapping
from pathlib import Path

here = Path(__file__).resolve().parent
src = Path(sys.argv[1]) if len(sys.argv) > 1 else here.parent.parent / "vietify" / "src"
sys.path.insert(0, str(src))

from vietify.core import options  # noqa: E402
from vietify.core.languages import LANGUAGES as REGISTRY  # noqa: E402
from vietify.inputs.hangul import parser as hangulParser  # noqa: E402
from vietify.inputs.hangul import slots as hangul_slots  # noqa: E402
from vietify.inputs.hepburn import slots as hepburn_slots  # noqa: E402
from vietify.inputs.pinyin import slots as pinyin_slots  # noqa: E402
from vietify.rules import (  # noqa: E402
    get_rules, inventory, lang_de, lang_en, lang_es, lang_fr, lang_ja, lang_ko,
    lang_ru, lang_zh,
)

KEY = "\t"  # joins the two parts of a (nucleus, final) key


def plain(value):
    """JSON-ready copy: tuple keys joined, sets sorted."""
    if isinstance(value, Mapping):
        return {
            (KEY.join(k) if isinstance(k, tuple) else k): plain(v) for k, v in value.items()
        }
    if isinstance(value, (set, frozenset)):
        return sorted(value)
    if isinstance(value, tuple):
        return [plain(v) for v in value]
    return value


LANGUAGES = ["en-us", "en-gb", *[code for code in REGISTRY if code not in ("en-us", "en-gb")]]
RULE_FIELDS = [
    "LETTER_MAPPING", "NUCLEUS_MAPPING", "LONG_NUCLEUS_MAPPING",
    "ENDING_CONSONANT_MAPPING", "MEDIAL_MAPPING", "BARE_NUCLEUS_MAPPING",
    "NUCLEUS_FAMILIES", "NASAL_CODA_ABSORBED", "NASAL_CODA_ONSETS",
    "COMBINATION_OVERRIDES", "FINAL_COMBINATION_OVERRIDES", "REPAIR_POLICY",
    "SPLIT_CODAS", "SILENT_CODAS", "MARK_LONG", "NULL_MAPPING",
]

rulesets = {}
for language in LANGUAGES:
    for mode in ("close", "native"):
        rules = get_rules(mode, language)
        rulesets[f"{mode}:{language}"] = {f: plain(getattr(rules, f)) for f in RULE_FIELDS}

# identical rule sets are written once (en-gb = en-us, es-419 = es-es)
unique, alias = {}, {}
for key, value in rulesets.items():
    text = json.dumps(value, ensure_ascii=False, sort_keys=True)
    alias[key] = unique.setdefault(text, key)
RULESETS = {key: rulesets[key] for key in dict.fromkeys(alias.values())}
RULE_ALIAS = {key: target for key, target in alias.items() if key != target}

INVENTORY = {
    "ONSETS": list(inventory.ONSETS),
    "NATIVE_CODAS": [list(pair) for pair in inventory.NATIVE_CODAS],
    "FOREIGN_CODAS": list(inventory.FOREIGN_CODAS),
    "VOWELS": list(inventory.VOWELS),
    "NASAL_VOWELS": list(inventory.NASAL_VOWELS),
    "GLIDES": list(inventory.GLIDES),
    "CLOSING_DIPHTHONGS": {k: list(v) for k, v in inventory.CLOSING_DIPHTHONGS.items()},
    "CENTERING_DIPHTHONGS": list(inventory.CENTERING_DIPHTHONGS),
    "STRESS": list(inventory.STRESS),
    "LENGTH_MARK": inventory.LENGTH_MARK,
    "LANGUAGES_OF": sorted(inventory.LANGUAGES_OF),
}

LANG = {
    "en": {"IPA_REPLACEMENTS": plain(lang_en.IPA_REPLACEMENTS)},
    "fr": {"IPA_REPLACEMENTS": plain(lang_fr.IPA_REPLACEMENTS)},
    "de": {
        "IPA_REPLACEMENTS": plain(lang_de.IPA_REPLACEMENTS),
        "PRE_REPLACEMENTS": plain(lang_de.PRE_REPLACEMENTS),
    },
    "es": {"IPA_REPLACEMENTS": plain(lang_es.IPA_REPLACEMENTS)},
    "ru": {
        "IPA_REPLACEMENTS": plain(lang_ru.IPA_REPLACEMENTS),
        "PRE_REPLACEMENTS": plain(lang_ru.PRE_REPLACEMENTS),
    },
    "ko": {"IPA_REPLACEMENTS": plain(lang_ko.IPA_REPLACEMENTS)},
    "zh": {"IPA_REPLACEMENTS": plain(lang_zh.IPA_REPLACEMENTS), "RHOTIC_SUFFIX": lang_zh.RHOTIC_SUFFIX},
    "ja": {"IPA_REPLACEMENTS": plain(lang_ja.IPA_REPLACEMENTS)},
}

PINYIN = {
    "INITIALS": pinyin_slots.INITIALS,
    "NUCLEI": {k: list(v) for k, v in pinyin_slots._NUCLEI.items()},
    "WITH_ENDING": {KEY.join(k): list(v) for k, v in pinyin_slots._WITH_ENDING.items()},
    "CODAS": pinyin_slots._CODAS,
    "ERHUA_STANDARD": sorted(pinyin_slots.ERHUA_STANDARD),
}

HEPBURN = {
    "INITIALS": {k: list(v) for k, v in hepburn_slots._INITIALS.items()},
    "CONTEXTUAL": {KEY.join(k): v for k, v in hepburn_slots._CONTEXTUAL.items()},
    "KUNREI": {KEY.join(k): v for k, v in hepburn_slots._KUNREI.items()},
    "VOWELS": hepburn_slots._VOWELS,
    "LONG": hepburn_slots._LONG,
    "DIPHTHONGS": {k: list(v) for k, v in hepburn_slots._DIPHTHONGS.items()},
    "NASAL": hepburn_slots._NASAL,
    "SOKUON": hepburn_slots._SOKUON,
}

HANGUL = {
    "INITIALS": hangulParser.INITIALS,
    "VOWELS": hangulParser.VOWELS,
    "FINALS": list(hangulParser.FINALS),
    "PLAIN_VOICED": hangul_slots._PLAIN_VOICED,
    "PLAIN_VOICELESS": hangul_slots._PLAIN_VOICELESS,
    "OTHER_ONSETS": hangul_slots._OTHER_ONSETS,
    "CODAS": hangul_slots._CODAS,
    "SONORANT_CODAS": "".join(sorted(hangul_slots._SONORANT_CODAS)),
    "PALATALIZING_VOWELS": "".join(sorted(hangul_slots._PALATALIZING_VOWELS)),
    "VOWEL_SLOTS": {k: list(v) for k, v in hangul_slots._VOWELS.items()},
}

# the language registry (core/languages.py): the one list the web app reads too
REGISTRY_EXPORT = [
    {
        "code": language.code,
        "family": language.family,
        "inputKind": language.input_kind,
        "espeakVoice": language.espeak_voice,
        "withStress": language.with_stress,
        "ipaLineDropsStress": language.ipa_line_drops_stress,
        "uppercaseStress": language.uppercase_stress,
        "ttsVoice": language.tts_voice,
        "aliases": list(language.aliases),
    }
    for language in REGISTRY.values()
]

OPTIONS = {name: list(values) for name, values in options.CHOICES.items()}

PARTS = {
    "RULESETS": RULESETS,
    "RULE_ALIAS": RULE_ALIAS,
    "INVENTORY": INVENTORY,
    "LANG": LANG,
    "PINYIN": PINYIN,
    "HEPBURN": HEPBURN,
    "HANGUL": HANGUL,
    "OPTIONS": OPTIONS,
    "REGISTRY": REGISTRY_EXPORT,
}

out = [
    "// GENERATED by tools/export_rules.py from the Python vietify data tables.",
    "// Do not edit by hand; run `npm run export:rules`.",
    "",
    f"export const KEY = {json.dumps(KEY)}; // joins a (nucleus, final) pair",
    "",
]
for name, value in PARTS.items():
    out.append(f"export const {name} = {json.dumps(value, ensure_ascii=False, indent=1)};")
    out.append("")
target = here.parent / "public" / "js" / "rules" / "generated.js"
target.write_text("\n".join(out), encoding="utf-8")
print(f"wrote {target} ({len(RULESETS)} rule sets, {len(RULE_ALIAS)} aliases)")
