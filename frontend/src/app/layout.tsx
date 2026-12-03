import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import Link from "next/link";
import { ViewTransition } from "react";
import { AttiCompanion } from "@/components/atti/companion";
import { AttiTour } from "@/components/atti/tour";
import { Background } from "@/components/shell/background";
import { MobileDock, MobileTopBar, RouteWatcher, Sidebar } from "@/components/shell/chrome";
import { ClientOnly } from "@/components/shell/client-only";
import { CommandMenu } from "@/components/shell/command-menu";
import { InlineScript, SETTINGS_SCRIPT } from "@/components/shell/inline-script";
import { LiveUpdates } from "@/components/shell/live-updates";
import { PlanSync } from "@/components/shell/plan-sync";
import { Providers } from "@/components/shell/providers";
import { Shortcuts } from "@/components/shell/shortcuts";
import "./globals.css";

// Self-hosted at build time by next/font: no requests to font CDNs from the attendee's phone.
const geist = Geist({ variable: "--font-ui", subsets: ["latin", "latin-ext"], display: "swap" });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], display: "swap" });
const serif = Instrument_Serif({ variable: "--font-instrument-serif", subsets: ["latin"], weight: "400", style: ["normal", "italic"], display: "swap" });
const atkinson = Atkinson_Hyperlegible_Next({ variable: "--font-atkinson", subsets: ["latin", "latin-ext"], display: "swap", preload: false, adjustFontFallback: false });

export const metadata: Metadata = {
  title: { default: "Attune · CHI, tuned to you", template: "%s · Attune" },
  description: "Plan CHI around your interests and your energy. Private, offline-capable, no login.",
  applicationName: "Attune",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "Attune", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  // Absolute links in previews; set NEXT_PUBLIC_SITE_URL to the public address when deploying.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  openGraph: {
    type: "website",
    siteName: "Attune",
    title: "Attune · CHI, tuned to you",
    description: "Plan CHI around your interests and your energy. Private, offline-capable, no login.",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  colorScheme: "dark light",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      dir="ltr"
      className={`dark ${geist.variable} ${geistMono.variable} ${serif.variable} ${atkinson.variable}`}
      data-theme="dark"
      data-calm="false"
      data-contrast="normal"
      data-motion="system"
      data-font="geist"
      suppressHydrationWarning
    >
      <head>
        <InlineScript html={SETTINGS_SCRIPT} />
      </head>
      <body className="min-h-dvh">
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <Background />
        <Providers>
          <RouteWatcher />
          <Sidebar />
          <MobileTopBar />
          <div className="lg:pl-[17.5rem] print:pl-0">
            <main id="main" tabIndex={-1} className="mx-auto w-full max-w-5xl px-4 pt-6 pb-36 outline-none sm:px-6 lg:px-10 lg:pt-12 lg:pb-20">
              <ClientOnly>
                <LiveUpdates />
              </ClientOnly>
              {/* Navigations are transitions, so each screen change gently crossfades (see globals.css). */}
              <ViewTransition default="page">{children}</ViewTransition>
            </main>
            <footer className="mx-auto hidden max-w-5xl px-10 pb-10 text-xs text-subtle lg:block">
              <p>Programme data © ACM CHI, licensed under CC BY-NC-SA 4.0. Attune is open source (MIT) and stores nothing about you on a server.</p>
              <nav aria-label="About Attune" className="mt-2 flex gap-4">
                <Link href="/about#accessibility" className="underline-offset-4 hover:text-foreground hover:underline">
                  Accessibility
                </Link>
                <Link href="/about#privacy" className="underline-offset-4 hover:text-foreground hover:underline">
                  Privacy
                </Link>
                <Link href="/about#credits" className="underline-offset-4 hover:text-foreground hover:underline">
                  Credits
                </Link>
              </nav>
            </footer>
          </div>
          <MobileDock />
          <ClientOnly>
            <CommandMenu />
            <Shortcuts />
            <PlanSync />
            <AttiCompanion />
            <AttiTour />
          </ClientOnly>
        </Providers>
      </body>
    </html>
  );
}
