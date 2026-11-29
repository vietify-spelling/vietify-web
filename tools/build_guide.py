"""Build the phoneme guide: userGuide/phoneme_mapping/*.md  ->  public/guide/*.html + index.json.

    python tools/build_guide.py [path/to/vietify]

Sources
  - the guide pages (Vietnamese Markdown, one per language, plus chung.md and tieng-viet.md);
  - the decision records of ../vietify/devDoc/decision/*.md, for three things the guide must not
    copy by hand: the `Covers:` lines (which IPA each record explains), the `Examples:` (shown
    under each section, they are tested by the Python suite) and the record status;
  - the rule tables of the Python package, for the summary table of each language.

Output
  - public/guide/<page>.html   (also shown in an iframe by the web app: add ?embed=1)
  - public/guide/index.json    (what the hover reads, see public/js/explain.js)

The build fails (exit 1) on a mistake in the sources: a `Covers:` record without a guide section,
a section without a one-line summary, an unknown symbol kind.
"""
import html
import json
import re
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
root = here.parent
repo = Path(sys.argv[1]) if len(sys.argv) > 1 else root.parent / "vietify"
sys.path.insert(0, str(repo / "src"))

from vietify.rules import get_rules  # noqa: E402

SRC = root / "userGuide" / "phoneme_mapping"
OUT = root / "public" / "guide"
DECISIONS = repo / "devDoc" / "decision"

# page -> (decision files, rule-table language or None, title)
PAGES = {
    "fr": (["french.md"], "fr", "Tiếng Pháp"),
    "en": (["english.md"], "en-us", "Tiếng Anh"),
    "de": (["german.md"], "de", "Tiếng Đức"),
    "es": (["spanish.md"], "es-es", "Tiếng Tây Ban Nha"),
    "ru": (["russian.md"], "ru", "Tiếng Nga"),
    "zh": (["chinese.md"], "ch", "Tiếng Trung (chữ Hán, pinyin)"),
    "ja": (["japanese.md"], "ja", "Tiếng Nhật (kanji, kana, romaji)"),
    "ko": (["korean.md"], "ko", "Tiếng Hàn (Hangul)"),
    "chung": (["_general.md", "viet.md"], None, "Cách Vietify hoạt động"),
    "tieng-viet": ([], None, "Chữ và âm tiếng Việt"),
}
NAV = ["chung", "fr", "en", "de", "es", "ru", "zh", "ja", "ko", "tieng-viet"]
KINDS = {"onset": "đầu", "medial": "giữa", "nucleus": "vần", "coda": "cuối"}
RECORD_ID = re.compile(r"^[A-Z]{2,3}-\d{3}$")

errors = []


def fail(message):
    errors.append(message)


# ---- decision records -------------------------------------------------------------------------

def read_decisions(files):
    """{ID: {status, covers: {kind: [symbols]}, examples: [(lang, input, close, native)]}}"""
    records = {}
    for name in files:
        text = (DECISIONS / name).read_text(encoding="utf-8")
        pattern = re.compile(
            r"^#{2,4} ([A-Z]{2,3}-\d{3})[^\n]*\n(.*?)(?=^#{2,4} [A-Z]{2,3}-\d{3}|^# |\Z)", re.S | re.M
        )
        for match in pattern.finditer(text):
            rid, body = match.group(1), match.group(2)
            status = re.search(r"- Status: (\w+)", body)
            record = {"status": status.group(1) if status else "?", "covers": {}, "examples": []}
            for line in re.findall(r"^- Covers:(.*)$", body, re.M):
                for part in line.split(";"):
                    words = part.split()
                    if not words:
                        continue
                    kind, symbols = words[0].rstrip(":"), words[1:]
                    if kind not in KINDS:
                        fail(f"{rid}: Covers has unknown kind {kind!r}")
                        continue
                    record["covers"].setdefault(kind, []).extend(symbols)
            block = re.search(r"^- Examples[^\n]*\n((?:[ \t]+.*\n?|\n(?=[ \t]))*)", body, re.M)
            for line in (block.group(1).splitlines() if block else []):
                example = re.match(r"\s*- (?:\[([\w-]+)\] )?(.+?) → (.*)$", line)
                if not example:
                    continue
                lang, source, rest = example.groups()
                close = re.search(r"close `([^`]*)`", rest)
                native = re.search(r"native `([^`]*)`", rest)
                record["examples"].append(
                    (lang, source, close.group(1) if close else None, native.group(1) if native else None)
                )
            records[rid] = record
    return records


