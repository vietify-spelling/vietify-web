"""Run the Python reference implementation over a corpus and save the results.

    python tools/make_golden.py [path/to/vietify]   ->  test/golden.json

The JS test-suite (test/parity.test.js) replays every case through the browser
code and requires identical output. Needs the Python vietify (with phonemizer
and eSpeak NG) installed; regenerate whenever the Python rules change.
"""
import json
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
repo = Path(sys.argv[1]) if len(sys.argv) > 1 else here.parent.parent / "vietify"
sys.path.insert(0, str(repo / "src"))

from vietify import main as vm  # noqa: E402

# (text, options) pairs; options may be omitted
EXTRA = {
    "en-us": [
        "Hello world", "Hello, world!", "The quick brown fox jumps over the lazy dog.",
        "I have 3 apples and 19,99 dollars", "It costs 1.5 million.", "(wow) really?!",
        "Yes — no… maybe; \"quoted\" text", "water\nbutter\n\nmarket", "A", "x", "!!!", "  spaces   around  ",
        "Worcestershire", "squirrel", "rhythm", "thought through", "knowledge", "cat's", "e-mail", "don't",
        "tin stop attack", "Say <fr>bon ami</fr> now", "I like <fr>le café</fr>.",
    ],
    "en-gb": ["Hello world", "Schedule a laboratory", "Birmingham, England.", "water"],
    "fr": [
        "Bonjour tout le monde", "Les amis arrivent", "Ils ont un enfant", "J'aime le football",
        "Un grand homme", "Elle est allée à Paris, n'est-ce pas ?", "vingt-et-un", "quatre-vingt-dix",
        "deux amis", "trop tard", "Je suis allé au weekend",
        ("deux amis", {"fr.liaison": "arrow"}), ("trop tard", {"fr.r": "plain"}),
        ("Je suis allé au weekend", {"fr.english": "keep"}),
        "il est arrivé", "les enfants ont mangé", "avec elle", "trop aimable",
        ("il est arrivé", {"fr.enchainement": "off"}), ("avec elle", {"fr.enchainement": "off"}),
        ("trop aimable", {"fr.r": "plain"}), ("les enfants ont mangé", {"fr.liaison": "arrow"}),
        ("deux amis il est arrivé", {"fr.liaison": "arrow"}),
    ],
    "de": ["Jörg ist hier", "Hamburg Kopf Platz", "Guten Tag", "Ich habe einen Hund", "Schönes Mädchen", "Straße und Bücher", "Wir fahren nach Hause.",
           "Katze und Zeit", "Tisch, Stadt, Staat"],
    "es-es": ["pingüino caldo", "Hola amigo", "ciudad", "Hola mundo", "zapato y cielo", "La calle y el llavero", "Europa, ñandú", "tengo un perro"],
    "es-419": ["Hola mundo", "zapato y cielo", "La calle y el llavero", "Europa, ñandú"],
    "ru": ["из дома", "от бабушки, под столом", "я иду в магазин", "над городом", "Привет, мир", "Спасибо", "Я люблю тебя!", "Щи да каша", "Объявление", "в школе", "к дому", "молоко"],
    "ch": [
        "ni3 hao3", "nǐ hǎo", "zhong1 guo2", "Zhōngguó", "xue2 xi2", "lüè", "nv3", "shi4", "ri4", "zi4 ji3",
        "yuan2", "jun1", "bo1 mo1", "ma", "xiong2 mao1", "Beijing", "hello", "a1 yi2!", "wo3 ai4 ni3.",
        "ni3 hao3 ma5", "zhi1", "er2", "lie4", "qu4", "ruan3", "bu4 shi4", "yi1 ge4", "xi'an", "huar1",
        ("ni3 hao3", {"zh.sandhi": "off"}), ("bu4 shi4", {"zh.sandhi": "off"}),
        "nǐ, hǎo", "ng1 m4 hm1 hng1", "dianr3 kuair4 nar3 huar4 er2",
        ("huar1 dianr3 kuair4", {"zh.erhua": "beijing"}), ("nar3 huar1 yidianr3 dianr3", {"zh.erhua": "south"}),
    ],
    "ja": [
        "konnichiwa", "san mai.", "sanpai", "genki desu ka", "Tōkyō", "Nihon", "arigatō gozaimasu",
        "sanchō", "shinbun", "kyō", "ryokan", "san'ya", "SAKURA", "Fuji-san", "hon wo yomu", "jisho",
        "pāti", "tookyoo okaasan", "Niigata",
        ("tookyoo okaasan", {"ja.long": "wapuro"}), ("pāti chi tsu", {"ja.input": "kunrei"}),
        ("ti tu si", {"ja.input": "kunrei"}), "kanpai tōkyō", "Shinbun, ha he wo",
        ("hon wo yomu, watashi ha gakusei", {"ja.particles": "spoken"}), ("ha he wo", {"ja.particles": "spoken"}),
    ],
    "ko": [
        "한국말", "안녕하세요", "감사합니다", "좋아요", "같이 가요", "읽고 있어요", "한국 말", "물을 마셔요",
        ("한국 말", {"ko.phrase": "phrase"}), ("좋은 아침", {"ko.phrase": "phrase"}),
        "읽고 있어요", "값이 많이 닭", "국물 닫히다 놓는", ("읽고 닭 값", {"ko.phrase": "phrase"}),
    ],
    "ipa": [
        "həlˈoʊ", "wˈɜːld", "ʃˈiː", "bɔ̃ʒˈuʁ", "ˈɛlɪfənt", "ˈdʒæk", "ˌɪntərˈnæʃənəl", "tʃˈɛk", "θɪŋk", "ˈhɔɪ",
        "/ˈkæt/", "ˈskɹæm", "pfˈɛrt", "ˈɕi", "straight, forward",
    ],
}

# Plain-error probes: inputs the Python code is expected to reject.
ERRORS = {"ja": ["xyz", "sja"], "ch": ["qqqq1x"], "ipa": ["qqq"]}

cases = []


def add(lang, text, options=None):
    entry = {"lang": lang, "text": text}
    if options:
        entry["options"] = options
    try:
        ipa, native, close = vm.text_to_vietify_all(text, lang, options)
        entry.update(ipa=ipa, native=native, close=close)
    except Exception as error:  # noqa: BLE001 - recording any failure is the point
        entry["error"] = type(error).__name__
    cases.append(entry)


corpus = repo / "test" / "testcases"
for lang_dir in sorted(corpus.iterdir()):
    lang = lang_dir.name
    if lang not in vm.LANGUAGE_CHOICES:
        continue
    for file in sorted(lang_dir.glob("*.txt")):
        for line in file.read_text(encoding="utf-8").splitlines():
            if line.strip():
                add(lang, line)

for lang, items in EXTRA.items():
    for item in items:
        text, options = item if isinstance(item, tuple) else (item, None)
        add(lang, text, options)
for lang, texts in ERRORS.items():
    for text in texts:
        add(lang, text)

seen, unique = set(), []
for c in cases:
    key = (c["lang"], c["text"], json.dumps(c.get("options"), sort_keys=True))
    if key not in seen:
        seen.add(key)
        unique.append(c)

out = here.parent / "test" / "golden.json"
out.write_text(json.dumps(unique, ensure_ascii=False, indent=0), encoding="utf-8")
errors = sum("error" in c for c in unique)
print(f"wrote {out}: {len(unique)} cases, {errors} expected errors")
