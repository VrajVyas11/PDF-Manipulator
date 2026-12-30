// Visitor numbers. Nothing here sees a file: it counts pages, their speed and which tool saved something.
import Script from "next/script";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { GOOGLE_ANALYTICS_ID } from "@/lib/seo/site";

// The European Economic Area, the United Kingdom and Switzerland ask for consent before cookies are set, so none are set there.
const ASK_FIRST = "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH".split(" ");
const NO_ADS = { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" };

const setup = (id) => `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}
gtag('consent','default',${JSON.stringify({ ...NO_ADS, analytics_storage: "granted" })});
gtag('consent','default',${JSON.stringify({ ...NO_ADS, analytics_storage: "denied", region: ASK_FIRST })});
gtag('js',new Date());gtag('config',${JSON.stringify(id)},{allow_google_signals:false});`;

export default function Tracking() {
  return (
    <>
      {/* Vercel answers these two only on its own servers. */}
      {process.env.VERCEL && <Analytics />}
      {process.env.VERCEL && <SpeedInsights />}
      {GOOGLE_ANALYTICS_ID && (
        <>
          <Script id="google-analytics" strategy="afterInteractive" dangerouslySetInnerHTML={{ __html: setup(GOOGLE_ANALYTICS_ID) }} />
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ANALYTICS_ID}`} strategy="afterInteractive" />
        </>
      )}
    </>
  );
}
