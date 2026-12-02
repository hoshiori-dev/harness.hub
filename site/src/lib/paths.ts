import { DEFAULT_LANG, LANGS, LANGUAGES, type Lang } from "./languages";

export { DEFAULT_LANG, LANGS, LANGUAGES, type Lang };

export const REPO_URL = "https://github.com/hoshiori-dev/harness.hub";
export const HARNESS_MD_SITE = "https://hoshiori-dev.github.io/harness.md";

const base = import.meta.env.BASE_URL.replace(/\/$/, "");
const origin = (import.meta.env.SITE ?? "").replace(/\/$/, "");

/** A site-internal URL for `path` (which starts with `/`) in `lang`. */
export function href(path: string, lang: Lang = DEFAULT_LANG): string {
  return `${base}${lang === DEFAULT_LANG ? "" : `/${lang}`}${path}`;
}

/** A URL for a file that has no language variant (assets, raw entry files). */
export function asset(path: string): string {
  return `${base}${path}`;
}

/** The full URL of something `href()` or `asset()` returned, as published. */
export function absolute(url: string): string {
  if (!origin) throw new Error("astro.config.ts must set `site`: absolute URLs are built from it");
  return `${origin}${url}`;
}

/** The attribute value for `<html lang>` and `hreflang`. */
export function htmlLang(lang: Lang): string {
  return LANGUAGES.find((language) => language.code === lang)?.htmlLang ?? lang;
}

/**
 * A file of a hub entry, byte for byte, as a site URL. `path` is the file's
 * path inside the entry's directory; without it, the entry's `SKILL.md`.
 */
export function skillFile(id: string, path = "SKILL.md"): string {
  return asset(`/skills/${id}/${path.split("/").map(encodeURIComponent).join("/")}`);
}

/** External URL on the `harness.md` site for `path` (starts with `/`) in `lang`. */
export function specSiteUrl(path: string, lang: Lang = DEFAULT_LANG): string {
  return `${HARNESS_MD_SITE}${lang === DEFAULT_LANG ? "" : `/${lang}`}${path}`;
}

/** `getStaticPaths` entries for a page that exists once per language. */
export function langPaths(): { params: { lang: string | undefined }; props: { lang: Lang } }[] {
  return LANGS.map((lang) => ({
    params: { lang: lang === DEFAULT_LANG ? undefined : lang },
    props: { lang },
  }));
}

/** The `lang` route parameter for a language (the default one has no prefix). */
export function langParam(lang: Lang): string | undefined {
  return lang === DEFAULT_LANG ? undefined : lang;
}
