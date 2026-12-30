import { SITE_NAME } from "@/lib/seo/site";
import { HOME } from "@/lib/seo/guides";

const manifest = () => ({
  name: SITE_NAME,
  short_name: "PDF Tools",
  description: HOME.description,
  start_url: "/",
  display: "standalone",
  background_color: "#000000",
  theme_color: "#050506",
  icons: [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
});

export default manifest;
