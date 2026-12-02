import { headers } from "next/headers";
import type { Lang } from "@/lib/i18n";

export type { Lang } from "@/lib/i18n";
export { pickLang, switchLangHref } from "@/lib/i18n";

/**
 * The language for a client-facing page: `?lang=` when given (the switch link), otherwise the
 * phone's own language (the first entry of Accept-Language), otherwise English.
 */
export async function pageLang(param: string | string[] | undefined): Promise<Lang> {
  const value = Array.isArray(param) ? param[0] : param;
  if (value === "ar" || value === "en") return value;
  const accept = (await headers()).get("accept-language") ?? "";
  return accept.split(",")[0]?.trim().toLowerCase().startsWith("ar") ? "ar" : "en";
}
