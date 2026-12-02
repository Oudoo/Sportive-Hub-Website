/** The client-facing pages show one language at a time: English or Arabic. No server imports: browser components use this too. */
export type Lang = "en" | "ar";

/** "English · عربي" messages from the API: the part in the page's language. */
export function pickLang(text: string | undefined, lang: Lang): string | undefined {
  if (!text || !text.includes(" · ")) return text;
  const parts = text.split(" · ");
  const arabic = parts.filter((part) => /[؀-ۿ]/.test(part));
  const english = parts.filter((part) => !/[؀-ۿ]/.test(part));
  const chosen = lang === "ar" ? arabic : english;
  return chosen.length ? chosen.join(" ") : text;
}

/** The same address in the other language, keeping every other query parameter. */
export function switchLangHref(path: string, params: Record<string, string | string[] | undefined>, current: Lang): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const v = Array.isArray(value) ? value[0] : value;
    if (key !== "lang" && v) query.set(key, v);
  }
  query.set("lang", current === "ar" ? "en" : "ar");
  return `${path}?${query.toString()}`;
}
