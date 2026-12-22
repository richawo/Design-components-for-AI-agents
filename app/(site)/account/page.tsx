import { SiteI18n } from "@/components/site/site-i18n";
import { siteAlternates } from "@/lib/i18n/metadata";
import { serverI18n, siteCopy } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountLoading } from "@/components/site/account-panel";
import { AccountHeading, AccountRoutePanel } from "@/components/site/account-route-panel";

export const metadata: Metadata = { title: "Your account", robots: { index: false, follow: false }, alternates: { canonical: "/account", languages: siteAlternates("/account") } };

export default async function AccountPage({ params }: { params: Promise<{ locale?: string }> }) {

  const { locale = "en" } = await params;
  const { localize } = await serverI18n(locale);
  return (
    localize(<SiteI18n inherit locale={locale} dictionary={await siteCopy(locale, "account")}><div className="mx-auto max-w-5xl px-5 pb-28 pt-14 sm:px-8 lg:pt-20">
      <Suspense fallback={<div className="h-[7.5rem]" />}><AccountHeading /></Suspense>
      <div className="mt-10">
        <Suspense fallback={<AccountLoading />}><AccountRoutePanel /></Suspense>
      </div>
    </div></SiteI18n>)
  );
}
