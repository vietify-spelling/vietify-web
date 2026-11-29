// Port of vietify/engines/written.py: the engines for typed text that is not IPA: pinyin, Hepburn,
// Hangul. Each runs the front end of its inputs/<kind> package.

import { convert as convertHangul, toIpa as hangulToIpa } from "../inputs/hangul/frontend.js";
import { convert as convertHepburn, toIpa as hepburnToIpa } from "../inputs/hepburn/frontend.js";
import { convert as convertPinyin, toIpa as pinyinToIpa } from "../inputs/pinyin/frontend.js";
import { Engine } from "./base.js";

export class PinyinEngine extends Engine {
  displayIpa(pronunciation, ctx) { return pinyinToIpa(pronunciation, ctx.options); } // GEN-020
  convert(normalized, ctx) { return convertPinyin(normalized, ctx); }
}

export class HepburnEngine extends Engine {
  displayIpa(pronunciation, ctx) { return hepburnToIpa(pronunciation, ctx.options); } // GEN-020
  convert(normalized, ctx) { return convertHepburn(normalized, ctx); }
}

export class HangulEngine extends Engine {
  displayIpa(pronunciation, ctx) { return hangulToIpa(pronunciation, ctx.options); } // KO-109: the spoken IPA, not the Hangul
  convert(normalized, ctx) { return convertHangul(normalized, ctx); }
}
