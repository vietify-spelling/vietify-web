// Interface text in Vietnamese (default) and English. Mirrors the desktop GUI.

export const DEFAULT_UI_LANGUAGE = "vi";
export const UI_LANGUAGES = { vi: "Tiếng Việt", en: "English" };

// value -> [emoji, English label, Vietnamese label]
export const MODES = {
  all: ["😊", "Default (all three results)", "Mặc định (cả ba kết quả)"],
  close: ["🤓", "Close", "Sát âm"],
  native: ["🤪", "Native", "Thuần Việt"],
  ipa: ["💯", "IPA", "IPA"],
};

export const LANGUAGE_NAMES = {
  en: {
    "en-gb": "English (UK)", "en-us": "English (US)", fr: "French", de: "German",
    "es-es": "Spanish (Spain)", "es-419": "Spanish (Latin America)", ru: "Russian",
    ch: "Chinese (pinyin)", ja: "Japanese (Hepburn)", ko: "Korean (Hangul)", ipa: "Input is IPA",
  },
  vi: {
    "en-gb": "Tiếng Anh (Anh)", "en-us": "Tiếng Anh (Mỹ)", fr: "Tiếng Pháp", de: "Tiếng Đức",
    "es-es": "Tiếng Tây Ban Nha (Tây Ban Nha)", "es-419": "Tiếng Tây Ban Nha (Mỹ Latinh)", ru: "Tiếng Nga",
    ch: "Tiếng Trung (pinyin)", ja: "Tiếng Nhật (Hepburn)", ko: "Tiếng Hàn (Hangul)", ipa: "Đầu vào là IPA",
  },
};

// Per-language options (the CLI's -o name=value): name -> [English, Vietnamese, {value: [English, Vietnamese]}].
// Which input language an option belongs to: the part of the name before the dot.
export const OPTION_LABELS = {
  "fr.liaison": ["French liaison", "Nối âm tiếng Pháp (liaison)", {
    move: ["Move to the next word", "Chuyển sang từ sau"], arrow: ["Arrow after the word", "Mũi tên sau từ"] }],
  "fr.r": ["French r by a voiceless consonant", "Âm r tiếng Pháp cạnh phụ âm vô thanh", {
    devoiced: ["Written kh", "Viết kh"], plain: ["Like every other r", "Như mọi âm r khác"] }],
  "fr.english": ["English words in French text", "Từ tiếng Anh trong văn bản Pháp", {
    convert: ["Spell with the English rules", "Viết theo quy tắc tiếng Anh"], keep: ["Keep the IPA", "Giữ nguyên IPA"] }],
  "fr.enchainement": ["French word-final consonant before a vowel", "Phụ âm cuối từ tiếng Pháp trước nguyên âm", {
    move: ["Move to the next word (il est → i le)", "Chuyển sang từ sau (il est → i le)"], off: ["Words written apart", "Các từ viết rời nhau"] }],
  "zh.sandhi": ["Mandarin tone sandhi", "Biến điệu thanh Quan thoại", {
    apply: ["Apply", "Áp dụng"], off: ["Write the tones as typed", "Giữ thanh như đã gõ"] }],
  "zh.erhua": ["Mandarin erhua (r suffix)", "Vần r (erhua) tiếng Trung", {
    written: ["Every r that is typed", "Mọi r đã gõ"], beijing: ["Beijing speech (loses n and i)", "Giọng Bắc Kinh (mất n và i)"],
    south: ["Southern: standard words only", "Giọng phương Nam: chỉ từ chuẩn"] }],
  "ja.long": ["Japanese long vowels", "Nguyên âm dài tiếng Nhật", {
    macron: ["Only ā ī ū ē ō (ou, ei)", "Chỉ ā ī ū ē ō (ou, ei)"], wapuro: ["Doubled vowels too (tookyoo)", "Cả nguyên âm đôi (tookyoo)"] }],
  "ja.input": ["Japanese spelling", "Cách viết tiếng Nhật", {
    hepburn: ["Hepburn (ti, tu are loan sounds)", "Hepburn (ti, tu là âm vay mượn)"], kunrei: ["Kunrei (ti = chi, tu = tsu)", "Kunrei (ti = chi, tu = tsu)"] }],
  "ja.particles": ["Japanese particles は へ を", "Trợ từ は へ を tiếng Nhật", {
    typed: ["As typed (ha, he, wo)", "Như đã gõ (ha, he, wo)"], spoken: ["Said wa, e, o", "Đọc là wa, e, o"] }],
  "ko.phrase": ["Korean sound rules", "Quy tắc âm tiếng Hàn", {
    word: ["Inside a word only", "Chỉ trong một từ"], phrase: ["Across a single space", "Qua một dấu cách"] }],
};

