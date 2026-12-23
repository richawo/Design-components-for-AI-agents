import { SiteStyleProvider } from "./component-style";
import { siteCopy } from "@/lib/i18n/server";
import { SiteI18n } from "./site-i18n";
import { SiteMotion } from "./site-motion";
import { SiteFooter } from "@/components/site/site-footer";
import { SaleBar } from "@/components/site/sale";
import { stats } from "@/lib/registry";
import { SiteHeader } from "@/components/site/site-header";
import { MarkdownAlternate } from "@/components/site/markdown-link";
import { RevealObserver } from "@/components/site/reveal-observer";
import { SiteAnalytics } from "@/components/site/site-analytics";
import { LanguageOffer } from "@/components/site/language-offer";

export async function SiteShell({ children, locale = "en" }: { children: React.ReactNode; locale?: string }) {
  const copy = await siteCopy(locale);
  const t = (text: string) => copy[text] ?? text;
  return (
    <SiteI18n locale={locale} dictionary={copy}><SiteMotion><SiteStyleProvider><div className="site-day site-grain flex min-h-dvh flex-col text-site-fg">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-site-accent focus:px-4 focus:py-2 focus:text-site-on-accent">
        {t("Skip to content")}
      </a>
      <MarkdownAlternate />
      <SaleBar total={stats().total} />
      <SiteHeader locale={locale} copy={copy} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter locale={locale} copy={copy} />
      <RevealObserver />
      <LanguageOffer />
      <SiteAnalytics />
    </div></SiteStyleProvider></SiteMotion></SiteI18n>
  );
}
