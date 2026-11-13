import type { Metadata } from "next";
import { BRAND } from "@/shared/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: BRAND.name,
  description: BRAND.subtitle,
  // The approved icon "やさしいつながり": the provided resized PNGs, copied unchanged from
  // kiroween_kiro_handoff_v1/assets/app-icon/ (README-ICON.md).
  icons: {
    icon: [
      { url: "/icons/icon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/icons/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/icon-180.png", sizes: "180x180", type: "image/png" }],
  },
};

// The static document starts as "en"; DocumentLanguage (in every Shell) switches it to the UI
// language, and each screen's content carries its own lang attribute. Reading the cookie here
// would make every page fully dynamic under Cache Components.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