export const STRINGS = {
  en: {
    interleave: "Compare sentence by sentence",
    quit: "Quit",
    tag_src: "Original",
    tag_ipa: "IPA",
    tag_close: "Close",
    tag_native: "Native",
    tagline: "Give foreign pronunciation a Vietnamese-style spelling.",
    text_heading: "Text to convert",
    text_placeholder: "Type or paste text…",
    drop_hint: "Drop a text file here, or use Browse",
    file_label: "File: {name}",
    browse: "Browse",
    clear: "Clear",
    language: "Language",
    output_mode: "Output mode",
    convert: "Convert",
    convert_hint: "Ctrl+Enter",
    ready: "Type or paste text, or drop/browse a file.",
    file_mode: "File input gives IPA, native and close for every line, as the CLI does.",
    options: "Options",
    loading_engine: "Loading the eSpeak engine…",
    engine_failed: "Could not load the eSpeak engine: {error}",
    engine_needed: "This language needs the eSpeak engine, which is still loading.",
    working: "Working…",
    done: "Done.",
    failed: "Failed: {error}",
    nothing: "Nothing to convert.",
    lines_done: "{count} line(s) converted.",
    lines_failed: "{count} line(s) had errors.",
    download: "Download result (.txt)",
    copy: "Copy",
    copied: "Copied",
    speak: "Speak",
    stop: "Stop",
    speaking: "Speaking ({language})…",
    paste_to_hear: "Type some text to hear it.",
    no_voice: "There is no voice for this input type.",
    speaking_voice: "Speaking ({language}) with {voice}…",
    speech_fallback: "Browser voice failed ({error}). Using the robotic eSpeak voice; check your internet connection and try again.",
    speech_failed: "Could not speak: {error}",
    explain: "Explain sounds on hover",
    guide: "Guide",
    guide_close: "Close",
    guide_page: "Open the full page",
    explain: "Giải thích âm khi rê chuột",
    guide: "Hướng dẫn",
    guide_close: "Đóng",
    guide_page: "Mở trang đầy đủ",
    result_ipa: "IPA",
    result_native: "Native",
    result_close: "Close",
    warnings: "Warnings",
    errors: "Errors",
    line: "Line {n}",
    file_too_large: "That file is large ({mb} MB); conversion may take a while.",
    file_read_failed: "Could not read that file as UTF-8 text.",
    about: "Runs entirely in your browser — nothing you type is sent anywhere.",
    credits:
      "Based on vuadu/ipa-to-vie (MIT). Pronunciation by eSpeak NG compiled to WebAssembly. Licensed GPL-3.0-or-later.",
    source: "Source & notes",
    interface_language: "Interface language",
  },
  vi: {
    interleave: "So sánh từng câu",
    quit: "Thoát",
    tag_src: "Gốc",
    tag_ipa: "IPA",
    tag_close: "Sát âm",
    tag_native: "Thuần Việt",
    tagline: "Việt hóa phiên âm ngoại ngữ",
    text_heading: "Văn bản cần chuyển đổi",
    text_placeholder: "Nhập hoặc dán văn bản…",
    drop_hint: "Thả tệp văn bản vào đây, hoặc bấm Chọn tệp",
    file_label: "Tệp: {name}",
    browse: "Chọn tệp",
    clear: "Xóa",
    language: "Ngôn ngữ",
    output_mode: "Chế độ xuất",
    convert: "Chuyển đổi",
    convert_hint: "Ctrl+Enter",
    ready: "Nhập hoặc dán văn bản, hoặc thả/chọn một tệp.",
    file_mode: "Tệp đầu vào luôn xuất IPA, Thuần Việt và Sát âm cho từng dòng, giống dòng lệnh.",
    options: "Tùy chọn",
    loading_engine: "Đang tải bộ máy eSpeak…",
    engine_failed: "Không tải được bộ máy eSpeak: {error}",
    engine_needed: "Ngôn ngữ này cần bộ máy eSpeak, đang tải.",
    working: "Đang xử lý…",
    done: "Xong.",
    failed: "Thất bại: {error}",
    nothing: "Không có gì để chuyển đổi.",
    lines_done: "Đã chuyển đổi {count} dòng.",
    lines_failed: "{count} dòng bị lỗi.",
    download: "Tải kết quả (.txt)",
    copy: "Sao chép",
    copied: "Đã chép",
    speak: "Đọc",
    stop: "Dừng",
    speaking: "Đang đọc ({language})…",
    paste_to_hear: "Nhập văn bản để nghe.",
    no_voice: "Kiểu đầu vào này không có giọng đọc.",
    speech_failed: "Không đọc được: {error}",
    speaking_voice: "Đang đọc ({language}) bằng {voice}…",
    speech_fallback: "Giọng trình duyệt lỗi ({error}). Đang dùng giọng eSpeak (hơi máy móc); kiểm tra kết nối mạng rồi thử lại.",
    result_ipa: "IPA",
    result_native: "Thuần Việt",
    result_close: "Sát âm",
    warnings: "Cảnh báo",
    errors: "Lỗi",
    line: "Dòng {n}",
    file_too_large: "Tệp khá lớn ({mb} MB); việc chuyển đổi có thể mất thời gian.",
    file_read_failed: "Không đọc được tệp này dưới dạng văn bản UTF-8.",
    about: "Chạy hoàn toàn trên trình duyệt — không có gì bạn nhập bị gửi đi.",
    credits:
      "Dựa trên vuadu/ipa-to-vie (MIT). Phát âm bởi eSpeak NG biên dịch sang WebAssembly. Giấy phép GPL-3.0-or-later.",
    source: "Mã nguồn & ghi chú",
    interface_language: "Ngôn ngữ giao diện",
  },
};

export function translate(uiLanguage, key, values = {}) {
  const table = STRINGS[uiLanguage] ?? STRINGS[DEFAULT_UI_LANGUAGE];
  const template = table[key] ?? STRINGS.en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ""));
}
