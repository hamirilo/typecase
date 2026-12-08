// The viewer's OpenType switches: the features a font offers, turned on over its
// samples, so small caps, oldstyle figures, a stylistic set... can be seen in the
// font itself, not only found with the filter (docs/FEATURES.md).
//
// The row has one height whatever the font has (it scrolls sideways), so moving
// to the next font with ← → doesn't move the samples under it (docs/UI.md).

/**
 * Features worth switching on over a line of horizontal text, in the order shown.
 * Left out: the ones on by default (liga, kern, calt…), the ones a shaper applies
 * itself (ccmp, locl, init…), and vertical ones (vert), which a horizontal sample can't show.
 */
const FEATURES: [string, string][] = [
  ["smcp", "スモールキャップ"],
  ["c2sc", "大文字もスモールキャップ"],
  ["onum", "オールドスタイル数字"],
  ["lnum", "ライニング数字"],
  ["tnum", "等幅数字"],
  ["pnum", "プロポーショナル数字"],
  ["zero", "スラッシュ付きゼロ"],
  ["frac", "分数"],
  ["sups", "上付き"],
  ["subs", "下付き"],
  ["ordn", "序数"],
  ["case", "大文字用の約物"],
  ["dlig", "任意の合字"],
  ["hlig", "歴史的な合字"],
  ["swsh", "スワッシュ"],
  ["cswh", "前後に応じたスワッシュ"],
  ["salt", "異体字"],
  ["palt", "プロポーショナル詰め"],
  ["pkna", "プロポーショナルかな"],
  ["hkna", "横組み用かな"],
  ["pwid", "プロポーショナル幅"],
  ["fwid", "全角"],
  ["hwid", "半角"],
  ["jp78", "JIS78 字形"],
  ["jp83", "JIS83 字形"],
  ["jp90", "JIS90 字形"],
  ["jp04", "JIS2004 字形"],
  ["nlck", "印刷標準字体"],
  ["trad", "旧字体"],
  ["expt", "専門字形"],
  ["hojo", "補助漢字の字形"],
  ["ruby", "ルビ用"],
];
const LABEL = new Map(FEATURES);

/** A feature's name: the list's, or for the numbered sets and variants "スタイルセット 3" / "文字の異体字 12". */
function label(tag: string): string | null {
  const known = LABEL.get(tag);
  if (known) return known;
  const n = Number(tag.slice(2));
  if (/^ss\d\d$/.test(tag) && n >= 1 && n <= 20) return `スタイルセット ${n}`;
  if (/^cv\d\d$/.test(tag) && n >= 1) return `文字の異体字 ${n}`;
  return null;
}

/** Sort key: the list's order, then the stylistic sets, then the character variants. */
function rank(tag: string): number {
  const at = FEATURES.findIndex(([t]) => t === tag);
  if (at >= 0) return at;
  return (tag.startsWith("ss") ? 1000 : 2000) + Number(tag.slice(2));
}

/** The features of `tags` (a font's, `FontFaceInfo.featureTags`) the viewer offers, in order. */
export function switchable(tags: string[]): string[] {
  return tags.filter((t) => label(t) !== null).sort((a, b) => rank(a) - rank(b));
}

/**
 * CSS `font-feature-settings` for the features switched on that the font has. Only tags from
 * `switchable` get here, so nothing from the file is written into the style as is.
 */
export function featureSettings(on: Set<string>, available: string[]): string | undefined {
  const used = available.filter((t) => on.has(t));
  return used.length ? used.map((t) => `"${t}" 1`).join(", ") : undefined;
}

/**
 * One row of switches for the features `available` (from `switchable`). What is switched on is
 * kept when moving to another font, so the same feature can be compared across fonts; a font
 * without it just doesn't show it.
 */
export function FeatureToggles({
  available,
  on,
  toggle,
  clear,
  loading,
}: {
  available: string[];
  on: Set<string>;
  toggle: (tag: string) => void;
  clear: () => void;
  /** The font's features aren't known yet. */
  loading: boolean;
}) {
  const used = available.filter((t) => on.has(t)).length;
  return (
    <div className="flex h-7 items-center gap-2 text-xs">
      <span className="shrink-0 text-ink/45" title="フォントが持つ OpenType の機能を、見本に掛けて確かめる">
        OpenType
      </span>
      <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]">
        {available.length === 0 ? (
          <span className="self-center text-ink/45">
            {loading ? "" : "このフォントには、見本に掛けて確かめられる機能がありません"}
          </span>
        ) : (
          available.map((t) => (
            <button
              key={t}
              aria-pressed={on.has(t)}
              title={t}
              onClick={() => toggle(t)}
              className={`h-6 shrink-0 rounded-full px-2.5 whitespace-nowrap ${
                on.has(t) ? "bg-tonal text-on-tonal hover:brightness-110" : "bg-ink/8 text-ink/80 hover:bg-ink/12"
              }`}
            >
              {label(t)}
            </button>
          ))
        )}
      </div>
      {/* Kept in place (hidden) when nothing is on, so the row doesn't shift. */}
      <button
        onClick={clear}
        className={`h-6 shrink-0 rounded-md px-2 text-ink/70 hover:bg-ink/10 ${used ? "" : "invisible"}`}
      >
        すべて外す
      </button>
    </div>
  );
}
