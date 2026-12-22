"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { LOCALES, SITE_LOCALE_COOKIE, localizePath, unlocalizePath } from "@/lib/i18n/routing";
import { track } from "@/lib/analytics/client";
import { useLanguageLinks, useSiteI18n } from "./site-i18n";

const DISMISSED = "dfa.lang";

/** Written in the visitor's own language, so it can't come from this page's dictionary. */
const OFFER: Record<string, [offer: string, dismiss: string]> = {
  en: ["Read this in English", "Dismiss"], es: ["Leer en español", "Cerrar"], fr: ["Lire en français", "Fermer"],
  de: ["Auf Deutsch lesen", "Schließen"], ja: ["日本語で読む", "閉じる"], "pt-br": ["Ler em português", "Fechar"],
  ru: ["Читать на русском", "Закрыть"], it: ["Leggi in italiano", "Chiudi"], nl: ["Lees in het Nederlands", "Sluiten"],
  pl: ["Czytaj po polsku", "Zamknij"], sv: ["Läs på svenska", "Stäng"], fi: ["Lue suomeksi", "Sulje"],
  da: ["Læs på dansk", "Luk"], ro: ["Citește în română", "Închide"], cs: ["Číst česky", "Zavřít"],
  hr: ["Čitaj na hrvatskom", "Zatvori"], sl: ["Beri v slovenščini", "Zapri"], sk: ["Čítať po slovensky", "Zavrieť"],
  hu: ["Olvasás magyarul", "Bezárás"], uk: ["Читати українською", "Закрити"], bg: ["Прочетете на български", "Затваряне"],
  el: ["Διαβάστε στα ελληνικά", "Κλείσιμο"], et: ["Loe eesti keeles", "Sulge"], lv: ["Lasīt latviski", "Aizvērt"],
  lt: ["Skaityti lietuviškai", "Uždaryti"], mt: ["Aqra bil-Malti", "Agħlaq"], ar: ["اقرأ بالعربية", "إغلاق"],
  ko: ["한국어로 읽기", "닫기"], vi: ["Đọc bằng tiếng Việt", "Đóng"], "zh-hans": ["阅读简体中文版", "关闭"],
};

/** The best edition for a browser's language list, or null when this page already suits it. */
export function preferredEdition(current: string, languages: readonly string[]): string | null {
  const editions = languages.map((language) => {
    const tag = language.toLowerCase();
    const base = tag.split("-")[0];
    if (base === "pt") return "pt-br";
    if (base === "zh") return /hant|tw|hk|mo/.test(tag) ? null : "zh-hans";
    return LOCALES.some((locale) => locale.code === base) ? base : null;
  });
  // Someone who lists this page's language can read it, whatever comes first.
  if (editions.includes(current)) return null;
  return editions.find((code): code is string => code !== null) ?? null;
}

/** Search often lands people on an edition they can't read. Offer theirs; never redirect. */
export function LanguageOffer() {
  const { locale } = useSiteI18n();
  const pathname = usePathname();
  const alternates = useLanguageLinks();
  const [edition, setEdition] = useState<string | null>(null);
  useEffect(() => {
    let dismissed = false;
    try { dismissed = window.localStorage.getItem(DISMISSED) === "1"; } catch { /* Storage blocked: offer again next time. */ }
    setEdition(dismissed ? null : preferredEdition(locale, navigator.languages ?? [navigator.language]));
  }, [locale]);
  if (!edition) return null;
  const language = LOCALES.find((item) => item.code === edition)!;
  const [offer, dismiss] = OFFER[edition];
  const path = unlocalizePath(pathname);
  const translated = alternates.path === pathname ? alternates.links[language.hreflang] : undefined;
  const target = translated ? new URL(translated, "https://design.yaps.ai").pathname
    : localizePath(path.startsWith("/blog/") && !/^\/blog\/(?:category|page)\//.test(path) ? "/blog" : path, edition);
  return (
    <aside lang={language.htmlLang} dir={language.direction} translate="no" className="site-in fixed inset-x-0 bottom-5 z-[60] mx-auto flex w-max max-w-[calc(100vw-2rem)] items-center gap-1 rounded-full bg-[#1a1a1d]/90 p-1.5 text-[14px] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12),0_18px_50px_-12px_rgba(0,0,0,0.8)] backdrop-blur-xl [--i:8]">
      <a
        href={target}
        hrefLang={language.hreflang}
        onClick={() => {
          document.cookie = `${SITE_LOCALE_COOKIE}=${edition}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
          track("language_offer_accepted", { from: locale, to: edition });
        }}
        className="site-btn site-btn-primary h-11 px-5"
      >
        {offer}
      </a>
      <button
        type="button"
        aria-label={dismiss}
        onClick={() => { try { window.localStorage.setItem(DISMISSED, "1"); } catch { /* Only this page, then. */ } setEdition(null); }}
        className="grid size-11 place-items-center rounded-full text-site-fg-3 transition-colors hover:text-site-fg"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </aside>
  );
}
