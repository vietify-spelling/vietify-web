// Sample sentences to start from, per language code (shown under an empty text box; one click converts).

export const EXAMPLES = {
  "en-us": ["Hello, how are you today?", "The quick brown fox jumps over the lazy dog.", "Thank you very much."],
  "en-gb": ["Would you like a cup of tea?", "It's a lovely day, isn't it?", "Good morning, everyone."],
  fr: ["Bonjour tout le monde.", "Je voudrais un café, s'il vous plaît.", "Il fait beau aujourd'hui."],
  de: ["Guten Morgen, wie geht es dir?", "Ich hätte gern ein Bier.", "Vielen Dank."],
  "es-es": ["Buenos días, ¿cómo estás?", "Me gustaría un café, por favor.", "Mucho gusto."],
  "es-419": ["Buenos días, ¿cómo andas?", "Quisiera un jugo, por favor.", "Muchas gracias."],
  ru: ["Здравствуйте, как дела?", "Спасибо большое.", "Я люблю чай."],
  ch: ["你好", "谢谢你，我爱你。", "nǐ hǎo", "xièxie nǐ"],
  ja: ["日本語を勉強しています。", "ありがとうございます", "konnichiwa", "ohayou gozaimasu"],
  ko: ["안녕하세요", "감사합니다", "맛있어요"],
  ipa: ["bɔ̃ʒuʁ", "ɛlo wɜːld"],
};

// Languages whose input is not plain text get a one-line hint (i18n key `hint_<code>`).
export const HINTED = new Set(["ch", "ja", "ko", "ipa"]);
