import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "@achievee/ui/tokens.css";
import "@achievee/ui/styles.css";
import "./globals.css";
import Providers from "@/components/Providers";
import { getSession } from "@/lib/auth";
import { HTML_LANG, fromAcceptLanguage, isCurrency, isLocale } from "@/lib/i18n";

export const metadata: Metadata = { title: "Achievee", appleWebApp: { capable: true, title: "Achievee", statusBarStyle: "default" } };
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, colorScheme: "dark light", viewportFit: "cover", // the page reaches under the status bar; globals.css keeps that strip solid
  themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#000000" }, { media: "(prefers-color-scheme: light)", color: "#ffffff" }], // status bar / title bar of the installed app
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies(), hdrs = await headers();
  const saved = jar.get("locale")?.value;
  const locale = isLocale(saved) ? saved : fromAcceptLanguage(hdrs.get("accept-language"));
  const savedCurrency = jar.get("currency")?.value;
  const session = await getSession();
  return (
    <html lang={HTML_LANG[locale]} suppressHydrationWarning>
      <head><link rel="preload" href="/fonts/Wordmark-Achievee.woff2" as="font" type="font/woff2" crossOrigin="anonymous" /><script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("achievee:theme");if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t);var c=t==="dark"?"#000000":"#ffffff";document.addEventListener("DOMContentLoaded",function(){document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.content=c})})}}catch(e){}` }} /></head>
      <body><Providers session={session} locale={locale} currency={isCurrency(savedCurrency) ? savedCurrency : undefined}>{children}</Providers></body>
    </html>
  );
}
