# Phoneme guide and hover: direction

Last updated: 2026-11-28. Status: implemented for all 8 languages; open points at the end.

## Brief (owner)

Explain, in Vietnamese and very concisely, how the phonemes of each language map into Vietify's spelling (`userGuide/phoneme_mapping/`, built from `../vietify/devDoc/decision` and `devDoc/reference`). Two uses: a detailed, not-only-for-developers reference; and a hover on the IPA line of the web page that links each sound to its part of the guide. The hover works between the IPA line and the spelling lines, never the original input (`hier` → `yêc`: hovering the final `ʁ` says how to say it and why `c` approximates it; `moi`: `wa` → `oa` is a matched case).

## Decisions made (owner, 2026-11-28) and where they live

| Decision | Done as |
|---|---|
| Source format: Markdown, built into HTML + a JSON index | `userGuide/phoneme_mapping/*.md` → `tools/build_guide.py` → `public/guide/*.html` + `index.json` (`npm run build:guide`) |
| Files: `chung` (how it works) + one page per language; `tieng-viet` (target side) only as a reference page, **never shown in the hover** (no spelling rules in the card) | `chung.md`, `fr en de es ru zh ja ko .md`, `tieng-viet.md` |
| Page skeleton; adapted sections say "Tiếng Việt không có âm hay cách ghép tương đương." once, then compare the real sound with **several** Vietnamese options | one overview + summary table (generated from the rule tables) + one section per record; the sentence is added by the build to every `xx-1nn` section and card |
| Anchors and tooltip text: ID anchor `{#fr-103}`; first line `**Tóm tắt:**`; class from the ID; examples | `build_guide.py`: class from `xx-0nn`/`xx-1nn`; examples copied from each record's `Examples` (tested in Python), so the guide cannot show a wrong output |
| Content: Claude drafts **all** languages | done (see open point 1: review) |
| Link: `Covers:` line in each decision record | GEN-019; 95 records carry it (`devDoc/decision/*.md`); README format updated |
| Unit: slot level (onset, glide + vowel + offglide, coda) | `core/trace.js`, `explain.js` (`unitKeys`) |
| Trace in JS only; parity test | `textToVietifyTrace`; `test/trace.test.js` replays the 481 golden cases: output unchanged, units and parts consistent |
| IPA shown: eSpeak IPA (not the normalized one) | shown line + piece spans mapped by edit-distance alignment |
| Pinyin and Hepburn get a real IPA line from their slots | GEN-020; `-m ipa` for `ch` and `ja` in Python and web |
| UI: card with Vietnamese mode names (Sát âm, Thuần Việt); side drawer; toggle | `ui/explain-ui.js`, checkbox **Giải thích âm khi rê chuột**, **Hướng dẫn** button |

Implementation notes: the hover is on in mode *All*; one delegated listener; the guide index is fetched once; the card shows at most two records per sound (adapted first, then general ones such as VI-007 z/r, VI-013 th, VI-019 ts). Special parts: the inserted `ơ` is "nguyên âm chêm" (VI-004); a sound that was dropped shows "bỏ". Tests: `npm test` (30), `npm run lint:guide` (12194/12194 units of the examples and the corpus explained), Python `test_covers.py`, `test_ipa_display.py`.

Deviations from the brainstorm you accepted: (a) IPA ↔ normalized IPA uses an edit-distance alignment per word, not a tracked string through `cleanIpa` (same result for the corpus, no change to the converter; see open point 5); (b) the "every sound is covered" lint runs in JS (`lint:guide`, `guide.test.js`), the Python test only checks the lines' syntax and symbols (open point 8); (c) spelling-rule hits (`c/k/qu`, `gh`, `ng→nh`) are traced for placement but not shown, as you asked.

## Open decisions and problems found

