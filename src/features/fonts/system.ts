// The fonts installed on this computer (docs/SYSTEM_FONTS.md): the font
// mode's "この端末のフォント", a read-only list that is not in the library.
// Rust reads the font folders (src-tauri/src/fonts/system.rs); the list is
// filtered, searched and sorted here instead of in SQL (db.rs `query_where`),
// with the same meaning for the conditions the filter row offers.
//
// Installed fonts also go on the font shelf next to the library's (`fontShelf`),
// and the same font in the library and installed is marked on both sides
// (`useFontLinks`, matched by PostScript name).
import { create } from "zustand";
import { isSystemId, type Facets, type Item, type ItemQuery } from "../../lib/api";
import { useStore } from "../../store";
import { fontApi, type SystemFont } from "./api";

let listed: Promise<SystemFont[]> | null = null;

/** The installed fonts, read once per run (or again with `reload`). */
export function systemFonts(reload = false): Promise<SystemFont[]> {
  if (!listed || reload) {
    const p = fontApi.systemFonts(reload);
    p.catch(() => {
      if (listed === p) listed = null;
    });
    listed = p;
  }
  return listed;
}

/** Weight ranges as numbers (db.rs `FONT_WEIGHTS`; labels are lib/api.ts `FONT_WEIGHTS`). */
const WEIGHT_RANGES: Record<string, [number, number]> = {
  light: [1, 399],
  regular: [400, 549],
  bold: [550, 749],
  black: [750, 9999],
};

/** An installed font as a list row. Nothing about it can be changed: no rating, tags, folder… */
export function systemItem(f: SystemFont): Item {
  return {
    id: f.id,
    name: f.name,
    fileName: f.fileName,
    ext: f.ext,
    size: f.size,
    thumb: "",
    note: "",
    rating: 0,
    importedAt: f.modified,
    deletedAt: null,
    favorite: false,
    pinnedAt: null,
    folderId: null,
    tagIds: [],
    fontFamily: f.family,
    fontWeight: f.weight,
    fontScript: f.script,
    fontCategory: f.category,
    fontCategoryUser: null,
    fontFeatures: f.features,
    fontPsName: f.psName || null,
    inTray: false,
    filePath: f.path,
    // No rendered sample: rows and tiles draw in the font itself.
    thumbPath: "",
  };
}

/** What a family is made of: its fonts and the weights they span (db.rs `FAMILY_STYLES`, "wide"). */
type Families = Map<string, { n: number; lo: number; hi: number }>;
const familiesOf = new WeakMap<SystemFont[], Families>();
function families(all: SystemFont[]): Families {
  let m = familiesOf.get(all);
  if (!m) {
    m = new Map();
    for (const f of all) {
      const e = m.get(f.family) ?? { n: 0, lo: Infinity, hi: 0 };
      m.set(f.family, { n: e.n + 1, lo: Math.min(e.lo, f.weightMin), hi: Math.max(e.hi, f.weightMax) });
    }
    familiesOf.set(all, m);
  }
  return m;
}

/** The style-count values (lib/api.ts `FONT_STYLES`) a font's family is in; a font with no family is a family of one. */
function styleKeys(f: SystemFont, fam: Families): string[] {
  const e = f.family ? fam.get(f.family) : undefined;
  const n = e?.n ?? 1;
  const out = [n === 1 ? "1" : n <= 3 ? "2-3" : n <= 8 ? "4-8" : "9+"];
  if (e && e.lo <= 300 && e.hi >= 700) out.push("wide");
  return out;
}

const axesOf = (f: SystemFont) => f.axes ?? [];
const opentypeOf = (f: SystemFont) => f.opentype ?? [];

const inWeight = (f: SystemFont, key: string) => {
  const r = WEIGHT_RANGES[key];
  return !!r && f.weightMin <= r[1] && f.weightMax >= r[0];
};

/**
 * Words of the search box: all must be in the name, family or file name;
 * "-word" must not; "two words" in quotes are one. (OR and parentheses of the
 * library's search are read as plain words.)
 */
