import "./globals.css";
import React from "react";
import localFont from "next/font/local";
import dynamic from "next/dynamic";
import type { Metadata } from "next";
import Tracking from "@/components/Tracking";
import { HOME } from "@/lib/seo/guides";
import { SITE_NAME, SITE_URL } from "@/lib/seo/site";

// Lazy load navigation components to reduce initial bundle
const Sidebar = dynamic(() => import("../components/Navigation/Sidebar"), {
  ssr: true, // Keep SSR for SEO and initial layout
});

const MobileNav = dynamic(() => import("../components/Navigation/MobileNav"), {
  ssr: true,
});

// Lazy load toaster since it's only needed when toast is triggered
const Toaster = dynamic(() => import("@/components/ui/toaster").then(mod => ({ default: mod.Toaster })), {
  ssr: true,
});


const sora = localFont({ src: "./fonts/sora.woff2", weight: "100 800", variable: "--font-sora", display: "swap" });
// The name beside the logo
const brand = localFont({ src: "./fonts/exo2-italic.woff2", weight: "800", style: "italic", variable: "--font-brand", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: HOME.title, template: `%s | ${SITE_NAME}` },
  description: HOME.description,
  applicationName: SITE_NAME,
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-96.png", sizes: "96x96", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  // Phones would turn numbers in the text into call links.
  formatDetection: { telephone: false },
  verification: { google: process.env.GOOGLE_SITE_VERIFICATION },
};
export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#050506",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body
        className={`${sora.variable} ${brand.variable} antialiased body-wrap m-0 min-h-screen min-h-dvh text-white font-sans text-body bg-[#050506] transition-colors duration-200 leading-6 text-base box-border flex flex-row bg-fixed`}
        style={{
          lineHeight: "1.5",
          WebkitTextSizeAdjust: "100%",
          fontFamily: "var(--font-sora), system-ui, sans-serif",
          WebkitFontSmoothing: "antialiased",
          textRendering: "optimizeLegibility",
          MozOsxFontSmoothing: "grayscale",
          touchAction: "manipulation",
          backgroundImage:
            "radial-gradient(#2d2d2d 1px, transparent 0), radial-gradient(#373636 1px, transparent 0)",
          backgroundPosition: "0 0, 25px 25px",
          backgroundSize: "50px 50px",
        }}
      >
        <Sidebar />
        <MobileNav />

        <main
          className={`mt-14 min-w-0 flex-1 overflow-auto motion-safe:scroll-smooth bg-black pb-6 pt-5 font-text sm:pt-8 lg:mt-0 lg:max-h-screen lg:max-h-dvh lg:py-8`}
          style={{
            scrollbarWidth: "none",
            scrollbarColor: "rgba(0, 89, 182, 0.6) rgba(0, 0, 0, 0.1)",
          }}
        >
          <div className="w-full text-dark-400">
            {children}
          </div>
        </main>

        <Toaster />
        <Tracking />
      </body>
    </html>
  );
}