1. **Review of the 8 guides.** The summaries follow the decision records, but the "how to say the real sound / nghe gần …" comparisons are my wording from general phonetics, not your decisions. Check at least: FR-101 (nasal vowels), FR-103 (r), FR-104, EN-101 (θ ð), EN-116 and FR-120 (final l: "gần `n`, hoặc `u/o` kéo dài"), DE-102, ES-101, ES-102, RU-101, RU-103, ZH-101, JA-101, JA-111, KO-101, KO-102, KO-111. **decide**: fix wording per section, or accept as is. <Decision: >
2. **Record-level class.** The card shows the class of the record. KO-101 is Adapted although a plain `ɡ` (g between vowels) is as matched as it gets; `RU-001` is Matched although it holds `х`. **decide**: (a) accept; (b) let `Covers:` mark a symbol's class (`onset! ʁ`), recommended only if the owner finds wrong labels in use; (c) split records. Recommended: (a) for now. <Decision: >
3. **Sounds the hover cannot explain, because no record is keyed to a symbol:** clusters (FR-111, EN-112, DE-109, RU-106, ES-107), liaison (FR-112), stress (FR-114, RU-108 capitals), long vowels (JA-105 `:`), tone marks (ZH-107), the arrow of `fr.liaison=arrow`, a French island `(en)…(fr)`, unknown symbols (GEN-008). They have guide sections but a hover on them shows only the sound's own record. **decide**: add special unit kinds (cluster, liaison, stress, long, tone) to `Covers:` and the trace, one at a time. Recommended order: long vowel, tone, liaison. <Decision: >
4. **Tones in the IPA line.** The pinyin IPA line has no tones (GEN-020), so the tone mark of the spelling has no IPA to point at. **decide**: show Chao tone letters (`˥ ˧˥ ˨˩˦ ˥˩`) after each syllable in the IPA line (changes Python and the golden corpus), or leave tones to ZH-107 only. Recommended: leave. <Decision: >
5. **IPA ↔ spelling alignment is approximate where the clean-up rewrites many characters.** Russian soft consonants and stress marks (`ɭʲˈes`), a French liaison consonant moved to the next word, and the `Cʲ` of RU-103 can put a unit's highlight one mark off (a nucleus may include the `ˈ`). Never wrong letters in the spelling, only the highlighted IPA span. **fix** if it shows up in use: carry the origin through `cleanIpa` (a tracked string), as the brainstorm first proposed. <Decision: >
6. **Hover only in mode *All*.** Modes *Sát âm* / *Thuần Việt* alone show one line and no IPA line, so no hover. **decide**: leave, or add the IPA line when the toggle is on. Recommended: leave. <Decision: >
7. **The sentence-by-sentence comparison view has no hover.** It aligns by word, not by sound. **decide**: add hover there (needs the trace per word inside `interleave.js`), or keep it as it is. Recommended: later, after use of the main view. <Decision: >
8. **Completeness check lives in JS.** GEN-019 asked for a test in vietify. `test_covers.py` checks the lines' syntax and that a symbol belongs to its slot; "every sound a language really produces is covered" is `npm run lint:guide` and `test/guide.test.js` (golden corpus only). **decide**: also port the unit enumeration to Python (`unmapped --usage` knows the used table entries), or keep the check in vietify-web. Recommended: keep. <Decision: >
9. **The card is always Vietnamese,** also when the interface language is English (your decision: all explanation in Vietnamese). **decide**: confirm for the English interface. <Decision: >
10. **Generated files in git.** `public/guide/` (HTML + `index.json`) and `public/js/core/rules.generated.js` are generated; the site is static, so they must be committed or built in deployment. Also the rebuilt `public/espeak/espeak.data` (≈ 4.5 MB, only needed for Spanish and Korean voices). **decide**: commit them (recommended for a static host), or build in CI. <Decision: >
11. **The build needs the sibling repo** (`../vietify` for decisions and rule tables; its venv-less Python is enough). **decide**: keep (path argument `python tools/build_guide.py path/to/vietify`), or copy the decision records into this repo at build time. Recommended: keep. <Decision: >
12. **`devDoc/reference/` is still ignored in vietify** (problems item 3.1 is only half settled: `devDoc/decision/` is tracked, the reference pages and `devDoc/etc/` are not). The guide does not read the reference pages; nothing here depends on them. **decide**: leave. <Decision: >
13. **More languages / hover for `-l ipa`.** Raw IPA input has no language guide, so a hover shows the mapping and the general records only (VI-007, VI-013, VI-019). **decide**: leave, or let the user pick a guide language for raw IPA. Recommended: leave. <Decision: >