function searchTerms(search: string): { has: string[]; not: string[] } {
  const has: string[] = [];
  const not: string[] = [];
  for (const m of search.toLowerCase().matchAll(/(-?)"([^"]*)"|(-?)(\S+)/g)) {
    const minus = m[1] || m[3];
    const word = m[2] ?? m[4];
    if (!word || (minus && word === "-")) continue;
    (minus ? not : has).push(word);
  }
  return { has, not };
}

type Condition =
  | "search"
  | "fontScripts"
  | "fontCategories"
  | "fontWeights"
  | "fontStyles"
  | "fontFeatures"
  | "fontAxes"
  | "fontOpentype"
  | "exts";

/** Whether `f` meets the query's conditions, `without` one of them (for that condition's counts). */
function matches(f: SystemFont, q: ItemQuery, fam: Families, without?: Condition): boolean {
  const c = q.filter;
  const on = (k: Condition) => k !== without;
  if (on("search")) {
    const { has, not } = searchTerms(q.search);
    const text = `${f.name}\n${f.family}\n${f.fileName}`.toLowerCase();
    if (!has.every((w) => text.includes(w)) || not.some((w) => text.includes(w))) return false;
  }
  if (on("fontScripts") && c.fontScripts.length && !c.fontScripts.includes(f.script)) return false;
  if (on("fontCategories") && c.fontCategories.length && !c.fontCategories.includes(f.category ?? "none")) return false;
  if (on("fontWeights") && c.fontWeights.length && !c.fontWeights.some((k) => inWeight(f, k))) return false;
  if (on("fontStyles") && c.fontStyles.length && !c.fontStyles.some((k) => styleKeys(f, fam).includes(k))) return false;
  if (on("fontFeatures") && c.fontFeatures.length && !c.fontFeatures.some((k) => f.features.includes(k))) return false;
  if (on("fontAxes") && c.fontAxes.length && !c.fontAxes.some((k) => axesOf(f).includes(k))) return false;
  if (on("fontOpentype") && c.fontOpentype.length) {
    const has = (k: string) => opentypeOf(f).includes(k);
    if (!(c.fontOpentypeAll ? c.fontOpentype.every(has) : c.fontOpentype.some(has))) return false;
  }
  if (on("exts") && c.exts.length && !c.exts.includes(f.ext)) return false;
  if ((c.minSize != null && f.size < c.minSize) || (c.maxSize != null && f.size > c.maxSize)) return false;
  return true;
}

const byName = (a: SystemFont, b: SystemFont) => a.name.localeCompare(b.name, "ja");

/** Orders of the toolbar's sort that installed fonts have; the rest (rating, manual) go by name. */
function sorter(q: ItemQuery): (a: SystemFont, b: SystemFont) => number {
  const dir = q.desc ? -1 : 1;
  switch (q.sort) {
    case "importedAt":
      return (a, b) => dir * (a.modified - b.modified) || byName(a, b);
    case "size":
      return (a, b) => dir * (a.size - b.size) || byName(a, b);
    case "name":
      return (a, b) => dir * byName(a, b);
    default:
      return byName;
  }
}

/** The installed fonts meeting `q` (its view, rating and tags don't apply), sorted as asked. */
export async function querySystemFonts(q: ItemQuery): Promise<Item[]> {
  const all = await systemFonts();
  const fam = families(all);
  return all
    .filter((f) => matches(f, q, fam))
    .sort(sorter(q))
    .map(systemItem);
}