# ---- Markdown ---------------------------------------------------------------------------------

def inline(text):
    """Inline Markdown (code, bold, italic, links) -> HTML."""
    text = html.escape(text, quote=False)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"(?<![\w*])\*([^*\n]+)\*(?![\w*])", r"<em>\1</em>", text)
    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r'<a href="\2">\1</a>', text)
    return text


def split_row(line):
    return [cell.strip() for cell in line.strip().strip("|").split("|")]


def blocks(lines):
    """Markdown body lines -> HTML (paragraphs, lists, tables)."""
    out, i = [], 0
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
        elif line.lstrip().startswith("|"):
            rows = []
            while i < len(lines) and lines[i].lstrip().startswith("|"):
                rows.append(lines[i])
                i += 1
            head, body = split_row(rows[0]), [split_row(r) for r in rows[2:]]
            out.append("<table><thead><tr>" + "".join(f"<th>{inline(c)}</th>" for c in head) + "</tr></thead><tbody>")
            for row in body:
                out.append("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in row) + "</tr>")
            out.append("</tbody></table>")
        elif re.match(r"\s*([-*]|\d+\.) ", line):
            ordered = bool(re.match(r"\s*\d+\. ", line))
            items = []
            while i < len(lines) and re.match(r"\s*([-*]|\d+\.) ", lines[i]):
                items.append(re.sub(r"^\s*([-*]|\d+\.) ", "", lines[i]))
                i += 1
            tag = "ol" if ordered else "ul"
            out.append(f"<{tag}>" + "".join(f"<li>{inline(t)}</li>" for t in items) + f"</{tag}>")
        else:
            para = []
            while i < len(lines) and lines[i].strip() and not lines[i].lstrip().startswith("|") \
                    and not re.match(r"\s*([-*]|\d+\.) ", lines[i]):
                para.append(lines[i].strip())
                i += 1
            out.append("<p>" + inline(" ".join(para)) + "</p>")
    return "\n".join(out)


HEADING = re.compile(r"^(#{1,4}) (.*?)(?: \{#([\w-]+)\})?\s*$")


def sections_of(text):
    """[(level, title, anchor, body lines)] in file order."""
    sections, current = [], None
    for line in text.splitlines():
        match = HEADING.match(line)
        if match:
            current = [len(match.group(1)), match.group(2), match.group(3), []]
            sections.append(current)
        elif current is not None:
            current[3].append(line)
    return sections


# ---- rule tables ------------------------------------------------------------------------------

def spelled(rules_by_mode, kind, symbol):
    """How the base tables write one symbol: (close, native) or '—'."""
    cells = []
    for mode in ("close", "native"):
        rules = rules_by_mode[mode]
        if kind == "onset":
            value = rules.LETTER_MAPPING.get(symbol)
        elif kind == "coda":
            value = rules.ENDING_CONSONANT_MAPPING.get(symbol)
        elif kind == "medial":
            value = rules.MEDIAL_MAPPING.get(symbol)
        else:
            value = rules.NUCLEUS_MAPPING.get(symbol)
        cells.append(f"`{value}`" if value else "—")
    return cells


def summary_table(code, records, language):
    rules = {mode: get_rules(mode, language) for mode in ("close", "native")}
    rows = ["| IPA | vị trí | Sát âm | Thuần Việt | mục |", "|---|---|---|---|---|"]
    seen = set()
    for rid, record in records.items():
        for kind, symbols in record["covers"].items():
            for symbol in symbols:
                if (kind, symbol) in seen:
                    continue
                seen.add((kind, symbol))
                close, native = spelled(rules, kind, symbol)
                rows.append(f"| {symbol} | {KINDS[kind]} | {close} | {native} | [{rid}](#{rid.lower()}) |")
    return "\n".join(rows)


# ---- pages ------------------------------------------------------------------------------------

LABELS = {"close": "Sát âm", "native": "Thuần Việt"}
ADAPTED_NOTE = "Tiếng Việt không có âm hay cách ghép tương đương."


def class_of(rid):
    number = int(rid.split("-")[1])
    prefix = rid.split("-")[0]
    if prefix in ("GEN", "VI"):
        return "general"
    return "adapted" if number >= 100 else "matched"


def examples_html(record):
    items = []
    for lang, source, close, native in record["examples"]:
        parts = []
        if close is not None:
            parts.append(f"{LABELS['close']} <code>{html.escape(close)}</code>")
        if native is not None:
            parts.append(f"{LABELS['native']} <code>{html.escape(native)}</code>")
        tag = f" <small>({lang})</small>" if lang else ""
        items.append(f"<li><em>{html.escape(source)}</em>{tag} → " + " · ".join(parts) + "</li>")
    return '<div class="examples"><strong>Ví dụ</strong><ul>' + "".join(items) + "</ul></div>" if items else ""


CSS = (here / "guide.css").read_text(encoding="utf-8")


def page_html(code, title, body, toc):
    nav = " ".join(
        f'<a href="{page}.html"{" aria-current=\"page\"" if page == code else ""}>{html.escape(PAGES[page][2])}</a>'
        for page in NAV
    )
    contents = "".join(f'<li><a href="#{anchor}">{html.escape(text)}</a></li>' for anchor, text in toc)
    return f"""<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title>
<style>{CSS}</style>
<script>if (location.search.includes("embed")) document.documentElement.classList.add("embed");</script>
</head>
<body>
<nav class="pages">{nav}</nav>
<main>
<ul class="toc">{contents}</ul>
{body}
</main>
</body>
</html>
"""


def build_page(code, index):
    files, language, title = PAGES[code]
    source = SRC / f"{code}.md"
    if not source.exists():
        fail(f"missing guide page {source}")
        return
    records = read_decisions(files) if files else {}
    sections = sections_of(source.read_text(encoding="utf-8"))

    guide = {"title": title, "file": f"{code}.html", "records": {}, "covers": {}}
    body, toc = [], []
    for level, heading, anchor, lines in sections:
        rid = anchor.upper() if anchor and RECORD_ID.match(anchor.upper()) else None
        text = [line for line in lines]
        if level == 1:
            body.append(f"<h1>{inline(heading)}</h1>")
            body.append(blocks(text))
            continue
        attrs = f' id="{anchor}"' if anchor else ""
        if level == 2 and anchor:
            toc.append((anchor, heading))
        badge = ""
        if rid:
            cls = class_of(rid)
            if rid not in records and files:
                fail(f"{code}: section {rid} has no decision record")
            badge = {"matched": ' <span class="badge matched">Khớp</span>',
                     "adapted": ' <span class="badge adapted">Thích nghi</span>', "general": ""}[cls]
            summary_line = next((l for l in text if l.startswith("**Tóm tắt:**")), None)
            if summary_line is None:
                fail(f"{code}: section {rid} needs a '**Tóm tắt:**' line")
                summary = ""
            else:
                summary = summary_line[len("**Tóm tắt:**"):].strip()
                if len(summary) > 240:
                    fail(f"{code}: summary of {rid} is {len(summary)} characters (max 240)")
            guide["records"][rid] = {
                "title": heading, "cls": cls, "summary": inline(summary), "anchor": anchor,
            }
        body.append(f"<h{level}{attrs}>{inline(heading)}{badge}</h{level}>")
        if rid and class_of(rid) == "adapted":
            body.append(f'<p class="note">{ADAPTED_NOTE}</p>')
        rendered = "\n".join(text)
        if "<!-- table -->" in rendered and language:
            rendered = rendered.replace("<!-- table -->", summary_table(code, records, language))
        body.append(blocks(rendered.splitlines()))
        if rid and rid in records:
            body.append(examples_html(records[rid]))

    # the Covers lines of the decisions -> index
    for rid, record in records.items():
        for kind, symbols in record["covers"].items():
            if rid not in guide["records"]:
                fail(f"{code}: {rid} has Covers but the guide has no section for it")
                continue
            for symbol in symbols:
                guide["covers"].setdefault(f"{kind} {symbol}", []).append(rid)

    if code == "chung":
        guide["special"] = {"epen": "VI-004", "unknown": "GEN-008", "silent": "GEN-006"}
        for name, rid in guide["special"].items():
            if rid not in guide["records"]:
                fail(f"chung: special case {name} needs section {rid}")
    index[code] = guide
    (OUT / f"{code}.html").write_text(page_html(code, title, "\n".join(body), toc), encoding="utf-8")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    index = {}
    for code in PAGES:
        build_page(code, index)
    if errors:
        print("\n".join(f"error: {message}" for message in errors))
        sys.exit(1)
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    covers = sum(len(g["covers"]) for g in index.values())
    print(f"wrote {OUT} ({len(index)} pages, {covers} covered symbols)")


main()
