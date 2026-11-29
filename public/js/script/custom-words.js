// Hand-made readings that win over the dictionaries of the libraries (owner, 2026-11-29: a custom
// word list for wrong readings). Add a line when a word comes out wrong; tests check the lines.

/**
 * Chinese: word -> pinyin with the tones as spoken, syllables apart. pinyin-pro writes the full
 * tone for many words whose last syllable is neutral in speech (谢谢 `xièxiè`, 朋友 `péngyǒu`); these
 * are the common ones. Given to pinyin-pro's `customPinyin`.
 */
export const CHINESE_WORDS = {
  谢谢: "xiè xie", 东西: "dōng xi", 朋友: "péng you", 学生: "xué sheng", 先生: "xiān sheng", 事情: "shì qing",
  时候: "shí hou", 意思: "yì si", 知道: "zhī dao", 舒服: "shū fu", 明白: "míng bai", 清楚: "qīng chu",
  地方: "dì fang", 干净: "gān jing", 热闹: "rè nao", 客气: "kè qi", 糊涂: "hú tu", 麻烦: "má fan",
  关系: "guān xi", 姑娘: "gū niang", 月亮: "yuè liang", 晚上: "wǎn shang", 早上: "zǎo shang",
  上面: "shàng mian", 下面: "xià mian", 里面: "lǐ mian", 外面: "wài mian", 前面: "qián mian", 后面: "hòu mian",
  出来: "chū lai", 起来: "qǐ lai", 回去: "huí qu", 下来: "xià lai", 进来: "jìn lai", 进去: "jìn qu", 过来: "guò lai",
  告诉: "gào su", 困难: "kùn nan", 工夫: "gōng fu", 故事: "gù shi", 生意: "shēng yi", 脾气: "pí qi",
  本事: "běn shi", 名字: "míng zi", 力气: "lì qi", 厉害: "lì hai", 窗户: "chuāng hu", 豆腐: "dòu fu",
  没关系: "méi guān xi",
  看看: "kàn kan", 说说: "shuō shuo", 走走: "zǒu zou", 试试: "shì shi", 听听: "tīng ting", 想想: "xiǎng xiang",
  问问: "wèn wen", 尝尝: "cháng chang", 等等: "děng deng",
};

/**
 * Japanese: surface form -> katakana reading, instead of the dictionary's pronunciation. Empty: 日本
 * stays `nippon` (owner, 2026-11-29). Example of a line: `日本: "ニホン"`.
 */
export const JAPANESE_READINGS = {};

const applied = new WeakSet();
/** Give the Chinese list to pinyin-pro (once per library object). */
export function applyChineseWords(lib) {
  if (applied.has(lib)) return;
  lib.customPinyin(CHINESE_WORDS);
  applied.add(lib);
}