/** The filter row's counts for the installed fonts (db.rs `facet_counts`), each condition left out of its own. */
export async function systemFacetCounts(q: ItemQuery): Promise<Facets> {
  const all = await systemFonts();
  const fam = families(all);
  const count = (without: Condition, keys: (f: SystemFont) => string[]) => {
    const out: Record<string, number> = {};
    for (const f of all) {
      if (!matches(f, q, fam, without)) continue;
      for (const k of keys(f)) out[k] = (out[k] ?? 0) + 1;
    }
    return out;
  };
  const exts = count("exts", (f) => [f.ext]);
  return {
    ratings: {},
    tags: {},
    exts: Object.entries(exts).sort((a, b) => b[1] - a[1]),
    fontScripts: count("fontScripts", (f) => [f.script]),
    fontCategories: count("fontCategories", (f) => [f.category ?? "none"]),
    fontWeights: count("fontWeights", (f) => Object.keys(WEIGHT_RANGES).filter((k) => inWeight(f, k))),
    fontFeatures: count("fontFeatures", (f) => f.features),
    fontAxes: count("fontAxes", axesOf),
    fontStyles: count("fontStyles", (f) => styleKeys(f, fam)),
    fontOpentype: count("fontOpentype", opentypeOf),
  };
}

/** Reads the font folders again (fonts installed or removed since) and shows the result. */
export async function reloadSystemFonts(): Promise<void> {
  const s = useStore.getState();
  try {
    await systemFonts(true);
  } catch (e) {
    s.toast(String(e), true);
    return;
  }
  await s.refresh();
}

/** An installed font on the shelf that this computer doesn't have: its name, nothing to load. */
function unavailableItem(id: string, name: string): Item {
  return {
    ...systemItem({
      id,
      path: "",
      fileName: "",
      ext: "",
      size: 0,
      modified: 0,
      name,
      psName: "",
      family: name,
      weight: 400,
      weightMin: 400,
      weightMax: 400,
      script: "",
      category: null,
      features: [],
      axes: [],
      opentype: [],
    }),
    fontScript: null,
    unavailable: true,
  };
}

/**
 * The font shelf: the library's fonts on it (`items`, in their order) with
 * the installed ones put in their places (one order, db.rs `tray_order`).
 */
export async function fontShelf(items: Item[]): Promise<Item[]> {
  const tray = await fontApi.systemTray();
  if (!tray.fonts.length) return items;
  let installed = new Map<string, SystemFont>();
  try {
    installed = new Map((await systemFonts()).map((f) => [f.id, f]));
  } catch {
    // Not readable now: shown by name, as on a computer without them.
  }
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const f of tray.fonts) {
    const font = installed.get(f.id);
    byId.set(f.id, font ? systemItem(font) : unavailableItem(f.id, f.name));
  }
  const placed = new Set(tray.order);
  return [...tray.order.flatMap((id) => byId.get(id) ?? []), ...items.filter((i) => !placed.has(i.id))];
}

/** The installed fonts of `family`, for the comparison's style picker (empty until listed). */
export async function systemFamily(family: string): Promise<Item[]> {
  return (await systemFonts()).filter((f) => f.family === family).map(systemItem);
}

/**
 * PostScript names of the fonts installed on this computer and of the
 * library's: the same font on both sides is marked (null until known).
 */
export const useFontLinks = create<{ installed: ReadonlySet<string> | null; library: ReadonlySet<string> | null }>(
  () => ({ installed: null, library: null }),
);

/**
 * Reads both sides again (on every refresh). The installed fonts are
 * read in the background the first time, so the library's list isn't held up.
 */
export function refreshFontLinks() {
  fontApi
    .libraryPsNames()
    .then((names) => useFontLinks.setState({ library: new Set(names) }))
    .catch(() => {});
  systemFonts()
    .then((fonts) => {
      useFontLinks.setState({ installed: new Set(fonts.flatMap((f) => (f.psName ? [f.psName] : []))) });
      useStore.setState({ systemCount: fonts.length });
    })
    .catch(() => {});
}

/** The mark a font gets: the library's one is installed here too, or the installed one is in the library. */
export function useFontLink(item: Item): "installed" | "inLibrary" | null {
  return useFontLinks((s) => {
    const ps = item.fontPsName;
    if (!ps) return null;
    if (isSystemId(item.id)) return s.library?.has(ps) ? "inLibrary" : null;
    return s.installed?.has(ps) ? "installed" : null;
  });
}
